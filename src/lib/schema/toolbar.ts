import { namedEntry, publishedCall } from './family';
import { genreOf } from './items';
import { paramChoices, paramValues } from './parameters';
import { callPreview, libraryFor, type PaintMode } from './scene';
import type { View } from './size';
import type { LibraryEntry } from './types';
import { seenFloor, type ToolbarCall, type ToolbarCategory } from './viewStyles';

export interface ToolbarTile {
  element: string;
  entry: LibraryEntry | null;
  /** Arguments transmis au schéma. `name` n'y est pas : c'est le libellé. */
  args: Record<string, string | number>;
  /** Libellé affiché. */
  label: string;
  /** Surcharge écrite dans les réglages. Vide si le libellé vient de l'élément. */
  name: string;
  /** Libellé sans la surcharge. */
  fallback: string;
  preview: string;
}

function elementName(entry: LibraryEntry): string {
  return (typeof entry.doc.name === 'string' && entry.doc.name) || entry.name || entry.type;
}

function baseCalls(category: ToolbarCategory, library: LibraryEntry[]): ToolbarCall[] {
  if (category.items.length || !category.prefix) return category.items;
  const prefix = category.prefix;
  const byId = new Map(library.map(entry => [entry.id, entry]));
  return library
    .filter(entry => entry.doc.hidden !== true && (
      entry.id === prefix || entry.id.startsWith(`${prefix}.`) || genreOf(entry.id, byId) === prefix
    ))
    .sort((a, b) => publishedCall(a).localeCompare(publishedCall(b), 'fr'))
    .map(entry => ({ [publishedCall(entry)]: {} }));
}

/** Décline un appel pour chaque combinaison des paramètres de `vary` qu'il ne fixe pas. */
function varyCall(call: ToolbarCall, vary: string[], library: LibraryEntry[], byId: Map<string, LibraryEntry>): ToolbarCall[] {
  const element = Object.keys(call)[0] || '';
  const body = { ...(call[element] || {}) };
  const entry = namedEntry(byId, element);
  if (!entry) return [call];
  const choices = paramChoices(entry, library);
  const axes = vary.flatMap(key => {
    if (body[key] !== undefined) return [];
    const names = choices.find(choice => choice.key === key)?.names || [];
    return names.length ? [{ key, names }] : [];
  });
  if (!axes.length) return [call];
  let combos: Array<Record<string, string>> = [{}];
  for (const axis of axes) {
    const next: Array<Record<string, string>> = [];
    for (const combo of combos) {
      for (const name of axis.names) next.push({ ...combo, [axis.key]: name });
    }
    combos = next;
  }
  return combos.map(combo => ({ [element]: { ...body, ...combo } }));
}

/** Items affichés. Une liste vide avec `prefix` prend chaque `prefix` et `prefix.*`, triés. */
export function toolbarCalls(category: ToolbarCategory, library: LibraryEntry[]): ToolbarCall[] {
  const byId = new Map(library.map(entry => [entry.id, entry]));
  const vary = category.vary || [];
  return baseCalls(category, library).flatMap(call => vary.length ? varyCall(call, vary, library, byId) : [call]);
}

/** Vignettes d'une catégorie. Un item sans entrée reste, pour pouvoir le retirer. */
export function toolbarTiles(category: ToolbarCategory, library: LibraryEntry[], mode: PaintMode = 'dark', view?: View): ToolbarTile[] {
  const map = libraryFor('', library);
  const byId = new Map(library.map(entry => [entry.id, entry]));
  const tiles: ToolbarTile[] = [];
  for (const item of toolbarCalls(category, library)) {
    const element = Object.keys(item)[0] || '';
    const raw = item[element] || {};
    const name = typeof raw.name === 'string' ? raw.name : '';
    const args: Record<string, string | number> = {};
    const params: Record<string, string> = {};
    for (const [key, value] of Object.entries(raw)) {
      if (key === 'name') continue;
      if (typeof value !== 'string' && typeof value !== 'number') continue;
      args[key] = value;
      params[key] = String(value);
    }
    const entry = namedEntry(byId, element) || null;
    if (!entry) {
      tiles.push({ element, entry: null, args, label: name || element, name, fallback: element, preview: '' });
      continue;
    }
    const fromDefaults = paramValues(entry, params, map).name || '';
    const fallback = fromDefaults || elementName(entry);
    const rules = view?.rules ? seenFloor(view.rules, entry.doc.visibility?.thumb) : undefined;
    const preview = callPreview(entry.id, { x: 0, y: 0, ...args }, map, mode, view ? { ...view, ...(rules ? { rules } : {}) } : undefined);
    tiles.push({ element, entry, args, label: name || fallback, name, fallback, preview });
  }
  return tiles;
}
