import type { SizeSpec } from './types';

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

/** Rectangle en pixels dans lequel le terrain tient, centré, sans changer de ratio. */
export interface DisplaySize {
  width: number;
  height: number;
}

/** Display quand rien n'est écrit : ni réglages, ni terrain, ni schéma. */
export const DEFAULT_DISPLAY: DisplaySize = { width: 1000, height: 700 };

/** Display résolu, et les pixels par mètre qui en découlent pour un terrain. */
export interface SceneDisplay extends DisplaySize {
  ppm: number;
}

function positive(value: number | undefined): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : undefined;
}

/**
 * Display effectif.
 * Le schéma l'emporte sur le terrain, qui l'emporte sur les réglages.
 * Un côté absent laisse celui du niveau d'en dessous.
 */
export function resolveDisplay(
  base: DisplaySize | undefined,
  pitch: { width?: number; height?: number } | undefined,
  page: { width?: number; height?: number } | undefined
): DisplaySize {
  const start = positive(base?.width) && positive(base?.height) ? base! : DEFAULT_DISPLAY;
  return {
    width: positive(page?.width) ?? positive(pitch?.width) ?? start.width,
    height: positive(page?.height) ?? positive(pitch?.height) ?? start.height
  };
}

/** Le terrain de `widthM` × `lengthM` tient dans le display. Le plus petit ratio gagne, le ratio reste. */
export function displayScale(display: DisplaySize, widthM: number, lengthM: number): SceneDisplay {
  const w = widthM > 0 ? widthM : 1;
  const h = lengthM > 0 ? lengthM : 1;
  return { width: display.width, height: display.height, ppm: Math.min(display.width / w, display.height / h) };
}

/** Vrai quand l'élément écrit une taille, en mètres ou en pixels. */
export function hasDeclaredSize(size: SizeSpec | undefined): boolean {
  return Boolean(size && (size.realW || size.realH || size.displayW || size.displayH || size.previewW || size.previewH));
}

/**
 * Taille du viewBox, en mètres, et mètres par unité de dessin.
 * Une taille en pixels l'emporte : elle vaut `px / ppm`. Le côté manquant suit le ratio du viewBox.
 * Sans `ppm`, ou sans taille en pixels, la taille réelle. Sans rien, les unités du viewBox sont des mètres.
 * En vignette, `$preview` l’emporte, puis `$real`. `$display` n’entre pas.
 */
export function realExtent(
  size: SizeSpec | undefined,
  box: { w: number; h: number } | null,
  ppm?: number,
  thumb = false
): { w: number; h: number; ux: number; uy: number } {
  if (!box || !(box.w > 0) || !(box.h > 0)) return { w: 1, h: 1, ux: 1, uy: 1 };
  const aspect = box.h / box.w;
  if (thumb) {
    const previewW = positive(size?.previewW);
    const previewH = positive(size?.previewH);
    const realW = previewW ?? size?.realW;
    const realH = previewH ?? size?.realH;
    const w = realW ?? (realH !== undefined ? realH / aspect : box.w);
    const h = realH ?? (realW !== undefined ? realW * aspect : box.h);
    return { w, h, ux: w / box.w, uy: h / box.h };
  }
  const pixels = ppm && ppm > 0 ? ppm : 0;
  const displayW = positive(size?.displayW);
  const displayH = positive(size?.displayH);
  if (pixels && (displayW || displayH)) {
    const w = displayW ? displayW / pixels : (displayH as number) / pixels / aspect;
    const h = displayH ? displayH / pixels : w * aspect;
    return { w, h, ux: w / box.w, uy: h / box.h };
  }
  const w = size?.realW ?? (size?.realH !== undefined ? size.realH / aspect : box.w);
  const h = size?.realH ?? (size?.realW !== undefined ? size.realW * aspect : box.h);
  return { w, h, ux: w / box.w, uy: h / box.h };
}
