import { itemRef, stampRef } from './blocks';
import { callOf } from './items';
import { parseNumbers } from './parameters';
import type { ItemSpec, LibraryEntry, SchemaDoc } from './types';

const REPEAT = '$repeat';
const MAX_SIDE = 24;

export interface RepeatSpec {
  columns: number | string;
  rows: number | string;
  select?: string;
  items: ItemSpec[];
}

export interface RepeatGrid {
  columns: number;
  rows: number;
  select: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

/** Corps d’un item `$repeat`, déjà lu. */
export function repeatOf(item: unknown): RepeatSpec | null {
  if (!isRecord(item) || Object.keys(item).length !== 1 || !(REPEAT in item)) return null;
  const body = item[REPEAT];
  if (!isRecord(body) || !Array.isArray(body.items)) return null;
  const columns = body.columns;
  const rows = body.rows;
  if ((typeof columns !== 'number' && typeof columns !== 'string') || (typeof rows !== 'number' && typeof rows !== 'string')) return null;
  const select = typeof body.select === 'string' ? body.select : undefined;
  return { columns, rows, select, items: body.items as ItemSpec[] };
}

function spanOf(value: number | string, params: Record<string, string>): number {
  if (typeof value === 'number') return value;
  if (/^\d+$/.test(value)) return Number(value);
  const named = Number(params[value]);
  return named;
}

function side(value: number | string, params: Record<string, string>): number {
  const n = spanOf(value, params);
  if (!Number.isInteger(n) || n < 1) return 0;
  return Math.min(n, MAX_SIDE);
}

function paintCopy(items: ItemSpec[], cell: Record<string, string | number | boolean>, stamp: string): ItemSpec[] {
  return items.map((item, index) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return item;
    const keys = Object.keys(item);
    if (keys.length !== 1) return item;
    const key = keys[0];
    const value = (item as Record<string, unknown>)[key];
    if (Array.isArray(value)) {
      return stampRef({ [key]: paintCopy(value as ItemSpec[], cell, `${stamp}/${index}`) }, `${stamp}/${index}/${key}`);
    }
    const call = callOf(item);
    if (!call) return item;
    return stampRef({ [call.type]: { ...call.args, ...cell } }, `${stamp}/${index}/${call.type}`);
  });
}

/**
 * Remplace chaque `$repeat` par ses copies.
 * La case 1 est en bas à gauche, puis vers la droite, jusqu’en haut à droite.
 * `x` et `y` visent le centre, en fractions du rectangle parent.
 */
export function expandRepeats(items: ItemSpec[] | undefined, params: Record<string, string>): ItemSpec[] {
  const out: ItemSpec[] = [];
  for (const item of items || []) {
    const repeat = repeatOf(item);
    if (repeat) {
      const columns = side(repeat.columns, params);
      const rows = side(repeat.rows, params);
      if (!columns || !rows) continue;
      const chosen = new Set(repeat.select ? parseNumbers(params[repeat.select] || '') : []);
      const home = itemRef(item) || REPEAT;
      for (let row = 0; row < rows; row += 1) {
        for (let col = 0; col < columns; col += 1) {
          const number = row * columns + col + 1;
          const cell = {
            x: (col + 0.5) / columns,
            y: (row + 0.5) / rows,
            w: 1 / columns,
            h: 1 / rows,
            unit: 'fill',
            number,
            on: chosen.has(number)
          };
          out.push(...paintCopy(repeat.items, cell, `${home}/${number}`));
        }
      }
      continue;
    }
    if (item && typeof item === 'object' && !Array.isArray(item)) {
      const keys = Object.keys(item);
      if (keys.length === 1 && Array.isArray((item as Record<string, unknown>)[keys[0]])) {
        const key = keys[0];
        out.push(stampRef({ [key]: expandRepeats((item as Record<string, unknown>)[key] as ItemSpec[], params) }, itemRef(item)));
        continue;
      }
    }
    out.push(item);
  }
  return out;
}

export function hasRepeat(items: ItemSpec[] | undefined): boolean {
  for (const item of items || []) {
    if (repeatOf(item)) return true;
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const keys = Object.keys(item);
    if (keys.length === 1 && Array.isArray((item as Record<string, unknown>)[keys[0]])) {
      if (hasRepeat((item as Record<string, unknown>)[keys[0]] as ItemSpec[])) return true;
    }
  }
  return false;
}

function declaredNumber(doc: SchemaDoc | undefined, key: string): number {
  for (const item of doc?.parameters || []) {
    if (!item || typeof item !== 'object' || !(key in item)) continue;
    const n = Number((item as Record<string, unknown>)[key]);
    if (Number.isInteger(n) && n > 0) return n;
  }
  return 0;
}

function gridOf(spec: RepeatSpec, doc: SchemaDoc | undefined): RepeatGrid | null {
  if (!spec.select) return null;
  const columns = typeof spec.columns === 'number' ? spec.columns : declaredNumber(doc, spec.columns) || Number(spec.columns);
  const rows = typeof spec.rows === 'number' ? spec.rows : declaredNumber(doc, spec.rows) || Number(spec.rows);
  if (!Number.isInteger(columns) || !Number.isInteger(rows) || columns < 1 || rows < 1) return null;
  return { columns, rows, select: spec.select };
}

function findGrid(items: ItemSpec[] | undefined, doc: SchemaDoc | undefined, key: string): RepeatGrid | null {
  for (const item of items || []) {
    const spec = repeatOf(item);
    if (spec?.select === key) return gridOf(spec, doc);
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const keys = Object.keys(item);
    if (keys.length === 1 && Array.isArray((item as Record<string, unknown>)[keys[0]])) {
      const found = findGrid((item as Record<string, unknown>)[keys[0]] as ItemSpec[], doc, key);
      if (found) return found;
    }
    const nested = spec?.items;
    if (nested) {
      const found = findGrid(nested, doc, key);
      if (found) return found;
    }
  }
  return null;
}

/** Grille du `$repeat` qui allume ce paramètre. La lignée part de l’élément. */
export function repeatGrid(
  entry: LibraryEntry | undefined,
  library: LibraryEntry[] | Map<string, LibraryEntry>,
  key: string
): RepeatGrid | null {
  if (!entry || !key) return null;
  const names = library instanceof Map ? library : new Map(library.map(item => [item.id, item]));
  const seen = new Set<string>();
  let current: LibraryEntry | undefined = entry;
  while (current && !seen.has(current.id)) {
    seen.add(current.id);
    const found = findGrid(current.doc.items, current.doc, key);
    if (found) return found;
    const base: string = typeof current.doc.base === 'string' ? current.doc.base.trim() : '';
    current = base ? names.get(base) : undefined;
  }
  return null;
}
