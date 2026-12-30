/** Seuil d’aimantation, en pixels d’écran. Le même à tous les zooms. */
export const SNAP_PX = 8;

/** Pose `to` sur le rayon à 45° le plus proche depuis `from`, en gardant la distance. */
export function snapOctant(from: { x: number; y: number }, to: { x: number; y: number }): { x: number; y: number } {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const len = Math.hypot(dx, dy);
  if (!(len > 0)) return { x: to.x, y: to.y };
  const step = Math.PI / 4;
  const angle = Math.round(Math.atan2(dy, dx) / step) * step;
  return { x: from.x + Math.cos(angle) * len, y: from.y + Math.sin(angle) * len };
}

export type SnapPoint = { x: number; y: number; link?: string; at?: string; owner?: string };

export type SnapGuide = {
  axis: 'x' | 'y';
  /** Position du repère sur l’axe aimanté. */
  at: number;
  /** Étendue sur l’autre axe, du point déplacé jusqu’au point cible. */
  from: number;
  to: number;
};

/** Poignées d’un cadre : quatre coins, milieux des côtés, centre. */
export function boxPoints(x: number, y: number, w: number, h: number): SnapPoint[] {
  const cx = x + w / 2;
  const cy = y + h / 2;
  const right = x + w;
  const bottom = y + h;
  return [
    { x, y }, { x: cx, y }, { x: right, y },
    { x, y: cy }, { x: cx, y: cy }, { x: right, y: cy },
    { x, y: bottom }, { x: cx, y: bottom }, { x: right, y: bottom }
  ];
}

type Hit = { abs: number; perp: number; delta: number; at: number; moving: number; target: number };

function nearest(moving: SnapPoint[], targets: SnapPoint[], tolerance: number, axis: 'x' | 'y'): Hit | null {
  const read = (point: SnapPoint) => axis === 'x' ? point.x : point.y;
  const other = (point: SnapPoint) => axis === 'x' ? point.y : point.x;
  let best: Hit | null = null;
  for (const source of moving) {
    for (const target of targets) {
      const delta = read(target) - read(source);
      const abs = Math.abs(delta);
      if (abs > tolerance) continue;
      const perp = Math.abs(other(target) - other(source));
      if (best && (abs > best.abs + 1e-6 || (abs >= best.abs - 1e-6 && perp >= best.perp))) continue;
      best = { abs, perp, delta, at: read(target), moving: other(source), target: other(target) };
    }
  }
  return best;
}

/**
 * Plus petit écart par axe, entre les points déplacés (déjà à leur position courante)
 * et les points cibles. `dx` et `dy` se ajoutent au pointeur.
 */
export function snapShift(
  moving: SnapPoint[],
  targets: SnapPoint[],
  tolerance: number,
  axes: { x: boolean; y: boolean } = { x: true, y: true }
): { dx: number; dy: number; guides: SnapGuide[] } {
  const xHit = axes.x ? nearest(moving, targets, tolerance, 'x') : null;
  const yHit = axes.y ? nearest(moving, targets, tolerance, 'y') : null;
  const dx = xHit?.delta ?? 0;
  const dy = yHit?.delta ?? 0;
  const guides: SnapGuide[] = [];
  if (xHit) guides.push({ axis: 'x', at: xHit.at, from: xHit.moving + dy, to: xHit.target });
  if (yHit) guides.push({ axis: 'y', at: yHit.at, from: yHit.moving + dx, to: yHit.target });
  return { dx, dy, guides };
}
