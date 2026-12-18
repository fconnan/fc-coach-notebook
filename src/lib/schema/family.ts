import { blockOrder } from './blocks';
import type { LibraryEntry, SchemaDoc } from './types';

/** L'identifiant de l'élément. */
export function namedEntry<T extends { id: string }>(
  library: Map<string, T>,
  id: string
): T | undefined {
  if (!id) return undefined;
  return library.get(id);
}

/** Identifiant écrit dans `$base`. Vide : l'élément n'a pas de base. */
export function baseId(doc: SchemaDoc | undefined): string {
  return typeof doc?.base === 'string' ? doc.base.trim() : '';
}

/** L'élément, puis sa base, puis la base de sa base. Une boucle s'arrête. */
export function baseChain(entry: LibraryEntry | undefined, library: Map<string, LibraryEntry>): LibraryEntry[] {
  const out: LibraryEntry[] = [];
  const seen = new Set<string>();
  let current = entry;
  while (current && !seen.has(current.id)) {
    seen.add(current.id);
    out.push(current);
    const next = library.get(baseId(current.doc));
    current = next && next.id !== current.id ? next : undefined;
  }
  return out;
}

/** Rang d’écriture du bloc. `$group` et `$draw` se lisent sur `object`. */
export function blockRank(key: string, library?: Map<string, LibraryEntry>): number {
  const fallback = blockOrder(key);
  if (!library) return fallback;
  if (key === '$group') {
    const value = library.get('object')?.doc['block-group'];
    return typeof value === 'number' ? value : fallback;
  }
  if (key === '$draw') {
    const value = library.get('object')?.doc['block-draw'];
    return typeof value === 'number' ? value : fallback;
  }
  const written = library.get(key)?.doc['block-order'];
  return typeof written === 'number' ? written : fallback;
}

/** Première couche écrite en remontant la base. Sans rien, les objets sont au-dessus des zones. */
export function bandOf(entry: LibraryEntry | undefined, library: Map<string, LibraryEntry>): number {
  for (const step of baseChain(entry, library)) {
    if (typeof step.doc.band === 'number') return step.doc.band;
  }
  return 2;
}

/** Première valeur écrite en remontant la base. */
export function inheritedValue<K extends keyof SchemaDoc>(
  entry: LibraryEntry | undefined,
  library: Map<string, LibraryEntry>,
  key: K
): SchemaDoc[K] | undefined {
  for (const step of baseChain(entry, library)) {
    if (step.doc[key] !== undefined) return step.doc[key];
  }
  return undefined;
}

export interface ToolbarSlot {
  id: string;
  place: 'right' | 'bottom' | 'left';
  /** Vide : le bouton est seul. Sinon, les boutons du même nom se groupent. */
  group: string;
}

const SLOT = /^(right|bottom|left)(?:\.([\w-]+))?$/;

/** Boutons de l'élément, puis ceux de la base qu'il n'a pas réécrits. L'enfant choisit la place et passe devant. */
export function toolbarOf(entry: LibraryEntry | undefined, library: Map<string, LibraryEntry>): ToolbarSlot[] {
  const seen = new Set<string>();
  const out: ToolbarSlot[] = [];
  for (const step of baseChain(entry, library)) {
    for (const [id, raw] of Object.entries(step.doc.toolbar || {})) {
      if (seen.has(id) || typeof raw !== 'string') continue;
      const match = SLOT.exec(raw);
      if (!match) continue;
      seen.add(id);
      out.push({ id, place: match[1] as 'right' | 'bottom' | 'left', group: match[2] || '' });
    }
  }
  return out;
}
