import { Document, YAMLMap, YAMLSeq, Scalar } from 'yaml';
import { derived, writable } from 'svelte/store';
import { ACTION_SPEED, type ActionSpeed } from './play';
import type { ParamChoice, ParamSession } from './parameters';
import type { LineDash, ShapeStyle } from './shapeStyle';
import type { LibraryEntry } from './types';

const KEY = 'fccn-settings';
const LEGACY = 'fccn-view-params';
const ID = /^[\w.-]+$/;
const ARG_KEY = /^[\w-]+$/;
const ARG_TEXT = /^[\w.-]+$/;

/** Un item de la barre : une clé, l'identifiant de l'élément. `name` surcharge le libellé. */
export type ToolbarCall = Record<string, Record<string, string | number>>;

export interface ToolbarCategory {
  name: string;
  /** Sans items, la catégorie prend chaque élément `prefix.*`. */
  prefix?: string;
  /** Chaque item est décliné pour toutes les valeurs de ces paramètres. */
  vary?: string[];
  items: ToolbarCall[];
}

/** Minimums d'affichage, en pixels CSS. Une clé absente n'impose rien. */
export interface VisibilityFloor {
  line?: number;
  text?: number;
  token?: number;
}

/** Minimums par surface. L'impression les lit à 96 pixels par pouce. */
export interface VisibilitySettings {
  schema: VisibilityFloor;
  thumb: VisibilityFloor;
  print: VisibilityFloor;
}

export const DEFAULT_VISIBILITY: VisibilitySettings = {
  schema: { line: 1.5, text: 11, token: 18 },
  thumb: { line: 1, token: 4 },
  print: { line: 1.5, text: 10, token: 16 }
};

export interface AppSettings {
  params: ParamSession;
  toolbar: ToolbarCategory[];
  styles: ShapeStyle[];
  /** Vitesses des gestes, en m/s. */
  speed: ActionSpeed;
  visibility: VisibilitySettings;
}

const EMPTY: AppSettings = {
  params: {},
  toolbar: [],
  styles: [],
  speed: { ...ACTION_SPEED },
  visibility: {
    schema: { ...DEFAULT_VISIBILITY.schema },
    thumb: { ...DEFAULT_VISIBILITY.thumb },
    print: { ...DEFAULT_VISIBILITY.print }
  }
};

const SPEED_KEYS = ['run', 'dribble', 'pass', 'shoot'] as const;

function readSpeed(value: unknown): ActionSpeed | null {
  const speed = { ...ACTION_SPEED };
  if (value === undefined) return speed;
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const raw = value as Record<string, unknown>;
  for (const key of Object.keys(raw)) {
    if (!(SPEED_KEYS as readonly string[]).includes(key)) return null;
  }
  for (const key of SPEED_KEYS) {
    if (raw[key] === undefined) continue;
    const item = raw[key];
    if (typeof item !== 'number' || !Number.isFinite(item) || item <= 0) return null;
    speed[key] = item;
  }
  return speed;
}

const FLOOR_KEYS = ['line', 'text', 'token'] as const;
const SURFACES = ['schema', 'thumb', 'print'] as const;

/** Minimums d'une surface : la valeur du document remplace celle de l'application. */
export function seenFloor(base: VisibilityFloor, over?: VisibilityFloor | null): VisibilityFloor {
  const floor = copyFloor(base);
  if (over?.line) floor.line = over.line;
  if (over?.text) floor.text = over.text;
  if (over?.token) floor.token = over.token;
  return floor;
}

function copyFloor(floor: VisibilityFloor): VisibilityFloor {
  return {
    ...(floor.line ? { line: floor.line } : {}),
    ...(floor.text ? { text: floor.text } : {}),
    ...(floor.token ? { token: floor.token } : {})
  };
}

function readFloor(value: unknown, fallback: VisibilityFloor): VisibilityFloor | null {
  if (value === undefined) return copyFloor(fallback);
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const raw = value as Record<string, unknown>;
  if (Object.keys(raw).some(key => !(FLOOR_KEYS as readonly string[]).includes(key))) return null;
  const floor: VisibilityFloor = {};
  for (const key of FLOOR_KEYS) {
    if (raw[key] === undefined) continue;
    const item = raw[key];
    if (typeof item !== 'number' || !Number.isFinite(item) || item <= 0) return null;
    floor[key] = item;
  }
  return floor;
}

function readVisibility(value: unknown): VisibilitySettings | null {
  if (value === undefined) {
    return {
      schema: copyFloor(DEFAULT_VISIBILITY.schema),
      thumb: copyFloor(DEFAULT_VISIBILITY.thumb),
      print: copyFloor(DEFAULT_VISIBILITY.print)
    };
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const raw = value as Record<string, unknown>;
  if (Object.keys(raw).some(key => !(SURFACES as readonly string[]).includes(key))) return null;
  const schema = readFloor(raw.schema, DEFAULT_VISIBILITY.schema);
  const thumb = readFloor(raw.thumb, DEFAULT_VISIBILITY.thumb);
  const printed = readFloor(raw.print, DEFAULT_VISIBILITY.print);
  if (!schema || !thumb || !printed) return null;
  return { schema, thumb, print: printed };
}

function writeFloor(floor: VisibilityFloor): YAMLMap {
  const node = new YAMLMap();
  if (floor.line) node.set('line', floor.line);
  if (floor.text) node.set('text', floor.text);
  if (floor.token) node.set('token', floor.token);
  node.flow = true;
  return node;
}

const DASHES = new Set<LineDash>(['plein', 'pointille', 'tirets', 'tiret-point']);

function readLabel(value: string): string | null {
  const text = value.trim();
  if (!text || text.length > 80 || /[\u0000-\u001f]/.test(text)) return null;
  return text;
}

function readCall(item: unknown): ToolbarCall | null {
  if (typeof item === 'string') {
    if (!ID.test(item)) return null;
    return { [item]: {} };
  }
  if (!item || typeof item !== 'object' || Array.isArray(item)) return null;
  const keys = Object.keys(item);
  if (keys.length !== 1 || !ID.test(keys[0])) return null;
  const raw = (item as Record<string, unknown>)[keys[0]];
  if (raw == null) return { [keys[0]]: {} };
  if (typeof raw !== 'object' || Array.isArray(raw)) return null;
  const body: Record<string, string | number> = {};
  for (const [key, value] of Object.entries(raw)) {
    if (!ARG_KEY.test(key)) return null;
    if (key === 'name') {
      if (typeof value !== 'string') return null;
      const label = readLabel(value);
      if (label === null) return null;
      body.name = label;
      continue;
    }
    if (typeof value === 'number') {
      if (!Number.isFinite(value)) return null;
      body[key] = value;
      continue;
    }
    if (typeof value !== 'string' || !ARG_TEXT.test(value)) return null;
    body[key] = value;
  }
  return { [keys[0]]: body };
}

function readVary(value: unknown): string[] | null {
  const source = typeof value === 'string' ? [value] : value;
  if (!Array.isArray(source) || !source.length) return null;
  const names: string[] = [];
  for (const item of source) {
    if (typeof item !== 'string' || !ARG_KEY.test(item) || names.includes(item)) return null;
    names.push(item);
  }
  return names;
}

function readToolbar(value: unknown): ToolbarCategory[] | null {
  if (!Array.isArray(value)) return null;
  const toolbar: ToolbarCategory[] = [];
  for (const category of value) {
    if (!category || typeof category !== 'object' || Array.isArray(category)) return null;
    const raw = category as Record<string, unknown>;
    if (Object.keys(raw).some(key => key !== 'name' && key !== 'prefix' && key !== 'vary' && key !== 'items')) return null;
    if (typeof raw.name !== 'string') return null;
    const name = readLabel(raw.name);
    if (name === null) return null;
    let prefix: string | undefined;
    if (raw.prefix !== undefined) {
      if (typeof raw.prefix !== 'string' || !ID.test(raw.prefix)) return null;
      prefix = raw.prefix;
    }
    let vary: string[] | undefined;
    if (raw.vary !== undefined) {
      const names = readVary(raw.vary);
      if (!names) return null;
      vary = names;
    }
    const source = raw.items === undefined ? [] : raw.items;
    if (!Array.isArray(source)) return null;
    const items: ToolbarCall[] = [];
    for (const item of source) {
      const call = readCall(item);
      if (!call) return null;
      items.push(call);
    }
    toolbar.push({ name, ...(prefix ? { prefix } : {}), ...(vary ? { vary } : {}), items });
  }
  return toolbar;
}

function readColor(value: unknown): string | null {
  if (typeof value !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(value)) return null;
  return value.toLowerCase();
}

function readStyles(value: unknown): ShapeStyle[] | null {
  if (value === undefined) return [];
  if (!Array.isArray(value)) return null;
  const styles: ShapeStyle[] = [];
  for (const item of value) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return null;
    const raw = item as Record<string, unknown>;
    if (Object.keys(raw).some(key => key !== 'name' && key !== 'fill' && key !== 'fillOpacity' && key !== 'stroke' && key !== 'strokeWidth' && key !== 'dash')) return null;
    if (raw.fill !== null && readColor(raw.fill) === null) return null;
    if (typeof raw.fillOpacity !== 'number' || raw.fillOpacity < 0 || raw.fillOpacity > 1) return null;
    if (raw.stroke !== null && readColor(raw.stroke) === null) return null;
    if (typeof raw.strokeWidth !== 'number' || !Number.isFinite(raw.strokeWidth) || raw.strokeWidth < 0) return null;
    if (typeof raw.dash !== 'string' || !DASHES.has(raw.dash as LineDash)) return null;
    styles.push({
      fill: raw.fill === null ? null : readColor(raw.fill),
      fillOpacity: raw.fillOpacity,
      stroke: raw.stroke === null ? null : readColor(raw.stroke),
      strokeWidth: raw.strokeWidth,
      dash: raw.dash as LineDash
    });
  }
  return styles;
}

/** Document de réglages. `null` si la forme n'est pas la sienne. Un ancien `hidden` est ignoré. */
export function readSettings(value: unknown): AppSettings | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const raw = value as Record<string, unknown>;
  if (Object.keys(raw).some(key => key !== 'params' && key !== 'toolbar' && key !== 'styles' && key !== 'hidden' && key !== 'speed' && key !== 'visibility')) return null;
  const params: ParamSession = {};
  if (raw.params !== undefined) {
    if (!raw.params || typeof raw.params !== 'object' || Array.isArray(raw.params)) return null;
    for (const [element, bag] of Object.entries(raw.params)) {
      if (!ID.test(element)) return null;
      if (!bag || typeof bag !== 'object' || Array.isArray(bag)) return null;
      const next: Record<string, string> = {};
      for (const [key, item] of Object.entries(bag)) {
        if (!ARG_KEY.test(key) || typeof item !== 'string' || !item || !ARG_TEXT.test(item)) return null;
        next[key] = item;
      }
      if (Object.keys(next).length) params[element] = next;
    }
  }
  const toolbar = raw.toolbar === undefined ? [] : readToolbar(raw.toolbar);
  if (!toolbar) return null;
  const styles = readStyles(raw.styles);
  if (!styles) return null;
  const speed = readSpeed(raw.speed);
  if (!speed) return null;
  const visibility = readVisibility(raw.visibility);
  if (!visibility) return null;
  return { params, toolbar, styles, speed, visibility };
}

/** YAML du fichier de réglages. Un item sans argument tient sur `- object.cone`. */
export function formatSettings(settings: AppSettings): string {
  const doc = new Document();
  const root = new YAMLMap();
  root.set('params', settings.params);
  const speed = new YAMLMap();
  speed.set('run', settings.speed.run);
  speed.set('dribble', settings.speed.dribble);
  speed.set('pass', settings.speed.pass);
  speed.set('shoot', settings.speed.shoot);
  root.set('speed', speed);
  const visibility = new YAMLMap();
  visibility.set('schema', writeFloor(settings.visibility.schema));
  visibility.set('thumb', writeFloor(settings.visibility.thumb));
  visibility.set('print', writeFloor(settings.visibility.print));
  root.set('visibility', visibility);
  const toolbar = new YAMLSeq();
  for (const category of settings.toolbar) {
    const cat = new YAMLMap();
    cat.set('name', category.name);
    if (category.prefix) cat.set('prefix', category.prefix);
    if (category.vary?.length === 1) cat.set('vary', category.vary[0]);
    else if (category.vary?.length) {
      const vary = new YAMLSeq();
      vary.flow = true;
      for (const name of category.vary) vary.add(name);
      cat.set('vary', vary);
    }
    if (!category.items.length) {
      toolbar.add(cat);
      continue;
    }
    const items = new YAMLSeq();
    for (const item of category.items) {
      const key = Object.keys(item)[0];
      const body = item[key] || {};
      const args = Object.keys(body);
      if (!key || !args.length) {
        items.add(new Scalar(key));
        continue;
      }
      const call = new YAMLMap();
      const values = new YAMLMap();
      values.flow = true;
      for (const arg of args) values.set(arg, body[arg]);
      call.set(key, values);
      items.add(call);
    }
    cat.set('items', items);
    toolbar.add(cat);
  }
  root.set('toolbar', toolbar);
  if (settings.styles.length) {
    const styles = new YAMLSeq();
    for (const style of settings.styles) {
      const node = new YAMLMap();
      node.set('fill', style.fill);
      node.set('fillOpacity', style.fillOpacity);
      node.set('stroke', style.stroke);
      node.set('strokeWidth', style.strokeWidth);
      node.set('dash', style.dash);
      styles.add(node);
    }
    root.set('styles', styles);
  }
  doc.contents = root;
  let next = doc.toString({ lineWidth: 0 });
  if (!next.endsWith('\n')) next += '\n';
  return next;
}

function readLegacy(value: unknown): ParamSession {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const params: ParamSession = {};
  for (const [element, bag] of Object.entries(value)) {
    if (!ID.test(element) || !bag || typeof bag !== 'object' || Array.isArray(bag)) continue;
    const next: Record<string, string> = {};
    for (const [key, item] of Object.entries(bag)) {
      if (ARG_KEY.test(key) && typeof item === 'string' && item && ARG_TEXT.test(item)) next[key] = item;
    }
    if (Object.keys(next).length) params[element] = next;
  }
  return params;
}

function copySettings(value: AppSettings): AppSettings {
  const params: ParamSession = {};
  for (const [element, bag] of Object.entries(value.params)) params[element] = { ...bag };
  return {
    params,
    speed: { ...ACTION_SPEED, ...value.speed },
    visibility: {
      schema: copyFloor(value.visibility?.schema || DEFAULT_VISIBILITY.schema),
      thumb: copyFloor(value.visibility?.thumb || DEFAULT_VISIBILITY.thumb),
      print: copyFloor(value.visibility?.print || DEFAULT_VISIBILITY.print)
    },
    styles: (value.styles || []).map(style => ({ ...style })),
    toolbar: value.toolbar.map(category => ({
      name: category.name,
      ...(category.prefix ? { prefix: category.prefix } : {}),
      ...(category.vary?.length ? { vary: [...category.vary] } : {}),
      items: category.items.map(item => {
        const key = Object.keys(item)[0];
        return { [key]: { ...item[key] } };
      })
    }))
  };
}

function loadSettings(): AppSettings {
  if (typeof sessionStorage === 'undefined') return copySettings(EMPTY);
  try {
    const raw = sessionStorage.getItem(KEY);
    const current = raw ? readSettings(JSON.parse(raw)) : copySettings(EMPTY);
    if (!current) return copySettings(EMPTY);
    if (!Object.keys(current.params).length && !current.toolbar.length && !current.styles.length) {
      const legacy = readLegacy(JSON.parse(sessionStorage.getItem(LEGACY) || 'null'));
      if (Object.keys(legacy).length) {
        sessionStorage.removeItem(LEGACY);
        return copySettings({ params: legacy, toolbar: [], styles: [], speed: { ...ACTION_SPEED }, visibility: EMPTY.visibility });
      }
    }
    return current;
  } catch {
    return copySettings(EMPTY);
  }
}

export const settings = writable<AppSettings>(loadSettings());

/** Paramètres d'affichage. Ils ne modifient pas le fichier du schéma. */
export const viewSession = derived(settings, value => value.params);

/** Vrai pendant l'édition d'un schéma. */
export const settingsOpen = writable(false);

/** Demande d'ouvrir la boîte Réglages, par exemple quand la barre est vide. */
export const settingsAsk = writable(false);

/** La page Réglages occupe la zone principale. */
export const settingsPage = writable(false);

/** Paramètres déclarés par la bibliothèque. */
export const paramCatalog = writable<ParamChoice[]>([]);

/** Bibliothèque courante, pour composer la barre. */
export const elementCatalog = writable<LibraryEntry[]>([]);

if (typeof sessionStorage !== 'undefined') {
  settings.subscribe(value => {
    try { sessionStorage.setItem(KEY, JSON.stringify(value)); } catch { /* quota */ }
  });
}

export function publishSettings(choices: ParamChoice[], library: LibraryEntry[]) {
  settingsOpen.set(true);
  paramCatalog.set(choices);
  elementCatalog.set(library);
}

export function clearSettings() {
  settingsOpen.set(false);
  paramCatalog.set([]);
  elementCatalog.set([]);
}

export function replaceSettings(next: AppSettings) {
  settings.set(copySettings(next));
}

/** Enregistre les réglages, puis les publie. */
export async function storeSettings(next: AppSettings): Promise<boolean> {
  try {
    const response = await fetch('/api/settings', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(next)
    });
    if (!response.ok) return false;
    replaceSettings(next);
    return true;
  } catch {
    return false;
  }
}

export function setViewStyle(element: string, key: string, value: string) {
  settings.update(current => {
    const params = { ...current.params, [element]: { ...current.params[element] } };
    if (value) params[element][key] = value;
    else delete params[element][key];
    if (!Object.keys(params[element] || {}).length) delete params[element];
    return { ...current, params };
  });
}
