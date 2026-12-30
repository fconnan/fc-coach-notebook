import { moveShapeKnot, rotateShape, shapeCenter, shapeKnots, translateShape, type ShapeAttrs } from './shapeModel';
import { snapOctant } from './snap';

/** Garde la flèche de rotation sous le pointeur jusqu’à la fin du geste. */
export function holdRotateCursor(): () => void {
  document.documentElement.classList.add('fc-spinning');
  return () => document.documentElement.classList.remove('fc-spinning');
}

const NS = 'http://www.w3.org/2000/svg';

export type ShapeBinding = {
  root: SVGSVGElement;
  node: SVGGraphicsElement;
  /** Groupe où poser les poignées, dans le repère du svg racine. */
  group: SVGGElement;
  tag: string;
  attrs: ShapeAttrs;
  /** Faux quand le cadre de sélection porte déjà la poignée de rotation. */
  spin?: boolean;
  /** Faux quand le cadre de sélection porte déjà les poignées d’étirement. */
  knots?: boolean;
  onSelect?: () => void;
  /** `commit` est faux pendant le geste, vrai au relâchement. */
  onEdit: (attrs: ShapeAttrs, commit: boolean) => void;
  /** Points de l’objet au début d’une translation, en pixels d’écran. */
  points?: () => { x: number; y: number }[];
  /** Décale le pointeur. `moving` sont les points au début du geste. */
  snap?: (event: PointerEvent, start: PointerEvent, moving: { x: number; y: number }[]) => { clientX: number; clientY: number };
  /** Retire les repères au relâchement. */
  snapEnd?: () => void;
  /** Cible sous le pointeur, pour une extrémité. */
  aim?: (event: PointerEvent) => { link?: string; at?: string; owner?: string } | null;
  /** Cette extrémité est déjà liée. */
  bound?: (end: 'start' | 'end') => boolean;
  /** Liée à un objet, pas à une autre extrémité : le point ne se prend pas. */
  pinned?: (end: 'start' | 'end') => boolean;
  /**
   * Relâchement d'une extrémité.
   * `commit` écrit la géométrie seule. `keep` : l'appelant a écrit. `back` : revenir au départ.
   */
  finish?: (end: 'start' | 'end', attrs: ShapeAttrs, hit: { link?: string; at?: string; owner?: string } | null) => 'commit' | 'keep' | 'back';
};

function extremity(tag: string, knots: { role: string }[], index: number): 'start' | 'end' | null {
  const name = tag.toLowerCase();
  if (name !== 'line' && name !== 'path' && name !== 'polyline' && name !== 'polygon') return null;
  const anchors = knots.map((knot, at) => ({ knot, at })).filter(item => item.knot.role === 'anchor');
  if (anchors.length < 2) return null;
  if (anchors[0].at === index) return 'start';
  if (anchors[anchors.length - 1].at === index) return 'end';
  return null;
}

function unitOf(root: SVGSVGElement, pixels: number): number {
  const scale = root.getScreenCTM()?.a;
  return scale ? pixels / Math.abs(scale) : pixels;
}

function toRoot(node: SVGGraphicsElement, root: SVGSVGElement, x: number, y: number): DOMPoint | null {
  const from = node.getScreenCTM();
  const to = root.getScreenCTM();
  if (!from || !to) return null;
  return new DOMPoint(x, y).matrixTransform(to.inverse().multiply(from));
}

function localPoint(node: SVGGraphicsElement, matrix: DOMMatrix, event: { clientX: number; clientY: number }): { x: number; y: number } | null {
  const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix);
  return { x: point.x, y: point.y };
}

function parentPlane(node: SVGGraphicsElement): { matrix: DOMMatrix; yDown: boolean } | null {
  const parent = node.parentElement instanceof SVGGraphicsElement ? node.parentElement : node;
  const matrix = parent.getScreenCTM();
  if (!matrix) return null;
  const origin = new DOMPoint(0, 0).matrixTransform(matrix);
  const yAxis = new DOMPoint(0, 1).matrixTransform(matrix);
  return { matrix, yDown: yAxis.y > origin.y };
}

function screenAngle(plane: { matrix: DOMMatrix; yDown: boolean }, cx: number, cy: number, event: { clientX: number; clientY: number }): number {
  const center = new DOMPoint(cx, cy).matrixTransform(plane.matrix);
  const screen = Math.atan2(event.clientX - center.x, -(event.clientY - center.y)) * 180 / Math.PI;
  return plane.yDown ? screen : -screen;
}

function applyAttrs(node: SVGElement, attrs: ShapeAttrs) {
  for (const [key, value] of Object.entries(attrs)) {
    if (value) node.setAttribute(key, value);
  }
}

export type ShapeControls = {
  /** Démarre une translation à partir d’un pointerdown déjà reçu. */
  grab: (event: PointerEvent) => void;
  /** Repose les sommets après un changement d’attributs. */
  refresh: (attrs: ShapeAttrs) => void;
  dispose: () => void;
};

/** Angle du pointeur autour d’un centre, dans le repère du parent. */
export function pointerAngle(node: SVGGraphicsElement, x: number, y: number, event: { clientX: number; clientY: number }): number | null {
  const plane = parentPlane(node);
  if (!plane) return null;
  return screenAngle(plane, x, y, event);
}

/** Angle déjà écrit dans `transform`, en degrés. */
export function shapeAngle(attrs: ShapeAttrs): number {
  const match = /rotate\(\s*([-\d.eE+]+)/.exec(attrs.transform || '');
  return match ? Number(match[1]) : 0;
}

/** Poignées de déplacement, d’étirement et de rotation. Le même geste pour le SVG et le YAML. */
export function bindShapeControls(binding: ShapeBinding): ShapeControls {
  const { root, node, group, tag, onSelect, onEdit } = binding;
  const spin = binding.spin !== false;
  const knotsOn = binding.knots !== false;
  let attrs = { ...binding.attrs };
  let body: ((event: PointerEvent) => void) | null = null;
  let live: { end: 'start' | 'end'; on: boolean } | null = null;

  const paint = () => {
    group.querySelectorAll('[data-shape-ui]').forEach(item => item.remove());
    const knots = knotsOn ? shapeKnots(tag, attrs) : [];
    const unit = unitOf(root, 1);
    let anchorAt = 0;
    knots.forEach((knot, index) => {
      const at = toRoot(node, root, knot.x, knot.y);
      if (!at) return;
      if (knot.role === 'control') {
        const anchor = knots.find(item => item.seg === knot.seg && item.role === 'anchor');
        const from = anchor ? toRoot(node, root, anchor.x, anchor.y) : null;
        if (from) {
          const line = document.createElementNS(NS, 'line');
          line.setAttribute('data-shape-ui', '1');
          line.setAttribute('x1', String(at.x));
          line.setAttribute('y1', String(at.y));
          line.setAttribute('x2', String(from.x));
          line.setAttribute('y2', String(from.y));
          line.setAttribute('stroke', '#fde047');
          line.setAttribute('stroke-width', String(unit));
          line.setAttribute('pointer-events', 'none');
          group.appendChild(line);
        }
      }
      const end = extremity(tag, knots, index);
      const pinned = end ? binding.pinned?.(end) === true : false;
      const linked = end ? (live?.end === end ? live.on : binding.bound?.(end) === true) : false;
      const handle = document.createElementNS(NS, 'circle');
      handle.setAttribute('data-shape-ui', '1');
      handle.setAttribute('cx', String(at.x));
      handle.setAttribute('cy', String(at.y));
      handle.setAttribute('r', String(unitOf(root, knot.role === 'control' ? 4 : 6)));
      handle.setAttribute('fill', linked ? '#ef4444' : knot.role === 'control' ? '#fde047' : '#ffffff');
      handle.setAttribute('stroke', linked ? '#7f1d1d' : '#111827');
      handle.setAttribute('stroke-width', String(unit));
      handle.setAttribute('cursor', pinned ? 'default' : 'grab');
      if (pinned) handle.setAttribute('data-pinned', '1');
      if (linked) handle.setAttribute('class', 'fc-bound');
      if (end) handle.setAttribute('data-end', end);
      if (tag.toLowerCase() === 'path' && knot.role === 'anchor') {
        handle.setAttribute('data-path-anchor', String(anchorAt));
        anchorAt += 1;
      }
      handle.addEventListener('pointerdown', (event) => {
        if (event.button !== 0) return;
        if (pinned) {
          event.preventDefault();
          event.stopPropagation();
          onSelect?.();
          return;
        }
        beginKnot(event, index);
      });
      handle.addEventListener('click', (event) => event.stopPropagation());
      group.appendChild(handle);
    });
    const center = shapeCenter(tag, attrs);
    const at = center ? toRoot(node, root, center.x, center.y) : null;
    if (spin && center && at && tag.toLowerCase() !== 'circle') {
      let box: DOMRect | null = null;
      try { box = node.getBBox(); } catch { box = null; }
      const pad = unitOf(root, 8);
      const reach = box && box.width > 0 && box.height > 0
        ? Math.hypot(box.width / 2 + pad, box.height / 2 + pad)
        : pad * 3;
      const end = toRoot(node, root, center.x, center.y + reach);
      if (end) {
        const stem = document.createElementNS(NS, 'line');
        stem.setAttribute('data-shape-ui', '1');
        stem.setAttribute('x1', String(at.x));
        stem.setAttribute('y1', String(at.y));
        stem.setAttribute('x2', String(end.x));
        stem.setAttribute('y2', String(end.y));
        stem.setAttribute('class', 'fc-stem');
        stem.setAttribute('stroke-width', '1.5');
        stem.setAttribute('vector-effect', 'non-scaling-stroke');
        stem.setAttribute('pointer-events', 'none');
        group.appendChild(stem);
        const knob = document.createElementNS(NS, 'circle');
        knob.setAttribute('data-shape-ui', '1');
        knob.setAttribute('data-shape-rotate', '1');
        knob.setAttribute('cx', String(end.x));
        knob.setAttribute('cy', String(end.y));
        knob.setAttribute('r', String(unitOf(root, 4)));
        knob.setAttribute('class', 'fc-knob');
        knob.setAttribute('stroke-width', '1.25');
        knob.setAttribute('vector-effect', 'non-scaling-stroke');
        knob.addEventListener('pointerdown', beginRotate);
        knob.addEventListener('click', (event) => event.stopPropagation());
        group.appendChild(knob);
      }
    }
  };

  const preview = (next: ShapeAttrs) => {
    attrs = next;
    applyAttrs(node, next);
    paint();
    onEdit(next, false);
  };

  const gesture = (
    event: PointerEvent,
    update: (pointer: { clientX: number; clientY: number; altKey?: boolean; shiftKey?: boolean }) => ShapeAttrs | null,
    magnet: { x: number; y: number }[] | null,
    settle?: (latest: ShapeAttrs, moved: boolean) => 'commit' | 'keep' | 'back'
  ) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    onSelect?.();
    const origin = { ...attrs };
    let moved = false;
    let latest = origin;
    const move = (pointer: PointerEvent) => {
      if (!moved && Math.hypot(pointer.clientX - event.clientX, pointer.clientY - event.clientY) < 3) return;
      moved = true;
      const shifted = magnet && binding.snap && !pointer.shiftKey ? binding.snap(pointer, event, magnet) : pointer;
      // clientX n’est pas copiable par Object.assign : c’est un accesseur du PointerEvent.
      const next = update({ clientX: shifted.clientX, clientY: shifted.clientY, altKey: pointer.altKey, shiftKey: pointer.shiftKey });
      if (next) {
        latest = next;
        preview(next);
      }
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      group.removeAttribute('data-dragging');
      live = null;
      binding.snapEnd?.();
      if (settle) {
        const choice = settle(latest, moved);
        if (choice === 'back') preview(origin);
        else if (choice === 'commit' && moved) onEdit(latest, true);
        return;
      }
      if (moved) onEdit(latest, true);
    };
    group.setAttribute('data-dragging', '1');
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  function frozenParent() {
    const plane = parentPlane(node);
    return plane ? plane.matrix.inverse() : null;
  }

  /** Le centre se translate dans le repère du parent : la rotation de l’élément ne doit pas dévier le geste. */
  function translateBy(event: PointerEvent) {
    const frozen = frozenParent();
    if (!frozen) return;
    const start = localPoint(node, frozen, event);
    if (!start) return;
    const origin = { ...attrs };
    gesture(event, (pointer) => {
      const now = localPoint(node, frozen, pointer);
      if (!now) return null;
      return translateShape(tag, origin, now.x - start.x, now.y - start.y);
    }, binding.points?.() ?? []);
  }

  function beginKnot(event: PointerEvent, index: number) {
    const name = tag.toLowerCase();
    if ((name === 'circle' || name === 'ellipse') && index === 0) {
      translateBy(event);
      return;
    }
    const knots = shapeKnots(tag, attrs);
    const knot = knots[index];
    const end = extremity(tag, knots, index);
    const at = knot ? toRoot(node, root, knot.x, knot.y) : null;
    const ctm = root.getScreenCTM();
    const screen = at && ctm ? new DOMPoint(at.x, at.y).matrixTransform(ctm) : null;
    let aim: { link?: string; at?: string; owner?: string } | null = null;
    gesture(event, (pointer) => {
      if (end) {
        const flags = pointer as { altKey?: boolean; clientX: number; clientY: number };
        aim = flags.altKey ? null : binding.aim?.(flags as PointerEvent) ?? null;
        live = { end, on: Boolean(aim) || binding.bound?.(end) === true };
      }
      const matrix = node.getScreenCTM()?.inverse();
      if (!matrix) return null;
      const local = localPoint(node, matrix, pointer);
      if (!local) return null;
      if (pointer.shiftKey && end) {
        const now = shapeKnots(tag, attrs);
        const anchors = now.map((item, at) => ({ item, at })).filter(entry => entry.item.role === 'anchor');
        const neighbor = end === 'start' ? anchors[1]?.item : anchors[anchors.length - 2]?.item;
        if (neighbor) {
          const snapped = snapOctant(neighbor, local);
          return moveShapeKnot(tag, attrs, index, snapped.x, snapped.y);
        }
      }
      return moveShapeKnot(tag, attrs, index, local.x, local.y);
    }, screen ? [{ x: screen.x, y: screen.y }] : [], end ? (_latest, moved) => {
      if (!moved) return 'back';
      return binding.finish?.(end, _latest, aim) ?? 'commit';
    } : undefined);
  }

  function beginRotate(event: PointerEvent) {
    if (event.button !== 0 || tag.toLowerCase() === 'circle') return;
    const center = shapeCenter(tag, attrs);
    if (!center) return;
    const origin = pointerAngle(node, center.x, center.y, event);
    if (origin == null) return;
    const base = { ...attrs };
    const angle = shapeAngle(base);
    const release = holdRotateCursor();
    const end = () => {
      release();
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', end);
    };
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
    gesture(event, (pointer) => {
      const now = pointerAngle(node, center.x, center.y, pointer);
      if (now == null) return null;
      return rotateShape(tag, base, angle + now - origin);
    }, null);
  }

  function grab(event: PointerEvent) {
    if (event.button !== 0) return;
    const target = event.target;
    if (target instanceof Element && target.closest('[data-shape-ui]')) return;
    translateBy(event);
  }

  function refresh(next: ShapeAttrs) {
    attrs = { ...next };
    paint();
  }

  body = grab;
  node.addEventListener('pointerdown', body);
  paint();

  return {
    grab,
    refresh,
    dispose() {
      if (body) node.removeEventListener('pointerdown', body);
      group.querySelectorAll('[data-shape-ui]').forEach(item => item.remove());
    }
  };
}
