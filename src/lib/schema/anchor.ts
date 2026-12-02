/** Point d’aimant d’un objet, dans le repère du monde (y vers le haut). */

export interface Anchor {
  id: string;
  /** Coin sud-ouest. */
  x: number;
  y: number;
  w: number;
  h: number;
  /** Sommets d’un chemin, dans l’ordre. `k0` est le premier. */
  knots?: { x: number; y: number }[];
}

const SPOTS: Record<string, [number, number]> = {
  nw: [0, 1], n: [0.5, 1], ne: [1, 1],
  w: [0, 0.5], c: [0.5, 0.5], e: [1, 0.5],
  sw: [0, 0], s: [0.5, 0], se: [1, 0]
};

/** Position d’une liaison. Un joueur est un point : les neuf aimants s’y confondent. */
export function anchorOf(anchors: Map<string, Anchor>, link: string, at?: string): { x: number; y: number } | null {
  const anchor = anchors.get(link);
  if (!anchor) return null;
  const name = at || 'c';
  if (name.startsWith('k')) {
    const knot = anchor.knots?.[Number(name.slice(1))];
    if (knot) return { x: knot.x, y: knot.y };
  }
  if ((name === 'start' || name === 'end') && anchor.knots?.length) {
    const knot = name === 'start' ? anchor.knots[0] : anchor.knots[anchor.knots.length - 1];
    return { x: knot.x, y: knot.y };
  }
  const spot = SPOTS[name] || SPOTS.c;
  return { x: anchor.x + anchor.w * spot[0], y: anchor.y + anchor.h * spot[1] };
}
