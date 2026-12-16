/** Rayon affiché sur le terrain, en mètres. Le fichier d’origine a un rayon de 100. */
export const ballRadius = 0.62;

/** Rayon du rond joueur, en mètres. */
export const playerTokenRadius = 1.15;

/**
 * Demi-emprise d’un numéro « 88 » dans le jeton, en mètres.
 * Mesurée sur le dessin : le texte fait 1,22 de large et reste au centre.
 */
export const playerNumberReach = 0.68;

/** Le ballon recouvre le jeton. Son bord s’arrête avant le numéro. */
export function ballOnPlayer(playerR: number, ballR: number): number {
  return playerNumberReach * (playerR / playerTokenRadius) + ballR;
}

/** Distance entre le centre du joueur et le centre du ballon, aux tailles d’origine. */
export const ballCarryGap = ballOnPlayer(playerTokenRadius, ballRadius);

export function ballBeside(x: number, y: number, towardX: number, towardY: number, gap = ballCarryGap): { x: number; y: number } {
  const dx = towardX - x;
  const dy = towardY - y;
  const len = Math.hypot(dx, dy);
  if (len < 1e-4) return { x, y };
  const step = Math.min(gap, len * 0.45);
  return { x: x + (dx / len) * step, y: y + (dy / len) * step };
}

let ballSerial = 0;

export function ballTransform(x: number, y: number, radius = ballRadius, radiusY = radius): string {
  return `translate(${x} ${y}) scale(${radius / 100} ${-(radiusY ?? radius) / 100})`;
}

function stamp(markup: string): string {
  const id = `ball${ballSerial++}`;
  return markup
    .replaceAll('id="ball-', `id="${id}-`)
    .replaceAll('url(#ball-', `url(#${id}-`)
    .replaceAll('href="#ball-', `href="#${id}-`);
}

export function ballMarkup(x: number, y: number, picks: boolean, markup = '', radius = ballRadius, radiusY = radius, fit?: 'ratio' | 'free'): string {
  const attr = picks ? ` data-ball="1" data-x="${x}" data-y="${y}" data-radius="${radius}" data-radius-y="${radiusY}"${fit ? ` data-fit="${fit}"` : ''}` : '';
  const face = markup ? stamp(markup) : '';
  return `<g${attr} transform="${ballTransform(x, y, radius, radiusY)}">${face}</g>`;
}
