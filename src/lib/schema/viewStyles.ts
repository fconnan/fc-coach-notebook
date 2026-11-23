import { Document, YAMLMap, YAMLSeq, Scalar } from 'yaml';
import { derived, writable } from 'svelte/store';
import type { ParamChoice, ParamSession } from './parameters';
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

export interface AppSettings {
  params: ParamSession;
  toolbar: ToolbarCategory[];
}

const EMPTY: AppSettings = { params: {}, toolbar: [] };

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

/** Document de réglages. `null` si la forme n'est pas la sienne. Un ancien `hidden` est ignoré. */
export function readSettings(value: unknown): AppSettings | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const raw = value as Record<string, unknown>;
  if (Object.keys(raw).some(key => key !== 'params' && key !== 'toolbar' && key !== 'hidden')) return null;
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
  return { params, toolbar };
}

/** YAML du fichier de réglages. Un item sans argument tient sur `- object.cone`. */
export function formatSettings(settings: AppSettings): string {
  const doc = new Document();
  const root = new YAMLMap();
  root.set('params', settings.params);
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
    if (!Object.keys(current.params).length && !current.toolbar.length) {
      const legacy = readLegacy(JSON.parse(sessionStorage.getItem(LEGACY) || 'null'));
      if (Object.keys(legacy).length) {
        sessionStorage.removeItem(LEGACY);
        return { params: legacy, toolbar: [] };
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

export function setViewStyle(element: string, key: string, value: string) {
  settings.update(current => {
    const params = { ...current.params, [element]: { ...current.params[element] } };
    if (value) params[element][key] = value;
    else delete params[element][key];
    if (!Object.keys(params[element] || {}).length) delete params[element];
    return { ...current, params };
  });
}
