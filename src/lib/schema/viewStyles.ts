import { Document, YAMLMap, YAMLSeq, Scalar } from 'yaml';
import { derived, writable } from 'svelte/store';
import { ACTION_SPEED, type ActionSpeed } from './play';
import { callDefaults, type ParamChoice, type ParamSession } from './parameters';
import type { LineDash, ShapeStyle } from './shapeStyle';
import { DEFAULT_DISPLAY, type DisplaySize } from './size';
import type { LibraryEntry, SchemaDoc } from './types';

const KEY = 'fccn-settings';
export const SETTINGS_VERSION = 'fccn-settings:1';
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

/** Palette commune, si `components/palette.yaml` est absent. */
export const DEFAULT_TOOLBAR: ToolbarCategory[] = [
  { name: 'Tracés', prefix: 'arrow', items: [] },
  { name: 'Compositions', prefix: 'formation', items: [] },
  { name: 'Matériel', prefix: 'equipement', items: [] },
  { name: 'Terrains', prefix: 'pitch', items: [] },
  { name: 'Joueurs', prefix: 'player', vary: ['team'], items: [] },
  { name: 'Dispositifs', prefix: 'setup', items: [] },
  { name: 'Zones', prefix: 'zone', items: [] }
];

/** Couleurs d'un terrain. `lines` à 0 ou 1 donne un sol uni, de la couleur de `stripe`. */
export interface PitchStyle {
  name: string;
  around: string;
  stripe: string;
  shade: string;
  lines: number;
  ink: string;
  foot8: boolean;
  trace: string;
  goal: string;
  buts: boolean;
}

export const DEFAULT_PITCH = 'tactical-board';
export const DEFAULT_TRACE = '#1e3a8a';

export const DEFAULT_PITCHES: PitchStyle[] = [
  { name: 'tactical-board', around: '#6d7e50', stripe: '#72a653', shade: '#5e9d44', lines: 12, ink: '#ffffff', foot8: false, trace: DEFAULT_TRACE, goal: '#ffffff', buts: true },
  { name: 'tacti.app', around: '#d5ecc4', stripe: '#9ed67a', shade: '#86c765', lines: 10, ink: '#ffffff', foot8: false, trace: DEFAULT_TRACE, goal: '#ffffff', buts: true },
  { name: 'touchtight', around: '#0e3a22', stripe: '#1c7a40', shade: '#145c30', lines: 12, ink: '#ffffff', foot8: false, trace: DEFAULT_TRACE, goal: '#ffffff', buts: true },
  { name: 'bmf', around: '#157a32', stripe: '#3caf4a', shade: '#1e8c36', lines: 16, ink: '#ffffff', foot8: false, trace: DEFAULT_TRACE, goal: '#ffffff', buts: true },
  { name: 'chatgpt', around: '#d9f3e6', stripe: '#c4ead5', shade: '#b3e1c6', lines: 10, ink: '#243128', foot8: false, trace: DEFAULT_TRACE, goal: '#243128', buts: true }
];

export function pitchArgs(style: PitchStyle): Record<string, string | number> {
  return {
    x: 0,
    y: 0,
    lines: style.lines,
    stripe: style.stripe,
    shade: style.shade,
    ink: style.ink,
    around: style.around,
    foot8: style.foot8 ? 'true' : 'false',
    trace: style.trace,
    buts: style.buts ? 'true' : 'false',
    goal: style.goal,
    post: style.goal,
    net: style.goal,
    styled: 1
  };
}

/** Un bloc du panneau de propriétés. `title` remplace le libellé du bloc. */
export interface PropertyBlock {
  id: string;
  title?: string;
}

/** Un onglet du panneau de propriétés d'un schéma, et les blocs qu'il contient. */
export interface PropertyTab {
  name: string;
  blocks: PropertyBlock[];
}

/** Bouton rond sous le panneau. `id` vise un champ ou un bloc. `on` limite le type de sélection. */
export interface PropertyShortcut {
  id: string;
  on?: string;
  title?: string;
}

/** Boutons ronds quand le fichier de réglages n'en écrit pas. */
export const DEFAULT_SHORTCUTS: PropertyShortcut[] = [
  { id: 'engine:display.numbers', on: 'page' },
  { id: 'place:angle', on: 'pitch' },
  { id: 'param:team', on: 'actor' },
  { id: 'param:color' },
  { id: 'param:ink' },
  { id: 'param:fill' },
  { id: 'style' }
];

/** Disposition du fond d'un schéma quand le fichier n'en écrit pas. */
export const DEFAULT_PROPERTIES: PropertyTab[] = [
  { name: 'Paramètres', blocks: [{ id: 'actions' }, { id: 'numbers' }, { id: 'author' }] },
  { name: 'Défauts', blocks: [{ id: 'pitch' }, { id: 'player', title: 'Joueur' }, { id: 'equipement.ball', title: 'Ballon' }] },
  { name: 'Vitesses', blocks: [{ id: 'speed' }] },
  { name: 'Affichage', blocks: [{ id: 'display' }] },
  { name: 'Disposition', blocks: [{ id: 'place' }] }
];

function copyProperties(list: PropertyTab[]): PropertyTab[] {
  return list.map(tab => ({
    name: tab.name,
    blocks: tab.blocks.map(block => block.title ? { id: block.id, title: block.title } : { id: block.id })
  }));
}

export interface AppSettings {
  params: ParamSession;
  toolbar: ToolbarCategory[];
  styles: ShapeStyle[];
  /** Nom du style de terrain retenu pour l'application. */
  pitch: string;
  pitches: PitchStyle[];
  /** Vitesses des gestes, en m/s. */
  speed: ActionSpeed;
  /** Rectangle en pixels dans lequel le terrain tient. */
  display: DisplaySize;
  /** Onglets et blocs des propriétés d'un schéma. */
  properties: PropertyTab[];
  /** Champs et blocs repris en boutons ronds sous le panneau. */
  shortcuts: PropertyShortcut[];
  /** Image du club, adresse absolue ou chemin. */
  logo: string;
  /** Vignettes du bilan sur une ligne. */
  columns: number;
  /** Couleurs ajoutées à la palette, en plus des équipes et du mannequin. */
  colors: string[];
  /** Couleurs de la palette par défaut retirées par le coach. */
  hiddenColors: string[];
}

function copyPitches(list: PitchStyle[]): PitchStyle[] {
  return list.map(item => ({ ...item }));
}

/** Vignettes du bilan sur une ligne, quand le coach n'a rien choisi. */
export const DEFAULT_COLUMNS = 3;

const EMPTY: AppSettings = {
  params: {},
  toolbar: [],
  styles: [],
  pitch: DEFAULT_PITCH,
  pitches: copyPitches(DEFAULT_PITCHES),
  speed: { ...ACTION_SPEED },
  display: { ...DEFAULT_DISPLAY },
  properties: copyProperties(DEFAULT_PROPERTIES),
  shortcuts: copyShortcuts(DEFAULT_SHORTCUTS),
  logo: '',
  columns: DEFAULT_COLUMNS,
  colors: [],
  hiddenColors: []
};

const SPEED_KEYS = ['run', 'dribble', 'pass', 'shoot'] as const;

function speedKey(key: string): (typeof SPEED_KEYS)[number] | null {
  if ((SPEED_KEYS as readonly string[]).includes(key)) return key as (typeof SPEED_KEYS)[number];
  if (key.startsWith('arrow.')) {
    const leaf = key.slice(6);
    if ((SPEED_KEYS as readonly string[]).includes(leaf)) return leaf as (typeof SPEED_KEYS)[number];
  }
  return null;
}

function readSpeed(value: unknown): ActionSpeed | null {
  const speed = { ...ACTION_SPEED };
  if (value === undefined) return speed;
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const raw = value as Record<string, unknown>;
  for (const key of Object.keys(raw)) {
    if (!speedKey(key)) return null;
  }
  for (const [key, item] of Object.entries(raw)) {
    const name = speedKey(key);
    if (!name) return null;
    if (typeof item !== 'number' || !Number.isFinite(item) || item <= 0) return null;
    speed[name] = item;
  }
  return speed;
}

function readColors(value: unknown): string[] | null {
  if (value === undefined) return [];
  if (!Array.isArray(value)) return null;
  const out: string[] = [];
  for (const item of value) {
    if (typeof item !== 'string' || !/^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.test(item.trim())) return null;
    const color = item.trim();
    if (!out.some(seen => seen.toLowerCase() === color.toLowerCase())) out.push(color);
  }
  return out;
}

function readDisplay(value: unknown): DisplaySize | null {
  if (value === undefined) return { ...DEFAULT_DISPLAY };
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const raw = value as Record<string, unknown>;
  if (Object.keys(raw).some(key => key !== 'width' && key !== 'height')) return null;
  const width = raw.width === undefined ? DEFAULT_DISPLAY.width : raw.width;
  const height = raw.height === undefined ? DEFAULT_DISPLAY.height : raw.height;
  if (typeof width !== 'number' || !Number.isFinite(width) || width <= 0) return null;
  if (typeof height !== 'number' || !Number.isFinite(height) || height <= 0) return null;
  return { width, height };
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

/** Palette partagée : le document est la liste des catégories. */
export function readPalette(value: unknown): ToolbarCategory[] | null {
  return readToolbar(value);
}

function toolbarNode(categories: ToolbarCategory[]): YAMLSeq {
  const toolbar = new YAMLSeq();
  for (const category of categories) {
    const cat = new YAMLMap();
    cat.flow = true;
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
    items.flow = true;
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
      call.flow = true;
      call.set(key, values);
      items.add(call);
    }
    cat.set('items', items);
    toolbar.add(cat);
  }
  return toolbar;
}

/** YAML de la palette commune. */
export function formatPalette(categories: ToolbarCategory[]): string {
  const doc = new Document();
  doc.contents = toolbarNode(categories);
  let next = doc.toString({ lineWidth: 0 });
  if (!next.endsWith('\n')) next += '\n';
  return next;
}

function readColor(value: unknown): string | null {
  if (typeof value !== 'string' || !/^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.test(value.trim())) return null;
  return value.trim().toLowerCase();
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

const PITCH_KEYS = new Set(['name', 'around', 'stripe', 'shade', 'lines', 'ink', 'foot8', 'trace', 'goal', 'buts']);

function readPitches(value: unknown): PitchStyle[] | null {
  if (value === undefined) return copyPitches(DEFAULT_PITCHES);
  if (!Array.isArray(value)) return null;
  const styles: PitchStyle[] = [];
  const seen = new Set<string>();
  for (const item of value) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return null;
    const raw = item as Record<string, unknown>;
    if (Object.keys(raw).some(key => !PITCH_KEYS.has(key))) return null;
    if (typeof raw.name !== 'string' || !ID.test(raw.name) || seen.has(raw.name)) return null;
    const around = readColor(raw.around);
    const stripe = readColor(raw.stripe);
    const shade = readColor(raw.shade);
    const ink = readColor(raw.ink);
    if (!around || !stripe || !shade || !ink) return null;
    if (typeof raw.lines !== 'number' || !Number.isInteger(raw.lines) || raw.lines < 0) return null;
    if (raw.foot8 !== undefined && raw.foot8 !== true && raw.foot8 !== false) return null;
    if (raw.buts !== undefined && raw.buts !== true && raw.buts !== false) return null;
    const trace = raw.trace === undefined ? DEFAULT_TRACE : readColor(raw.trace);
    if (!trace) return null;
    const goal = raw.goal === undefined ? ink : readColor(raw.goal);
    if (!goal) return null;
    seen.add(raw.name);
    styles.push({ name: raw.name, around, stripe, shade, ink, lines: raw.lines, foot8: raw.foot8 === true, trace, goal, buts: raw.buts !== false });
  }
  return styles;
}

function readBlock(value: unknown): PropertyBlock | null {
  if (typeof value === 'string') return ID.test(value) ? { id: value } : null;
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const raw = value as Record<string, unknown>;
  const keys = Object.keys(raw);
  if (keys.includes('id')) {
    if (typeof raw.id !== 'string' || !ID.test(raw.id)) return null;
    if (keys.some(key => key !== 'id' && key !== 'title')) return null;
    if (raw.title === undefined) return { id: raw.id };
    if (typeof raw.title !== 'string' || !raw.title.trim()) return null;
    return { id: raw.id, title: raw.title.trim() };
  }
  if (keys.length !== 1 || !ID.test(keys[0])) return null;
  const title = raw[keys[0]];
  if (typeof title !== 'string' || !title.trim()) return null;
  return { id: keys[0], title: title.trim() };
}

const SHORTCUT_ID = /^[\w.:-]+$/;
const SHORTCUT_ON = /^[\w.-]+$/;

function copyShortcuts(list: PropertyShortcut[]): PropertyShortcut[] {
  return list.map(item => ({
    id: item.id,
    ...(item.on ? { on: item.on } : {}),
    ...(item.title ? { title: item.title } : {})
  }));
}

function readShortcut(value: unknown): PropertyShortcut | null {
  if (typeof value === 'string') return SHORTCUT_ID.test(value) ? { id: value } : null;
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const raw = value as Record<string, unknown>;
  if (typeof raw.id !== 'string' || !SHORTCUT_ID.test(raw.id)) return null;
  if (Object.keys(raw).some(key => key !== 'id' && key !== 'on' && key !== 'title')) return null;
  const shortcut: PropertyShortcut = { id: raw.id };
  if (raw.on !== undefined) {
    if (typeof raw.on !== 'string' || !SHORTCUT_ON.test(raw.on)) return null;
    shortcut.on = raw.on;
  }
  if (raw.title !== undefined) {
    if (typeof raw.title !== 'string' || !raw.title.trim()) return null;
    shortcut.title = raw.title.trim();
  }
  return shortcut;
}

function readShortcuts(value: unknown): PropertyShortcut[] | null {
  if (value === undefined) return copyShortcuts(DEFAULT_SHORTCUTS);
  if (!Array.isArray(value)) return null;
  const list: PropertyShortcut[] = [];
  for (const item of value) {
    const read = readShortcut(item);
    if (!read) return null;
    list.push(read);
  }
  return list;
}

function shortcutScalar(id: string): Scalar {
  const scalar = new Scalar(id);
  if (id.includes(':')) scalar.type = Scalar.QUOTE_DOUBLE;
  return scalar;
}

function writeShortcuts(list: PropertyShortcut[]): YAMLSeq {
  const seq = new YAMLSeq();
  for (const item of list) {
    if (!item.on && !item.title) {
      seq.add(item.id.includes(':') ? shortcutScalar(item.id) : item.id);
      continue;
    }
    const node = new YAMLMap();
    node.flow = true;
    node.set('id', shortcutScalar(item.id));
    if (item.on) node.set('on', item.on);
    if (item.title) node.set('title', item.title);
    seq.add(node);
  }
  return seq;
}

function readProperties(value: unknown): PropertyTab[] | null {
  if (value === undefined) return copyProperties(DEFAULT_PROPERTIES);
  if (!Array.isArray(value)) return null;
  const tabs: PropertyTab[] = [];
  for (const item of value) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return null;
    const raw = item as Record<string, unknown>;
    if (Object.keys(raw).some(key => key !== 'name' && key !== 'blocks')) return null;
    if (typeof raw.name !== 'string' || !raw.name.trim() || !Array.isArray(raw.blocks)) return null;
    const blocks: PropertyBlock[] = [];
    for (const block of raw.blocks) {
      const read = readBlock(block);
      if (!read) return null;
      blocks.push(read);
    }
    tabs.push({ name: raw.name.trim(), blocks });
  }
  return tabs;
}

function writeProperties(tabs: PropertyTab[]): YAMLSeq {
  const list = new YAMLSeq();
  for (const tab of tabs) {
    const node = new YAMLMap();
    node.flow = true;
    node.set('name', tab.name);
    const blocks = new YAMLSeq();
    blocks.flow = true;
    for (const block of tab.blocks) {
      if (!block.title) {
        blocks.add(block.id);
        continue;
      }
      const named = new YAMLMap();
      named.flow = true;
      named.set(block.id, block.title);
      blocks.add(named);
    }
    node.set('blocks', blocks);
    list.add(node);
  }
  return list;
}

function readPitchName(value: unknown, styles: PitchStyle[]): string | null {
  if (value === undefined) return styles.some(item => item.name === DEFAULT_PITCH) ? DEFAULT_PITCH : (styles[0]?.name || '');
  if (typeof value !== 'string' || (value !== '' && !ID.test(value))) return null;
  return value;
}

/** Document de réglages. `null` si la forme n'est pas la sienne. Un ancien `hidden` est ignoré. */
export function readSettings(value: unknown): AppSettings | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const raw = value as Record<string, unknown>;
  if (raw.version !== undefined && raw.version !== SETTINGS_VERSION) return null;
  if (Object.keys(raw).some(key => key !== 'version' && key !== 'params' && key !== 'toolbar' && key !== 'styles' && key !== 'hidden' && key !== 'speed' && key !== 'display' && key !== 'previewFactor' && key !== 'pitch' && key !== 'pitches' && key !== 'properties' && key !== 'shortcuts' && key !== 'logo' && key !== 'columns' && key !== 'colors' && key !== 'hiddenColors')) return null;
  const logo = readLogo(raw.logo);
  if (logo === null) return null;
  const columns = readColumns(raw.columns);
  if (columns === null) return null;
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
  const display = readDisplay(raw.display);
  if (!display) return null;
  const pitches = readPitches(raw.pitches);
  if (!pitches) return null;
  const pitch = readPitchName(raw.pitch, pitches);
  if (pitch === null) return null;
  const properties = readProperties(raw.properties);
  if (properties === null) return null;
  const shortcuts = readShortcuts(raw.shortcuts);
  if (shortcuts === null) return null;
  const colors = readColors(raw.colors);
  if (colors === null) return null;
  const hiddenColors = readColors(raw.hiddenColors);
  if (hiddenColors === null) return null;
  return { params, toolbar, styles, pitch, pitches, speed, display, properties, shortcuts, logo, columns, colors, hiddenColors };
}

function readColumns(value: unknown): number | null {
  if (value === undefined) return DEFAULT_COLUMNS;
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1 || value > 4) return null;
  return value;
}

function readLogo(value: unknown): string | null {
  if (value === undefined) return '';
  if (typeof value !== 'string') return null;
  const logo = value.trim();
  if (!logo) return '';
  if (logo.length > 500) return null;
  if (/^https?:\/\//i.test(logo)) return logo;
  if (/^[\w./-]+$/.test(logo)) return logo;
  return null;
}

/** Session d'affichage : les paramètres, puis le style de terrain. Une valeur déjà écrite l'emporte. */
export function styledSession(settings: AppSettings, doc?: SchemaDoc | null): ParamSession {
  const session: ParamSession = {};
  for (const [element, bag] of Object.entries(settings.params)) session[element] = { ...bag };
  const chosen = callDefaults(doc).look?.pitch || settings.pitch;
  const style = settings.pitches.find(item => item.name === chosen);
  if (!style) return session;
  const pitch = { ...(session.pitch || {}) };
  if (!pitch.lines) pitch.lines = String(style.lines);
  if (!pitch.stripe) pitch.stripe = style.stripe;
  if (!pitch.shade) pitch.shade = style.shade;
  if (!pitch.ink) pitch.ink = style.ink;
  if (!pitch.around) pitch.around = style.around;
  if (!pitch.foot8) pitch.foot8 = style.foot8 ? 'true' : 'false';
  if (!pitch.trace) pitch.trace = style.trace;
  if (!pitch.buts) pitch.buts = style.buts ? 'true' : 'false';
  if (!pitch.goal) pitch.goal = style.goal;
  if (!pitch.post) pitch.post = style.goal;
  if (!pitch.net) pitch.net = style.goal;
  pitch.styled = '1';
  session.pitch = pitch;
  const goal = { ...(session.goal || {}) };
  const named = { ...(session['equipement.goal'] || {}) };
  if (!goal.post) goal.post = style.goal;
  if (!goal.net) goal.net = style.goal;
  if (!named.post) named.post = style.goal;
  if (!named.net) named.net = style.goal;
  session.goal = goal;
  session['equipement.goal'] = named;
  return session;
}

/** YAML du fichier de réglages. Un item sans argument tient sur `- object.cone`. */
export function formatSettings(settings: AppSettings): string {
  const doc = new Document();
  const root = new YAMLMap();
  root.set('version', SETTINGS_VERSION);
  root.set('params', settings.params);
  const speed = new YAMLMap();
  speed.set('run', settings.speed.run);
  speed.set('dribble', settings.speed.dribble);
  speed.set('pass', settings.speed.pass);
  speed.set('shoot', settings.speed.shoot);
  root.set('speed', speed);
  const display = new YAMLMap();
  display.set('width', settings.display.width);
  display.set('height', settings.display.height);
  display.flow = true;
  root.set('display', display);
  root.set('pitch', settings.pitch);
  const pitches = new YAMLSeq();
  for (const style of settings.pitches) {
    const node = new YAMLMap();
    node.set('name', style.name);
    node.set('around', style.around);
    node.set('stripe', style.stripe);
    node.set('shade', style.shade);
    node.set('lines', style.lines);
    node.set('ink', style.ink);
    node.set('foot8', style.foot8);
    node.set('trace', style.trace);
    node.set('goal', style.goal);
    node.set('buts', style.buts);
    node.flow = true;
    pitches.add(node);
  }
  root.set('pitches', pitches);
  root.set('toolbar', toolbarNode(settings.toolbar));
  if (settings.styles.length) {
    const styles = new YAMLSeq();
    for (const style of settings.styles) {
      const node = new YAMLMap();
      node.set('fill', style.fill);
      node.set('fillOpacity', style.fillOpacity);
      node.set('stroke', style.stroke);
      node.set('strokeWidth', style.strokeWidth);
      node.set('dash', style.dash);
      node.flow = true;
      styles.add(node);
    }
    root.set('styles', styles);
  }
  const properties = writeProperties(settings.properties ?? DEFAULT_PROPERTIES);
  if (!properties.items.length) properties.flow = true;
  root.set('properties', properties);
  root.set('shortcuts', writeShortcuts(settings.shortcuts ?? DEFAULT_SHORTCUTS));
  if (settings.logo) root.set('logo', settings.logo);
  if (settings.columns && settings.columns !== DEFAULT_COLUMNS) root.set('columns', settings.columns);
  if (settings.colors?.length) root.set('colors', settings.colors);
  if (settings.hiddenColors?.length) root.set('hiddenColors', settings.hiddenColors);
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
    display: {
      width: value.display?.width > 0 ? value.display.width : DEFAULT_DISPLAY.width,
      height: value.display?.height > 0 ? value.display.height : DEFAULT_DISPLAY.height
    },
    styles: (value.styles || []).map(style => ({ ...style })),
    pitch: value.pitch || '',
    pitches: copyPitches(value.pitches || []),
    toolbar: value.toolbar.map(category => ({
      name: category.name,
      ...(category.prefix ? { prefix: category.prefix } : {}),
      ...(category.vary?.length ? { vary: [...category.vary] } : {}),
      items: category.items.map(item => {
        const key = Object.keys(item)[0];
        return { [key]: { ...item[key] } };
      })
    })),
    properties: copyProperties(value.properties ?? DEFAULT_PROPERTIES),
    shortcuts: copyShortcuts(value.shortcuts ?? DEFAULT_SHORTCUTS),
    logo: value.logo || '',
    columns: value.columns || DEFAULT_COLUMNS,
    colors: [...(value.colors || [])],
    hiddenColors: [...(value.hiddenColors || [])]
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
        return copySettings({ params: legacy, toolbar: [], styles: [], pitch: EMPTY.pitch, pitches: copyPitches(EMPTY.pitches), speed: { ...ACTION_SPEED }, display: { ...DEFAULT_DISPLAY }, properties: copyProperties(DEFAULT_PROPERTIES), shortcuts: copyShortcuts(DEFAULT_SHORTCUTS), logo: '', columns: DEFAULT_COLUMNS, colors: [], hiddenColors: [] });
      }
    }
    return current;
  } catch {
    return copySettings(EMPTY);
  }
}

export const settings = writable<AppSettings>(loadSettings());

/** Palette commune, lue dans `data/components/palette.yaml`. */
export const palette = writable<ToolbarCategory[]>(DEFAULT_TOOLBAR);

export async function loadPalette(): Promise<void> {
  try {
    const response = await fetch('/api/schema?part=palette');
    if (!response.ok) return;
    const body = await response.json() as { toolbar?: unknown };
    const next = readPalette(body.toolbar);
    if (next) palette.set(next);
  } catch { /* la palette par défaut reste */ }
}

export async function storePalette(next: ToolbarCategory[]): Promise<boolean> {
  try {
    const response = await fetch('/api/schema?part=palette', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ toolbar: next })
    });
    if (!response.ok) return false;
    const body = await response.json() as { toolbar?: unknown };
    const saved = readPalette(body.toolbar);
    palette.set(saved || next);
    return true;
  } catch {
    return false;
  }
}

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
