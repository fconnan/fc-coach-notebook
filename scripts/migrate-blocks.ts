import { readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Document, parse } from 'yaml';
import { formatSchema } from '../src/lib/schema/format';
import { dottedId } from '../src/lib/schema/scene';
import { isSvgTag } from '../src/lib/schema/svgShape';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const data = path.join(root, 'data');

const FAMILIES = new Set(['pitch', 'zone', 'setup', 'formation', 'equipement', 'player', 'arrow', 'sample']);
const DRAW = new Set(['rect', 'circle', 'ellipse', 'line', 'polyline', 'polygon', 'path', 'text', 'svg']);
const ORDER: Record<string, number> = {
  pitch: 1,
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
const TEST_KEY = /^([^=]+)=([\w.-]+)$/;

interface Comp {
  file: string;
  short: string;
  base: string;
  alias: string;
  oldId: string;
  family: string;
  newId: string;
}

const rename = new Map<string, string>();
const misses: string[] = [];

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

async function walk(dir: string, out: string[]) {
  let entries;
  try { entries = await readdir(dir, { withFileTypes: true }); }
  catch { return; }
  for (const entry of entries) {
    if (entry.name.startsWith('.') || entry.name.startsWith('_tmp') || entry.name.startsWith('data.bak')) continue;
    const next = path.join(dir, entry.name);
    if (entry.isDirectory()) await walk(next, out);
    else if (entry.isFile() && /\.ya?ml$/i.test(entry.name)) out.push(next);
  }
}

function paramValue(params: unknown, key: string): string {
  if (!Array.isArray(params)) return '';
  for (const item of params) {
    if (!isRecord(item) || !Object.prototype.hasOwnProperty.call(item, key)) continue;
    const value = item[key];
    return typeof value === 'string' ? value.trim() : '';
  }
  return '';
}

function familyOf(comp: { short: string; base: string }, byName: Map<string, Comp>, seen: Set<string>): string {
  const base = comp.base;
  if (!base || base === 'object') return FAMILIES.has(comp.short) ? comp.short : 'object';
  const head = base.split('.')[0];
  if (FAMILIES.has(head)) return head;
  if (seen.has(base)) return 'object';
  const parent = byName.get(base);
  if (!parent) return 'object';
  seen.add(base);
  return familyOf(parent, byName, seen);
}

function newIdOf(short: string, family: string): string {
  if (!family || family === 'object' || family === short) return short;
  return `${family}.${short}`;
}

function classify(key: string): { kind: 'group' | 'draw' | 'test' | 'bare' | 'named' | 'miss'; family?: string; name?: string; tag?: string } {
  if (key === 'group') return { kind: 'group' };
  if (DRAW.has(key)) return { kind: 'draw', tag: key };
  if (TEST_KEY.test(key)) return { kind: 'test' };
  const id = rename.get(key);
  if (!id) return { kind: 'miss' };
  if (!id.includes('.')) return { kind: 'bare', family: id };
  const dot = id.indexOf('.');
  return { kind: 'named', family: id.slice(0, dot), name: id.slice(dot + 1) };
}

function pushBlock(blocks: Map<string, unknown[]>, order: { key: string; index: number }[], key: string, entry: unknown, index: number) {
  if (!blocks.has(key)) {
    blocks.set(key, []);
    order.push({ key, index });
  }
  blocks.get(key)?.push(entry);
}

function isBlockList(items: unknown[]): boolean {
  return items.every(item => {
    if (!isRecord(item) || Object.keys(item).length !== 1) return false;
    const key = Object.keys(item)[0];
    const value = item[key];
    if (TEST_KEY.test(key) || FAMILIES.has(key) || key === '$group' || key === '$draw') return Array.isArray(value);
    return false;
  });
}

function deepenGroup(entry: unknown, file: string): unknown {
  if (!isRecord(entry)) return entry;
  const out: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(entry)) {
    if (key === '$group' && Array.isArray(item)) out[key] = item.map(child => deepenGroup(child, file));
    else if (TEST_KEY.test(key) && Array.isArray(item)) out[key] = convertList(item, file) || item;
    else out[key] = item;
  }
  return out;
}

function deepenBlock(item: Record<string, unknown>, file: string): unknown {
  const key = Object.keys(item)[0];
  const value = item[key];
  if (TEST_KEY.test(key) && Array.isArray(value)) return { [key]: convertList(value, file) || value };
  if (key === '$group' && Array.isArray(value)) return { $group: value.map(entry => deepenGroup(entry, file)) };
  return item;
}

function convertList(items: unknown[], file: string): unknown[] | null {
  if (!Array.isArray(items)) return null;
  if (isBlockList(items)) return items.map(item => deepenBlock(item as Record<string, unknown>, file));
  const blocks = new Map<string, unknown[]>();
  const order: { key: string; index: number }[] = [];
  items.forEach((item, index) => {
    const parsed = typeof item === 'string'
      ? { key: item.trim(), value: null as unknown }
      : isRecord(item) && Object.keys(item).length === 1
        ? { key: Object.keys(item)[0], value: item[Object.keys(item)[0]] }
        : null;
    if (!parsed?.key) {
      misses.push(`${file} : item illisible`);
      return;
    }
    const kind = classify(parsed.key);
    if (kind.kind === 'miss') {
      misses.push(`${file} : ${parsed.key} ne se résout pas`);
      return;
    }
    if (kind.kind === 'test') {
      const inner = Array.isArray(parsed.value) ? convertList(parsed.value, file) : null;
      if (!inner) {
        misses.push(`${file} : ${parsed.key} n’est pas une liste`);
        return;
      }
      const slot = `${parsed.key}#${index}`;
      blocks.set(slot, [{ [parsed.key]: inner }]);
      order.push({ key: slot, index });
      return;
    }
    if (kind.kind === 'group') {
      pushBlock(blocks, order, '$group', convertGroup(parsed.value, file), index);
      return;
    }
    if (kind.kind === 'draw') {
      const tag = kind.tag || parsed.key;
      pushBlock(blocks, order, '$draw', parsed.value == null ? tag : { [tag]: parsed.value }, index);
      return;
    }
    if (kind.kind === 'bare') {
      pushBlock(blocks, order, kind.family || 'player', isRecord(parsed.value) ? parsed.value : {}, index);
      return;
    }
    const family = kind.family || '';
    const name = kind.name || '';
    pushBlock(blocks, order, family, parsed.value == null ? name : { [name]: parsed.value }, index);
  });
  order.sort((a, b) => (ORDER[a.key] ?? 1000 + a.index) - (ORDER[b.key] ?? 1000 + b.index));
  return order.map(item => {
    const bucket = blocks.get(item.key) || [];
    if (item.key === '$group' || item.key === '$draw' || FAMILIES.has(item.key)) return { [item.key]: bucket };
    return bucket[0];
  });
}

function convertGroup(value: unknown, file: string): Record<string, unknown> {
  const entry: Record<string, unknown> = {};
  if (!isRecord(value)) return entry;
  let children: unknown[] = [];
  for (const [key, item] of Object.entries(value)) {
    if (key === 'items' && Array.isArray(item)) children = convertList(item, file) || [];
    else entry[key] = item;
  }
  for (const block of children) {
    if (!isRecord(block)) continue;
    for (const [key, item] of Object.entries(block)) {
      if (Array.isArray(entry[key]) && Array.isArray(item)) (entry[key] as unknown[]).push(...item);
      else entry[key] = item;
    }
  }
  return entry;
}

function convertParams(params: unknown, comp: Comp | undefined): unknown[] | unknown {
  if (!Array.isArray(params)) return params;
  const out: unknown[] = [];
  for (const item of params) {
    if (!isRecord(item)) {
      out.push(item);
      continue;
    }
    const key = Object.keys(item)[0];
    if (key === '$alias') continue;
    if (key === '$base') {
      const current = typeof item.$base === 'string' ? item.$base : '';
      out.push({ $base: rename.get(current) || current });
      continue;
    }
    out.push(renameDotted(item));
  }
  if (comp && ORDER[comp.short] && comp.short !== '$group' && comp.short !== '$draw' && (!comp.base || comp.base === 'object')) {
    if (!hasBlock(out, 'order')) out.push({ '$block.order': ORDER[comp.short] });
  }
  if (comp?.short === 'object') {
    if (!hasBlock(out, 'group')) out.push({ '$block.group': 9 });
    if (!hasBlock(out, 'draw')) out.push({ '$block.draw': 10 });
  }
  return out;
}

function hasBlock(params: unknown[], field: string): boolean {
  return params.some(item => {
    if (!isRecord(item)) return false;
    if (Object.prototype.hasOwnProperty.call(item, `$block.${field}`)) return true;
    return isRecord(item.$block) && Object.prototype.hasOwnProperty.call(item.$block, field);
  });
}

function renameDotted(value: unknown): unknown {
  if (typeof value === 'string' && value.includes('.') && rename.has(value)) return rename.get(value);
  if (Array.isArray(value)) return value.map(renameDotted);
  if (!isRecord(value)) return value;
  const out: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value)) {
    const next = key.includes('.') && rename.has(key) ? rename.get(key) || key : key;
    out[next] = renameDotted(item);
  }
  return out;
}

function renameTree(value: unknown): unknown {
  if (typeof value === 'string' && (value.includes('.') || rename.has(value)) && rename.has(value)) return rename.get(value);
  if (Array.isArray(value)) return value.map(renameTree);
  if (!isRecord(value)) return value;
  const out: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value)) {
    const next = rename.has(key) ? rename.get(key) || key : key;
    out[next] = key === 'items' ? item : renameTree(item);
  }
  return out;
}

function nestGroupEntry(entry: unknown): unknown {
  if (!isRecord(entry)) return entry;
  const settings: Record<string, unknown> = {};
  const blocks: unknown[] = [];
  let existing: unknown[] = [];
  for (const [key, item] of Object.entries(entry)) {
    if (key === 'items' && Array.isArray(item)) existing = item.map(nestGroups);
    else if ((FAMILIES.has(key) || key === '$draw' || key === '$group') && Array.isArray(item)) {
      const nested = key === '$group' ? item.map(nestGroupEntry) : nestGroups(item);
      blocks.push({ [key]: nested });
    } else settings[key] = nestGroups(item);
  }
  if (existing.length || blocks.length) settings.items = [...existing, ...blocks];
  return settings;
}

function nestGroups(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(nestGroups);
  if (!isRecord(value)) return value;
  const out: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value)) {
    out[key] = key === '$group' && Array.isArray(item) ? item.map(nestGroupEntry) : nestGroups(item);
  }
  return out;
}

function stringify(value: unknown, schema: boolean): string {
  const doc = new Document(value);
  let text = doc.toString({ collectionStyle: 'any', lineWidth: 0 });
  if (!text.endsWith('\n')) text += '\n';
  return schema ? formatSchema(text) : text;
}

async function main() {
  const files: string[] = [];
  await walk(data, files);
  const components = files.filter(file => file.includes(`${path.sep}components${path.sep}`) && path.basename(file) !== 'palette.yaml');
  const pending: Comp[] = [];
  const counts = new Map<string, number>();
  for (const file of components) {
    let raw: unknown;
    try { raw = parse(await readFile(file, 'utf8')); }
    catch { continue; }
    if (!isRecord(raw)) continue;
    const short = dottedId(path.basename(file));
    if (!short) continue;
    counts.set(short, (counts.get(short) || 0) + 1);
    pending.push({
      file,
      short,
      base: paramValue(raw.params, '$base'),
      alias: paramValue(raw.params, '$alias'),
      oldId: '',
      family: '',
      newId: ''
    });
  }
  for (const comp of pending) {
    const shared = (counts.get(comp.short) || 0) > 1;
    comp.oldId = !shared && !isSvgTag(comp.short) ? comp.short : comp.alias;
  }
  const byName = new Map<string, Comp>();
  for (const comp of pending) {
    if (comp.oldId && !byName.has(comp.oldId)) byName.set(comp.oldId, comp);
    if (comp.alias && !byName.has(comp.alias)) byName.set(comp.alias, comp);
    if ((counts.get(comp.short) || 0) === 1 && !byName.has(comp.short)) byName.set(comp.short, comp);
  }
  for (const comp of pending) {
    comp.family = familyOf(comp, byName, new Set());
    comp.newId = newIdOf(comp.short, comp.family);
    if (comp.oldId) rename.set(comp.oldId, comp.newId);
    if (comp.alias) rename.set(comp.alias, comp.newId);
  }
  const byFile = new Map(pending.map(comp => [comp.file, comp]));
  let changed = 0;
  for (const file of files) {
    const before = await readFile(file, 'utf8');
    let raw: unknown;
    try { raw = parse(before); }
    catch {
      misses.push(`${file} : yaml illisible`);
      continue;
    }
    const rel = path.relative(data, file);
    const beforeMisses = misses.length;
    let next: unknown = raw;
    const schema = isRecord(raw) && (typeof raw.version === 'string' || Array.isArray(raw.items) || Array.isArray(raw.params));
    if (path.basename(file) === 'palette.yaml' && Array.isArray(raw)) {
      next = raw.map(item => {
        if (!isRecord(item) || typeof item.prefix !== 'string') return item;
        if (item.prefix === 'object') return { ...item, prefix: 'equipement' };
        if (item.prefix === 'shape') return { ...item, prefix: 'setup' };
        return item;
      });
    } else if (schema && isRecord(raw)) {
      const copy = { ...raw };
      if (Array.isArray(copy.items)) {
        const converted = convertList(copy.items, rel);
        if (converted) copy.items = converted;
      }
      if (Array.isArray(copy.params)) copy.params = convertParams(copy.params, byFile.get(file));
      next = copy;
    } else {
      next = renameTree(raw);
    }
    if (misses.length !== beforeMisses) continue;
    if (path.basename(file) !== 'palette.yaml') next = nestGroups(next);
    const text = stringify(next, schema && path.basename(file) !== 'palette.yaml');
    if (text !== before) {
      await writeFile(file, text);
      changed += 1;
      console.log(path.relative(data, file));
    }
  }
  if (misses.length) {
    console.error(misses.join('\n'));
    console.error(`${misses.length} problème(s), ${changed} fichier(s) écrit(s)`);
    process.exitCode = 1;
    return;
  }
  console.log(`${changed} fichier(s) réécrit(s)`);
}

main();
