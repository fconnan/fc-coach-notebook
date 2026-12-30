import { parse } from 'yaml';
import { isBlockKey, isDrawTag, isFamily, stampRef } from './blocks';
import type { ItemSpec, SchemaDoc } from './types';

export const CATEGORIES = ['version', 'params', 'items'] as const;

/** Nom du document, écrit juste après `version`, hors de `params`. */
export const HEAD_KEYS = ['name'] as const;

/** Anciennes sections. Elles sont refusées : tout est dans `params`. */
const RETIRED = ['settings', 'parameters', 'define', 'defaults', 'styles'] as const;

/** Anciens chapitres de la timeline. Ils ne pilotent pas le jeu et sont ignorés. */
const SKIPPED = ['steps'] as const;

/**
 * Réglage du moteur : `$catégorie.champ` dans le YAML, champ interne de `SchemaDoc`.
 * `legacy` est l’ancienne clé de `settings`, pour la migration.
 */
export interface EnginePath {
  category: string;
  field: string;
  internal: string;
  overridable: boolean;
  legacy: string;
}

export const ENGINE_PATHS: EnginePath[] = [
  { category: 'insert', field: 'kind', internal: 'insert', overridable: false, legacy: 'insert' },
  { category: 'insert', field: 'length', internal: 'insert-length', overridable: false, legacy: 'insert-length' },
  { category: 'insert', field: 'unique', internal: 'unique', overridable: false, legacy: 'unique' },
  { category: 'insert', field: 'by-value', internal: 'insert-by-value', overridable: false, legacy: '' },
  { category: 'size', field: 'width', internal: 'width', overridable: false, legacy: 'width' },
  { category: 'size', field: 'length', internal: 'length', overridable: false, legacy: 'length' },
  { category: 'size', field: 'fit', internal: 'fit', overridable: true, legacy: 'fit' },
  { category: 'real', field: 'width', internal: 'real-w', overridable: true, legacy: 'real-w' },
  { category: 'real', field: 'height', internal: 'real-h', overridable: true, legacy: 'real-h' },
  { category: 'drawing', field: 'stretch-x', internal: 'stretch-x', overridable: true, legacy: 'stretch-x' },
  { category: 'drawing', field: 'stretch-y', internal: 'stretch-y', overridable: true, legacy: 'stretch-y' },
  { category: 'drawing', field: 'upright', internal: 'upright', overridable: true, legacy: 'upright' },
  { category: 'drawing', field: 'view-box', internal: 'viewBox', overridable: false, legacy: 'viewBox' },
  { category: 'field', field: 'frame', internal: 'frame', overridable: false, legacy: 'frame' },
  { category: 'field', field: 'margin', internal: 'margin', overridable: false, legacy: 'margin' },
  { category: 'field', field: 'around', internal: 'around', overridable: false, legacy: '' },
  { category: 'field', field: 'origin', internal: 'origin', overridable: false, legacy: 'origin' },
  { category: 'field', field: 'inherit-origin', internal: 'inherit-origin', overridable: false, legacy: 'inherit-origin' },
  { category: 'field', field: 'guide', internal: 'guide', overridable: false, legacy: '' },
  { category: 'field', field: 'box', internal: 'box', overridable: false, legacy: 'box' },
  { category: 'field', field: 'boundary', internal: 'boundary', overridable: false, legacy: 'boundary' },
  { category: 'layout', field: 'units', internal: 'units', overridable: false, legacy: 'units' },
  { category: 'layout', field: 'fill', internal: 'fill', overridable: false, legacy: 'fill' },
  { category: 'layer', field: 'order', internal: 'z-index', overridable: true, legacy: 'z-index' },
  { category: 'layer', field: 'band', internal: 'band', overridable: false, legacy: '' },
  { category: 'layer', field: 'fixed', internal: 'fixed', overridable: true, legacy: 'fixed' },
  { category: 'render', field: 'theme', internal: 'mode', overridable: false, legacy: 'mode' },
  { category: 'render', field: 'wash', internal: 'wash', overridable: false, legacy: 'wash' },
  { category: 'action', field: 'role', internal: 'actor', overridable: false, legacy: 'actor' },
  { category: 'action', field: 'trace', internal: 'trace', overridable: false, legacy: 'trace' },
  { category: 'action', field: 'speed', internal: 'speed', overridable: false, legacy: 'speed' },
  { category: 'action', field: 'past', internal: 'past', overridable: false, legacy: '' },
  { category: 'view', field: 'perspective', internal: 'perspective', overridable: false, legacy: 'perspective' },
  { category: 'view', field: 'pivot', internal: 'pivot', overridable: false, legacy: 'pivot' },
  { category: 'display', field: 'width', internal: 'display-w', overridable: true, legacy: '' },
  { category: 'display', field: 'height', internal: 'display-h', overridable: true, legacy: '' },
  { category: 'display', field: 'numbers', internal: 'numbers', overridable: false, legacy: '' },
  { category: 'preview', field: 'width', internal: 'preview-w', overridable: true, legacy: '' },
  { category: 'preview', field: 'height', internal: 'preview-h', overridable: true, legacy: '' },
  { category: 'preview', field: 'p', internal: 'preview-p', overridable: true, legacy: '' },
  { category: 'preview', field: 'to', internal: 'preview-to', overridable: true, legacy: '' },
  { category: 'preview', field: 'scale', internal: 'preview-scale', overridable: true, legacy: '' },
  { category: 'block', field: 'order', internal: 'block-order', overridable: false, legacy: '' },
  { category: 'block', field: 'group', internal: 'block-group', overridable: false, legacy: '' },
  { category: 'block', field: 'draw', internal: 'block-draw', overridable: false, legacy: '' }
];

/** Chemins `$catégorie.champ` qu’un test ou un appel peut recouvrir. */
export const ITEM_SETTING_KEYS = ENGINE_PATHS.filter(item => item.overridable).map(item => `${item.category}.${item.field}`);

const CATEGORY_LIST = CATEGORIES.join(', ');

/** Nom testé, puis valeur. Le nom peut porter `$` et des points (`$render.theme=light`). */
const TEST_KEY = /^([^=]+)=([\w.-]+)$/;

export class SchemaLayoutError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SchemaLayoutError';
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function entries(value: unknown, label: string): Array<[string, unknown]> {
  if (value === undefined) return [];
  if (Array.isArray(value)) {
    return value.map(item => {
      if (!isRecord(item)) throw new SchemaLayoutError(`${label} : une entrée, une clé`);
      const keys = Object.keys(item);
      if (keys.length !== 1) throw new SchemaLayoutError(`${label} : une entrée, une clé`);
      return [keys[0], item[keys[0]]] as [string, unknown];
    });
  }
  if (isRecord(value)) return Object.entries(value);
  throw new SchemaLayoutError(`${label} illisible`);
}

function isTest(key: string): boolean {
  return TEST_KEY.test(key);
}

/**
 * `a.b: v` devient `a: { b: v }`. Les deux formes se fusionnent.
 * Une clé `p=v` n’est pas dépliée : le point peut être dans le nom testé.
 * Un chemin écrit deux fois est une erreur.
 */
export function expandDots(pairs: Array<[string, unknown]>, label: string): Array<[string, unknown]> {
  const root: Record<string, unknown> = {};
  const order: string[] = [];
  for (const [key, raw] of pairs) {
    const value = expandValue(raw, label);
    if (!isTest(key) && (key.startsWith('.') || key.endsWith('.') || key.includes('..'))) {
      throw new SchemaLayoutError(`Clé ${key} illisible dans ${label}`);
    }
    const parts = isTest(key) ? [key] : key.split('.');
    if (!parts.length) throw new SchemaLayoutError(`Clé vide dans ${label}`);
    writePath(root, order, parts, value, label, []);
  }
  return order.map(key => [key, root[key]] as [string, unknown]);
}

function expandValue(raw: unknown, label: string): unknown {
  if (!isRecord(raw)) return raw;
  return Object.fromEntries(expandDots(Object.entries(raw), label));
}

/** Arguments d’un appel : le point y est un chemin, comme dans `params`. */
export function expandRecord(value: Record<string, unknown>, label = 'appel'): Record<string, unknown> {
  return Object.fromEntries(expandDots(Object.entries(value), label));
}

function writePath(root: Record<string, unknown>, order: string[], parts: string[], value: unknown, label: string, prefix: string[]): void {
  const at = (count: number) => [...prefix, ...parts.slice(0, count)].join('.');
  let cursor = root;
  for (let i = 0; i < parts.length - 1; i += 1) {
    const part = parts[i];
    const next = cursor[part];
    if (next === undefined) {
      if (cursor === root) order.push(part);
      const child: Record<string, unknown> = {};
      cursor[part] = child;
      cursor = child;
      continue;
    }
    if (!isRecord(next)) throw new SchemaLayoutError(`Clé ${at(i + 1)} en double dans ${label}`);
    cursor = next;
  }
  const leaf = parts[parts.length - 1];
  if (cursor === root && !(leaf in cursor)) order.push(leaf);
  const previous = cursor[leaf];
  if (previous === undefined) {
    cursor[leaf] = value;
    return;
  }
  if (isRecord(previous) && isRecord(value)) {
    for (const [key, item] of Object.entries(value)) writePath(previous, [], [key], item, label, [...prefix, ...parts]);
    return;
  }
  throw new SchemaLayoutError(`Clé ${at(parts.length)} en double dans ${label}`);
}

function engineOf(category: string, field: string): EnginePath | undefined {
  return ENGINE_PATHS.find(item => item.category === category && item.field === field);
}

function readHead(raw: Record<string, unknown>): Partial<SchemaDoc> {
  const out: Record<string, unknown> = {};
  if (raw.name !== undefined) {
    if (typeof raw.name !== 'string') throw new SchemaLayoutError('name doit être un texte');
    out.name = raw.name;
  }
  return out as Partial<SchemaDoc>;
}

function readMeterPoint(value: unknown, written: string): { x: number; y: number } {
  if (!isRecord(value)) throw new SchemaLayoutError(`${written} doit être un point { x, y }`);
  const x = value.x;
  const y = value.y;
  if (typeof x !== 'number' || !Number.isFinite(x) || typeof y !== 'number' || !Number.isFinite(y)) {
    throw new SchemaLayoutError(`${written} doit être un point { x, y }`);
  }
  return { x, y };
}

function readSpeed(value: unknown): NonNullable<SchemaDoc['speed']> {
  if (!isRecord(value)) throw new SchemaLayoutError('$action.speed doit être un groupe');
  const speed: NonNullable<SchemaDoc['speed']> = {};
  for (const [key, item] of Object.entries(value)) {
    if (key !== 'run' && key !== 'dribble' && key !== 'pass' && key !== 'shoot') {
      throw new SchemaLayoutError(`Clé ${key} inconnue dans $action.speed`);
    }
    if (typeof item !== 'number' || !Number.isFinite(item) || item <= 0) {
      throw new SchemaLayoutError(`$action.speed.${key} doit être un nombre positif`);
    }
    speed[key] = item;
  }
  return speed;
}

/** Feuilles d’un groupe, en chemins `a.b`. Sert aux groupes de paramètres. */
function flattenScalars(value: unknown, prefix: string): Record<string, string | number | boolean | Array<string | number>> {
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean' || isParamList(value)) {
    if (!prefix) throw new SchemaLayoutError('Clé vide dans params');
    return { [prefix]: value };
  }
  if (!isRecord(value)) throw new SchemaLayoutError(`Clé ${prefix || 'params'} illisible`);
  const out: Record<string, string | number | boolean | Array<string | number>> = {};
  for (const [key, item] of Object.entries(value)) {
    const path = prefix ? `${prefix}.${key}` : key;
    Object.assign(out, flattenScalars(item, path));
  }
  return out;
}

/** Liste de nombres ou de textes courts, par exemple les cases d’une grille. */
export function isParamList(value: unknown): value is Array<string | number> {
  return Array.isArray(value) && value.every(item => typeof item === 'string' || typeof item === 'number');
}

function assignEngine(out: Record<string, unknown>, spec: EnginePath, value: unknown, written: string): void {
  if (Object.prototype.hasOwnProperty.call(out, spec.internal)) {
    throw new SchemaLayoutError(`Clé ${written} en double dans params`);
  }
  if (spec.internal === 'mode' && value !== 'dark' && value !== 'light') {
    throw new SchemaLayoutError('$render.theme vaut dark ou light');
  }
  if (spec.internal === 'insert-by-value' && typeof value !== 'boolean') {
    throw new SchemaLayoutError('$insert.by-value vaut true ou false');
  }
  if (spec.internal === 'speed') {
    out.speed = readSpeed(value);
    return;
  }
  if (spec.internal === 'past' && typeof value !== 'boolean') {
    throw new SchemaLayoutError('$action.past vaut true ou false');
  }
  if (spec.internal === 'numbers' && typeof value !== 'boolean') {
    throw new SchemaLayoutError('$display.numbers vaut true ou false');
  }
  if (spec.internal === 'pivot' && value !== 0 && value !== 270) {
    throw new SchemaLayoutError('$view.pivot vaut 0 ou 270');
  }
  if ((spec.internal === 'display-w' || spec.internal === 'display-h' || spec.internal === 'preview-w' || spec.internal === 'preview-h' || spec.internal === 'preview-scale') && (typeof value !== 'number' || !Number.isFinite(value) || value <= 0)) {
    throw new SchemaLayoutError(`${written} doit être un nombre positif`);
  }
  if (spec.internal === 'preview-p' || spec.internal === 'preview-to') {
    out[spec.internal] = readMeterPoint(value, written);
    return;
  }
  if (spec.internal === 'band' && (typeof value !== 'number' || !Number.isInteger(value))) {
    throw new SchemaLayoutError('$layer.band est un entier');
  }
  out[spec.internal] = value;
  if (spec.internal === 'trace') out.trajectory = value;
}

function readCategory(category: string, value: unknown, scope: string, overridableOnly: boolean, out: Record<string, unknown>): void {
  const written = `$${category}`;
    if (!ENGINE_PATHS.some(item => item.category === category)) {
    throw new SchemaLayoutError(`Clé ${written} inconnue dans ${scope}`);
  }
  if (!isRecord(value)) throw new SchemaLayoutError(`${written} doit être un groupe`);
  for (const [field, item] of Object.entries(value)) {
    const spec = engineOf(category, field);
    const path = `${written}.${field}`;
    if (!spec) throw new SchemaLayoutError(`Clé ${path} inconnue dans ${scope}`);
    if (overridableOnly && !spec.overridable) {
      throw new SchemaLayoutError(`Clé ${path} non recouvrable dans ${scope}`);
    }
    assignEngine(out, spec, item, path);
  }
}

/** Corps d’un test : les `$` recouvrables vont dans `pose`, le reste dans `kept` pour `defaults`. */
function splitBody(
  body: unknown,
  scope: string,
  whenSettings: NonNullable<SchemaDoc['whenSettings']>
): { pose: Record<string, unknown>; kept: Record<string, unknown> } {
  if (!isRecord(body)) throw new SchemaLayoutError(`${scope} doit être un groupe`);
  const pose: Record<string, unknown> = {};
  const kept: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(body)) {
    const test = TEST_KEY.exec(key);
    if (test) {
      const nested = splitBody(item, key, whenSettings);
      if (Object.keys(nested.pose).length) {
        whenSettings.push({ param: test[1], value: test[2], doc: nested.pose as Partial<SchemaDoc> });
      }
      if (Object.keys(nested.kept).length) kept[key] = nested.kept;
      continue;
    }
    if (key.startsWith('$')) {
      readCategory(key.slice(1), item, scope, true, pose);
      continue;
    }
    if (isRecord(item)) Object.assign(kept, flattenScalars(item, key));
    else if (typeof item === 'string' || typeof item === 'number' || typeof item === 'boolean' || isParamList(item)) kept[key] = item;
    else throw new SchemaLayoutError(`Clé ${key} illisible dans ${scope}`);
  }
  return { pose, kept };
}

function addParams(list: Array<Record<string, string | number | boolean | Array<string | number>>>, seen: Set<string>, key: string, value: unknown): void {
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean' || isParamList(value)) {
    if (seen.has(key)) throw new SchemaLayoutError(`Clé ${key} en double dans params`);
    seen.add(key);
    list.push({ [key]: value });
    return;
  }
  if (!isRecord(value)) throw new SchemaLayoutError(`Clé ${key} illisible dans params`);
  for (const [path, item] of Object.entries(flattenScalars(value, key))) addParams(list, seen, path, item);
}

const SLOT = /^(right|bottom|left)(?:\.[\w-]+)?$/;

/** `$base`, `$hidden` et `$toolbar` ne sont pas des groupes `$catégorie.champ`. */
function readFamily(out: Record<string, unknown>, key: string, item: unknown): void {
  if (Object.prototype.hasOwnProperty.call(out, key.slice(1) === 'base' ? 'base' : key.slice(1))) {
    throw new SchemaLayoutError(`Clé ${key} en double dans params`);
  }
  if (key === '$base') {
    if (typeof item !== 'string' || !/^[\w.-]+$/.test(item)) {
      throw new SchemaLayoutError('$base nomme un élément');
    }
    out.base = item;
    return;
  }
  if (key === '$hidden') {
    if (typeof item !== 'boolean') throw new SchemaLayoutError('$hidden vaut true ou false');
    out.hidden = item;
    return;
  }
  if (!isRecord(item)) throw new SchemaLayoutError('$toolbar doit être un groupe');
  const bar: Record<string, string> = {};
  for (const [id, place] of toolbarPlaces(item)) {
    if (!/^\$?[\w.-]+$/.test(id) || typeof place !== 'string' || !SLOT.test(place)) {
      throw new SchemaLayoutError(`$toolbar.${id} vaut right, right.groupe, bottom, bottom.groupe ou left`);
    }
    bar[id] = place;
  }
  out.toolbar = bar;
}

/** `$display.factor` est déplié en `$display: { factor }` à la lecture des points. */
function toolbarPlaces(item: Record<string, unknown>): Array<[string, unknown]> {
  const out: Array<[string, unknown]> = [];
  for (const [id, place] of Object.entries(item)) {
    if (place && typeof place === 'object' && !Array.isArray(place)) {
      for (const [field, value] of Object.entries(place as Record<string, unknown>)) out.push([`${id}.${field}`, value]);
      continue;
    }
    out.push([id, place]);
  }
  return out;
}

function readParams(value: unknown): Partial<SchemaDoc> {
  const out: Record<string, unknown> = {};
  const whenSettings: NonNullable<SchemaDoc['whenSettings']> = [];
  const parameters: Array<Record<string, string | number | boolean | Array<string | number>>> = [];
  const defaults: Array<Record<string, unknown>> = [];
  const seen = new Set<string>();
  for (const [key, item] of expandDots(entries(value, 'params'), 'params')) {
    const test = TEST_KEY.exec(key);
    if (test) {
      const split = splitBody(item, key, whenSettings);
      if (Object.keys(split.pose).length) {
        whenSettings.push({ param: test[1], value: test[2], doc: split.pose as Partial<SchemaDoc> });
      }
      if (Object.keys(split.kept).length) defaults.push({ [key]: split.kept });
      continue;
    }
    if (key === '$base' || key === '$hidden' || key === '$toolbar') {
      readFamily(out, key, item);
      continue;
    }
    if (key === '$display' && isRecord(item) && 'factor' in item) {
      addParams(parameters, seen, '$display.factor', item.factor);
      const { factor: _factor, ...rest } = item;
      if (Object.keys(rest).length) readCategory('display', rest, 'params', false, out);
      continue;
    }
    if (key.startsWith('$')) {
      readCategory(key.slice(1), item, 'params', false, out);
      continue;
    }
    addParams(parameters, seen, key, item);
  }
  if (whenSettings.length) out.whenSettings = whenSettings;
  if (parameters.length) out.parameters = parameters;
  if (defaults.length) out.defaults = defaults;
  return out as Partial<SchemaDoc>;
}

function asList<T>(value: unknown, key: string): T[] | undefined {
  if (value === undefined) return undefined;
  if (!Array.isArray(value)) throw new SchemaLayoutError(`${key} doit être une liste`);
  return value as T[];
}

/** `$catégorie.champ` et `$catégorie: { champ }` d’un appel deviennent le champ interne. */
function normalizeItem(item: unknown): unknown {
  return item;
}

function normalizeCallArgs(args: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const dotted: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(args)) {
    if (key === '$at' || key === '$from' || key === '$to') {
      out[key] = item;
      continue;
    }
    if (key.startsWith('$')) {
      dotted[key] = item;
      continue;
    }
    if (key === 'items' && Array.isArray(item)) {
      out.items = item.map(normalizeItem);
      continue;
    }
    out[key] = item;
  }
  const expanded = expandRecord(dotted, 'appel');
  for (const [key, item] of Object.entries(expanded)) {
    if (!key.startsWith('$')) throw new SchemaLayoutError(`Clé ${key} illisible dans appel`);
    readCategory(key.slice(1), item, 'appel', true, out);
  }
  return out;
}

const BLOCK_FORM = 'un bloc de famille, par exemple `- equipement:` puis `- silhouette: { x: 1, y: 1 }`';

function rejectRoot(key: string): never {
  throw new SchemaLayoutError(`${key || 'cet item'} n’est plus un appel à la racine. Écrire ${BLOCK_FORM}.`);
}

function asBlockList(value: unknown, key: string): unknown[] {
  if (!Array.isArray(value)) rejectRoot(key);
  return value;
}

function flattenFamily(family: string, list: unknown[], ref: string): ItemSpec[] {
  return list.map((entry, index) => {
    if (typeof entry === 'string') {
      const name = entry.trim();
      if (!name) throw new SchemaLayoutError(`Nom vide dans ${family}`);
      return stampRef({ [family === 'player' && name === 'player' ? family : `${family}.${name}`]: {} }, `${ref}/${index}/${name}`);
    }
    if (!isRecord(entry)) throw new SchemaLayoutError(`Entrée illisible dans ${family}`);
    const keys = Object.keys(entry);
    if (keys.length === 1) {
      const name = keys[0];
      const body = entry[name];
      if (Array.isArray(body)) throw new SchemaLayoutError(`${family}.${name} n’est pas une liste`);
      const args = isRecord(body) ? normalizeCallArgs(body) : body == null ? {} : { name: body };
      const id = name === family ? family : `${family}.${name}`;
      return stampRef({ [id]: args }, `${ref}/${index}/${name}`);
    }
    return stampRef({ [family]: normalizeCallArgs(entry) }, `${ref}/${index}`);
  });
}

function flattenDraw(list: unknown[], ref: string): ItemSpec[] {
  return list.map((entry, index) => {
    if (typeof entry === 'string') {
      const tag = entry.trim();
      if (!isDrawTag(tag)) throw new SchemaLayoutError(`${tag || 'ce dessin'} n’est pas une balise. $draw contient rect, line, polygon, text, circle, path, ellipse, polyline ou svg.`);
      return stampRef({ [tag]: {} }, `${ref}/${index}/${tag}`);
    }
    if (!isRecord(entry) || Object.keys(entry).length !== 1) {
      throw new SchemaLayoutError('Un dessin a une seule clé : rect, line, polygon, text, circle, path, ellipse, polyline ou svg.');
    }
    const tag = Object.keys(entry)[0];
    if (!isDrawTag(tag)) {
      throw new SchemaLayoutError(`${tag} n’est pas un dessin. $draw contient rect, line, polygon, text, circle, path, ellipse, polyline ou svg.`);
    }
    const body = entry[tag];
    if (Array.isArray(body)) throw new SchemaLayoutError(`${tag} n’est pas une liste`);
    const args = isRecord(body) ? normalizeCallArgs(body) : body == null ? {} : {};
    return stampRef({ [tag]: args }, `${ref}/${index}/${tag}`);
  });
}

function flattenGroups(list: unknown[], ref: string): ItemSpec[] {
  return list.map((entry, index) => {
    if (!isRecord(entry)) throw new SchemaLayoutError('Un groupe est une map');
    const settings: Record<string, unknown> = {};
    let children: ItemSpec[] = [];
    for (const [key, value] of Object.entries(entry)) {
      if (key === 'group' || isFamily(key) || key === '$draw' || key === '$group' || key === '$repeat') {
        throw new SchemaLayoutError(`Dans un groupe, ${key} s’écrit dans items, par exemple items: puis - ${key === 'group' ? '$group' : key}:`);
      }
      if (key === 'items') {
        children = flattenItems(asBlockList(value, 'items'), `${ref}/${index}/`);
        continue;
      }
      settings[key] = value;
    }
    const args = normalizeCallArgs(settings);
    args.items = children;
    return stampRef({ group: args }, `${ref}/${index}`);
  });
}

const REPEAT_KEYS = new Set(['columns', 'rows', 'select', 'items']);

/** `$repeat` garde sa forme. Ses items sont aplatis comme une liste ordinaire. */
function flattenRepeat(value: unknown, ref: string): Record<string, unknown> {
  if (!isRecord(value)) throw new SchemaLayoutError('$repeat doit être un groupe');
  for (const key of Object.keys(value)) {
    if (!REPEAT_KEYS.has(key)) throw new SchemaLayoutError(`Clé ${key} inconnue dans $repeat`);
  }
  const columns = repeatSpan(value.columns, 'columns');
  const rows = repeatSpan(value.rows, 'rows');
  const select = value.select;
  if (select !== undefined && (typeof select !== 'string' || !/^[\w-]+$/.test(select))) {
    throw new SchemaLayoutError('$repeat.select nomme un paramètre');
  }
  const items = flattenItems(asBlockList(value.items, '$repeat.items'), `${ref}/`);
  const out: Record<string, unknown> = { columns, rows, items };
  if (typeof select === 'string') out.select = select;
  return out;
}

function repeatSpan(value: unknown, key: string): number | string {
  if (typeof value === 'number' && Number.isInteger(value) && value > 0) return value;
  if (typeof value === 'string' && /^[\w-]+$/.test(value)) return value;
  throw new SchemaLayoutError(`$repeat.${key} est un entier positif ou le nom d’un paramètre`);
}

/** Valide les blocs et produit des appels à une clé, avec leur chemin YAML. */
function flattenItems(list: unknown[], base: string): ItemSpec[] {
  const seen = new Set<string>();
  const out: ItemSpec[] = [];
  list.forEach((item, index) => {
    if (typeof item === 'string') rejectRoot(item.trim());
    if (!isRecord(item)) throw new SchemaLayoutError('Item illisible');
    const keys = Object.keys(item);
    if (keys.length !== 1) throw new SchemaLayoutError(`Un item est ${BLOCK_FORM}.`);
    const key = keys[0];
    const value = item[key];
    const ref = `${base}items/${index}/${key}`;
    const test = TEST_KEY.exec(key);
    if (test) {
      if (seen.has(key)) throw new SchemaLayoutError(`Bloc ${key} en double`);
      seen.add(key);
      const inner = flattenItems(asBlockList(value, key), `${ref}/`);
      out.push(stampRef({ [key]: inner }, ref));
      return;
    }
    if (key === '$repeat') {
      out.push(stampRef({ $repeat: flattenRepeat(value, ref) }, ref));
      return;
    }
    if (!isBlockKey(key)) rejectRoot(key);
    if (seen.has(key)) throw new SchemaLayoutError(`Bloc ${key} en double`);
    seen.add(key);
    const nested = asBlockList(value, key);
    if (key === '$group') out.push(...flattenGroups(nested, ref));
    else if (key === '$draw') out.push(...flattenDraw(nested, ref));
    else out.push(...flattenFamily(key, nested, ref));
  });
  return out;
}

/** Document aplati : `params` devient les champs internes, les paramètres et les tests. Les `$` d’un appel deviennent le champ interne. */
export function normalizeSchema(raw: unknown): SchemaDoc {
  if (!isRecord(raw)) throw new SchemaLayoutError('Document illisible');
  for (const key of Object.keys(raw)) {
    if ((RETIRED as readonly string[]).includes(key)) {
      throw new SchemaLayoutError(`${key} : regroupés dans params`);
    }
    if ((SKIPPED as readonly string[]).includes(key)) continue;
    if (!(CATEGORIES as readonly string[]).includes(key) && !(HEAD_KEYS as readonly string[]).includes(key)) {
      throw new SchemaLayoutError(`Clé ${key} hors catégorie (${CATEGORY_LIST})`);
    }
  }
  const head = readHead(raw);
  const params = readParams(raw.params);
  for (const key of Object.keys(head)) {
    if (Object.prototype.hasOwnProperty.call(params, key)) {
      throw new SchemaLayoutError(`Clé ${key} écrite deux fois`);
    }
  }
  const out: SchemaDoc = {
    ...params,
    ...head,
    version: raw.version === undefined ? undefined : String(raw.version)
  };
  const items = asList<unknown>(raw.items, 'items');
  if (items) out.items = flattenItems(items, '');
  return out;
}

export function readSchema(source: string): SchemaDoc {
  return normalizeSchema(parse(source));
}

/**
 * Réglage d’une pose. L’argument de l’appel passe devant `defaults`, du document le plus proche au plus extérieur.
 * Les noms sont essayés dans l’ordre : le premier qui porte la clé l’emporte.
 */
export function instanceSetting(
  key: string,
  args: Record<string, unknown> | undefined,
  docs: Array<Record<string, Record<string, string>>> | undefined,
  names: string[]
): unknown {
  const direct = args?.[key];
  if (direct !== undefined) return direct;
  const frames = docs || [];
  for (let i = frames.length - 1; i >= 0; i -= 1) {
    for (const name of names) {
      const value = frames[i]?.[name]?.[key];
      if (value !== undefined && value !== '') return value;
    }
  }
  return undefined;
}
