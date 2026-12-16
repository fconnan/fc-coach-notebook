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

/** Largeur, longueur et marge déduites d’un viewBox de terrain. */
export function pitchBox(viewBox: string): { width: number; length: number; margin: number } | null {
  const [x, y, w, h] = viewBox.trim().split(/[\s,]+/).map(Number);
  if (![x, y, w, h].every(Number.isFinite)) return null;
  const margin = Math.max(x < 0 ? -x : 0, y < 0 ? -y : 0);
  return { width: w - margin * 2, length: h - margin * 2, margin };
}
