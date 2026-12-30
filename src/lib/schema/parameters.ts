import { isMap, isScalar, isSeq, parseDocument, YAMLMap, YAMLSeq } from 'yaml';
import { behaviorOf } from './behavior';
import { isDrawTag } from './blocks';
import { baseChain, namedEntry } from './family';
import { formatSchema } from './format';
import { callOf, plainItems } from './items';
import type { CallArgs, ItemSpec, LibraryEntry, SchemaDoc, SvgAsset } from './types';

const DRAWINGS = new Set(['circle', 'ellipse', 'rect', 'line', 'polyline', 'polygon', 'path']);
const TEST_KEY = /^([^=]+)=([\w.-]+)$/;
/** Le fond est posé par le moteur. Il n’est pas un choix du dialogue. */
const HIDDEN_TEST = '$render.theme';

/** Session d’affichage : élément, puis paramètre, puis valeur. */
export type ParamSession = Record<string, Record<string, string>>;

export interface ParamDecl {
  key: string;
  value: string;
}

/** Une ligne du dialogue : un paramètre d’un élément, et les valeurs rencontrées. */
export interface ParamChoice {
  element: string;
  key: string;
  names: string[];
}

export interface ResolveInput {
  entry: LibraryEntry | undefined;
  library: LibraryEntry[] | Map<string, LibraryEntry>;
  /** Clé de l’appel, par exemple `player` ou `pitch`. */
  callType: string;
  args?: CallArgs | Record<string, unknown>;
  /** Arguments des appels englobants, le plus proche d’abord. */
  parents?: Array<Record<string, string>>;
  /** `defaults` des documents, le plus extérieur d’abord. */
  docs?: Array<Record<string, Record<string, string>>>;
  session?: ParamSession;
}

interface ReadCall {
  type: string;
  args: Record<string, unknown>;
}

/** Dernier segment : `player` pour `player`, `rect` pour `pitch.rect`. */
export function leafOf(id: string | undefined): string {
  const name = id || '';
  const dot = name.lastIndexOf('.');
  return dot >= 0 ? name.slice(dot + 1) : name;
}

/** Clé `param=valeur`. Le reste du texte n’est pas un test. */
export function testOf(item: ItemSpec | undefined): { key: string; value: string; raw: string } | null {
  if (!item || typeof item !== 'object' || Array.isArray(item)) return null;
  const keys = Object.keys(item);
  if (keys.length !== 1) return null;
  const matched = TEST_KEY.exec(keys[0]);
  if (!matched) return null;
  return { key: matched[1], value: matched[2], raw: keys[0] };
}

function readCall(item: unknown): ReadCall | null {
  const call = callOf(item);
  if (!call || TEST_KEY.test(call.type)) return null;
  return { type: call.type, args: call.args as Record<string, unknown> };
}

function asLibrary(library: LibraryEntry[] | Map<string, LibraryEntry>): Map<string, LibraryEntry> {
  return library instanceof Map ? library : new Map(library.map(entry => [entry.id, entry]));
}

/** Texte d’un paramètre. Une liste s’écrit `[1, 2]`. */
export function paramText(value: unknown): string | undefined {
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (typeof value === 'string' || typeof value === 'number') return String(value);
  if (Array.isArray(value) && value.every(item => typeof item === 'string' || typeof item === 'number')) {
    return `[${value.map(item => String(item)).join(', ')}]`;
  }
  return undefined;
}

/** Nombres d’une liste écrite `[1, 2]`, `1, 2` ou `1 2`. */
export function parseNumbers(text: string): number[] {
  const raw = text.trim();
  if (!raw || raw === '[]') return [];
  const inner = raw.startsWith('[') && raw.endsWith(']') ? raw.slice(1, -1) : raw;
  const out: number[] = [];
  for (const part of inner.split(/[\s,]+/).filter(Boolean)) {
    const n = Number(part);
    if (Number.isFinite(n)) out.push(n);
  }
  return out;
}

/** Liste YAML d’entiers, triée et sans doublon. */
export function listToken(values: number[]): string {
  const unique = [...new Set(values.filter(item => Number.isFinite(item)))].sort((a, b) => a - b);
  return `[${unique.join(', ')}]`;
}

export function isListText(text: string): boolean {
  const raw = text.trim();
  return raw === '[]' || (raw.startsWith('[') && raw.endsWith(']'));
}

function textArgs(args: CallArgs | Record<string, unknown> | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!args) return out;
  for (const [key, value] of Object.entries(args)) {
    const text = paramText(value);
    if (text !== undefined) out[key] = text;
  }
  return out;
}

function findEntry(type: string, library: Map<string, LibraryEntry>, _genre = ''): LibraryEntry | undefined {
  return type ? namedEntry(library, type) : undefined;
}

/** Un seul appel sans position : l’élément reprend cet appel. `$base` ne passe pas par ici. */
function inheritance(doc: SchemaDoc): ReadCall | null {
  const items = plainItems(doc.items).filter(item => {
    const call = readCall(item);
    return Boolean(call && call.type !== 'svg' && !DRAWINGS.has(call.type));
  });
  if (items.length !== 1) return null;
  const call = readCall(items[0]);
  if (!call) return null;
  const args = call.args;
  if (args.x !== undefined || args.y !== undefined || args.p !== undefined || args.w !== undefined || args.h !== undefined) return null;
  return call;
}

function lineage(entry: LibraryEntry | undefined, library: Map<string, LibraryEntry>): LibraryEntry[] {
  return baseChain(entry, library);
}

function pushName(names: string[], name: string) {
  if (name && !names.includes(name)) names.push(name);
}

/** Paramètres déclarés, la base d’abord. La valeur de l’élément l’emporte sur celle de sa base. */
export function declaredParams(entry: LibraryEntry | undefined, library: LibraryEntry[] | Map<string, LibraryEntry>): ParamDecl[] {
  const names = asLibrary(library);
  const map = new Map<string, string>();
  for (const step of lineage(entry, names).reverse()) {
    for (const item of step.doc.parameters || []) {
      if (!item || typeof item !== 'object') continue;
      for (const [key, value] of Object.entries(item)) {
        const text = paramText(value);
        if (text !== undefined) map.set(key, text);
      }
    }
  }
  return [...map.entries()].map(([key, value]) => ({ key, value }));
}

function collectTests(items: ItemSpec[] | undefined, bucket: Map<string, string[]>) {
  for (const item of items || []) {
    const test = testOf(item);
    if (!test) continue;
    const body = item[test.raw];
    if (test.key === 'angle') {
      if (Array.isArray(body)) collectTests(body as ItemSpec[], bucket);
      continue;
    }
    if (!bucket.has(test.key)) bucket.set(test.key, []);
    pushName(bucket.get(test.key) || [], test.value);
    if (Array.isArray(body)) collectTests(body as ItemSpec[], bucket);
  }
}

/** Valeurs trouvées dans les clés `p=v` de `items` et de `defaults`, avec la lignée. */
export function paramChoices(entry: LibraryEntry | undefined, library: LibraryEntry[] | Map<string, LibraryEntry>): Array<{ key: string; names: string[] }> {
  const names = asLibrary(library);
  const bucket = new Map<string, string[]>();
  for (const step of lineage(entry, names).reverse()) {
    collectTests(step.doc.items, bucket);
    for (const item of step.doc.defaults || []) {
      const test = testOf(item as ItemSpec);
      if (!test || test.key === HIDDEN_TEST) continue;
      if (!bucket.has(test.key)) bucket.set(test.key, []);
      pushName(bucket.get(test.key) || [], test.value);
    }
    for (const rule of step.doc.whenSettings || []) {
      if (!rule.param || rule.param === HIDDEN_TEST) continue;
      if (!bucket.has(rule.param)) bucket.set(rule.param, []);
      pushName(bucket.get(rule.param) || [], rule.value);
    }
  }
  return [...bucket.entries()].filter(([, list]) => list.length).map(([key, list]) => ({ key, names: list }));
}

function linkArgs(_entry: LibraryEntry | undefined, _library: Map<string, LibraryEntry>): Record<string, string> {
  return {};
}

function matchKeys(entry: LibraryEntry | undefined, callType: string, library: Map<string, LibraryEntry>): string[] {
  const keys: string[] = [];
  const push = (key: string) => {
    if (key && !keys.includes(key)) keys.push(key);
  };
  for (const step of lineage(entry, library)) {
    push(step.id);
    push(leafOf(step.id));
  }
  push(callType);
  const head = callType.split('.')[0] || '';
  if (head !== callType) push(head);
  return keys;
}

function fromMaps(maps: Array<Record<string, Record<string, string>>> | undefined, keys: string[], param: string): string | undefined {
  for (const map of maps || []) {
    for (const key of keys) {
      const value = map[key]?.[param];
      if (value !== undefined && value !== '') return value;
    }
  }
  return undefined;
}

function parentParam(parents: Array<Record<string, string>> | undefined, key: string): string | undefined {
  const direct = (parents || []).find(frame => frame[key] !== undefined);
  if (direct) return direct[key];
  if (key === 'post' || key === 'net') {
    const painted = (parents || []).find(frame => frame.goal !== undefined);
    if (painted) return painted.goal;
  }
  return undefined;
}

function resolvedParam(input: ResolveInput, param: ParamDecl, call: Record<string, string>, links: Record<string, string>, keys: string[]): { value: string; held: boolean } {
  if (call[param.key] !== undefined) return { value: call[param.key], held: true };
  if (links[param.key] !== undefined) return { value: links[param.key], held: true };
  const parent = parentParam(input.parents, param.key);
  if (parent !== undefined) return { value: parent, held: true };
  const documented = fromMaps(input.docs, keys, param.key);
  if (documented !== undefined) return { value: documented, held: true };
  const session = fromMaps(input.session ? [input.session] : [], keys, param.key);
  if (session !== undefined) return { value: session, held: true };
  return { value: param.value, held: false };
}

/** Valeur retenue : appel, héritage, appels englobants, defaults, session, déclaration. */
export function resolveParams(input: ResolveInput): Record<string, string> {
  const library = asLibrary(input.library);
  const declared = declaredParams(input.entry, library);
  const links = linkArgs(input.entry, library);
  const call = textArgs(input.args);
  const keys = matchKeys(input.entry, input.callType, library);
  const out: Record<string, string> = {};
  for (const param of declared) out[param.key] = resolvedParam(input, param, call, links, keys).value;
  return out;
}

/** Paramètres posés hors déclaration. Le thème ne doit pas les recouvrir. */
export function heldParams(input: ResolveInput): Record<string, string> {
  const library = asLibrary(input.library);
  const declared = declaredParams(input.entry, library);
  const links = linkArgs(input.entry, library);
  const call = textArgs(input.args);
  const keys = matchKeys(input.entry, input.callType, library);
  const out: Record<string, string> = {};
  for (const param of declared) {
    const next = resolvedParam(input, param, call, links, keys);
    if (next.held) out[param.key] = next.value;
  }
  return out;
}

/** Déplie les tests de `items`. Les conditions s’ajoutent. Un test non vérifié disparaît. */
export function activeItems(items: ItemSpec[] | undefined, params: Record<string, string>): ItemSpec[] {
  const out: ItemSpec[] = [];
  for (const item of items || []) {
    const test = testOf(item);
    if (!test) {
      out.push(item);
      continue;
    }
    const body = item[test.raw];
    if (!Array.isArray(body) || params[test.key] !== test.value) continue;
    out.push(...activeItems(body as ItemSpec[], params));
  }
  return out;
}

function takeDefaults(body: unknown, params: Record<string, string>, out: Record<string, string>) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return;
  for (const [key, value] of Object.entries(body as Record<string, unknown>)) {
    const test = TEST_KEY.exec(key);
    if (test) {
      if (params[test[1]] === test[2]) takeDefaults(value, params, out);
      continue;
    }
    const text = paramText(value);
    if (text !== undefined) out[key] = text;
  }
}

/** Maps `p=v` de `defaults` dont le test est vrai. Un test imbriqué, comme `mode=dark`, s’ajoute. La lignée part de la base : l’enfant recouvre. */
export function paramValues(entry: LibraryEntry | undefined, params: Record<string, string>, library: LibraryEntry[] | Map<string, LibraryEntry>): Record<string, string> {
  const names = asLibrary(library);
  const out: Record<string, string> = {};
  for (const step of lineage(entry, names).reverse()) {
    for (const item of step.doc.defaults || []) {
      const test = testOf(item as ItemSpec);
      if (!test || params[test.key] !== test.value) continue;
      takeDefaults((item as Record<string, unknown>)[test.raw], params, out);
    }
  }
  return out;
}

/** Champs simples des groupes de `params`, par le chemin qui précède le dernier point. `pitch.shape` règle un appel `pitch`. */
export function callDefaults(doc: SchemaDoc | null | undefined): Record<string, Record<string, string>> {
  const out: Record<string, Record<string, string>> = {};
  for (const item of doc?.parameters || []) {
    if (!item || typeof item !== 'object') continue;
    for (const [path, value] of Object.entries(item)) {
      const cut = path.lastIndexOf('.');
      const text = paramText(value);
      if (cut <= 0 || text === undefined) continue;
      const element = path.slice(0, cut);
      const field = path.slice(cut + 1);
      if (!field) continue;
      const args = out[element] || {};
      if (args[field] !== undefined) continue;
      args[field] = text;
      out[element] = args;
    }
  }
  return out;
}

/** Premier dessin dont chaque condition `when` est vraie. Sans condition, le dessin est pris. */
export function pickAsset(assets: SvgAsset[] | undefined, params: Record<string, string>): SvgAsset | undefined {
  return (assets || []).find(asset => Object.entries(asset.when || {}).every(([key, value]) => params[key] === value));
}

/** Angle le plus proche parmi des pas, en degrés, ramené à [0, 360). */
export function snapAngle(value: string, steps: number[]): string {
  const raw = Number(value);
  if (!Number.isFinite(raw) || !steps.length) return value;
  const turn = ((raw % 360) + 360) % 360;
  let best = ((steps[0] % 360) + 360) % 360;
  let gap = 360;
  for (const step of steps) {
    const at = ((step % 360) + 360) % 360;
    let delta = Math.abs(turn - at);
    if (delta > 180) delta = 360 - delta;
    if (delta < gap) {
      gap = delta;
      best = at;
    }
  }
  return String(best);
}

function placedEntry(call: ReadCall, library: Map<string, LibraryEntry>, genre: string): LibraryEntry | undefined {
  const name = call.args.name;
  if (typeof name === 'string' || typeof name === 'number') {
    const named = findEntry(String(name), library, call.type);
    if (named && behaviorOf(named.doc, library).insert === 'field') return named;
  }
  return findEntry(call.type, library, genre);
}

function isLink(doc: SchemaDoc, call: ReadCall): boolean {
  const link = inheritance(doc);
  if (!link || link.type !== call.type) return false;
  const args = call.args;
  return args.x === undefined && args.y === undefined && args.p === undefined && args.w === undefined && args.h === undefined;
}

function addChoice(rows: Map<string, ParamChoice>, element: string, choice: { key: string; names: string[] }) {
  if (!element || !choice.names.length) return;
  const id = `${element}\0${choice.key}`;
  const existing = rows.get(id);
  if (!existing) {
    rows.set(id, { element, key: choice.key, names: [...choice.names] });
    return;
  }
  for (const name of choice.names) pushName(existing.names, name);
}

/** Paires (élément, paramètre, valeurs) du schéma ouvert, pour les dialogues. */
export function documentChoices(doc: SchemaDoc, library: LibraryEntry[] | Map<string, LibraryEntry>, elementId = ''): ParamChoice[] {
  const names = asLibrary(library);
  const rows = new Map<string, ParamChoice>();
  const seen = new Set<string>();
  const id = elementId || doc.id || '';
  const self = id ? findEntry(id, names) : undefined;
  if (self) {
    const link = inheritance(self.doc);
    const element = link?.type || leafOf(self.id);
    for (const choice of paramChoices(self, names)) addChoice(rows, element, choice);
  }

  const consider = (call: ReadCall, genre: string, source: SchemaDoc) => {
    if (call.type === 'svg' || DRAWINGS.has(call.type) || isLink(source, call)) return;
    const entry = placedEntry(call, names, genre);
    const mark = `${call.type}:${entry?.id || ''}`;
    if (seen.has(mark)) return;
    seen.add(mark);
    for (const choice of paramChoices(entry, names)) addChoice(rows, call.type, choice);
    if (entry) visit(entry.doc);
  };

  const visitItems = (source: SchemaDoc, genre: string, items: ItemSpec[] | undefined) => {
    for (const item of items || []) {
      const test = testOf(item);
      if (test && Array.isArray(item[test.raw])) {
        visitItems(source, genre, item[test.raw] as unknown as ItemSpec[]);
        continue;
      }
      if (item && typeof item === 'object' && '$repeat' in item) {
        const body = (item as { $repeat?: { items?: ItemSpec[] } }).$repeat;
        if (Array.isArray(body?.items)) visitItems(source, genre, body.items);
        continue;
      }
      const call = readCall(item);
      if (call) consider(call, genre, source);
    }
  };

  const visit = (source: SchemaDoc) => {
    visitItems(source, '', source.items);
  };
  visit(doc);
  return [...rows.values()];
}

function entryKey(node: unknown): string {
  if (!isMap(node) || node.items.length !== 1 || !isScalar(node.items[0]?.key)) return '';
  return String(node.items[0].key.value ?? '');
}

/** Écrit `type.champ` dans `params`. Une valeur vide retire la clé. Le reste de la liste n’est pas réécrit. */
export function writeDefaults(source: string, type: string, key: string, value: string): string {
  if (!/^[\w.-]+$/.test(type) || !/^[\w-]+$/.test(key)) return source;
  if (value.includes('\n')) return source;
  const doc = parseDocument(source);
  if (doc.errors.length || !isMap(doc.contents)) return source;
  let params = doc.contents.get('params', true);
  if (!isSeq(params)) {
    if (!value) return source;
    params = new YAMLSeq();
    doc.contents.set('params', params);
  }
  const dotted = `${type}.${key}`;
  const group = params.items.find(item => entryKey(item) === type);
  const body = isMap(group) ? group.get(type, true) : undefined;
  if (!value) {
    if (isMap(body)) {
      body.delete(key);
      if (!body.items.length) {
        const index = params.items.indexOf(group as YAMLMap);
        if (index >= 0) params.items.splice(index, 1);
      }
    }
    const dot = params.items.findIndex(item => entryKey(item) === dotted);
    if (dot >= 0) params.items.splice(dot, 1);
    if (!params.items.length) doc.contents.delete('params');
  } else if (isMap(body)) {
    body.set(key, doc.createNode(value));
    const dot = params.items.findIndex(item => entryKey(item) === dotted);
    if (dot >= 0) params.items.splice(dot, 1);
  } else {
    const dot = params.items.findIndex(item => entryKey(item) === dotted);
    if (dot >= 0 && isMap(params.items[dot])) params.items[dot].set(dotted, doc.createNode(value));
    else {
      const entry = new YAMLMap();
      entry.set(dotted, doc.createNode(value));
      params.items.push(entry);
    }
  }
  let next = doc.toString({ collectionStyle: 'any', lineWidth: 0 });
  if (!next.endsWith('\n')) next += '\n';
  return formatSchema(next);
}

/** Écrit un paramètre d’auteur `champ` dans `params`. Une valeur vide retire la clé. */
export function writeParam(source: string, key: string, value: string): string {
  if (!/^[\w-]+$/.test(key) || value.includes('\n')) return source;
  const doc = parseDocument(source);
  if (doc.errors.length || !isMap(doc.contents)) return source;
  let params = doc.contents.get('params', true);
  if (!isSeq(params)) {
    if (!value) return source;
    params = new YAMLSeq();
    doc.contents.set('params', params);
  }
  const index = params.items.findIndex(item => entryKey(item) === key);
  if (!value) {
    if (index >= 0) params.items.splice(index, 1);
    if (!params.items.length) doc.contents.delete('params');
  } else if (index >= 0 && isMap(params.items[index])) {
    params.items[index].set(key, doc.createNode(value));
  } else {
    const entry = new YAMLMap();
    entry.set(key, doc.createNode(value));
    params.items.push(entry);
  }
  let next = doc.toString({ collectionStyle: 'any', lineWidth: 0 });
  if (!next.endsWith('\n')) next += '\n';
  return formatSchema(next);
}

/** Taille d’affichage d’une catégorie posée. `player` et `player.arms` sont distinctes. */
export interface DisplayCategory {
  id: string;
  width?: number;
  height?: number;
}

function pixelOf(value: unknown): number | undefined {
  const n = typeof value === 'number' ? value : typeof value === 'string' && value.trim() ? Number(value) : NaN;
  return Number.isFinite(n) && n > 0 ? n : undefined;
}

function pixelSize(doc: Partial<SchemaDoc> | undefined): { width?: number; height?: number } {
  return { width: pixelOf(doc?.['display-w']), height: pixelOf(doc?.['display-h']) };
}

/** Catégorie de cet appel. Un test qui fixe `$display` ajoute sa valeur, par exemple `player.arms`. */
export function instanceDisplayCategory(
  entry: LibraryEntry | undefined,
  library: LibraryEntry[] | Map<string, LibraryEntry>,
  params: Record<string, string>
): DisplayCategory | null {
  if (!entry) return null;
  const head = entry.id.split('.')[0] || '';
  if (head === 'pitch') return null;
  const names = asLibrary(library);
  let width: number | undefined;
  let height: number | undefined;
  const rules: Array<{ value: string }> = [];
  for (const step of lineage(entry, names).reverse()) {
    const size = pixelSize(step.doc);
    if (size.width !== undefined) width = size.width;
    if (size.height !== undefined) height = size.height;
    for (const rule of step.doc.whenSettings || []) {
      if (params[rule.param] !== rule.value) continue;
      const extra = pixelSize(rule.doc);
      if (extra.width === undefined && extra.height === undefined) continue;
      if (extra.width !== undefined) width = extra.width;
      if (extra.height !== undefined) height = extra.height;
      rules.push(rule);
    }
  }
  if (width === undefined && height === undefined) return null;
  const last = rules[rules.length - 1];
  return { id: last ? `${entry.id}.${last.value}` : entry.id, width, height };
}

/** Catégories d’affichage des objets posés, y compris dans un groupe ou une composition. */
export function displayCategories(doc: SchemaDoc, library: LibraryEntry[] | Map<string, LibraryEntry>): DisplayCategory[] {
  const names = asLibrary(library);
  const defaults = callDefaults(doc);
  const found = new Map<string, DisplayCategory>();
  const visit = (items: ItemSpec[] | undefined, stack: string[]) => {
    for (const item of items || []) {
      const test = testOf(item);
      if (test) {
        const body = item[test.raw];
        if (Array.isArray(body)) visit(body as ItemSpec[], stack);
        continue;
      }
      if (item && typeof item === 'object' && '$repeat' in item) {
        const body = (item as { $repeat?: { items?: ItemSpec[] } }).$repeat;
        if (Array.isArray(body?.items)) visit(body.items, stack);
        continue;
      }
      const call = callOf(item);
      if (!call || call.type === 'svg' || call.type === '$draw' || isDrawTag(call.type)) continue;
      if (call.type === 'group') {
        if (Array.isArray(call.args.items)) visit(call.args.items as ItemSpec[], stack);
        continue;
      }
      const entry = namedEntry(names, call.type);
      if (!entry) continue;
      const params = resolveParams({
        entry,
        library: names,
        callType: call.type,
        args: call.args,
        docs: [defaults]
      });
      const category = instanceDisplayCategory(entry, names, params);
      if (category && !found.has(category.id)) found.set(category.id, category);
      if (entry.doc.items && !stack.includes(entry.id)) visit(entry.doc.items, [...stack, entry.id]);
    }
  };
  visit(doc.items, []);
  return [...found.values()];
}

/** Onze pas. Le milieu, 1, est la taille du composant. */
export const DISPLAY_FACTORS = [0.5, 0.6, 0.7, 0.8, 0.9, 1, 1.1, 1.2, 1.3, 1.4, 1.5] as const;

/** Un pas de la rangée. Une autre valeur n’est pas un facteur. */
export function factorStep(value: unknown): number | undefined {
  const n = typeof value === 'number' ? value : typeof value === 'string' && value.trim() ? Number(value) : NaN;
  if (!Number.isFinite(n)) return undefined;
  return DISPLAY_FACTORS.find(step => Math.abs(step - n) < 0.001);
}

/** Facteur écrit `type.$display.factor`. Absent ou 1 : la taille du composant. */
export function displayFactor(doc: SchemaDoc | null | undefined, category: string): number | undefined {
  const key = `${category}.$display.factor`;
  for (const item of doc?.parameters || []) {
    if (!item || typeof item !== 'object') continue;
    const step = factorStep((item as Record<string, unknown>)[key]);
    if (step !== undefined && step !== 1) return step;
  }
  return undefined;
}

/** Facteur global du schéma, écrit `$display.factor`. Absent ou 1 : aucun changement. */
export function schemaFactor(doc: SchemaDoc | null | undefined): number | undefined {
  for (const item of doc?.parameters || []) {
    if (!item || typeof item !== 'object') continue;
    const step = factorStep((item as Record<string, unknown>)['$display.factor']);
    if (step !== undefined && step !== 1) return step;
  }
  return undefined;
}

/** Écrit ou retire `$display.factor`. 1 et une valeur vide retirent la clé. */
export function writeSchemaFactor(source: string, value: string): string {
  return writeFactorKey(source, '$display.factor', value);
}

/** Écrit ou retire `category.$display.factor`. 1 et une valeur vide retirent la clé. */
export function writeDisplayFactor(source: string, category: string, value: string): string {
  if (!/^[\w.-]+$/.test(category)) return source;
  return writeFactorKey(source, `${category}.$display.factor`, value);
}

function writeFactorKey(source: string, dotted: string, value: string): string {
  const trimmed = value.trim();
  const step = trimmed ? factorStep(trimmed) : 1;
  if (trimmed && step === undefined) return source;
  const doc = parseDocument(source);
  if (doc.errors.length || !isMap(doc.contents)) return source;
  let params = doc.contents.get('params', true);
  if (!isSeq(params)) {
    if (!trimmed || step === 1) return source;
    params = new YAMLSeq();
    doc.contents.set('params', params);
  }
  const index = params.items.findIndex(item => entryKey(item) === dotted);
  if (!trimmed || step === 1) {
    if (index >= 0) params.items.splice(index, 1);
    if (!params.items.length) doc.contents.delete('params');
  } else if (index >= 0 && isMap(params.items[index])) {
    params.items[index].set(dotted, doc.createNode(step));
  } else {
    const entry = new YAMLMap();
    entry.set(dotted, doc.createNode(step));
    params.items.push(entry);
  }
  let next = doc.toString({ collectionStyle: 'any', lineWidth: 0 });
  if (!next.endsWith('\n')) next += '\n';
  return formatSchema(next);
}
