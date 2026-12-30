import { callAt, itemRef, listHome, parentGroupRef } from './blocks';
import { baseChain, namedEntry } from './family';
import { isSvgTag } from './svgShape';
import type { CallArgs, ItemSpec, LibraryEntry } from './types';

export { callAt, itemRef, listHome, parentGroupRef };

export const GENRES = ['zone', 'formation', 'shape', 'object'] as const;
export type Genre = typeof GENRES[number];

export interface GenreHit {
  genre: Genre;
  item: ItemSpec;
  index: number;
  /** Chemin YAML de l’appel, par exemple `items/2/equipement/1/silhouette`. */
  ref: string;
}

/** Un item texte est un appel sans paramètre. Une valeur vide vaut {}. */
export function callOf(item: unknown): { type: string; args: CallArgs } | null {
  if (typeof item === 'string') {
    const type = item.trim();
    return type ? { type, args: {} } : null;
  }
  if (!item || typeof item !== 'object' || Array.isArray(item)) return null;
  const keys = Object.keys(item);
  if (keys.length !== 1) return null;
  const type = keys[0];
  const value = (item as Record<string, unknown>)[type];
  if (value == null) return { type, args: {} };
  if (typeof value === 'string' || typeof value === 'number') return { type, args: { name: value } };
  if (typeof value === 'object' && !Array.isArray(value)) return { type, args: value as CallArgs };
  return null;
}

const PLACEMENT = new Set(['x', 'y', 'z-index', 'name', 'id']);
const SVG_TEST = /^([\w-]+)=([\w.-]+)$/;

/** Fichiers `.svg` cités par `items`, résolus à côté du YAML. Un `..` reste dans `components/`. */
export function svgFiles(items: readonly unknown[] | undefined, yamlFile: string): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  walk(items);
  return out;

  function walk(list: readonly unknown[] | undefined) {
    for (const item of list || []) {
      if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
      const keys = Object.keys(item);
      if (keys.length !== 1) continue;
      const key = keys[0];
      const value = (item as Record<string, unknown>)[key];
      if (SVG_TEST.test(key) && Array.isArray(value)) {
        walk(value);
        continue;
      }
      if (key === '$repeat' && value && typeof value === 'object' && !Array.isArray(value) && Array.isArray((value as { items?: unknown }).items)) {
        walk((value as { items: unknown[] }).items);
        continue;
      }
      const call = callOf(item);
      if (call?.type !== 'svg' || typeof call.args.path !== 'string') continue;
      const resolved = svgBeside(yamlFile, call.args.path);
      if (!resolved || seen.has(resolved)) continue;
      seen.add(resolved);
      out.push(resolved);
    }
  }
}

function svgBeside(yamlFile: string, rel: string): string | null {
  const raw = rel.trim().replaceAll('\\', '/');
  if (!raw || raw.startsWith('/') || /^[a-zA-Z]:/.test(raw)) return null;
  if (!raw.toLowerCase().endsWith('.svg')) return null;
  const parts = yamlFile.replaceAll('\\', '/').split('/').slice(0, -1);
  for (const part of raw.split('/')) {
    if (!part || part === '.') continue;
    if (part === '..') {
      if (parts.length <= 1) return null;
      parts.pop();
      continue;
    }
    parts.push(part);
  }
  const file = parts.join('/');
  if (!file.startsWith('components/')) return null;
  return file;
}

/** Scalaires de style à recopier : paramètres déclarés et taille, pas la place ni le nom. */
export function styleArgs(
  args: Record<string, unknown> | null | undefined,
  declared: readonly string[]
): Record<string, string | number> {
  const keep = new Set<string>([...declared, 'w', 'h']);
  const out: Record<string, string | number> = {};
  if (!args) return out;
  for (const [key, value] of Object.entries(args)) {
    if (PLACEMENT.has(key) || !keep.has(key)) continue;
    if (typeof value === 'string' || typeof value === 'number') out[key] = value;
  }
  return out;
}

function actionArgs(args: CallArgs, ref: string, mine: string): Record<string, unknown> | null {
  if (!mine || !ref.startsWith(`${mine}/actions/`)) return null;
  const rest = ref.slice(mine.length + 1).split('/');
  const index = Number(rest[1]);
  const kind = rest[2];
  const actions = args.actions;
  if (!Array.isArray(actions) || !kind) return null;
  const action = actions[index];
  if (!action || typeof action !== 'object' || Array.isArray(action)) return null;
  const body = (action as Record<string, unknown>)[kind];
  return body && typeof body === 'object' && !Array.isArray(body) ? body as Record<string, unknown> : null;
}

function findArgs(items: unknown[] | undefined, ref: string): Record<string, unknown> | null {
  for (const item of items || []) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const keys = Object.keys(item);
    if (keys.length === 1 && Array.isArray((item as Record<string, unknown>)[keys[0]])) {
      const nested = findArgs((item as Record<string, unknown>)[keys[0]] as unknown[], ref);
      if (nested) return nested;
    }
    const call = callOf(item);
    if (!call) continue;
    const mine = itemRef(item);
    if (mine === ref) return call.args as Record<string, unknown>;
    const action = actionArgs(call.args, ref, mine);
    if (action) return action;
    if (Array.isArray(call.args.items)) {
      const nested = findArgs(call.args.items as unknown[], ref);
      if (nested) return nested;
    }
  }
  return null;
}

/** Arguments normalisés de l’appel désigné par sa référence YAML. */
export function argsAt(root: { items?: unknown[] } | null | undefined, ref: string): Record<string, unknown> | null {
  if (!root || !ref) return null;
  return findArgs(root.items, ref);
}

type ElementGenre = Genre | 'pitch' | 'player' | 'arrow' | 'sample' | 'group' | 'svg' | '';

function prefixGenre(type: string): ElementGenre {
  if (!type) return '';
  if (type === 'group') return 'group';
  if (type === 'svg' || isSvgTag(type)) return 'svg';
  if (type === 'player') return 'player';
  const head = type.split('.')[0];
  if (head === 'setup') return 'shape';
  if (head === 'equipement' || head === 'bande') return 'object';
  if (
    head === 'zone' || head === 'formation' || head === 'shape' || head === 'object'
    || head === 'pitch' || head === 'arrow' || head === 'player' || head === 'sample'
  ) return head;
  return '';
}

/** Genre porté par la famille. Sans famille connue, il vient de `$base`. */
export function genreOf(type: string, library?: Map<string, LibraryEntry> | LibraryEntry[]): ElementGenre {
  const own = prefixGenre(type);
  if (own || !library) return own;
  const map = library instanceof Map ? library : new Map(library.map(entry => [entry.id, entry]));
  const entry = namedEntry(map, type);
  if (!entry) return '';
  for (const step of baseChain(entry, map)) {
    const genre = prefixGenre(step.id);
    if (genre) return genre;
  }
  return '';
}

function asItem(item: unknown, call: { type: string }): ItemSpec {
  if (typeof item === 'string') return { [call.type]: {} };
  return item as ItemSpec;
}

function listOf(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

/** Appels de `items`. Le genre vient de la famille. La référence est le chemin YAML. */
export function genreHits(
  node: { items?: unknown[] } | null | undefined,
  base = ''
): GenreHit[] {
  const out: GenreHit[] = [];
  const prefix = base && !base.endsWith('/') ? `${base}/` : base;
  listOf(node?.items).forEach((item, index) => {
    const call = callOf(item);
    if (!call) return;
    const kind = genreOf(call.type);
    const genre: Genre = kind === 'zone' || kind === 'formation' || kind === 'shape' ? kind : 'object';
    out.push({
      genre,
      item: asItem(item, call),
      index,
      ref: itemRef(item) || `${prefix}items/${index}/${call.type}`
    });
  });
  return out;
}

export function hitsByGenre(
  node: Parameters<typeof genreHits>[0],
  base = ''
): Record<Genre, GenreHit[]> {
  const grouped: Record<Genre, GenreHit[]> = { zone: [], formation: [], shape: [], object: [] };
  for (const hit of genreHits(node, base)) grouped[hit.genre].push(hit);
  return grouped;
}

/** Entrées de `items`, textes compris. */
export function plainItems(items: unknown[] | undefined): ItemSpec[] {
  const out: ItemSpec[] = [];
  for (const item of listOf(items)) {
    const call = callOf(item);
    if (call) out.push(asItem(item, call));
  }
  return out;
}
