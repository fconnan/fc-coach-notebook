/** Familles posées sur `object`. L’ordre d’écriture est `$block.order`, pas cette liste. */
export const FAMILIES = ['pitch', 'bande', 'zone', 'setup', 'formation', 'equipement', 'player', 'arrow', 'sample'] as const;

export type FamilyName = (typeof FAMILIES)[number];

const FAMILY_SET = new Set<string>(FAMILIES);

/** Dessins bruts du bloc `$draw`, plus l’inclusion `svg`. */
export const DRAW_TAGS = new Set(['rect', 'circle', 'ellipse', 'line', 'polyline', 'polygon', 'path', 'text', 'svg']);

export const BLOCK_GROUP = '$group';
export const BLOCK_DRAW = '$draw';
export const BLOCK_REPEAT = '$repeat';

/** Rangs écrits dans les fichiers racine. La lecture préfère `$block.order`. */
export const BLOCK_ORDER: Record<string, number> = {
  pitch: 1,
  bande: 1,
  zone: 2,
  setup: 3,
  formation: 4,
  equipement: 5,
  player: 6,
  arrow: 7,
  sample: 8,
  $group: 9,
  $draw: 10
};

export function isFamily(name: string): boolean {
  return FAMILY_SET.has(name);
}

export function isDrawTag(name: string): boolean {
  return DRAW_TAGS.has(name);
}

export function isBlockKey(name: string): boolean {
  return isFamily(name) || name === BLOCK_GROUP || name === BLOCK_DRAW;
}

/** Rang d’un bloc quand le fichier n’a pas encore été lu. */
export function blockOrder(key: string): number {
  return Object.prototype.hasOwnProperty.call(BLOCK_ORDER, key) ? BLOCK_ORDER[key] : 1000;
}

/** `equipement.silhouette` → famille et nom court. Une racine (`player`) est nue. */
export function callParts(id: string): { family: string; name: string; bare: boolean } {
  const dot = id.indexOf('.');
  if (dot < 0) return { family: id, name: '', bare: true };
  return { family: id.slice(0, dot), name: id.slice(dot + 1), bare: false };
}

export function familyId(family: string, name: string): string {
  if (family === BLOCK_DRAW) return name;
  if (family === BLOCK_GROUP) return 'group';
  if (!name || name === family) return family;
  return `${family}.${name}`;
}

export interface CallPlace {
  /** `pitch`, `equipement`, `$group` ou `$draw`. */
  family: string;
  /** Nom court dans le bloc. Vide pour une map nue ou pour le groupe lui-même. */
  name: string;
  /** Identifiant de bibliothèque, balise SVG, ou `group`. */
  id: string;
  /** Index dans la liste du bloc. */
  index: number;
  /** Chemin de cette liste, par exemple `items/2/equipement`. */
  seq: string;
  /** Geste, quand la référence est une action. */
  action: string;
}

/**
 * Décompose une référence YAML.
 * `items/2/equipement/1/silhouette`, `items/3/player/0`, `items/4/$group/0`, `items/5/$draw/0/rect`.
 */
export function callAt(ref: string): CallPlace | null {
  if (!ref) return null;
  const parts = ref.split('/').filter(Boolean);
  const actionAt = parts.lastIndexOf('actions');
  const action = actionAt >= 0 && actionAt + 2 < parts.length ? parts[actionAt + 2] : '';
  const body = actionAt >= 0 ? parts.slice(0, actionAt) : parts;
  if (body.length < 2) return null;
  const last = body[body.length - 1];
  const prev = body[body.length - 2];
  if (/^\d+$/.test(last) && !/^\d+$/.test(prev)) {
    const family = prev;
    if (!isBlockKey(family)) return null;
    const index = Number(last);
    return {
      family,
      name: '',
      id: familyId(family, ''),
      index,
      seq: body.slice(0, -1).join('/'),
      action
    };
  }
  if (!/^\d+$/.test(prev) || body.length < 3) return null;
  const family = body[body.length - 3];
  if (!isBlockKey(family)) return null;
  return {
    family,
    name: last,
    id: familyId(family, last),
    index: Number(prev),
    seq: body.slice(0, -2).join('/'),
    action
  };
}

/** Conteneur commun : `items`, ou `items/4/$group/0` pour les enfants d’un groupe. */
export function listHome(ref: string): string {
  const place = callAt(ref);
  if (!place) return '';
  const parts = place.seq.split('/').filter(Boolean);
  if (!parts.length) return '';
  parts.pop();
  if (!parts.length || !/^\d+$/.test(parts[parts.length - 1])) return parts.join('/');
  const key = parts[parts.length - 2];
  if (key === BLOCK_GROUP) return parts.join('/');
  parts.pop();
  return parts.join('/');
}

/** Référence du groupe qui contient `ref`. Vide si `ref` est ce groupe, ou s’il n’est pas dans un groupe. */
export function parentGroupRef(ref: string): string {
  const parts = ref.split('/').filter(Boolean);
  const at = parts.lastIndexOf(BLOCK_GROUP);
  if (at < 0 || at + 1 >= parts.length) return '';
  const mine = parts.slice(0, at + 2).join('/');
  if (mine !== ref) return mine;
  const earlier = parts.slice(0, at).lastIndexOf(BLOCK_GROUP);
  if (earlier < 0) return '';
  return parts.slice(0, earlier + 2).join('/');
}

/** Référence YAML cachée sur un appel aplati. */
export function itemRef(item: unknown): string {
  if (!item || typeof item !== 'object' || !('$ref' in item)) return '';
  const value = (item as { $ref?: unknown }).$ref;
  return typeof value === 'string' ? value : '';
}

export function stampRef<T extends object>(item: T, ref: string): T {
  Object.defineProperty(item, '$ref', { value: ref, enumerable: false, writable: true, configurable: true });
  return item;
}
