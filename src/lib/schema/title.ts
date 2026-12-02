/** Texte posé sur un objet. Une chaîne est le texte seul. Un objet ajoute un décalage à l’écran. */

export type TitleSeat = 'center' | 'above' | 'top';

export interface TitleValue {
  text: string;
  dx: number;
  dy: number;
}

export interface PlacedTitle {
  /** Référence YAML. `page` pour le document. Un nœud s’écrit `ref@start`, `ref@end` ou `ref@via:0`. */
  ref: string;
  text: string;
  dx: number;
  dy: number;
  /** Centre, au-dessus (joueur), ou en haut à l’intérieur (zone). */
  seat: TitleSeat;
  /** Ancre monde, en mètres. */
  x: number;
  y: number;
  w: number;
  h: number;
  radius: number;
}

function num(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

/** `null` si le texte est vide. */
export function readTitle(value: unknown): TitleValue | null {
  if (typeof value === 'string' || typeof value === 'number') {
    const text = String(value);
    return text ? { text, dx: 0, dy: 0 } : null;
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const body = value as { text?: unknown; dx?: unknown; dy?: unknown };
  const text = body.text === undefined || body.text === null ? '' : String(body.text);
  if (!text) return null;
  return { text, dx: num(body.dx), dy: num(body.dy) };
}

/** Place de départ. Le joueur est au-dessus, la zone en haut à l’intérieur, le reste au centre. */
export function titleSeat(kind: string): TitleSeat {
  if (kind === 'player') return 'above';
  if (kind === 'zone') return 'top';
  return 'center';
}

/**
 * Décalage en pixels d’écran depuis l’ancre déjà projetée.
 * `y` positif descend. Le décalage ne dépend ni de l’angle de l’objet ni de la vue.
 */
export function titleOffset(
  seat: TitleSeat,
  dx: number,
  dy: number,
  ppm: number,
  box: { w: number; h: number; radius: number }
): { x: number; y: number } {
  let lift = 0;
  if (seat === 'above') lift = box.radius + 0.35;
  else if (seat === 'top') {
    const inset = Math.min(Math.max(box.h * 0.04, 0.2), box.h / 2);
    lift = Math.max(0, box.h / 2 - inset);
  }
  return { x: dx * ppm, y: -(dy + lift) * ppm };
}
