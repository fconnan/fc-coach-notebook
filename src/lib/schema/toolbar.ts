import { libraryIcon } from './assist';
import { paramValues } from './parameters';
import { callPreview, libraryFor } from './scene';
import type { LibraryEntry } from './types';
import type { ToolbarCategory } from './viewStyles';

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

/** Vignettes d'une catégorie. Un item sans entrée reste, pour pouvoir le retirer. */
export function toolbarTiles(category: ToolbarCategory, library: LibraryEntry[]): ToolbarTile[] {
  const map = libraryFor('', library);
  const byId = new Map(library.map(entry => [entry.id, entry]));
  const tiles: ToolbarTile[] = [];
  for (const item of category.items) {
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
    const entry = byId.get(element) || null;
    if (!entry) {
      tiles.push({ element, entry: null, args, label: name || element, name, fallback: element, preview: '' });
      continue;
    }
    const fromDefaults = paramValues(entry, params, map).name || '';
    const fallback = fromDefaults || elementName(entry);
    const preview = Object.keys(args).length
      ? callPreview(entry.name || entry.type, { x: 0, y: 0, ...args }, map)
      : libraryIcon(entry);
    tiles.push({ element, entry, args, label: name || fallback, name, fallback, preview });
  }
  return tiles;
}
