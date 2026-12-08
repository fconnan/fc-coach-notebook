import type { SizeRules, SizeSpec } from './types';
import type { VisibilityFloor } from './viewStyles';

/** Part du grand côté : `3.5%`, `0`, ou une fraction déjà comprise entre 0 et 1. */
export function parseShare(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) {
    if (value < 0) return undefined;
    if (value === 0) return 0;
    return value > 1 ? value / 100 : value;
  }
  if (typeof value !== 'string') return undefined;
  const text = value.trim();
  if (!text) return undefined;
  if (text.endsWith('%')) return parseShare(Number(text.slice(0, -1)));
  return parseShare(Number(text));
}

/**
 * Minimum lisible déjà multiplié par le facteur du schéma.
 * `scale: 0`, un minimum 0, ou l’absence de règle renvoient undefined : la taille réelle.
 */
export function resolveMin(
  sizes: SizeRules | undefined,
  id: string,
  assetMin: number | undefined,
  callMin: unknown
): number | undefined {
  const scale = sizes?.scale ?? 1;
  if (!(scale > 0)) return undefined;
  let min = assetMin;
  const leaf = id.includes('.') ? id.slice(id.indexOf('.') + 1) : id;
  if (sizes && sizes[id] !== undefined) min = parseShare(sizes[id]);
  else if (sizes && leaf !== id && sizes[leaf] !== undefined) min = parseShare(sizes[leaf]);
  if (callMin !== undefined) min = parseShare(callMin);
  if (!(min !== undefined && min > 0)) return undefined;
  return min * scale;
}

/** Échelle d'un rendu : pixels par mètre, et minimums de sa surface. */
export interface View {
  ppm: number;
  /** Quand `ppm` vaut 0, le rendu le pose à `pixels / grand côté`. */
  pixels?: number;
  rules: VisibilityFloor;
}

/** Le grand côté tient dans `pixels` quand l'échelle n'est pas déjà connue. */
export function fitView(view: View | undefined, span: number): View | undefined {
  if (!view) return undefined;
  if (view.ppm > 0 || !(view.pixels && view.pixels > 0) || !(span > 0)) return view;
  return { ...view, ppm: view.pixels / span };
}

/**
 * Agrandissement uniforme. Sans vue, seule la part du grand côté compte.
 * Avec une vue, le jeton et le plus petit texte du dessin ont aussi un plancher en pixels.
 */
export function glyphFactor(real: number, min: number | undefined, span: number, view?: View, fontReal = 0): number {
  let factor = 1;
  if (min !== undefined && min > 0 && real > 0 && span > 0) factor = Math.max(factor, (min * span) / real);
  const ppm = view?.ppm ?? 0;
  const token = view?.rules.token;
  const text = view?.rules.text;
  if (ppm > 0 && real > 0 && token && token > 0) factor = Math.max(factor, token / (ppm * real));
  if (ppm > 0 && fontReal > 0 && text && text > 0) factor = Math.max(factor, text / (ppm * fontReal));
  return factor;
}

/** Largeur de trait en unités locales, au moins `line` pixels à l'écran. */
export function strokeFloor(width: number, metersPerUnit: number, view?: View): number {
  const line = view?.rules.line;
  const ppm = view?.ppm ?? 0;
  if (!(width > 0) || !(line && line > 0) || !(ppm > 0) || !(metersPerUnit > 0)) return width;
  return Math.max(width, line / (ppm * metersPerUnit));
}

function round3(value: number): number {
  return Math.round(value * 1000) / 1000;
}

/** Relève les `stroke-width` d'un fragment. `metersPerUnit` est l'échelle locale, en mètres. */
export function raiseStrokes(markup: string, metersPerUnit: number, view?: View): string {
  if (!view?.rules.line || !(view.ppm > 0) || !(metersPerUnit > 0)) return markup;
  return markup.replace(/<([A-Za-z][\w:.-]*)(\s[^<>]*?)>/g, (full, tag: string, attrs: string) => {
    const found = attrs.match(/stroke-width="([0-9.]+)"/i);
    if (!found) return full;
    const width = Number(found[1]);
    if (!(width > 0)) return full;
    const next = strokeFloor(width, metersPerUnit, view);
    if (next === width) return full;
    const factor = next / width;
    let updated = attrs.replace(/stroke-width="[0-9.]+"/i, `stroke-width="${round3(next)}"`);
    updated = updated.replace(/stroke-dasharray="([^"]+)"/i, (_all, dash: string) => {
      const parts = dash.trim().split(/[\s,]+/).map(part => {
        const n = Number(part);
        return Number.isFinite(n) ? String(round3(n * factor)) : part;
      });
      return `stroke-dasharray="${parts.join(' ')}"`;
    });
    return `<${tag}${updated}>`;
  });
}

/** Relève les `font-size` libres, déjà exprimés dans la même unité que le fragment. */
export function raiseText(markup: string, metersPerUnit: number, view?: View): string {
  const text = view?.rules.text;
  const ppm = view?.ppm ?? 0;
  if (!(text && text > 0) || !(ppm > 0) || !(metersPerUnit > 0)) return markup;
  return markup.replace(/font-size="([0-9.]+)"/gi, (all, raw: string) => {
    const size = Number(raw);
    if (!(size > 0)) return all;
    const next = Math.max(size, text / (ppm * metersPerUnit));
    return next === size ? all : `font-size="${round3(next)}"`;
  });
}

/** Plus petit `font-size` du dessin, en unités du fichier. */
export function smallestFont(markup: string): number {
  let min = 0;
  for (const match of markup.matchAll(/font-size="([0-9.]+)"/gi)) {
    const size = Number(match[1]);
    if (size > 0 && (min === 0 || size < min)) min = size;
  }
  return min;
}

/** Taille réelle du viewBox, en mètres, et mètres par unité de dessin. */
export function realExtent(
  size: SizeSpec | undefined,
  box: { w: number; h: number } | null
): { w: number; h: number; ux: number; uy: number } {
  if (!box || !(box.w > 0) || !(box.h > 0)) return { w: 1, h: 1, ux: 1, uy: 1 };
  const aspect = box.h / box.w;
  const w = size?.realW ?? (size?.realH !== undefined ? size.realH / aspect : box.w);
  const h = size?.realH ?? (size?.realW !== undefined ? size.realW * aspect : box.h);
  return { w, h, ux: w / box.w, uy: h / box.h };
}
