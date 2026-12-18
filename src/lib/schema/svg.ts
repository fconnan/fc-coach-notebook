function quoted(source: string, name: string): string {
  const found = new RegExp(`\\b${name}\\s*=\\s*"([^"]*)"`, 'i').exec(source);
  return found?.[1] || '';
}

/** Contenu d’un fichier SVG, sans la balise racine. Les métadonnées vivent dans le YAML. */
export function readSvg(source: string): { markup: string; viewBox: string } {
  const opened = /<svg\b([^>]*)>/i.exec(source);
  const markup = source
    .replace(/<\?xml[\s\S]*?\?>/g, '')
    .replace(/<svg\b[^>]*>/i, '')
    .replace(/<\/svg>\s*$/i, '')
    .trim();
  return { markup, viewBox: quoted(opened?.[1] || '', 'viewBox') };
}

export interface SvgView {
  angle: number;
  markup: string;
}

function restoreIds(markup: string, angle: number): string {
  const suffix = `-${angle}`;
  return markup.replace(/\bid\s*=\s*"([^"]*)"/gi, (full, id: string) => {
    if (!id.endsWith(suffix) || id.length === suffix.length) return full;
    return `id="${id.slice(0, -suffix.length)}"`;
  });
}

/** Vues `data-angle` de premier niveau. Les ids `partie-N` redeviennent `partie`. Sans vue, liste vide. */
export function readViews(markup: string): SvgView[] {
  const views: SvgView[] = [];
  const tags = /<g\b[^>]*\/?>|<\/g>/gi;
  let depth = 0;
  let angle = NaN;
  let innerAt = -1;
  let match: RegExpExecArray | null;
  while ((match = tags.exec(markup))) {
    const token = match[0];
    if (token === '</g>') {
      if (depth === 1 && Number.isFinite(angle)) {
        views.push({ angle, markup: restoreIds(markup.slice(innerAt, match.index), angle).trim() });
      }
      depth = Math.max(0, depth - 1);
      if (depth === 0) angle = NaN;
      continue;
    }
    const self = token.endsWith('/>');
    if (depth === 0) {
      const raw = /\bdata-angle\s*=\s*"([^"]*)"/i.exec(token)?.[1];
      const next = raw === undefined ? NaN : Number(raw);
      if (self) {
        if (Number.isFinite(next)) views.push({ angle: next, markup: '' });
        continue;
      }
      if (Number.isFinite(next)) {
        angle = next;
        innerAt = match.index + token.length;
      }
    }
    if (!self) depth += 1;
  }
  return views;
}

const LIGHT_INK = 0.72;

function paintRgb(raw: string): [number, number, number] | null {
  const value = raw.trim().toLowerCase();
  if (!value || value === 'none' || value === 'transparent' || value === 'currentcolor' || value.startsWith('url(')) return null;
  if (value === 'white') return [255, 255, 255];
  if (value === 'black') return [0, 0, 0];
  if (value === 'yellow') return [255, 255, 0];
  const hex = /^#([0-9a-f]{3,8})$/.exec(value);
  if (hex) {
    let body = hex[1];
    if (body.length === 3 || body.length === 4) body = [...body.slice(0, 3)].map(channel => channel + channel).join('');
    if (body.length < 6) return null;
    return [parseInt(body.slice(0, 2), 16), parseInt(body.slice(2, 4), 16), parseInt(body.slice(4, 6), 16)];
  }
  const rgb = /^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/.exec(value);
  if (!rgb) return null;
  return [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])];
}

function inkLuminance(r: number, g: number, b: number): number {
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
}

/** Vrai quand chaque encre explicite est claire : blanc, jaune pâle. Un trait sombre laisse le fond clair. */
export function lightDrawing(markup: string): boolean {
  const inks: number[] = [];
  const patterns = [
    /\b(fill|stroke)(?![-a-z])\s*=\s*["']([^"']+)["']/gi,
    /(?:^|[;\s])(fill|stroke)(?![-a-z])\s*:\s*([^;"']+)/gi
  ];
  for (const pattern of patterns) {
    let match: RegExpExecArray | null;
    while ((match = pattern.exec(markup))) {
      const color = paintRgb(match[2]);
      if (color) inks.push(inkLuminance(...color));
    }
  }
  return inks.length > 0 && inks.every(value => value >= LIGHT_INK);
}

/** Fond d’une vignette claire, le même que le canevas d’édition. */
export const PALE_GROUND = '#4b5563';

/** Couleur de fond d’une vignette : le terrain s’il en a un, sinon le gris foncé quand le dessin est clair. */
export function previewGround(markup: string, ground = ''): string {
  if (ground) return ground;
  return lightDrawing(markup) ? PALE_GROUND : '';
}

/** Largeur, longueur et marge déduites d’un viewBox de terrain. */
export function pitchBox(viewBox: string): { width: number; length: number; margin: number } | null {
  const [x, y, w, h] = viewBox.trim().split(/[\s,]+/).map(Number);
  if (![x, y, w, h].every(Number.isFinite)) return null;
  const margin = Math.max(x < 0 ? -x : 0, y < 0 ? -y : 0);
  return { width: w - margin * 2, length: h - margin * 2, margin };
}
