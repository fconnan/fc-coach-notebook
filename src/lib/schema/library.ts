import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { FAMILIES } from './blocks';
import { baseId } from './family';
import { fitMode } from './fit';
import { expandRecord, readSchema } from './layout';
import { callOf, dottedId, elementKind } from './scene';
import { hasStretch } from './stretch';
import { readSvg, readViews } from './svg';
import { isSvgTag } from './svgShape';
import { SCHEMA_VERSION, type CallArgs, type LibraryEntry, type SchemaDoc, type SizeSpec, type StretchSpec, type SvgAsset } from './types';

interface ElementProps {
  stretch?: StretchSpec;
  size?: SizeSpec;
  fit?: 'ratio' | 'free' | 'none';
  fixed?: boolean;
  upright?: string[];
}

interface RawElement {
  id: string;
  file: string;
  dir: string;
  doc: SchemaDoc;
}

const SKIP_PARAM = new Set([
  'path', 'name', 'title', 'x', 'y', 'w', 'h', 'p', 's', 'r', 'c',
  'unit', 'angle', 'player', 'width', 'length', 'margin', 'padding', 'rotate', 'fit', 'fixed',
  'min', 'real-w', 'real-h', 'display-w', 'display-h', 'preview-w', 'preview-h', 'preview-p', 'preview-to', 'preview-scale', 'stretch-x', 'stretch-y', 'upright', 'unique',
  'frame', 'fill', 'box', 'inherit-origin', 'around', 'wash', 'actor', 'insert', 'trace', 'trajectory', 'id', 'head', 'curve', 'motif',
  'style', 'mode', 'insert-length',
  'items', 'shape', 'formation', 'zone', 'boundary', 'pitch'
]);
const TEST_KEY = /^([\w-]+)=([\w.-]+)$/;

/** Propriétés plates du YAML. Elles recouvrent celles de l’élément de base. */
function sizeOf(doc: Partial<SchemaDoc>): SizeSpec | undefined {
  const realW = numberOf(doc['real-w']);
  const realH = numberOf(doc['real-h']);
  const displayW = numberOf(doc['display-w']);
  const displayH = numberOf(doc['display-h']);
  const previewW = numberOf(doc['preview-w']);
  const previewH = numberOf(doc['preview-h']);
  if (realW === undefined && realH === undefined && displayW === undefined && displayH === undefined && previewW === undefined && previewH === undefined) return undefined;
  return { realW, realH, displayW, displayH, previewW, previewH };
}

export function propsOf(doc: Partial<SchemaDoc>): ElementProps {
  const x = typeof doc['stretch-x'] === 'string' && doc['stretch-x'].trim() ? doc['stretch-x'] : undefined;
  const y = typeof doc['stretch-y'] === 'string' && doc['stretch-y'].trim() ? doc['stretch-y'] : undefined;
  const written = doc.fit !== undefined && String(doc.fit).trim() !== '';
  const fixed = doc.fixed === true ? true : undefined;
  return {
    stretch: x || y ? { x, y } : undefined,
    size: sizeOf(doc),
    fit: written ? fitMode(doc.fit) : undefined,
    fixed,
    upright: uprightOf(doc.upright)
  };
}

function cascade(base: ElementProps, extra: ElementProps): ElementProps {
  const x = extra.stretch?.x || base.stretch?.x;
  const y = extra.stretch?.y || base.stretch?.y;
  const realW = extra.size?.realW ?? base.size?.realW;
  const realH = extra.size?.realH ?? base.size?.realH;
  const displayW = extra.size?.displayW ?? base.size?.displayW;
  const displayH = extra.size?.displayH ?? base.size?.displayH;
  const previewW = extra.size?.previewW ?? base.size?.previewW;
  const previewH = extra.size?.previewH ?? base.size?.previewH;
  const size = realW !== undefined || realH !== undefined || displayW !== undefined || displayH !== undefined || previewW !== undefined || previewH !== undefined
    ? { realW, realH, displayW, displayH, previewW, previewH }
    : undefined;
  return {
    stretch: x || y ? { x, y } : undefined,
    size,
    fit: extra.fit ?? base.fit,
    fixed: extra.fixed ?? base.fixed,
    upright: extra.upright ?? base.upright
  };
}

function whenProps(doc: SchemaDoc, when: Record<string, string>): ElementProps {
  let props: ElementProps = {};
  for (const rule of doc.whenSettings || []) {
    if (when[rule.param] !== rule.value) continue;
    props = cascade(props, propsOf(rule.doc));
  }
  return props;
}

/** Communs d’abord, puis les spécialisations. L’ordre des documents est la base, puis l’enfant. */
function poseProps(docs: SchemaDoc[], when: Record<string, string>): ElementProps {
  let props: ElementProps = {};
  for (const doc of docs) props = cascade(props, propsOf(doc));
  for (const doc of docs) props = cascade(props, whenProps(doc, when));
  return props;
}

function stamp(asset: SvgAsset, props: ElementProps): SvgAsset {
  const stretch = props.stretch?.x || props.stretch?.y ? props.stretch : undefined;
  const size = props.size;
  let fit = props.fit && props.fit !== 'none' ? props.fit : undefined;
  if (!props.fit && hasStretch(stretch)) fit = 'free';
  return { ...asset, stretch, size, fit, fixed: props.fixed || undefined, upright: props.upright };
}

function uprightOf(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) return undefined;
  return value.filter((item): item is string => typeof item === 'string').map(item => item.trim()).filter(Boolean);
}

function numberOf(value: unknown): number | undefined {
  const n = typeof value === 'number' ? value : typeof value === 'string' && value.trim() ? Number(value) : NaN;
  return Number.isFinite(n) ? n : undefined;
}

function declaredKeys(doc: SchemaDoc): Set<string> {
  const keys = new Set<string>();
  for (const item of doc.parameters || []) {
    if (item && typeof item === 'object') for (const key of Object.keys(item)) keys.add(key);
  }
  return keys;
}

/** Groupes de l’appel `svg` : un id du dessin, puis ses attributs. */
function svgParts(args: Record<string, unknown>): Record<string, Record<string, string>> | undefined {
  const parts: Record<string, Record<string, string>> = {};
  for (const [key, value] of Object.entries(args)) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) continue;
    const attrs: Record<string, string> = {};
    for (const [attr, raw] of Object.entries(value as Record<string, unknown>)) {
      if (typeof raw === 'string' || typeof raw === 'number') attrs[attr] = String(raw);
    }
    if (Object.keys(attrs).length) parts[key] = attrs;
  }
  return Object.keys(parts).length ? parts : undefined;
}

function itemParams(args: CallArgs, declared: Set<string>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(args)) {
    if (SKIP_PARAM.has(key) || declared.has(key) || value === undefined || typeof value === 'object') continue;
    out[key] = String(value);
  }
  return out;
}

const FAMILY_NAMES = new Set<string>(FAMILIES);

/** Identifiant `famille.nom`. Une racine (`player`, `pitch`) ou `object` garde son nom. */
export function fileElementId(filename: string, base: string | undefined): string {
  const short = dottedId(filename);
  if (!short) return '';
  const written = typeof base === 'string' ? base.trim() : '';
  if (!written || written === 'object') return short;
  const family = written.split('.')[0];
  if (!family || family === 'object' || family === short || !FAMILY_NAMES.has(family)) return short;
  return `${family}.${short}`;
}

function inheritOf(doc: SchemaDoc): { type: string; args: CallArgs } | null {
  const items = doc.items || [];
  if (items.length !== 1) return null;
  const call = callOf(items[0]);
  if (!call || call.type === 'svg' || call.type === '$repeat' || isSvgTag(call.type)) return null;
  const args = call.args;
  if (args.x !== undefined || args.y !== undefined || args.p !== undefined || args.w !== undefined || args.h !== undefined) return null;
  return call;
}

const FAMILY_KIND = new Set(['object', 'pitch', 'bande', 'shape', 'setup', 'equipement', 'formation', 'zone', 'player', 'arrow', 'sample']);

function familyKind(id: string): string {
  const head = elementKind(id);
  return FAMILY_KIND.has(head) ? head : '';
}

function resolveRaw(type: string, raws: Map<string, RawElement>): RawElement | undefined {
  return raws.get(type);
}

async function walk(dir: string, out: string[]) {
  const entries = await readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.name.startsWith('.')) continue;
    const next = path.join(dir, entry.name);
    if (entry.isDirectory()) await walk(next, out);
    else if (entry.isFile() && /\.ya?ml$/i.test(entry.name) && entry.name !== 'palette.yaml') out.push(next);
  }
}

function inside(home: string, target: string): boolean {
  const rel = path.relative(home, target);
  return Boolean(rel) && !rel.startsWith('..') && !path.isAbsolute(rel);
}

async function collectSvgs(
  items: SchemaDoc['items'],
  when: Record<string, string>,
  raw: RawElement,
  home: string,
  declared: Set<string>,
  assets: SvgAsset[]
) {
  for (const item of items || []) {
    if (!item || typeof item !== 'object') continue;
    const keys = Object.keys(item);
    if (keys.length !== 1) continue;
    const key = keys[0];
    const value = item[key];
    const test = TEST_KEY.exec(key);
    if (test && Array.isArray(value)) {
      await collectSvgs(value, { ...when, [test[1]]: test[2] }, raw, home, declared, assets);
      continue;
    }
    if (key === '$repeat' && value && typeof value === 'object' && !Array.isArray(value) && Array.isArray((value as { items?: unknown }).items)) {
      await collectSvgs((value as { items: SchemaDoc['items'] }).items, when, raw, home, declared, assets);
      continue;
    }
    const call = callOf(item);
    if (call?.type !== 'svg' || typeof call.args.path !== 'string' || !call.args.path) continue;
    const args = expandRecord(call.args as Record<string, unknown>, 'svg') as CallArgs;
    const abs = path.resolve(path.dirname(raw.file), args.path as string);
    if (!inside(home, abs)) continue;
    try {
      const parsed = readSvg(await readFile(abs, 'utf8'));
      if (!parsed.markup && !parsed.viewBox) continue;
      const params = itemParams(args, declared);
      const parts = svgParts(args);
      const views = readViews(parsed.markup);
      if (views.length) {
        for (const view of views) {
          assets.push({
            when: { ...when, angle: String(view.angle) },
            params,
            parts,
            markup: view.markup,
            viewBox: parsed.viewBox
          });
        }
        continue;
      }
      assets.push({
        when: { ...when },
        params,
        parts,
        markup: parsed.markup,
        viewBox: parsed.viewBox
      });
    } catch { /* dessin absent */ }
  }
}

async function loadSvgs(raw: RawElement, home: string): Promise<SvgAsset[]> {
  const assets: SvgAsset[] = [];
  await collectSvgs(raw.doc.items, {}, raw, home, declaredKeys(raw.doc), assets);
  return assets;
}

/** Éléments YAML. Les SVG ne sont lus que par les items `svg`. */
export async function loadLibrary(dataRoot: string, skip = ''): Promise<LibraryEntry[]> {
  const home = path.join(dataRoot, 'components');
  const files: string[] = [];
  try { await walk(home, files); } catch { return []; }
  const raws = new Map<string, RawElement>();
  const pending: { file: string; doc: SchemaDoc; short: string }[] = [];
  for (const file of files) {
    if (skip && path.resolve(file) === path.resolve(skip)) continue;
    const short = dottedId(path.basename(file));
    if (!short) continue;
    try {
      const parsed = readSchema(await readFile(file, 'utf8'));
      if (parsed.version !== SCHEMA_VERSION) continue;
      pending.push({ file, doc: parsed, short });
    } catch (err) {
      console.warn(`${path.basename(file)} : ${err instanceof Error ? err.message : 'yaml illisible'}`);
    }
  }
  for (const item of pending) {
    const id = fileElementId(path.basename(item.file), item.doc.base);
    if (!id) continue;
    if (raws.has(id)) {
      console.warn(`${path.basename(item.file)} : identifiant ${id} déjà pris dans cette famille`);
      continue;
    }
    item.doc.type = elementKind(id);
    item.doc.id = id;
    const rel = path.relative(dataRoot, item.file).replaceAll('\\', '/');
    raws.set(id, {
      id,
      file: item.file,
      dir: path.posix.dirname(rel) === '.' ? '' : path.posix.dirname(rel),
      doc: item.doc
    });
  }
  for (const raw of raws.values()) {
    if (familyKind(raw.id)) continue;
    const kind = familyKind(baseId(raw.doc));
    if (kind) raw.doc.type = kind;
  }
  const stack = new Set<string>();
  async function assetsOf(raw: RawElement): Promise<SvgAsset[]> {
    if (stack.has(raw.id)) return [];
    stack.add(raw.id);
    const own = await loadSvgs(raw, home);
    const link = !own.length ? inheritOf(raw.doc) : null;
    const viaBase = !link && !own.length && !(raw.doc.items || []).length ? baseId(raw.doc) : '';
    const base = link ? resolveRaw(link.type, raws) : viaBase ? resolveRaw(viaBase, raws) : undefined;
    let assets: SvgAsset[];
    if (base && base.id !== raw.id && !link?.type.startsWith('pitch.')) {
      const inherited = await assetsOf(base);
      const params = itemParams(link?.args || {}, new Set([...declaredKeys(base.doc), ...declaredKeys(raw.doc)]));
      assets = inherited.map(asset => stamp(
        { ...asset, params: { ...asset.params, ...params } },
        poseProps([base.doc, raw.doc], asset.when)
      ));
    } else {
      assets = own.map(asset => stamp(asset, poseProps([raw.doc], asset.when)));
    }
    stack.delete(raw.id);
    return assets;
  }
  const library: LibraryEntry[] = [];
  for (const raw of raws.values()) {
    const kind = elementKind(raw.id);
    const name = raw.id.startsWith(`${kind}.`) ? raw.id.slice(kind.length + 1) : raw.id;
    const rel = path.relative(dataRoot, raw.file).replaceAll('\\', '/');
    library.push({
      id: raw.id,
      name,
      type: kind,
      file: rel,
      dir: raw.dir,
      doc: raw.doc,
      svgs: await assetsOf(raw)
    });
  }
  return library;
}

export interface SvgFileMeta {
  realW?: number;
  realH?: number;
  stretchX?: string;
  stretchY?: string;
  fit?: string;
  fixed?: boolean;
}

function ownsSvg(items: SchemaDoc['items'], abs: string, yaml: string): boolean {
  for (const item of items || []) {
    if (!item || typeof item !== 'object') continue;
    const keys = Object.keys(item);
    if (keys.length !== 1) continue;
    const value = item[keys[0]];
    const test = TEST_KEY.exec(keys[0]);
    if (test && Array.isArray(value)) {
      if (ownsSvg(value, abs, yaml)) return true;
      continue;
    }
    const call = callOf(item);
    if (call?.type !== 'svg' || typeof call.args.path !== 'string') continue;
    if (path.resolve(path.dirname(yaml), call.args.path) === abs) return true;
  }
  return false;
}

/** Propriétés du premier YAML qui référence ce fichier SVG. */
export async function svgOwnerProps(dataRoot: string, file: string): Promise<SvgFileMeta> {
  const abs = path.resolve(dataRoot, file);
  const home = path.join(dataRoot, 'components');
  if (!inside(path.resolve(dataRoot), abs) || !inside(home, abs)) return {};
  const files: string[] = [];
  try { await walk(home, files); } catch { return {}; }
  for (const yaml of files) {
    let doc: SchemaDoc;
    try { doc = readSchema(await readFile(yaml, 'utf8')); }
    catch { continue; }
    if (!doc || typeof doc !== 'object') continue;
    const hit = ownsSvg(doc.items, abs, yaml);
    if (!hit) continue;
    const props = propsOf(doc);
    return {
      realW: props.size?.realW,
      realH: props.size?.realH,
      stretchX: props.stretch?.x,
      stretchY: props.stretch?.y,
      fit: props.fit && props.fit !== 'none' ? props.fit : undefined,
      fixed: props.fixed
    };
  }
  return {};
}
