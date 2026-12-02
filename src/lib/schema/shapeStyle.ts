/** Style d’un tracé ou d’une zone : fond, bord, trait. */

import { parse } from 'yaml';
import { callOf, genreOf } from './items';
import { paramsOf } from './params';
import { readArg, readShape } from './edit';
import { isSvgTag } from './svgShape';
import type { CallArgs } from './types';

export type LineDash = 'plein' | 'pointille' | 'tirets' | 'tiret-point';

export type ShapeStyle = {
  /** `null` : sans fond. */
  fill: string | null;
  fillOpacity: number;
  /** `null` : sans bord. */
  stroke: string | null;
  strokeWidth: number;
  dash: LineDash;
};

export type StyleKind = 'svg' | 'zone';

/** `null` retire la clé. La valeur est déjà un jeton YAML. */
export type StyleWrite = { key: string; value: string | null };

const RATIOS: Record<Exclude<LineDash, 'plein'>, number[]> = {
  pointille: [1, 1.5],
  tirets: [4, 2],
  'tiret-point': [4, 1.5, 1, 1.5]
};

function round(value: number): string {
  const n = Math.round(value * 1000) / 1000;
  return String(Object.is(n, -0) ? 0 : n);
}

function widthOf(value: number): number {
  return value > 0 ? value : 1;
}

/** Tableau de tirets proportionnel à la largeur du bord. `plein` ne produit rien. */
export function dashArray(dash: LineDash, strokeWidth: number): string {
  if (dash === 'plein') return '';
  const width = widthOf(strokeWidth);
  return RATIOS[dash].map(ratio => round(ratio * width)).join(' ');
}

/** Nom du trait d’après le tableau. Un tableau inconnu reste un tiret. */
export function dashOf(array: string, strokeWidth: number): LineDash {
  const parts = array.trim().split(/[\s,]+/).map(Number).filter(value => Number.isFinite(value) && value > 0);
  if (!parts.length) return 'plein';
  const width = widthOf(strokeWidth);
  const ratios = parts.map(value => value / width);
  for (const name of Object.keys(RATIOS) as Exclude<LineDash, 'plein'>[]) {
    const spec = RATIOS[name];
    if (spec.length === ratios.length && spec.every((ratio, index) => Math.abs(ratio - ratios[index]) < 0.15)) return name;
  }
  return 'tirets';
}

/** Trait CSS du petit rectangle. Tiret-point se dessine en tirets. */
export function sameStyle(a: ShapeStyle, b: ShapeStyle): boolean {
  return a.fill === b.fill
    && a.fillOpacity === b.fillOpacity
    && a.stroke === b.stroke
    && a.strokeWidth === b.strokeWidth
    && a.dash === b.dash;
}

export function dashCss(dash: LineDash): 'solid' | 'dotted' | 'dashed' {
  if (dash === 'pointille') return 'dotted';
  if (dash === 'plein') return 'solid';
  return 'dashed';
}

export function styleKind(ref: string): StyleKind | null {
  const type = ref.split('/').filter(Boolean).pop() || '';
  if (isSvgTag(type)) return 'svg';
  if (genreOf(type) === 'zone') return 'zone';
  return null;
}

function strokeOf(value: string | undefined, fallback: string): string | null {
  if (value?.trim() === 'none') return null;
  return hex(value, fallback);
}

function hex(value: string | undefined, fallback: string): string {
  const color = value?.trim() || '';
  return /^#[0-9a-fA-F]{6}$/.test(color) ? color.toLowerCase() : fallback;
}

function amount(value: string | undefined, fallback: number): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function textArg(args: CallArgs, key: string): string | undefined {
  const value = (args as Record<string, unknown>)[key];
  if (typeof value === 'string' && value) return value;
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return undefined;
}

function walk(root: unknown, ref: string): unknown {
  let node = root;
  for (const part of ref.split('/')) {
    if (Array.isArray(node)) {
      const index = Number(part);
      if (!Number.isInteger(index)) return undefined;
      node = node[index];
      continue;
    }
    if (!node || typeof node !== 'object') return undefined;
    node = (node as Record<string, unknown>)[part];
  }
  return node;
}

function callAt(source: string, ref: string): { type: string; args: CallArgs } | null {
  let root: unknown;
  try { root = parse(source); } catch { return null; }
  const parent = walk(root, ref.split('/').slice(0, -1).join('/'));
  return callOf(parent);
}

function slotsOf(markup: string): Map<string, string> {
  return new Map(paramsOf(markup).map(slot => [slot.name, slot.fallback]));
}

function svgStyle(source: string, ref: string): ShapeStyle | null {
  const found = readShape(source, ref);
  if (!found) return null;
  const raw = found.attrs.fill?.trim() || '';
  const fill = !raw || raw === 'none' ? null : hex(raw, '#ffffff');
  const strokeWidth = amount(found.attrs['stroke-width'], 0.16);
  return {
    fill,
    fillOpacity: amount(found.attrs['fill-opacity'], 1),
    stroke: strokeOf(found.attrs.stroke, '#111827'),
    strokeWidth,
    dash: dashOf(found.attrs['stroke-dasharray'] || '', strokeWidth)
  };
}

function zoneStyle(source: string, ref: string, markup: string): ShapeStyle | null {
  const call = callAt(source, ref);
  if (!call || genreOf(call.type) !== 'zone') return null;
  const slots = slotsOf(markup);
  const strokeWidth = amount(textArg(call.args, 'line-width') ?? slots.get('line-width'), 0.16);
  const fillRaw = textArg(call.args, 'fill') ?? slots.get('fill') ?? '#ffffff';
  return {
    fill: fillRaw === 'none' ? null : hex(fillRaw, '#ffffff'),
    fillOpacity: amount(textArg(call.args, 'alpha') ?? slots.get('alpha'), 0.28),
    stroke: strokeOf(textArg(call.args, 'line') ?? slots.get('line'), '#ffffff'),
    strokeWidth,
    dash: dashOf(textArg(call.args, 'line-dash') ?? slots.get('line-dash') ?? '', strokeWidth)
  };
}

/** Style écrit, complété par le défaut du gabarit pour une zone. */
export function readStyle(source: string, ref: string, markup = ''): ShapeStyle | null {
  const kind = styleKind(ref);
  if (kind === 'svg') return svgStyle(source, ref);
  if (kind === 'zone') return zoneStyle(source, ref, markup);
  return null;
}

function tokenColor(value: string): string {
  return JSON.stringify(value.toLowerCase());
}

function tokenNum(value: number): string {
  return round(value);
}

/** Clés à écrire. `plein` retire le tableau de tirets. */
export function styleWrites(kind: StyleKind, style: ShapeStyle): StyleWrite[] {
  const keys = kind === 'svg'
    ? { fill: 'fill', opacity: 'fill-opacity', stroke: 'stroke', width: 'stroke-width', dash: 'stroke-dasharray' }
    : { fill: 'fill', opacity: 'alpha', stroke: 'line', width: 'line-width', dash: 'line-dash' };
  const pattern = style.dash === 'plein' ? '' : dashArray(style.dash, style.strokeWidth);
  return [
    { key: keys.fill, value: style.fill ? tokenColor(style.fill) : 'none' },
    { key: keys.opacity, value: tokenNum(style.fillOpacity) },
    { key: keys.stroke, value: style.stroke ? tokenColor(style.stroke) : 'none' },
    { key: keys.width, value: tokenNum(style.strokeWidth) },
    { key: keys.dash, value: pattern ? JSON.stringify(pattern) : null }
  ];
}

export type ArrowHead = 'none' | 'start' | 'end' | 'both';
export type ArrowCurve = 'line' | 'smooth' | 'free';
export type ArrowMotif = 'none' | 'sine' | 'zigzag';

/** Style d’une flèche : trait, pointes, segmentation, forme. */
export type ArrowStyle = {
  ink: string;
  width: number;
  dash: LineDash;
  head: ArrowHead;
  curve: ArrowCurve;
  motif: ArrowMotif;
  wave: number;
  amp: number;
};

function oneOf<T extends string>(value: string | null, values: readonly T[], fallback: T): T {
  return values.includes(value as T) ? value as T : fallback;
}

function namedDash(value: string | null, width: number): LineDash {
  if (value === 'plein' || value === 'pointille' || value === 'tirets' || value === 'tiret-point') return value;
  if (!value || value === 'none') return 'plein';
  return dashOf(value, width);
}

/** Style écrit sur la flèche, complété par le motif déjà résolu. */
export function readArrowStyle(source: string, ref: string, hint?: Partial<ArrowStyle>): ArrowStyle {
  const width = amount(readArg(source, ref, 'width') ?? undefined, hint?.width ?? 0.1);
  return {
    ink: hex(readArg(source, ref, 'ink') || hint?.ink || '#111827', '#111827'),
    width,
    dash: namedDash(readArg(source, ref, 'dash'), width),
    head: oneOf(readArg(source, ref, 'head'), ['none', 'start', 'end', 'both'] as const, hint?.head ?? 'end'),
    curve: oneOf(readArg(source, ref, 'curve'), ['line', 'smooth', 'free'] as const, hint?.curve ?? 'smooth'),
    motif: oneOf(readArg(source, ref, 'motif'), ['none', 'sine', 'zigzag'] as const, hint?.motif ?? 'none'),
    wave: amount(readArg(source, ref, 'wave') ?? undefined, hint?.wave ?? 0.7),
    amp: amount(readArg(source, ref, 'amp') ?? undefined, hint?.amp ?? 0.2)
  };
}

/** Clés à écrire sur la flèche. `plein` et un motif absent retirent leur clé. */
export function arrowWrites(style: ArrowStyle): StyleWrite[] {
  return [
    { key: 'ink', value: tokenColor(style.ink) },
    { key: 'width', value: tokenNum(style.width) },
    { key: 'dash', value: style.dash === 'plein' ? null : style.dash },
    { key: 'head', value: style.head },
    { key: 'curve', value: style.curve },
    { key: 'motif', value: style.motif },
    { key: 'wave', value: style.motif === 'none' ? null : tokenNum(style.wave) },
    { key: 'amp', value: style.motif === 'none' ? null : tokenNum(style.amp) }
  ];
}
