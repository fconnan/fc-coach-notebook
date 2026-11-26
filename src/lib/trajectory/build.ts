import { curvePath, lineSpine, smoothSpine, unit, type Spine } from './center';
import { frameOf, toGlobal, toLocal, vectorGlobal, type Frame } from './frame';
import { motifOf } from './motif';
import { TrajectoryError, type GeneratedPath, type Point, type TrajectoryDef } from './types';

function fmt(value: number): string {
  if (!Number.isFinite(value)) return '0';
  const rounded = Math.round(value * 10000) / 10000;
  return String(rounded);
}

function command(points: Point[]): string {
  if (points.length < 2) return '';
  const parts = [`M ${fmt(points[0].x)} ${fmt(points[0].y)}`];
  if (points.length === 2) {
    parts.push(`L ${fmt(points[1].x)} ${fmt(points[1].y)}`);
    return parts.join(' ');
  }
  for (let i = 0; i < points.length - 1; i += 1) {
    const p0 = points[Math.max(0, i - 1)];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[Math.min(points.length - 1, i + 2)];
    const c1x = p1.x + (p2.x - p0.x) / 6;
    const c1y = p1.y + (p2.y - p0.y) / 6;
    const c2x = p2.x - (p3.x - p1.x) / 6;
    const c2y = p2.y - (p3.y - p1.y) / 6;
    parts.push(`C ${fmt(c1x)} ${fmt(c1y)} ${fmt(c2x)} ${fmt(c2y)} ${fmt(p2.x)} ${fmt(p2.y)}`);
  }
  return parts.join(' ');
}

function viasOf(def: TrajectoryDef): NonNullable<TrajectoryDef['via']> {
  return (def.via || []).filter(point => Number.isFinite(point.x) && Number.isFinite(point.y));
}

function polyPath(points: Point[]): string {
  return points.map((point, index) => `${index ? 'L' : 'M'} ${fmt(point.x)} ${fmt(point.y)}`).join(' ');
}

function bezier(p0: Point, c1: Point, c2: Point, p1: Point, t: number): Point {
  const u = 1 - t;
  return {
    x: u * u * u * p0.x + 3 * u * u * t * c1.x + 3 * u * t * t * c2.x + t * t * t * p1.x,
    y: u * u * u * p0.y + 3 * u * u * t * c1.y + 3 * u * t * t * c2.y + t * t * t * p1.y
  };
}

function freePath(points: NonNullable<TrajectoryDef['via']>): string {
  if (points.length < 2) return '';
  const parts = [`M ${fmt(points[0].x)} ${fmt(points[0].y)}`];
  for (let i = 0; i < points.length - 1; i += 1) {
    const a = points[i];
    const b = points[i + 1];
    const c1 = a.out ?? { x: a.x + (b.x - a.x) / 3, y: a.y + (b.y - a.y) / 3 };
    const c2 = b.in ?? { x: b.x - (b.x - a.x) / 3, y: b.y - (b.y - a.y) / 3 };
    parts.push(`C ${fmt(c1.x)} ${fmt(c1.y)} ${fmt(c2.x)} ${fmt(c2.y)} ${fmt(b.x)} ${fmt(b.y)}`);
  }
  return parts.join(' ');
}

function spineFrom(samples: { d: number; at: Point; tangent: Point }[]): Spine {
  const length = samples.at(-1)?.d ?? 0;
  const at = (distance: number) => {
    if (distance <= 0) return samples[0].at;
    if (distance >= length) return samples[samples.length - 1].at;
    let index = 1;
    while (index < samples.length - 1 && samples[index].d < distance) index += 1;
    const prev = samples[index - 1];
    const next = samples[index];
    const span = next.d - prev.d || 1;
    const t = (distance - prev.d) / span;
    return { x: prev.at.x + (next.at.x - prev.at.x) * t, y: prev.at.y + (next.at.y - prev.at.y) * t };
  };
  return {
    length,
    pointAt: at,
    tangentAt(distance: number) {
      if (distance <= 0) return samples[0].tangent;
      let index = 1;
      while (index < samples.length - 1 && samples[index].d < distance) index += 1;
      return samples[Math.min(index, samples.length - 1)].tangent;
    }
  };
}

function polySpine(points: Point[]): Spine {
  const samples = [{ d: 0, at: points[0], tangent: unit({ x: 1, y: 0 }) }];
  for (let i = 1; i < points.length; i += 1) {
    const step = { x: points[i].x - points[i - 1].x, y: points[i].y - points[i - 1].y };
    const span = Math.hypot(step.x, step.y);
    const tangent = span > 1e-6 ? unit(step) : samples[samples.length - 1].tangent;
    samples.push({ d: samples[samples.length - 1].d + span, at: points[i], tangent });
  }
  samples[0].tangent = samples[1]?.tangent ?? samples[0].tangent;
  return spineFrom(samples);
}

function freeSpine(points: NonNullable<TrajectoryDef['via']>): Spine {
  const samples: { d: number; at: Point; tangent: Point }[] = [];
  let distance = 0;
  for (let i = 0; i < points.length - 1; i += 1) {
    const a = points[i];
    const b = points[i + 1];
    const c1 = a.out ?? { x: a.x + (b.x - a.x) / 3, y: a.y + (b.y - a.y) / 3 };
    const c2 = b.in ?? { x: b.x - (b.x - a.x) / 3, y: b.y - (b.y - a.y) / 3 };
    const steps = 24;
    let previous = a;
    for (let step = i === 0 ? 0 : 1; step <= steps; step += 1) {
      const at = bezier(a, c1, c2, b, step / steps);
      if (samples.length) distance += Math.hypot(at.x - previous.x, at.y - previous.y);
      const ahead = bezier(a, c1, c2, b, Math.min((step + 1) / steps, 1));
      const tangent = unit({ x: ahead.x - at.x, y: ahead.y - at.y });
      samples.push({ d: distance, at, tangent });
      previous = at;
    }
  }
  if (!samples.length) return polySpine(points);
  return spineFrom(samples);
}

function column(def: TrajectoryDef, frame: Frame): NonNullable<TrajectoryDef['via']> {
  return [
    { x: 0, y: 0 },
    ...viasOf(def).map(point => {
      const local = toLocal(frame, point);
      return {
        x: local.x,
        y: local.y,
        in: point.in ? toLocal(frame, point.in) : undefined,
        out: point.out ? toLocal(frame, point.out) : undefined
      };
    }),
    { x: frame.chord, y: 0 }
  ];
}

function spineOf(def: TrajectoryDef, frame: Frame): Spine {
  const via = viasOf(def);
  if (def.curve === 'free') return freeSpine(column(def, frame));
  if (def.curve === 'line' || !via.length) {
    const local = column(def, frame);
    if (local.length < 3) return lineSpine(frame.chord);
    return polySpine(local);
  }
  return smoothSpine(column(def, frame));
}

function empty(start: Point): GeneratedPath {
  return {
    d: '',
    line: '',
    length: 0,
    start,
    end: start,
    startTangent: { x: 1, y: 0 },
    endTangent: { x: 1, y: 0 },
    pointAt: () => ({ ...start })
  };
}

/** Géométrie pure : mêmes entrées, même tracé. Le style n'entre pas ici. */
export function generateTrajectory(def: TrajectoryDef): GeneratedPath {
  if (!Number.isFinite(def.start.x) || !Number.isFinite(def.start.y) || !Number.isFinite(def.end.x) || !Number.isFinite(def.end.y)) {
    throw new TrajectoryError('Coordonnées invalides');
  }
  const frame = frameOf(def.start, def.end);
  if (!frame) return empty(def.start);
  const spine = spineOf(def, frame);
  const world = [def.start, ...viasOf(def), def.end];
  const line = def.curve === 'line' ? polyPath(world) : def.curve === 'free' ? freePath(world) : curvePath(world);
  const motif = motifOf(
    def.motif || 'none',
    spine.length,
    def.amp || 0,
    def.wave || 0,
    def.phase || 0,
    def.side === -1 ? -1 : 1,
    Math.max(def.taper || 0, 0),
    Math.max(def.neck || 0, 0),
    Math.max(def.lead || 0, 0)
  );
  const trim = Math.max(def.trim || 0, 0);
  const drawn = Math.max(spine.length - trim, spine.length * 0.5);
  const globalAt = (distance: number) => {
    const local = spine.pointAt(distance);
    const tangent = spine.tangentAt(distance);
    const side = motif ? motif.at(distance) : 0;
    return toGlobal(frame, { x: local.x - tangent.y * side, y: local.y + tangent.x * side });
  };
  const tangentAt = (distance: number) => unit(vectorGlobal(frame, spine.tangentAt(distance)));
  const step = motif
    ? Math.min(motif.wave / 16, Math.max(drawn / 12, 0.02))
    : Math.max(drawn / 32, 0.05);
  const d = motif || trim > 0 ? command(track(globalAt, Math.min(drawn, spine.length), step)) : line;
  return {
    d,
    line,
    length: spine.length,
    start: { ...def.start },
    end: { ...def.end },
    startTangent: tangentAt(0),
    endTangent: tangentAt(spine.length),
    pointAt: fraction => {
      const t = Math.max(0, Math.min(fraction, 1));
      const local = spine.pointAt(t * spine.length);
      return toGlobal(frame, local);
    }
  };
}

function track(at: (distance: number) => Point, length: number, step: number): Point[] {
  const count = Math.max(2, Math.ceil(length / Math.max(step, 0.02)));
  const points: Point[] = [];
  for (let i = 0; i <= count; i += 1) points.push(at((length * i) / count));
  return points;
}
