import { COMPONENTS_DIR, familyLabel, type LibraryItem } from './catalog';
import type { ToolbarCall, ToolbarCategory } from '$lib/schema/viewStyles';
import type { LibraryEntry } from '$lib/schema/types';

const FOLDER_PREFIX: Record<string, string> = {
  arrows: 'arrow',
  formations: 'formation',
  equipment: 'equipement',
  pitches: 'pitch',
  players: 'player',
  setups: 'setup',
  zones: 'zone',
  bandes: 'bande',
  samples: 'sample'
};

export interface ComponentCategory {
  folder: string;
  name: string;
  prefix: string;
  inPalette: boolean;
}

export function folderPrefix(folder: string): string {
  return FOLDER_PREFIX[folder] || folder;
}

export function prefixFolder(prefix: string): string {
  const found = Object.entries(FOLDER_PREFIX).find(([, value]) => value === prefix);
  return found?.[0] || prefix;
}

export function categoryFolders(items: LibraryItem[]): string[] {
  return items
    .filter(item => item.kind === 'folder' && item.path.split('/').length === 2 && item.path.startsWith(`${COMPONENTS_DIR}/`))
    .map(item => item.name);
}

export function componentCategories(items: LibraryItem[], palette: ToolbarCategory[]): ComponentCategory[] {
  const folders = categoryFolders(items);
  const used = new Set<string>();
  const listed: ComponentCategory[] = [];
  for (const category of palette) {
    const prefix = category.prefix || '';
    const folder = folders.find(name => folderPrefix(name) === prefix) || prefixFolder(prefix);
    if (!folders.includes(folder) || used.has(folder)) continue;
    used.add(folder);
    listed.push({ folder, name: category.name, prefix: prefix || folderPrefix(folder), inPalette: true });
  }
  for (const folder of folders) {
    if (used.has(folder)) continue;
    listed.push({ folder, name: familyLabel(folder), prefix: folderPrefix(folder), inPalette: false });
  }
  return listed;
}

export function categoryTitle(folder: string, palette: ToolbarCategory[]): string {
  const prefix = folderPrefix(folder);
  return palette.find(category => category.prefix === prefix)?.name || familyLabel(folder);
}

function callId(call: ToolbarCall): string {
  return Object.keys(call)[0] || '';
}

export function categoryEntries(folder: string, library: LibraryEntry[], palette: ToolbarCategory[]): LibraryEntry[] {
  const prefix = folderPrefix(folder);
  const inFolder = library.filter(entry => entry.file.replaceAll('\\', '/').startsWith(`${COMPONENTS_DIR}/${folder}/`));
  const byId = new Map(inFolder.map(entry => [entry.id, entry]));
  const category = palette.find(item => item.prefix === prefix);
  const ordered: LibraryEntry[] = [];
  const seen = new Set<string>();
  if (category?.items.length) {
    for (const call of category.items) {
      const entry = byId.get(callId(call));
      if (!entry || seen.has(entry.id)) continue;
      seen.add(entry.id);
      ordered.push(entry);
    }
  }
  const rest = inFolder
    .filter(entry => !seen.has(entry.id))
    .sort((a, b) => a.id.localeCompare(b.id, 'fr'));
  return [...ordered, ...rest];
}

export function paletteWithOrder(palette: ToolbarCategory[], prefix: string, ids: string[]): ToolbarCategory[] {
  return palette.map(category => {
    if (category.prefix !== prefix) return category;
    return { ...category, items: ids.map(id => ({ [id]: {} })) };
  });
}

export function paletteWithName(palette: ToolbarCategory[], prefix: string, name: string): ToolbarCategory[] {
  return palette.map(category => category.prefix === prefix ? { ...category, name } : category);
}

export function paletteWithout(palette: ToolbarCategory[], prefix: string): ToolbarCategory[] {
  return palette.filter(category => category.prefix !== prefix);
}

export function paletteWithCategory(palette: ToolbarCategory[], name: string, prefix: string): ToolbarCategory[] {
  if (palette.some(category => category.prefix === prefix)) return paletteWithName(palette, prefix, name);
  return [...palette, { name, prefix, items: [] }];
}

export function paletteReordered(palette: ToolbarCategory[], prefixes: string[]): ToolbarCategory[] {
  const byPrefix = new Map(palette.map(category => [category.prefix || '', category]));
  const next: ToolbarCategory[] = [];
  const seen = new Set<string>();
  for (const prefix of prefixes) {
    const category = byPrefix.get(prefix);
    if (!category || seen.has(prefix)) continue;
    seen.add(prefix);
    next.push(category);
  }
  for (const category of palette) {
    const prefix = category.prefix || '';
    if (seen.has(prefix)) continue;
    next.push(category);
  }
  return next;
}

export function paletteDropId(palette: ToolbarCategory[], prefix: string, id: string): ToolbarCategory[] {
  return palette.map(category => {
    if (category.prefix !== prefix || !category.items.length) return category;
    return { ...category, items: category.items.filter(call => callId(call) !== id) };
  });
}

export function paletteAppendId(palette: ToolbarCategory[], prefix: string, id: string): ToolbarCategory[] {
  return palette.map(category => {
    if (category.prefix !== prefix || !category.items.length) return category;
    if (category.items.some(call => callId(call) === id)) return category;
    return { ...category, items: [...category.items, { [id]: {} }] };
  });
}
