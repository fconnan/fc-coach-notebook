import { isMap, isScalar, isSeq, Pair, parseDocument, Scalar, visit, YAMLMap, YAMLSeq } from 'yaml';
import { CATEGORIES } from './layout';

/** Petits objets géométriques : toujours sur une ligne. */
const INLINE_MAPS = new Set(['rect', 'pos', 'at', 'box', 'run', 'dribble', 'pass', 'shoot', 'ball', 'margin', 'padding', 'circle', 'ellipse', 'line', 'polyline', 'polygon', 'path', 'svg', 'defaults']);
/** Suites courtes de nombres, pas des listes d’objets. */
const INLINE_SEQS = new Set(['at', 'box', 'ball', 'pass', 'run', 'dribble', 'shoot', 'upright']);

export function formatSchema(source: string): string {
  if (!source.trim()) return source;
  const doc = parseDocument(source);
  if (doc.errors.length) return source;
  let rewrite = false;
  visit(doc, {
    Map(_key, node, path) {
      if (!(node instanceof YAMLMap)) return;
      if (canonKeys(node, path)) rewrite = true;
      const want = flowMap(path, node);
      if (Boolean(node.flow) !== want) rewrite = true;
      node.flow = want;
    },
    Seq(_key, node, path) {
      if (!(node instanceof YAMLSeq)) return;
      const want = flowSeq(path);
      if (Boolean(node.flow) !== want) rewrite = true;
      node.flow = want;
    }
  });
  if (isMap(doc.contents) && foldParams(doc.contents)) rewrite = true;
  if (isMap(doc.contents) && orderKeys(doc.contents)) rewrite = true;
  if (!rewrite) return source;
  let next = doc.toString({ collectionStyle: 'any', lineWidth: 0 });
  const crlf = source.includes('\r\n');
  if (crlf) next = next.replace(/\n/g, '\r\n');
  const ending = crlf ? '\r\n' : '\n';
  const trailing = source.endsWith(ending) || source.endsWith('\n');
  if (trailing && !next.endsWith('\n')) next += ending;
  if (!trailing && next.endsWith('\n')) next = next.slice(0, next.endsWith('\r\n') ? -2 : -1);
  return next;
}

/** Un appel sans paramètre s’écrit seul : `- pitch.half-attack`. */
function canonKeys(node: YAMLMap, path: readonly unknown[]): boolean {
  const parent = path[path.length - 1];
  if (!(parent instanceof YAMLSeq) || node.items.length !== 1) return false;
  const pair = node.items[0];
  const value = pair.value;
  const empty = value == null || (value instanceof YAMLMap && value.items.length === 0);
  if (!empty) return false;
  const name = label(pair);
  if (!name || name.includes('=')) return false;
  const index = parent.items.indexOf(node);
  if (index < 0) return false;
  parent.items[index] = new Scalar(name);
  return true;
}

function orderKeys(node: YAMLMap): boolean {
  const rank = (pair: Pair) => {
    const key = label(pair);
    if (key === 'version') return 0;
    if (key === 'name') return 1;
    const index = (CATEGORIES as readonly string[]).indexOf(key);
    return index < 0 ? CATEGORIES.length + 2 : index + 1;
  };
  const items = [...node.items];
  const sorted = items.slice().sort((a, b) => rank(a) - rank(b));
  if (sorted.every((pair, index) => pair === items[index])) return false;
  node.items = sorted;
  return true;
}

function setKey(pair: Pair, value: string): boolean {
  const key = pair.key;
  if (!isScalar(key) || key.value === value) return false;
  key.value = value;
  if (key instanceof Scalar) {
    key.source = undefined;
    if (/^[A-Za-z_][\w-]*$/.test(value)) key.type = Scalar.PLAIN;
  }
  return true;
}

function flowMap(path: readonly unknown[], node: YAMLMap) {
  const parent = path[path.length - 1];
  if (parent instanceof YAMLSeq && node.items.length === 1) return false;
  if (callArgs(path) && !hasNestedList(node)) return true;
  const key = pairKey(path);
  if (INLINE_MAPS.has(key)) return true;
  if (parent instanceof Pair && !hasBlockChild(node)) return true;
  if (parent instanceof YAMLSeq) return !hasBlockChild(node);
  return false;
}

/** Sac d’arguments d’un appel : la valeur de l’unique clé d’une entrée de liste. */
function callArgs(path: readonly unknown[]) {
  const pair = path[path.length - 1];
  const map = path[path.length - 2];
  const seq = path[path.length - 3];
  return pair instanceof Pair && map instanceof YAMLMap && map.items.length === 1 && seq instanceof YAMLSeq;
}

function hasNestedList(node: YAMLMap) {
  return node.items.some(item => isSeq(item.value) && !INLINE_SEQS.has(label(item)));
}

function flowSeq(path: readonly unknown[]) {
  if (INLINE_SEQS.has(pairKey(path))) return true;
  return path[path.length - 1] instanceof YAMLSeq;
}

function hasBlockChild(node: YAMLMap) {
  return node.items.some(item => {
    const key = label(item);
    if (isSeq(item.value)) return !INLINE_SEQS.has(key);
    return isMap(item.value) && !INLINE_MAPS.has(key);
  });
}

function pairKey(path: readonly unknown[]) {
  const parent = path[path.length - 1];
  return parent instanceof Pair ? label(parent) : '';
}

/** Une catégorie `$` à un champ s’écrit `$catégorie.champ`. À plusieurs, elle reste un groupe. */
function foldParams(root: YAMLMap): boolean {
  const params = root.get('params', true);
  if (!isSeq(params)) return false;
  return foldSeq(params);
}

function foldSeq(seq: YAMLSeq): boolean {
  let changed = false;
  for (const item of seq.items) {
    if (!isMap(item)) continue;
    for (const pair of item.items) {
      if (isMap(pair.value)) changed = foldMap(pair.value) || changed;
      if (isSeq(pair.value)) changed = foldSeq(pair.value) || changed;
    }
  }
  return collapseSeq(seq) || changed;
}

function foldMap(map: YAMLMap): boolean {
  let changed = false;
  for (const pair of map.items) {
    if (isMap(pair.value)) changed = foldMap(pair.value) || changed;
    if (isSeq(pair.value)) changed = foldSeq(pair.value) || changed;
  }
  const buckets = new Map<string, Array<{ field: string; value: unknown }>>();
  for (const pair of map.items) {
    const key = label(pair);
    if (!key.startsWith('$') || key.includes('=')) continue;
    const body = key.slice(1);
    const dot = body.indexOf('.');
    if (dot < 0) {
      if (!isMap(pair.value)) continue;
      const list = buckets.get(body) || [];
      for (const inner of pair.value.items) list.push({ field: label(inner), value: inner.value });
      buckets.set(body, list);
      continue;
    }
    const category = body.slice(0, dot);
    const field = body.slice(dot + 1);
    if (!category || !field) continue;
    const list = buckets.get(category) || [];
    list.push({ field, value: pair.value });
    buckets.set(category, list);
  }
  if (!buckets.size) return changed;
  const kept = map.items.filter(pair => {
    const key = label(pair);
    if (!key.startsWith('$') || key.includes('=')) return true;
    const body = key.slice(1);
    const category = body.includes('.') ? body.slice(0, body.indexOf('.')) : body;
    return !buckets.has(category);
  });
  let rewritten = false;
  for (const [category, fields] of buckets) {
    const unique: Array<{ field: string; value: unknown }> = [];
    for (const field of fields) {
      const index = unique.findIndex(item => item.field === field.field);
      if (index >= 0) unique[index] = field;
      else unique.push(field);
    }
    if (unique.length === 1) {
      const dotted = `$${category}.${unique[0].field}`;
      const already = map.items.some(pair => label(pair) === dotted && pair.value === unique[0].value);
      if (already && fields.length === 1 && !bodyWasGroup(map, category)) {
        kept.push(map.items.find(pair => label(pair) === dotted) as Pair);
        continue;
      }
      const entry = new YAMLMap();
      entry.set(dotted, unique[0].value);
      kept.push(entry.items[0]);
      rewritten = true;
      continue;
    }
    const group = new YAMLMap();
    for (const field of unique) group.set(field.field, field.value);
    const entry = new YAMLMap();
    entry.set(`$${category}`, group);
    kept.push(entry.items[0]);
    const same = map.items.length === 1 && label(map.items[0]) === `$${category}`;
    if (!same) rewritten = true;
  }
  if (!rewritten) return changed;
  map.items = kept;
  return true;
}

function bodyWasGroup(map: YAMLMap, category: string): boolean {
  return map.items.some(pair => label(pair) === `$${category}`);
}

function entryKeyOf(item: unknown): string {
  if (!isMap(item) || item.items.length !== 1 || !isScalar(item.items[0]?.key)) return '';
  return String(item.items[0].key.value ?? '');
}

function collapseSeq(seq: YAMLSeq): boolean {
  const buckets = new Map<string, { index: number; fields: Array<{ field: string; value: unknown }> }>();
  const drop = new Set<number>();
  for (let index = 0; index < seq.items.length; index += 1) {
    const key = entryKeyOf(seq.items[index]);
    if (!key.startsWith('$') || key.includes('=') || !isMap(seq.items[index])) continue;
    const body = key.slice(1);
    const dot = body.indexOf('.');
    let category = body;
    let incoming: Array<{ field: string; value: unknown }> = [];
    if (dot < 0) {
      const value = seq.items[index].get(key, true);
      if (!isMap(value)) continue;
      incoming = value.items.map(pair => ({ field: label(pair), value: pair.value }));
    } else {
      category = body.slice(0, dot);
      const field = body.slice(dot + 1);
      if (!category || !field) continue;
      incoming = [{ field, value: seq.items[index].get(key, true) }];
    }
    const known = buckets.get(category);
    if (!known) buckets.set(category, { index, fields: incoming });
    else {
      known.fields.push(...incoming);
      drop.add(index);
    }
  }
  let changed = false;
  for (const [category, bucket] of buckets) {
    const unique: Array<{ field: string; value: unknown }> = [];
    for (const field of bucket.fields) {
      const at = unique.findIndex(item => item.field === field.field);
      if (at >= 0) unique[at] = field;
      else unique.push(field);
    }
    const item = seq.items[bucket.index];
    const key = entryKeyOf(item);
    if (unique.length === 1) {
      const dotted = `$${category}.${unique[0].field}`;
      if (key === dotted) continue;
      const next = new YAMLMap();
      next.set(dotted, unique[0].value);
      seq.items[bucket.index] = next;
      changed = true;
      continue;
    }
    const sameGroup = key === `$${category}` && isMap(item) && isMap(item.get(key, true))
      && item.get(key, true).items.length === unique.length
      && unique.every((field, at) => label(item.get(key, true).items[at]) === field.field);
    if (sameGroup && !drop.size) continue;
    const fields = new YAMLMap();
    for (const field of unique) fields.set(field.field, field.value);
    const next = new YAMLMap();
    next.set(`$${category}`, fields);
    seq.items[bucket.index] = next;
    changed = true;
  }
  if (drop.size) {
    seq.items = seq.items.filter((_, index) => !drop.has(index));
    changed = true;
  }
  return changed;
}

function label(pair: Pair) {
  const key = pair.key;
  if (isScalar(key) && key.value != null) return String(key.value);
  return '';
}
