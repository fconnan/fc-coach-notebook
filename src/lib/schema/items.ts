import { isSvgTag } from './svgShape';
import type { CallArgs, ItemSpec } from './types';

export const GENRES = ['zone', 'formation', 'shape', 'object'] as const;
export type Genre = typeof GENRES[number];

export interface GenreHit {
  genre: Genre;
  item: ItemSpec;
  index: number;
  /** Chemin YAML de l’appel, par exemple `items/3/zone.rect`. */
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

/** Arguments normalisés de l’appel désigné par `items/0/player`. */
export function argsAt(root: { items?: unknown[] } | null | undefined, ref: string): Record<string, unknown> | null {
  if (!root || !ref) return null;
  const parts = ref.split('/');
  let node: unknown = root;
  for (let index = 0; index < parts.length; index += 1) {
    const part = parts[index];
    if (part === 'items') {
      const at = Number(parts[index + 1]);
      const list = node && typeof node === 'object' ? (node as { items?: unknown[] }).items : undefined;
      if (!Array.isArray(list) || !list[at]) return null;
      node = list[at];
      index += 1;
      continue;
    }
    const call = callOf(node);
    if (!call || call.type !== part) return null;
    if (index === parts.length - 1) return call.args as Record<string, unknown>;
    node = call.args;
  }
  return null;
}

/** Genre porté par le préfixe. `player` n’a pas de point : `player.yaml` existe. */
export function genreOf(type: string): Genre | 'pitch' | 'player' | 'arrow' | 'group' | 'svg' | '' {
  if (!type) return '';
  if (type === 'group') return 'group';
  if (type === 'svg' || isSvgTag(type)) return 'svg';
  if (type === 'player') return 'player';
  const head = type.split('.')[0];
  if (
    head === 'zone' || head === 'formation' || head === 'shape' || head === 'object'
    || head === 'pitch' || head === 'arrow' || head === 'player'
  ) return head;
  return '';
}

function asItem(item: unknown, call: { type: string }): ItemSpec {
  if (typeof item === 'string') return { [call.type]: {} };
  return item as ItemSpec;
}

function listOf(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

/** Appels de `items`. Le genre se lit sur le préfixe de l’identifiant. */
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
      ref: `${prefix}items/${index}/${call.type}`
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
