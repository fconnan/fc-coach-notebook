import { readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { isMap, isScalar, isSeq, parseDocument, Pair, Scalar, YAMLMap, YAMLSeq } from 'yaml';
import { formatSchema } from '../src/lib/schema/format';
import { ENGINE_PATHS } from '../src/lib/schema/layout';

const legacy = new Map<string, { category: string; field: string }>();
for (const item of ENGINE_PATHS) {
  if (item.legacy) legacy.set(item.legacy, item);
}
const trace = legacy.get('trace');
if (trace) legacy.set('trajectory', trace);

const RETIRED = ['settings', 'parameters', 'defaults', 'define', 'styles'];

function keyOf(pair: { key: unknown }): string {
  return isScalar(pair.key) ? String(pair.key.value ?? '') : '';
}

function setKey(pair: { key: unknown }, value: string) {
  if (!isScalar(pair.key)) return;
  pair.key.value = value;
  pair.key.source = undefined;
}

function enginePath(key: string): string | null {
  const spec = legacy.get(key);
  return spec ? `$${spec.category}.${spec.field}` : null;
}

/** Clé de settings, ou nom testé d’une clé `p=v`. */
function renameSetting(key: string): string {
  const eq = key.indexOf('=');
  if (eq > 0) {
    const name = key.slice(0, eq);
    const path = enginePath(name);
    return path ? `${path}=${key.slice(eq + 1)}` : key;
  }
  return enginePath(key) || key;
}

/** Dans defaults, seul un test sur un ancien réglage change de nom. `fill` reste un param. */
function renameDefault(key: string): string {
  const eq = key.indexOf('=');
  if (eq <= 0) return key;
  const path = enginePath(key.slice(0, eq));
  return path ? `${path}=${key.slice(eq + 1)}` : key;
}

function renameMap(map: YAMLMap, rename: (key: string) => string) {
  for (const pair of map.items) {
    const next = rename(keyOf(pair));
    if (next !== keyOf(pair)) setKey(pair, next);
    if (isMap(pair.value)) renameMap(pair.value, rename);
  }
}

function takeMaps(node: unknown): YAMLMap[] {
  if (isSeq(node)) {
    const out: YAMLMap[] = [];
    while (node.items.length) {
      const item = node.items.shift();
      if (isMap(item)) out.push(item);
    }
    return out;
  }
  if (!isMap(node)) return [];
  const out: YAMLMap[] = [];
  while (node.items.length) {
    const pair = node.items.shift();
    if (!pair) continue;
    const one = new YAMLMap();
    one.items.push(pair);
    out.push(one);
  }
  return out;
}

function convertSettings(item: YAMLMap): YAMLMap[] {
  if (item.items.length !== 1) return [item];
  const pair = item.items[0];
  if (keyOf(pair) === 'sizes' && isMap(pair.value)) {
    const out: YAMLMap[] = [];
    const mins = new YAMLMap();
    for (const inner of [...pair.value.items]) {
      if (keyOf(inner) === 'scale') {
        const one = new YAMLMap();
        one.set('$display.scale', inner.value);
        out.push(one);
      } else mins.items.push(inner);
    }
    if (mins.items.length) {
      const one = new YAMLMap();
      one.set('$display.min', mins);
      out.push(one);
    }
    return out;
  }
  renameMap(item, renameSetting);
  return [item];
}

function migrate(source: string): string {
  const doc = parseDocument(source);
  if (doc.errors.length || !isMap(doc.contents)) return source;
  const root = doc.contents;
  if (!RETIRED.some(name => root.has(name))) return source;
  const seq = new YAMLSeq();
  for (const item of takeMaps(root.get('settings', true))) seq.items.push(...convertSettings(item));
  for (const item of takeMaps(root.get('parameters', true))) seq.items.push(item);
  for (const item of takeMaps(root.get('defaults', true))) {
    renameMap(item, renameDefault);
    seq.items.push(item);
  }
  for (const item of takeMaps(root.get('define', true))) seq.items.push(item);
  const first = root.items.findIndex(pair => RETIRED.includes(keyOf(pair)));
  for (let index = root.items.length - 1; index >= 0; index -= 1) {
    if (RETIRED.includes(keyOf(root.items[index]))) root.items.splice(index, 1);
  }
  if (seq.items.length) {
    root.items.splice(Math.max(first, 0), 0, new Pair(new Scalar('params'), seq));
  }
  let next = doc.toString({ collectionStyle: 'any', lineWidth: 0 });
  if (!next.endsWith('\n')) next += '\n';
  return formatSchema(next);
}

async function walk(dir: string, out: string[]) {
  const entries = await readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    const next = path.join(dir, entry.name);
    if (entry.isDirectory()) await walk(next, out);
    else if (entry.isFile() && /\.ya?ml$/i.test(entry.name)) out.push(next);
  }
}

const roots = [path.resolve('data/components'), path.resolve('data/library')];
let changed = 0;
for (const root of roots) {
  const files: string[] = [];
  await walk(root, files);
  for (const file of files) {
    const source = await readFile(file, 'utf8');
    const next = migrate(source);
    if (next === source) continue;
    await writeFile(file, next);
    changed += 1;
  }
}
console.log(`migrés : ${changed}`);
