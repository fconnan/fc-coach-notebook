import { folderSlug, freeSlug } from './exerciseFile';

export const PLAYER_TYPE = 'fccn-player:0';

export interface NamedId {
  id: string;
  name: string;
  uuid?: string;
}

export interface StoredPlayer {
  folder: string;
  id: string;
  name: string;
}

/** Slug d’URL unique parmi les frères, dans l’ordre donné. */
export function siblingSlugs(items: NamedId[]): Map<string, string> {
  const taken: string[] = [];
  const out = new Map<string, string>();
  for (const item of items) {
    const slug = freeSlug(item.name, taken);
    taken.push(slug);
    out.set(item.id, slug);
  }
  return out;
}

export function slugOf(items: NamedId[], id: string): string {
  return siblingSlugs(items).get(id) || folderSlug(id) || id;
}

/** Identifiant, uuid, slug unique, ou slug brut du titre. */
export function matchNamed<T extends NamedId>(items: T[], token: string, idOf: (item: T) => string = item => item.id): T | undefined {
  if (!token) return undefined;
  const direct = items.find(item => idOf(item) === token || item.id === token || item.uuid === token);
  if (direct) return direct;
  const slugs = siblingSlugs(items.map(item => ({ id: idOf(item), name: item.name, uuid: item.uuid })));
  return items.find(item => slugs.get(idOf(item)) === token || folderSlug(item.name) === token);
}

export function matchStoredPlayer(stored: StoredPlayer[], name: string, used: Set<string>): StoredPlayer | undefined {
  const slug = folderSlug(name);
  return stored.find(player => !used.has(player.id) && (
    player.id === slug
    || player.folder === slug
    || folderSlug(player.name) === slug
  ));
}

export function playerIndex(id: string, name: string): { type: string; id: string; name: string } {
  return { type: PLAYER_TYPE, id, name };
}
