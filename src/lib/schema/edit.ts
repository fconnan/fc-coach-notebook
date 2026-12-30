import { Document, isMap, isScalar, isSeq, parse, parseDocument, YAMLMap, YAMLSeq } from 'yaml';
import { BLOCK_DRAW, BLOCK_GROUP, callAt, isBlockKey, isFamily, listHome } from './blocks';
import { bandOf, blockRank, namedEntry } from './family';
import { genreOf } from './items';
import { compareRef } from './order';
import { mapPath } from './svgGeometry';
import { moveShapeKnot, shapeKnots } from '$lib/editor/shapeModel';
import { isSvgTag, svgAttrsFromYaml, yamlAttrsFromSvg } from './svgShape';
import { formatSchema } from './format';
import { canonicalColor } from './color';
import type { CallArgs, LibraryEntry } from './types';
import { isPlayerTarget, playerKey, receptionHosts, type PlayAction, type PlayPlayer, type PlayTarget } from './play';
import { readTitle, type TitleValue } from './title';

function pathOf(ref: string): (string | number)[] {
  return ref.split('/').map(part => (/^\d+$/.test(part) ? Number(part) : part));
}

/** `trajectory` reste le chemin d’édition. Dans le fichier, il est `$action.trace`. */
function storedPath(doc: Document, ref: string): (string | number)[] {
  const parts = pathOf(ref);
  if ((parts[0] !== 'trajectory' && parts[0] !== 'trace') || !isMap(doc.contents)) return parts;
  const params = doc.contents.get('params', true);
  if (!isSeq(params)) return parts;
  for (let index = 0; index < params.items.length; index += 1) {
    const entry = params.items[index];
    if (!isMap(entry)) continue;
    if (entry.has('$action.trace')) return ['params', index, '$action.trace', ...parts.slice(1)];
    const body = entry.get('$action', true);
    if (isMap(body) && body.has('trace')) return ['params', index, '$action', 'trace', ...parts.slice(1)];
  }
  return parts;
}

/** Pose ou retire `$catégorie.champ` dans `params`. Le formateur choisit le point ou le groupe. */
export function writeEngine(source: string, path: string, value: unknown): string {
  const dot = path.indexOf('.');
  if (dot <= 0) return source;
  const category = path.slice(0, dot);
  const field = path.slice(dot + 1);
  const doc = parseDocument(source);
  if (doc.errors.length || !isMap(doc.contents)) return source;
  let params = doc.contents.get('params', true);
  if (!isSeq(params)) {
    if (value == null) return source;
    params = new YAMLSeq();
    doc.contents.set('params', params);
  }
  const groupKey = `$${category}`;
  const dotted = `$${category}.${field}`;
  const group = params.items.find(item => isMap(item) && item.has(groupKey));
  const body = isMap(group) ? group.get(groupKey, true) : undefined;
  const dotIndex = params.items.findIndex(item => isMap(item) && item.has(dotted));
  if (value == null) {
    if (isMap(body)) {
      body.delete(field);
      if (!body.items.length) {
        const index = params.items.indexOf(group as YAMLMap);
        if (index >= 0) params.items.splice(index, 1);
      }
    }
    if (dotIndex >= 0) params.items.splice(dotIndex, 1);
    if (!params.items.length) doc.contents.delete('params');
  } else if (isMap(body)) {
    body.set(field, doc.createNode(value));
    if (dotIndex >= 0) params.items.splice(dotIndex, 1);
  } else if (dotIndex >= 0 && isMap(params.items[dotIndex])) {
    params.items[dotIndex].set(dotted, doc.createNode(value));
  } else {
    const entry = new YAMLMap();
    entry.set(dotted, doc.createNode(value));
    params.items.push(entry);
  }
  let next = doc.toString({ collectionStyle: 'any', lineWidth: 0 });
  if (!next.endsWith('\n')) next += '\n';
  return formatSchema(next);
}

function nodeAt(doc: Document, ref: string) {
  const path = storedPath(doc, ref);
  const found = doc.getIn(path, true);
  if (found !== undefined) return found;
  const name = path.at(-1);
  if (typeof name !== 'string') return found;
  const parent = doc.getIn(path.slice(0, -1), true);
  if (isScalar(parent) && parent.value === name) return parent;
  return found;
}

function listAddress(path: (string | number)[]): { seq: (string | number)[]; index: number } | null {
  if (path.length >= 2 && typeof path.at(-2) === 'number') {
    return { seq: path.slice(0, -2), index: path.at(-2) as number };
  }
  if (path.length >= 1 && typeof path.at(-1) === 'number') {
    return { seq: path.slice(0, -1), index: path.at(-1) as number };
  }
  return null;
}

const TEST_BLOCK = /^([^=]+)=([\w.-]+)$/;

function oneKey(node: unknown): { key: string; value: unknown } | null {
  if (!isMap(node) || node.items.length !== 1 || !isScalar(node.items[0]?.key)) return null;
  const key = String(node.items[0].key.value ?? '');
  return key ? { key, value: node.items[0].value } : null;
}

/** Descend dans la valeur quand l’item n’a qu’une clé, le type. */
function argsOf(node: unknown): unknown {
  if (!isMap(node) || node.items.length !== 1) return node;
  if (node.has('x') || node.has('y') || node.has('p') || node.has('pos') || node.has('at') || node.has('angle') || node.has('name') || node.has('to')) return node;
  const value = node.items[0]?.value;
  return isMap(value) ? value : node;
}

function round(value: number): string {
  const n = Math.round(value * 1000) / 1000;
  return String(Object.is(n, -0) ? 0 : n);
}

function scalarRange(node: unknown): [number, number] | null {
  if (!isScalar(node) || !node.range) return null;
  return [node.range[0], node.range[1]];
}

function splice(source: string, edits: { start: number; end: number; text: string }[]): string {
  let next = source;
  for (const edit of [...edits].sort((a, b) => b.start - a.start)) {
    next = next.slice(0, edit.start) + edit.text + next.slice(edit.end);
  }
  return next;
}

type Edit = { start: number; end: number; text: string };

function readNum(node: unknown): number | null {
  if (!isScalar(node)) return null;
  const value = typeof node.value === 'number' ? node.value : Number(node.value);
  return Number.isFinite(value) ? value : null;
}

function pairSet(map: YAMLMap, x: number, y: number): Edit[] | null {
  const xs = scalarRange(map.get('x', true));
  const ys = scalarRange(map.get('y', true));
  if (!xs || !ys) return null;
  return [
    { start: xs[0], end: xs[1], text: round(x) },
    { start: ys[0], end: ys[1], text: round(y) }
  ];
}

function pairDelta(map: YAMLMap, dx: number, dy: number): Edit[] | null {
  if (map.has('link')) return null;
  const x = readNum(map.get('x', true));
  const y = readNum(map.get('y', true));
  if (x == null || y == null) return null;
  return pairSet(map, x + dx, y + dy);
}

function seqSet(seq: YAMLSeq, x: number, y: number): Edit[] | null {
  if (seq.items.length < 2) return null;
  const xs = scalarRange(seq.items[0]);
  const ys = scalarRange(seq.items[1]);
  if (!xs || !ys) return null;
  return [
    { start: xs[0], end: xs[1], text: round(x) },
    { start: ys[0], end: ys[1], text: round(y) }
  ];
}

function seqDelta(seq: YAMLSeq, dx: number, dy: number): Edit[] | null {
  const x = readNum(seq.items[0]);
  const y = readNum(seq.items[1]);
  if (x == null || y == null) return null;
  return seqSet(seq, x + dx, y + dy);
}

function pointEdits(node: unknown, x: number, y: number, delta: boolean): Edit[] | null {
  const apply = (target: unknown): Edit[] | null => {
    if (isMap(target)) return delta ? pairDelta(target, x, y) : pairSet(target, x, y);
    if (isSeq(target)) return delta ? seqDelta(target, x, y) : seqSet(target, x, y);
    return null;
  };
  if (!isMap(node)) return null;
  const spots: unknown[] = [];
  const start = node.get('p', true) || node.get('pos', true);
  const end = node.get('to', true);
  const via = node.get('via', true);
  if (delta) {
    if (start) spots.push(start);
    if (end) spots.push(end);
    if (isSeq(via)) spots.push(...via.items);
  } else if (start) {
    spots.push(start);
  }
  const edits: Edit[] = [];
  for (const spot of spots) {
    const found = apply(spot);
    if (found) edits.push(...found);
  }
  if (edits.length) return edits;
  if (node.has('x') && node.has('y')) {
    const found = apply(node);
    if (found) return found;
  }
  const at = node.get('at', true);
  return apply(at);
}

function writePair(source: string, map: YAMLMap, x: number, y: number): string | null {
  const edits = pairSet(map, x, y);
  return edits ? splice(source, edits) : null;
}

/** Remplace les coordonnées de l’item, sans reformater le reste du document. */
export function movePoint(source: string, ref: string, x: number, y: number): string {
  return relocate(source, [{ ref, x, y }], []);
}

/** Déplace plusieurs items d’un coup. `moves` pose une position, `slides` translate tout le tracé (départ, arrivée, passages). */
export function relocate(
  source: string,
  moves: { ref: string; x: number; y: number }[],
  slides: { ref: string; dx: number; dy: number }[]
): string {
  const doc = parseDocument(source);
  if (doc.errors.length) return source;
  const edits: Edit[] = [];
  const missing: { ref: string; x: number; y: number }[] = [];
  for (const move of moves) {
    const raw = nodeAt(doc, move.ref);
    if (isScalar(raw) && typeof raw.value === 'string') {
      const span = scalarRange(raw);
      if (span) edits.push({ start: span[0], end: span[1], text: `${raw.value}: { x: ${round(move.x)}, y: ${round(move.y)} }` });
      continue;
    }
    const node = argsOf(raw);
    const found = pointEdits(node, move.x, move.y, false);
    if (found) edits.push(...found);
    else if (isMap(node) && !node.has('p') && !node.has('pos') && !node.has('at') && !node.has('to')) missing.push(move);
  }
  for (const slide of slides) {
    const found = pointEdits(argsOf(nodeAt(doc, slide.ref)), slide.dx, slide.dy, true);
    if (found) edits.push(...found);
  }
  let next = edits.length ? splice(source, edits) : source;
  for (const move of missing) {
    next = writeToken(next, move.ref, 'x', round(move.x));
    next = writeToken(next, move.ref, 'y', round(move.y));
  }
  return next;
}

function isRelative(map: YAMLMap): boolean {
  const unit = map.get('unit', true);
  return isScalar(unit) && String(unit.value ?? '') === 'relative';
}

function callOf(node: unknown): { key: string; args: YAMLMap } | null {
  if (!isMap(node) || node.items.length !== 1 || !isScalar(node.items[0]?.key)) return null;
  const key = String(node.items[0].key.value ?? '');
  const value = node.items[0].value;
  return { key, args: isMap(value) ? value : new YAMLMap() };
}

function spanOf(map: YAMLMap): { x: number; y: number; w: number; h: number } | null {
  if (isRelative(map)) return null;
  const x = readNum(map.get('x', true));
  const y = readNum(map.get('y', true));
  if (x == null || y == null) return null;
  return {
    x,
    y,
    w: readNum(map.get('width', true)) ?? readNum(map.get('w', true)) ?? 0,
    h: readNum(map.get('height', true)) ?? readNum(map.get('h', true)) ?? 0
  };
}

/** Positions d’un item, dans le repère où elles sont écrites. Les enfants d’un groupe placé restent locaux. */
function collectSpots(node: unknown, spots: YAMLMap[]) {
  const call = callOf(node);
  if (!call) return;
  if (call.key === 'group') {
    if (call.args.has('x') || call.args.has('y')) {
      if (!isRelative(call.args)) spots.push(call.args);
      return;
    }
    const children = call.args.get('items', true);
    if (isSeq(children)) children.items.forEach(child => collectSpots(child, spots));
    return;
  }
  if (isRelative(call.args)) return;
  if (call.args.has('x') && call.args.has('y')) spots.push(call.args);
  collectTrail(call.args, spots);
  const actions = call.args.get('actions', true);
  if (isSeq(actions)) {
    for (const action of actions.items) {
      if (!isMap(action)) continue;
      for (const pair of action.items) {
        if (isMap(pair.value)) collectTrail(pair.value, spots);
      }
    }
  }
}

function collectTrail(map: YAMLMap, spots: YAMLMap[]) {
  for (const key of ['p', 'pos', 'to']) {
    const spot = map.get(key, true);
    if (isMap(spot) && spot.has('x') && spot.has('y')) spots.push(spot);
  }
  const via = map.get('via', true);
  if (isSeq(via)) {
    for (const item of via.items) {
      if (isMap(item) && item.has('x') && item.has('y')) spots.push(item);
    }
  }
}

function gatherSpots(doc: Document): YAMLMap[] {
  const spots: YAMLMap[] = [];
  if (!isMap(doc.contents)) return spots;
  const items = doc.contents.get('items', true);
  if (isSeq(items)) items.items.forEach(item => collectSpots(item, spots));
  return spots;
}

interface DrawnBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** `x` et `y` visent le centre du dessin. `width` et `height` s’étendent des deux côtés. */
function drawnBox(map: YAMLMap, ox: number, oy: number): DrawnBox | null {
  if (map.has('link')) return null;
  const spot = spanOf(map);
  if (!spot) return null;
  return { x: ox + spot.x - spot.w / 2, y: oy + spot.y - spot.h / 2, w: spot.w, h: spot.h };
}

function pushPoint(boxes: DrawnBox[], ox: number, oy: number, x: number | null, y: number | null) {
  if (x == null || y == null) return;
  boxes.push({ x: ox + x, y: oy + y, w: 0, h: 0 });
}

/** Emprise dessinée. Une liaison ne compte pas : le trait est sur la cible, pas sur le x, y gardé. */
function coverNode(node: unknown, ox: number, oy: number, boxes: DrawnBox[]) {
  const call = callOf(node);
  if (!call || isRelative(call.args)) return;
  if (call.key === 'group') {
    const placed = call.args.has('x') || call.args.has('y');
    const dx = placed ? ox + (readNum(call.args.get('x', true)) ?? 0) : ox;
    const dy = placed ? oy + (readNum(call.args.get('y', true)) ?? 0) : oy;
    const children = call.args.get('items', true);
    if (isSeq(children)) children.items.forEach(child => coverNode(child, dx, dy, boxes));
    return;
  }
  const own = drawnBox(call.args, ox, oy);
  if (own) boxes.push(own);
  for (const key of ['p', 'pos', 'to']) {
    const spot = call.args.get(key, true);
    if (!isMap(spot)) continue;
    const box = drawnBox(spot, ox, oy);
    if (box) boxes.push(box);
  }
  pushPoint(boxes, ox, oy, readNum(call.args.get('x1', true)), readNum(call.args.get('y1', true)));
  pushPoint(boxes, ox, oy, readNum(call.args.get('x2', true)), readNum(call.args.get('y2', true)));
  const via = call.args.get('via', true);
  if (isSeq(via)) {
    for (const item of via.items) {
      if (!isMap(item)) continue;
      const box = drawnBox(item, ox, oy);
      if (box) boxes.push(box);
    }
  }
  const actions = call.args.get('actions', true);
  if (isSeq(actions)) {
    for (const action of actions.items) {
      if (!isMap(action)) continue;
      for (const pair of action.items) {
        if (isMap(pair.value)) coverTrail(pair.value, ox, oy, boxes);
      }
    }
  }
}

function coverTrail(map: YAMLMap, ox: number, oy: number, boxes: DrawnBox[]) {
  for (const key of ['p', 'pos', 'to']) {
    const spot = map.get(key, true);
    if (!isMap(spot)) continue;
    const box = drawnBox(spot, ox, oy);
    if (box) boxes.push(box);
  }
  const via = map.get('via', true);
  if (isSeq(via)) {
    for (const item of via.items) {
      if (!isMap(item)) continue;
      const box = drawnBox(item, ox, oy);
      if (box) boxes.push(box);
    }
  }
}

function unionCenter(boxes: DrawnBox[]): { x: number; y: number } | null {
  if (!boxes.length) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const box of boxes) {
    minX = Math.min(minX, box.x);
    minY = Math.min(minY, box.y);
    maxX = Math.max(maxX, box.x + box.w);
    maxY = Math.max(maxY, box.y + box.h);
  }
  if (!Number.isFinite(minX)) return null;
  return { x: (minX + maxX) / 2, y: (minY + maxY) / 2 };
}

function contentCenter(doc: Document): { x: number; y: number } | null {
  const boxes: DrawnBox[] = [];
  if (!isMap(doc.contents)) return null;
  const items = doc.contents.get('items', true);
  if (isSeq(items)) items.items.forEach(item => coverNode(item, 0, 0, boxes));
  if (boxes.length) return unionCenter(boxes);
  const kept = gatherSpots(doc).flatMap(spot => {
    const raw = spanOf(spot);
    return raw ? [{ x: raw.x - raw.w / 2, y: raw.y - raw.h / 2, w: raw.w, h: raw.h }] : [];
  });
  return unionCenter(kept);
}

/** Écrit `$field.origin`, pour que le terrain cadre suive le décalage. */
function writeOrigin(source: string, x: number, y: number): string {
  return writeEngine(source, 'field.origin', { x: Number(round(x)), y: Number(round(y)) });
}

/** Écrit `$view.perspective`. `null` retire la clé. */
export function writeSetting(source: string, key: 'perspective', value: number | null): string {
  return writeEngine(source, `view.${key}`, value);
}

/**
 * Amène un centre en 0, 0.
 * Sans `aim`, c’est le centre du rectangle dessiné. Une liaison suit sa cible.
 * Avec `frameOrigin`, l’origine du document est réécrite pour que le terrain cadre suive.
 */
export function recenter(
  source: string,
  aim?: { x: number; y: number } | null,
  frameOrigin?: { x: number; y: number } | null
): string {
  const doc = parseDocument(source);
  if (doc.errors.length || !isMap(doc.contents)) return source;
  const spots = gatherSpots(doc);
  const center = aim ?? contentCenter(doc);
  if (!center) return source;
  const dx = -center.x;
  const dy = -center.y;
  if (Math.abs(dx) < 1e-9 && Math.abs(dy) < 1e-9) return source;
  const edits: Edit[] = [];
  for (const spot of spots) {
    const box = spanOf(spot);
    if (!box) continue;
    const found = pairSet(spot, box.x + dx, box.y + dy);
    if (found) edits.push(...found);
  }
  let next = edits.length ? splice(source, edits) : source;
  if (frameOrigin) next = writeOrigin(next, frameOrigin.x, frameOrigin.y);
  return next;
}

export type KnotRole = 'start' | 'via' | 'end';

function writePointNode(source: string, node: unknown, x: number, y: number): string | null {
  if (isMap(node)) return writePair(source, node, x, y);
  if (isSeq(node) && node.items.length >= 2) {
    const xs = scalarRange(node.items[0]);
    const ys = scalarRange(node.items[1]);
    if (!xs || !ys) return null;
    return splice(source, [
      { start: xs[0], end: xs[1], text: round(x) },
      { start: ys[0], end: ys[1], text: round(y) }
    ]);
  }
  return null;
}

function yamlText(value: string): string {
  return /^[\w.-]+$/.test(value) ? value : JSON.stringify(value);
}

/** `null` retire la liaison et écrit x, y. Absent, seules les coordonnées bougent. */
export type KnotBind = { link: string; at: string } | null;

function titleClause(source: string, node: unknown): string {
  if (!isMap(node) || !node.has('title')) return '';
  const span = ownSpan(node.get('title', true));
  if (!span) return '';
  return `, title: ${source.slice(span[0], span[1]).trim()}`;
}

function writeBound(source: string, node: unknown, x: number, y: number, bind: KnotBind): string | null {
  // range[2] englobe le saut de ligne. Le garder, sinon le tiret suivant se colle à la ligne.
  const span = ownSpan(node);
  if (!span) return null;
  const kept = titleClause(source, node);
  const text = bind
    ? `{ link: ${yamlText(bind.link)}, at: ${yamlText(bind.at)}, x: ${round(x)}, y: ${round(y)}${kept} }`
    : `{ x: ${round(x)}, y: ${round(y)}${kept} }`;
  return source.slice(0, span[0]) + text + source.slice(span[1]);
}

/** Déplace un point du tracé : départ `p`, arrivée `to` ou `x`/`y`, passage `via`. */
export function moveKnot(source: string, ref: string, role: KnotRole, index: number, x: number, y: number, bind?: KnotBind): string {
  const doc = parseDocument(source);
  if (doc.errors.length) return source;
  const node = argsOf(nodeAt(doc, ref));
  const put = (point: unknown) => bind === undefined
    ? writePointNode(source, point, x, y)
    : writeBound(source, point, x, y, bind);
  if (isSeq(node)) return role === 'end' ? put(node) ?? source : source;
  if (!isMap(node)) return source;
  if (role === 'start') {
    const point = node.get('p', true);
    if (isMap(point) || isSeq(point)) return put(point) ?? source;
    if (node.has('x') && node.has('y')) return put(node) ?? source;
    return source;
  }
  if (role === 'end') {
    const to = node.get('to', true);
    if (isMap(to) || isSeq(to)) return put(to) ?? source;
    if (node.has('x') && node.has('y')) return put(node) ?? source;
    return source;
  }
  const via = node.get('via', true);
  if (!isSeq(via) || index < 0 || index >= via.items.length) return source;
  return put(via.items[index]) ?? source;
}

export type EndName = 'start' | 'end';

/** Liaison qui touche une extrémité. `paired` : l'autre côté est aussi une extrémité. */
export interface EndBond {
  holder: string;
  holderEnd: EndName;
  link: string;
  at: string;
  partner: string;
  partnerEnd: EndName;
  paired: boolean;
}

const SHAPE_ENDS = new Set(['line', 'path', 'polyline', 'polygon']);

function callTag(ref: string): string {
  return ref.split('/').filter(Boolean).pop() || '';
}

/** Un tracé `$draw`, pas une flèche dont le nom finit par `line`. */
function drawnShape(ref: string): boolean {
  return ref.split('/').includes('$draw');
}

function readBind(node: unknown): { link: string; at: string } | null {
  if (!isMap(node)) return null;
  const link = node.get('link', true);
  if (!isScalar(link) || link.value == null || String(link.value) === '') return null;
  const at = node.get('at', true);
  return {
    link: String(link.value),
    at: isScalar(at) && at.value != null && String(at.value) !== '' ? String(at.value) : 'c'
  };
}

interface EndCall {
  ref: string;
  id: string;
  tag: string;
  start: { link: string; at: string } | null;
  end: { link: string; at: string } | null;
  /** Passe vers un joueur : la clé n'est pas `link`. */
  player: { team: string; name: string } | null;
}

function walkActions(map: YAMLMap, ref: string, visit: (ref: string, args: YAMLMap, tag: string) => void) {
  const actions = map.get('actions', true);
  if (!isSeq(actions)) return;
  actions.items.forEach((action, actionIndex) => {
    if (!isMap(action)) return;
    const kind = ACTION_KINDS.find(key => action.has(key));
    if (!kind) return;
    const body = action.get(kind, true);
    if (isMap(body)) visit(`${ref}/actions/${actionIndex}/${kind}`, body, kind);
  });
}

function walkBlockEntries(seq: YAMLSeq, family: string, path: string, visit: (ref: string, args: YAMLMap, tag: string) => void) {
  seq.items.forEach((entry, index) => {
    if (isScalar(entry) && typeof entry.value === 'string' && entry.value.trim()) {
      const name = entry.value.trim();
      visit(`${path}${index}/${name}`, new YAMLMap(), family === BLOCK_DRAW ? name : `${family}.${name}`);
      return;
    }
    const one = oneKey(entry);
    if (one) {
      const args = isMap(one.value) ? one.value : new YAMLMap();
      const ref = `${path}${index}/${one.key}`;
      const id = family === BLOCK_DRAW ? one.key : one.key === family ? family : `${family}.${one.key}`;
      visit(ref, args, id);
      if (family === 'player') walkActions(args, ref, visit);
      return;
    }
    if (isMap(entry)) {
      const ref = `${path}${index}`;
      visit(ref, entry, family);
      if (family === 'player') walkActions(entry, ref, visit);
    }
  });
}

function walkGroupMap(doc: Document, group: YAMLMap, ref: string, visit: (ref: string, args: YAMLMap, tag: string) => void) {
  const nested = group.get('items', true);
  if (!isSeq(nested)) return;
  walkCalls(doc, visit, nested, `${ref}/`);
}

function walkCalls(doc: Document, visit: (ref: string, args: YAMLMap, tag: string) => void, items: unknown = isMap(doc.contents) ? doc.contents.get('items', true) : undefined, path = '') {
  if (!isSeq(items)) return;
  items.items.forEach((item, index) => {
    const one = oneKey(item);
    if (!one || !isSeq(one.value)) return;
    const key = one.key;
    if (TEST_BLOCK.test(key)) {
      walkCalls(doc, visit, one.value, `${path}items/${index}/${key}/`);
      return;
    }
    if (key === BLOCK_GROUP) {
      one.value.items.forEach((group, groupIndex) => {
        if (!isMap(group)) return;
        const ref = `${path}items/${index}/$group/${groupIndex}`;
        visit(ref, group, 'group');
        walkGroupMap(doc, group, ref, visit);
      });
      return;
    }
    if (key === BLOCK_DRAW || isFamily(key)) walkBlockEntries(one.value, key, `${path}items/${index}/${key}/`, visit);
  });
}

function walkRootPlayers(doc: Document, visit: (ref: string, args: YAMLMap, tag: string) => void) {
  if (!isMap(doc.contents)) return;
  const players = doc.contents.get('players', true);
  if (!isSeq(players)) return;
  players.items.forEach((player, index) => {
    if (!isMap(player)) return;
    const actions = player.get('actions', true);
    if (!isSeq(actions)) return;
    actions.items.forEach((action, actionIndex) => {
      if (!isMap(action)) return;
      const kind = ACTION_KINDS.find(key => action.has(key));
      if (!kind) return;
      const body = action.get(kind, true);
      if (isMap(body)) visit(`players/${index}/actions/${actionIndex}/${kind}`, body, kind);
    });
  });
}

function endCalls(doc: Document): EndCall[] {
  const calls: EndCall[] = [];
  const visit = (ref: string, args: YAMLMap, tag: string) => {
    const idNode = args.get('id', true);
    const id = isScalar(idNode) && idNode.value != null ? String(idNode.value) : '';
    const start = readBind(args.get('from', true)) || readBind(args.get('p', true));
    const to = args.get('to', true);
    const end = readBind(to);
    let player: { team: string; name: string } | null = null;
    if (isMap(to) && to.has('team') && !(to.has('x') && to.has('y'))) {
      const team = to.get('team', true);
      const name = to.get('name', true);
      if (isScalar(team) && team.value != null && isScalar(name) && name.value != null) {
        player = { team: String(team.value), name: String(name.value) };
      }
    }
    calls.push({ ref, id, tag, start, end, player });
  };
  walkCalls(doc, visit);
  walkRootPlayers(doc, visit);
  return calls;
}

/** Départ d'action, ou passe vers un joueur : ce bout ne se laisse pas emmener. */
function stuckEnd(call: EndCall, end: EndName): boolean {
  if (!/\/actions\/\d+\//.test(call.ref)) return false;
  if (end === 'start') return true;
  return end === 'end' && Boolean(call.player);
}

const TIP_TAGS = new Set(['run', 'dribble', 'pass', 'shoot', 'line', 'path', 'polyline', 'polygon']);

function hasTips(call: EndCall): boolean {
  return TIP_TAGS.has(call.tag) || call.tag.startsWith('arrow.');
}

/** Bout de la cible que cette liaison touche. Un coin d'action ou de flèche est son arrivée. */
function tipOf(at: string, target: EndCall | undefined): EndName | null {
  if (!target || at.startsWith('k') || !hasTips(target)) return null;
  if (at === 'start') return 'start';
  if (at === 'end') return 'end';
  if (target.tag === 'run' || target.tag === 'dribble' || target.tag === 'pass' || target.tag === 'shoot' || target.tag.startsWith('arrow.')) return 'end';
  return null;
}

function bondBetween(calls: EndCall[], ref: string, end: EndName): EndBond | null {
  const self = calls.find(item => item.ref === ref);
  if (!self) return null;
  const own = end === 'start' ? self.start : self.end;
  if (own) {
    const partner = calls.find(item => item.id && item.id === own.link);
    const partnerEnd = tipOf(own.at, partner);
    const paired = partnerEnd != null && Boolean(partner) && !stuckEnd(partner!, partnerEnd);
    return {
      holder: ref,
      holderEnd: end,
      link: own.link,
      at: own.at,
      partner: partner?.ref || '',
      partnerEnd: partnerEnd || (own.at === 'start' ? 'start' : 'end'),
      paired
    };
  }
  if (end === 'end' && self.player) {
    return {
      holder: ref,
      holderEnd: 'end',
      link: `${self.player.team}:${self.player.name}`,
      at: 'start',
      partner: '',
      partnerEnd: 'start',
      paired: false
    };
  }
  if (!self.id) return null;
  for (const other of calls) {
    for (const side of ['start', 'end'] as const) {
      const bind = side === 'start' ? other.start : other.end;
      if (!bind || bind.link !== self.id) continue;
      const tip = tipOf(bind.at, self);
      if (tip !== end) continue;
      return {
        holder: other.ref,
        holderEnd: side,
        link: bind.link,
        at: bind.at,
        partner: ref,
        partnerEnd: end,
        paired: !stuckEnd(self, end)
      };
    }
  }
  return null;
}

function textOf(node: YAMLMap, key: string): string {
  const value = node.get(key, true);
  if (!isScalar(value) || value.value == null || value.value === '') return '';
  return String(value.value);
}

function playerSpot(node: YAMLMap): { x: number; y: number } {
  const placed = node.get('p', true);
  const spot = isMap(placed) ? placed : node;
  return {
    x: readNum(spot.get('x', true)) ?? 0,
    y: readNum(spot.get('y', true)) ?? 0
  };
}

function playTarget(node: YAMLMap): PlayTarget {
  const to = node.get('to', true);
  if (!isMap(to)) return { x: 0, y: 0 };
  if (to.has('team') && !(to.has('x') && to.has('y'))) {
    const at = textOf(to, 'at');
    const target: PlayTarget = { team: textOf(to, 'team'), name: textOf(to, 'name') };
    if (at && isPlayerTarget(target)) target.at = at;
    return target;
  }
  return { x: readNum(to.get('x', true)) ?? 0, y: readNum(to.get('y', true)) ?? 0 };
}

function collectPlayer(node: YAMLMap, ref: string, into: PlayPlayer[]) {
  const team = textOf(node, 'team');
  const name = textOf(node, 'name');
  if (!team || !name) return;
  const spot = playerSpot(node);
  const actionsNode = node.get('actions', true);
  const actions: PlayAction[] = [];
  if (isSeq(actionsNode)) {
    actionsNode.items.forEach((item, index) => {
      if (!isMap(item)) return;
      const kind = ACTION_KINDS.find(key => item.has(key));
      if (!kind) return;
      const body = item.get(kind, true);
      if (!isMap(body)) return;
      const id = textOf(body, 'id');
      actions.push({
        kind,
        to: playTarget(body),
        via: [],
        ref: `${ref}/actions/${index}/${kind}`,
        ...(id ? { id } : {})
      });
    });
  }
  const ball = node.get('ball', true);
  into.push({
    id: playerKey(team, name),
    x: spot.x,
    y: spot.y,
    ball: isScalar(ball) && ball.value === true,
    actions
  });
}

/** Joueurs du document, dans l'ordre où les passes prennent leur réception. */
function scriptPlayers(doc: Document): PlayPlayer[] {
  const found: PlayPlayer[] = [];
  if (!isMap(doc.contents)) return found;
  walkCalls(doc, (ref, args, tag) => {
    if (tag === 'player' || tag.startsWith('player.')) collectPlayer(args, ref, found);
  });
  const players = doc.contents.get('players', true);
  if (isSeq(players)) {
    players.items.forEach((player, index) => {
      if (isMap(player)) collectPlayer(player, `players/${index}`, found);
    });
  }
  return found;
}

function targetLives(calls: EndCall[], link: string): boolean {
  if (!link) return false;
  if (link.includes(':')) return true;
  return calls.some(call => call.id === link);
}

/** Liaison qui touche cette extrémité, qu'elle porte la clé ou que l'autre trait la désigne. */
export function bondOf(source: string, ref: string, end: EndName): EndBond | null {
  const doc = parseDocument(source);
  if (doc.errors.length) return null;
  const calls = endCalls(doc);
  const players = scriptPlayers(doc);
  const found = bondBetween(calls, ref, end);
  if (found) return found.link && !targetLives(calls, found.link) ? null : found;
  const host = receptionHosts(players).find(item => item.ref === ref && item.end === end);
  if (!host) return null;
  const pass = calls.find(item => item.ref === host.pass);
  const who = pass?.player ? `${pass.player.team}:${pass.player.name}` : '';
  return {
    holder: host.pass,
    holderEnd: 'end',
    link: who,
    at: 'start',
    partner: ref,
    partnerEnd: end,
    paired: end === 'end'
  };
}

function writeValue(source: string, ref: string, key: string, token: string): string {
  const doc = parseDocument(source);
  if (doc.errors.length) return source;
  const node = argsOf(nodeAt(doc, ref));
  if (!isMap(node)) return source;
  const current = node.get(key, true);
  const span = ownSpan(current);
  if (span) return source.slice(0, span[0]) + token + source.slice(span[1]);
  return writeToken(source, ref, key, token);
}

function shapeEndIndex(tag: string, attrs: Record<string, string>, end: EndName): number {
  const knots = shapeKnots(tag, attrs);
  const anchors = knots.map((knot, index) => ({ knot, index })).filter(item => item.knot.role === 'anchor');
  if (!anchors.length) return -1;
  return end === 'start' ? anchors[0].index : anchors[anchors.length - 1].index;
}

function writeShapeEnd(source: string, ref: string, end: EndName, x: number, y: number, bind?: KnotBind): string {
  const tag = callTag(ref);
  const shape = readShape(source, ref);
  if (!drawnShape(ref) || !shape || !SHAPE_ENDS.has(tag)) return source;
  const index = shapeEndIndex(tag, shape.attrs, end);
  let next = index < 0 ? source : writeShape(source, ref, moveShapeKnot(tag, shape.attrs, index, x, y));
  const key = end === 'start' ? 'from' : 'to';
  if (bind === undefined) return next;
  if (bind === null) return dropShapeKey(next, ref, key) ?? next;
  return writeValue(next, ref, key, `{ link: ${yamlText(bind.link)}, at: ${yamlText(bind.at)} }`);
}

function writeCallEnd(source: string, ref: string, end: EndName, x: number, y: number, bind?: KnotBind): string {
  const tag = callTag(ref);
  if (drawnShape(ref) && SHAPE_ENDS.has(tag)) return writeShapeEnd(source, ref, end, x, y, bind);
  if (end === 'start' && /\/actions\/\d+\//.test(ref)) {
    const player = ref.replace(/\/actions\/\d+\/[^/]+$/, '');
    return movePoint(source, player, x, y);
  }
  if (end === 'end' && tag === 'pass' && bind === undefined) {
    const doc = parseDocument(source);
    const node = argsOf(nodeAt(doc, ref));
    const to = isMap(node) ? node.get('to', true) : null;
    if (isMap(to) && to.has('team') && !(to.has('x') && to.has('y'))) return source;
  }
  if (end === 'end' && tag === 'pass' && bind === null) return retargetPass(source, ref, { x, y });
  if (end === 'end' && tag === 'pass' && bind && bind.link.includes(':')) {
    const cut = bind.link.indexOf(':');
    const raw = bind.link.slice(cut + 1);
    const name = /^-?\d+$/.test(raw) ? Number(raw) : raw;
    return retargetPass(source, ref, { team: bind.link.slice(0, cut), name, at: bind.at });
  }
  return moveKnot(source, ref, end, 0, x, y, bind);
}

/** Déplace cette extrémité. Une liaison entre deux extrémités déplace aussi l'autre. */
export function shiftEnd(source: string, ref: string, end: EndName, x: number, y: number, bind?: KnotBind): string {
  const bond = bind ? null : bondOf(source, ref, end);
  let next = writeCallEnd(source, ref, end, x, y, bind);
  if (!bond?.paired || !bond.partner || !bond.partnerEnd) return next;
  const otherRef = bond.holder === ref && bond.holderEnd === end ? bond.partner : bond.holder;
  const otherEnd = bond.holder === ref && bond.holderEnd === end ? bond.partnerEnd : bond.holderEnd;
  if (!otherRef || otherRef === ref && otherEnd === end) return next;
  return writeCallEnd(next, otherRef, otherEnd, x, y, undefined);
}

/** Retire la liaison de cette extrémité, même si la clé est écrite sur l'autre trait. */
export function unbindEnd(source: string, ref: string, end: EndName, point?: { x: number; y: number }): string {
  const bond = bondOf(source, ref, end);
  if (!bond) return source;
  const doc = parseDocument(source);
  if (doc.errors.length) return source;
  const holder = endCalls(doc).find(item => item.ref === bond.holder);
  if (holder?.player && bond.holder === ref) {
    const spot = point || { x: 0, y: 0 };
    return retargetPass(source, ref, spot);
  }
  if (drawnShape(bond.holder) && SHAPE_ENDS.has(callTag(bond.holder))) {
    const key = bond.holderEnd === 'start' ? 'from' : 'to';
    return dropShapeKey(source, bond.holder, key) ?? source;
  }
  const args = argsOf(nodeAt(doc, bond.holder));
  const key = bond.holderEnd === 'start'
    ? (isMap(args) && args.has('from') ? 'from' : 'p')
    : 'to';
  const node = isMap(args) ? args.get(key, true) : null;
  const x = isMap(node) ? readNum(node.get('x', true)) : null;
  const y = isMap(node) ? readNum(node.get('y', true)) : null;
  const spot = point || (x != null && y != null ? { x, y } : { x: 0, y: 0 });
  return writeCallEnd(source, bond.holder, bond.holderEnd, spot.x, spot.y, null);
}

/** Ajoute `id` à l’objet s’il n’en a pas. Les joueurs s’identifient par équipe et numéro. */
export function ensureId(source: string, ref: string): { source: string; id: string } {
  const doc = parseDocument(source);
  if (doc.errors.length) return { source, id: '' };
  const node = argsOf(nodeAt(doc, ref));
  if (isMap(node)) {
    const current = node.get('id', true);
    if (isScalar(current) && current.value != null && String(current.value) !== '') {
      return { source, id: String(current.value) };
    }
  }
  const id = `n${ref.split('/').filter(part => /^\d+$/.test(part)).join('') || '0'}`;
  return { source: writeToken(source, ref, 'id', yamlText(id)), id };
}

/** Écrit les clés de style d’une flèche. `null` retire la clé. */
export function writeArrowStyle(source: string, ref: string, writes: { key: string; value: string | null }[]): string {
  let next = source;
  for (const write of writes) {
    next = write.value == null ? clearArg(next, ref, write.key) : writeToken(next, ref, write.key, write.value);
  }
  return next;
}

function spotText(x: number, y: number): string {
  return `{ x: ${round(x)}, y: ${round(y)} }`;
}

function appendKey(source: string, node: YAMLMap, text: string): string {
  if (!node.range) return source;
  const end = node.range[1];
  if (source[end - 1] === '}') {
    let at = end - 1;
    while (at > node.range[0] && /\s/.test(source[at - 1])) at -= 1;
    const empty = source.slice(node.range[0], at).replace(/\s/g, '') === '{';
    return source.slice(0, at) + (empty ? '' : ', ') + text + source.slice(at);
  }
  const indent = source.slice(node.range[0], end).match(/\n([ \t]+)\S/)?.[1] ?? '  ';
  const at = source[end - 1] === '\n' ? end - 1 : end;
  return source.slice(0, at) + `\n${indent}${text}` + source.slice(at);
}

function insertInSeq(source: string, seq: YAMLSeq, index: number, text: string): string {
  const span = nodeSpan(seq);
  if (!span) return source;
  const body = source.slice(span[0], span[1]);
  if (!body.includes('[')) return source;
  const at = Math.max(0, Math.min(index, seq.items.length));
  if (!seq.items.length) {
    const open = body.indexOf('[');
    if (open < 0) return source;
    return source.slice(0, span[0] + open + 1) + text + source.slice(span[0] + open + 1);
  }
  if (at >= seq.items.length) {
    const last = nodeSpan(seq.items[seq.items.length - 1]);
    if (!last) return source;
    return source.slice(0, last[1]) + ', ' + text + source.slice(last[1]);
  }
  const item = nodeSpan(seq.items[at]);
  if (!item) return source;
  return source.slice(0, item[0]) + text + ', ' + source.slice(item[0]);
}

/** Ajoute un point de passage. Un trajet `[x, y]` devient un objet. */
export function addVia(source: string, ref: string, index: number, x: number, y: number): string {
  const doc = parseDocument(source);
  if (doc.errors.length) return source;
  const node = argsOf(nodeAt(doc, ref));
  const spot = spotText(x, y);
  if (isSeq(node)) {
    const span = nodeSpan(node);
    const xs = scalarRange(node.items[0]);
    const ys = scalarRange(node.items[1]);
    if (!span || !xs || !ys || node.items.length < 2) return source;
    const block = source.slice(span[0], span[1]);
    const text = `{ x: ${source.slice(xs[0], xs[1])}, y: ${source.slice(ys[0], ys[1])}, via: [${spot}] }${block.endsWith('\n') ? '\n' : ''}`;
    return source.slice(0, span[0]) + text + source.slice(span[1]);
  }
  if (!isMap(node)) return source;
  const via = node.get('via', true);
  if (isSeq(via)) return insertInSeq(source, via, index, spot);
  return appendKey(source, node, `via: [${spot}]`);
}

function cutPair(source: string, keyStart: number, valueEnd: number): string {
  let start = keyStart;
  let end = valueEnd;
  let after = end;
  while (after < source.length && /[ \t]/.test(source[after])) after += 1;
  let before = start;
  while (before > 0 && /[ \t]/.test(source[before - 1])) before -= 1;
  if (before > 0 && source[before - 1] === ',') start = before - 1;
  else if (source[after] === ',') {
    end = after + 1;
    if (source[end] === ' ') end += 1;
  } else if (before > 0 && source[before - 1] === '\n') {
    start = before - 1;
  }
  return source.slice(0, start) + source.slice(end);
}

/** Retire une clé de liste. Une clé en début de ligne emporte sa ligne, sans coller la suivante. */
function dropListKey(source: string, map: YAMLMap, key: string): string | null {
  const pair = map.items.find(item => isScalar(item.key) && String(item.key.value ?? '') === key);
  const keyStart = pair ? startOf(pair.key) : null;
  const valueSpan = pair ? nodeSpan(pair.value) : null;
  if (keyStart == null || !valueSpan) return null;
  const line = source.lastIndexOf('\n', keyStart - 1);
  const lineStart = line < 0 ? 0 : line + 1;
  if (source.slice(lineStart, keyStart).trim() !== '') return cutPair(source, keyStart, valueSpan[1]);
  let end = valueSpan[1];
  if (source[end] === '\n') end += 1;
  return source.slice(0, lineStart) + source.slice(end);
}

function removeKey(source: string, map: YAMLMap, key: string): string | null {
  const pair = map.items.find(item => isScalar(item.key) && String(item.key.value ?? '') === key);
  const keyStart = pair ? startOf(pair.key) : null;
  const valueSpan = pair ? nodeSpan(pair.value) : null;
  if (keyStart == null || !valueSpan) return null;
  return cutPair(source, keyStart, valueSpan[1]);
}

function removeSeqItem(source: string, seq: YAMLSeq, index: number): string | null {
  const span = nodeSpan(seq.items[index]);
  if (!span) return null;
  let start = span[0];
  let end = span[1];
  const dashed = withDash(source, start);
  if (dashed !== start) {
    if (source[end] === '\n') end += 1;
    return source.slice(0, dashed) + source.slice(end);
  }
  let after = end;
  while (after < source.length && /[ \t]/.test(source[after])) after += 1;
  if (source[after] === ',') {
    end = after + 1;
    if (source[end] === ' ') end += 1;
  } else {
    let before = start;
    while (before > 0 && /[ \t]/.test(source[before - 1])) before -= 1;
    if (before > 0 && source[before - 1] === ',') start = before - 1;
  }
  return source.slice(0, start) + source.slice(end);
}

const ACTION_KINDS = ['run', 'dribble', 'pass', 'shoot'] as const;
export type ActionKind = (typeof ACTION_KINDS)[number];

function nameToken(name: string | number): string {
  if (typeof name === 'number' && Number.isFinite(name)) return String(name);
  if (/^-?\d+$/.test(String(name))) return String(name);
  return yamlText(String(name));
}

function actionTargetText(to: { x: number; y: number } | { team: string; name: string | number; at?: string }): string {
  if ('team' in to) {
    const at = to.at ? `, at: ${yamlText(to.at)}` : '';
    return `{ team: ${yamlText(to.team)}, name: ${nameToken(to.name)}${at} }`;
  }
  return spotText(to.x, to.y);
}

function appendBlockItem(source: string, seq: YAMLSeq, text: string): string {
  const last = seq.items.length ? nodeSpan(seq.items[seq.items.length - 1]) : null;
  if (!last) return source;
  const line = source.lastIndexOf('\n', last[0] - 1);
  const indent = source.slice(line + 1, last[0]).match(/^[ \t]*/)?.[0] ?? '';
  const gap = source[last[1] - 1] === '\n' ? '' : '\n';
  return source.slice(0, last[1]) + gap + `${indent}- ${text}\n` + source.slice(last[1]);
}

function writeActionsKey(source: string, node: YAMLMap, item: string): string {
  if (!node.range) return source;
  const end = node.range[1];
  if (source[end - 1] === '}') {
    let at = end - 1;
    while (at > node.range[0] && /\s/.test(source[at - 1])) at -= 1;
    const empty = source.slice(node.range[0], at).replace(/\s/g, '') === '{';
    return source.slice(0, at) + (empty ? '' : ', ') + `actions: [{ ${item} }]` + source.slice(at);
  }
  const indent = source.slice(node.range[0], end).match(/\n([ \t]+)\S/)?.[1] ?? '  ';
  const at = source[end - 1] === '\n' ? end - 1 : end;
  return source.slice(0, at) + `\n${indent}actions:\n${indent}  - ${item}` + source.slice(at);
}

/** Ajoute un geste à la fin de la séquence du joueur. */
function insertBlockItem(source: string, seq: YAMLSeq, index: number, text: string): string {
  if (index >= seq.items.length) return appendBlockItem(source, seq, text);
  const item = nodeSpan(seq.items[index]);
  if (!item) return source;
  const start = withDash(source, item[0]);
  const line = source.lastIndexOf('\n', item[0] - 1);
  const indent = source.slice(line + 1, item[0]).match(/^[ \t]*/)?.[0] ?? '';
  return source.slice(0, start) + `${indent}- ${text}\n` + source.slice(start);
}

export function addAction(
  source: string,
  playerRef: string,
  kind: ActionKind,
  to: { x: number; y: number } | { team: string; name: string | number },
  at?: number
): { source: string; ref: string } {
  const doc = parseDocument(source);
  if (doc.errors.length) return { source, ref: '' };
  const node = argsOf(nodeAt(doc, playerRef));
  if (!isMap(node)) return { source, ref: '' };
  const item = `${kind}: { to: ${actionTargetText(to)} }`;
  const actions = node.get('actions', true);
  const index = isSeq(actions) ? Math.max(0, Math.min(at ?? actions.items.length, actions.items.length)) : 0;
  const ref = `${playerRef}/actions/${index}/${kind}`;
  if (isSeq(actions)) {
    const span = nodeSpan(actions);
    const body = span ? source.slice(span[0], span[1]).trimStart() : '';
    if (body.startsWith('[')) return { source: insertInSeq(source, actions, index, `{ ${item} }`), ref };
    return { source: insertBlockItem(source, actions, index, item), ref };
  }
  return { source: writeActionsKey(source, node, item), ref };
}

/** Renomme le geste. Le corps, la cible et les liaisons restent. */
export function rekind(source: string, actionRef: string, kind: ActionKind): { source: string; ref: string } {
  const doc = parseDocument(source);
  if (doc.errors.length) return { source, ref: '' };
  const address = listAddress(pathOf(actionRef));
  if (!address || String(address.seq.at(-1) ?? '') !== 'actions') return { source, ref: '' };
  const seq = doc.getIn(address.seq, true);
  if (!isSeq(seq) || address.index < 0 || address.index >= seq.items.length) return { source, ref: '' };
  const item = seq.items[address.index];
  if (!isMap(item) || item.items.length !== 1) return { source, ref: '' };
  const pair = item.items[0];
  const key = pair?.key;
  if (!isScalar(key)) return { source, ref: '' };
  const current = String(key.value ?? '');
  if (!ACTION_KINDS.includes(current as ActionKind)) return { source, ref: '' };
  if (current === kind) return { source, ref: actionRef };
  const body = pair?.value;
  if (kind !== 'pass' && isMap(body)) {
    const to = body.get('to', true);
    if (isMap(to) && to.has('team') && !(to.has('x') && to.has('y'))) return { source, ref: '' };
  }
  const span = scalarRange(key);
  if (!span) return { source, ref: '' };
  return {
    source: source.slice(0, span[0]) + kind + source.slice(span[1]),
    ref: actionRef.replace(/\/[^/]+$/, `/${kind}`)
  };
}

/** La cible du geste est un joueur, pas un point. */
export function actionAimsPlayer(source: string, actionRef: string): boolean {
  const doc = parseDocument(source);
  if (doc.errors.length) return false;
  const node = argsOf(nodeAt(doc, actionRef));
  if (!isMap(node)) return false;
  const to = node.get('to', true);
  if (!isMap(to)) return false;
  return to.has('team') && !(to.has('x') && to.has('y'));
}

/** Retire un geste. La clé `actions` part avec le dernier. */
export function removeAction(source: string, actionRef: string): string {
  const doc = parseDocument(source);
  if (doc.errors.length) return source;
  const path = pathOf(actionRef);
  const address = listAddress(path);
  if (!address || String(address.seq.at(-1) ?? '') !== 'actions') return source;
  const seq = doc.getIn(address.seq, true);
  if (!isSeq(seq) || address.index < 0 || address.index >= seq.items.length) return source;
  if (seq.items.length === 1) {
    const parent = doc.getIn(address.seq.slice(0, -1), true);
    if (isMap(parent)) return dropListKey(source, parent, 'actions') ?? source;
  }
  return removeItem(source, actionRef);
}

/** Pointe une passe vers un joueur, ou vers un point quand elle est perdue. */
export function retargetPass(
  source: string,
  actionRef: string,
  to: { team: string; name: string | number; at?: string } | { x: number; y: number }
): string {
  const doc = parseDocument(source);
  if (doc.errors.length) return source;
  const node = argsOf(nodeAt(doc, actionRef));
  if (!isMap(node)) return source;
  const text = actionTargetText(to);
  const target = node.get('to', true);
  const span = ownSpan(target);
  if (span) return source.slice(0, span[0]) + text + source.slice(span[1]);
  return appendKey(source, node, `to: ${text}`);
}

/** Retire un point de passage, puis la clé `via` quand la liste est vide. */
export function removeVia(source: string, ref: string, index: number): string {
  const doc = parseDocument(source);
  if (doc.errors.length) return source;
  const node = argsOf(nodeAt(doc, ref));
  if (!isMap(node)) return source;
  const via = node.get('via', true);
  if (!isSeq(via) || index < 0 || index >= via.items.length) return source;
  if (via.items.length <= 1) return removeKey(source, node, 'via') ?? source;
  return removeSeqItem(source, via, index) ?? source;
}

function startOf(node: unknown): number | null {
  if (!node || typeof node !== 'object' || !('range' in node) || !Array.isArray(node.range)) return null;
  return typeof node.range[0] === 'number' ? node.range[0] : null;
}

/** Écrit un scalaire YAML déjà formaté, sans reformater le reste du document. */
function writeToken(source: string, ref: string, key: string, token: string): string {
  const doc = parseDocument(source);
  if (doc.errors.length) return source;
  const raw = nodeAt(doc, ref);
  if (isScalar(raw) && typeof raw.value === 'string') {
    const span = scalarRange(raw);
    if (!span) return source;
    return source.slice(0, span[0]) + `${raw.value}: { ${key}: ${token} }` + source.slice(span[1]);
  }
  const node = argsOf(raw);
  if (!isMap(node) || !node.range) return source;
  const current = node.get(key, true);
  const existing = scalarRange(current) ?? nodeSpan(current);
  if (existing) return splice(source, [{ start: existing[0], end: existing[1], text: token }]);
  const end = node.range[1];
  if (source[end - 1] === '}') {
    let at = end - 1;
    while (at > node.range[0] && /\s/.test(source[at - 1])) at -= 1;
    return source.slice(0, at) + `, ${key}: ${token} ` + source.slice(end - 1);
  }
  const indent = source.slice(node.range[0], end).match(/\n([ \t]+)\S/)?.[1] ?? '  ';
  const at = source[end - 1] === '\n' ? end - 1 : end;
  return source.slice(0, at) + `\n${indent}${key}: ${token}` + source.slice(at);
}

/** Écrit une valeur numérique de l’item, sans reformater le reste du document. */
function writeScalar(source: string, ref: string, key: string, value: number): string {
  return writeToken(source, ref, key, round(value));
}

/** Couleur de remplissage ou de contour d’un tracé SVG. */
export function shapeColor(source: string, ref: string, name: 'fill' | 'stroke'): string {
  const doc = parseDocument(source);
  if (doc.errors.length) return '';
  const node = argsOf(nodeAt(doc, ref));
  if (!isMap(node)) return '';
  const value = node.get(name);
  return typeof value === 'string' ? value : '';
}

function shapeToken(key: string, value: string): string {
  if (key === 'curve' && /^(smooth|line|free)$/.test(value)) return value;
  if (key !== 'd' && key !== 'points' && key !== 'transform' && /^-?\d+(?:\.\d+)?$/.test(value)) return value;
  return JSON.stringify(value);
}

function readShapeMap(source: string, ref: string): { tag: string; attrs: Record<string, string> } | null {
  const tag = ref.split('/').filter(Boolean).pop() || '';
  if (!drawnShape(ref) || !isSvgTag(tag)) return null;
  const doc = parseDocument(source);
  if (doc.errors.length) return null;
  const node = argsOf(nodeAt(doc, ref));
  if (!isMap(node)) return null;
  const attrs: Record<string, string> = {};
  for (const item of node.items) {
    if (!isScalar(item.key) || !isScalar(item.value)) continue;
    const key = String(item.key.value ?? '');
    if (!key) continue;
    attrs[key] = item.value.value == null ? '' : String(item.value.value);
  }
  return { tag, attrs };
}

function dropShapeKey(source: string, ref: string, key: string): string {
  const doc = parseDocument(source);
  if (doc.errors.length) return source;
  const node = argsOf(nodeAt(doc, ref));
  if (!isMap(node) || !node.has(key)) return source;
  return removeKey(source, node, key) ?? source;
}

/** Attributs SVG d’un tracé. Le YAML nomme le centre `x`/`y`. */
export function readShape(source: string, ref: string): { tag: string; attrs: Record<string, string> } | null {
  const found = readShapeMap(source, ref);
  if (!found) return null;
  return { tag: found.tag, attrs: svgAttrsFromYaml(found.tag, found.attrs) };
}

function renameShapeKey(source: string, ref: string, tag: string): string | null {
  const doc = parseDocument(source);
  if (doc.errors.length) return null;
  const parent = doc.getIn(storedPath(doc, ref).slice(0, -1), true);
  if (!isMap(parent) || parent.items.length !== 1) return null;
  const key = parent.items[0]?.key;
  const start = startOf(key);
  const end = key && typeof key === 'object' && 'range' in key && Array.isArray(key.range) ? key.range[1] : null;
  if (start == null || typeof end !== 'number') return null;
  return source.slice(0, start) + tag + source.slice(end);
}

function dropMissingKeys(source: string, ref: string, attrs: Record<string, string>): string {
  let text = source;
  for (;;) {
    const doc = parseDocument(text);
    if (doc.errors.length) return text;
    const node = argsOf(nodeAt(doc, ref));
    if (!isMap(node)) return text;
    const extra = node.items.find(item => {
      if (!isScalar(item.key)) return false;
      const key = String(item.key.value ?? '');
      return key !== 'from' && key !== 'to' && key !== 'title' && !Object.prototype.hasOwnProperty.call(attrs, key);
    });
    if (!extra || !isScalar(extra.key)) return text;
    const cut = removeKey(text, node, String(extra.key.value ?? ''));
    if (!cut || cut === text) return text;
    text = cut;
  }
}

/** Change le type d’un tracé si besoin, puis écrit ses attributs. */
export function retagShape(source: string, ref: string, tag: string, attrs: Record<string, string>): { source: string; ref: string } {
  const current = ref.split('/').filter(Boolean).pop() || '';
  let text = source;
  let nextRef = ref;
  if (current && current !== tag) {
    const renamed = renameShapeKey(text, ref, tag);
    if (!renamed) return { source, ref };
    text = renamed;
    nextRef = ref.slice(0, ref.length - current.length) + tag;
  }
  const kept = { ...attrs };
  if (tag === 'text' && kept.value === undefined) {
    const previous = readShapeMap(text, nextRef);
    if (previous?.attrs.value) kept.value = previous.attrs.value;
  }
  const stored = yamlAttrsFromSvg(tag, kept);
  return { source: dropMissingKeys(writeShape(text, nextRef, kept), nextRef, stored), ref: nextRef };
}

/** Écrit les attributs d’un tracé, sans reformater le reste du document. */
export function writeShape(source: string, ref: string, attrs: Record<string, string>): string {
  const tag = ref.split('/').filter(Boolean).pop() || '';
  const stored = yamlAttrsFromSvg(tag, attrs);
  const current = readShapeMap(source, ref);
  if (!current) return source;
  let next = source;
  for (const [key, value] of Object.entries(stored)) {
    if ((current.attrs[key] ?? '') === value) continue;
    next = writeToken(next, ref, key, shapeToken(key, value));
    current.attrs[key] = value;
  }
  for (const key of ['cx', 'cy']) {
    if (key in stored || !(key in current.attrs)) continue;
    next = dropShapeKey(next, ref, key);
  }
  return next;
}

/** Écrit le style d’un tracé ou d’une zone. Une valeur nulle retire la clé. */
export function writeStyle(source: string, ref: string, entries: { key: string; value: string | null }[]): string {
  const wanted = entries.filter(entry => /^[\w-]+$/.test(entry.key));
  if (!wanted.length) return source;
  const doc = parseDocument(source);
  if (doc.errors.length) return source;
  const raw = nodeAt(doc, ref);
  const filled = wanted.filter(entry => entry.value != null);
  if (isScalar(raw) && typeof raw.value === 'string') {
    if (!filled.length) return source;
    const span = scalarRange(raw);
    if (!span) return source;
    const body = filled.map(entry => `${entry.key}: ${entry.value}`).join(', ');
    return source.slice(0, span[0]) + `${raw.value}: { ${body} }` + source.slice(span[1]);
  }
  const map = argsOf(raw);
  if (!isMap(map)) return source;
  const edits: Edit[] = [];
  const missing: string[] = [];
  for (const entry of wanted) {
    const current = map.get(entry.key, true);
    if (entry.value == null) {
      if (!current) continue;
      const pair = map.items.find(item => isScalar(item.key) && String(item.key.value ?? '') === entry.key);
      const keyStart = pair ? startOf(pair.key) : null;
      const valueSpan = pair ? nodeSpan(pair.value) : null;
      if (keyStart == null || !valueSpan) continue;
      edits.push(cutRange(source, keyStart, valueSpan[1]));
      continue;
    }
    const span = current ? ownSpan(current) : null;
    if (span) edits.push({ start: span[0], end: span[1], text: entry.value });
    else if (!current) missing.push(`${entry.key}: ${entry.value}`);
  }
  const added = insertKeys(source, map, missing);
  if (added) edits.push(added);
  return edits.length ? splice(source, edits) : source;
}

/** Pose le remplissage ou le contour d’un tracé SVG. */
export function paintShape(source: string, ref: string, name: 'fill' | 'stroke', value: string): string {
  const tag = ref.split('/').filter(Boolean).pop() || '';
  const color = canonicalColor(value);
  if (!isSvgTag(tag) || !color) return source;
  return writeToken(source, ref, name, JSON.stringify(color));
}

function refIndex(ref: string): number {
  return listAddress(pathOf(ref))?.index ?? -1;
}

const CLONE_NUDGE = 2;

type SeatPoint = { x: number; y: number };

const SEAT_STEP = 5;

const SEAT_DIRS: Array<[number, number]> = [
  [1, 0], [0, -1], [-1, 0], [0, 1],
  [1, -1], [-1, -1], [-1, 1], [1, 1]
];

function seatRound(value: number): number {
  return Math.round(value * 100) / 100;
}

function seatBusy(spot: SeatPoint, taken: SeatPoint[], step: number): boolean {
  return taken.some(point => Math.hypot(point.x - spot.x, point.y - spot.y) < step * 0.75);
}

/** Première place libre autour du point : à droite, puis autour, puis un anneau plus loin. */
export function seatBeside(origin: SeatPoint, taken: SeatPoint[], step = SEAT_STEP): SeatPoint {
  for (let ring = 1; ring <= 4; ring += 1) {
    for (const [dx, dy] of SEAT_DIRS) {
      const spot = { x: seatRound(origin.x + dx * step * ring), y: seatRound(origin.y + dy * step * ring) };
      if (!seatBusy(spot, taken, step)) return spot;
    }
  }
  return { x: seatRound(origin.x + step), y: seatRound(origin.y) };
}

/** Le point demandé, ou la place libre autour s’il est déjà pris. */
export function seatFree(at: SeatPoint, taken: SeatPoint[], step = SEAT_STEP): SeatPoint {
  if (!seatBusy(at, taken, step)) return { x: seatRound(at.x), y: seatRound(at.y) };
  return seatBeside(at, taken, step);
}

/** Décale un groupe à côté de lui-même. `null` si les points sont empilés : les poser autour. */
export function seatShift(anchors: SeatPoint[], taken: SeatPoint[], step = SEAT_STEP): { dx: number; dy: number } | null {
  if (anchors.length < 2) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const point of anchors) {
    minX = Math.min(minX, point.x);
    minY = Math.min(minY, point.y);
    maxX = Math.max(maxX, point.x);
    maxY = Math.max(maxY, point.y);
  }
  const width = maxX - minX;
  const height = maxY - minY;
  if (Math.hypot(width, height) < step * 0.5) return null;
  for (let ring = 1; ring <= 3; ring += 1) {
    for (const [dx, dy] of SEAT_DIRS) {
      const shiftX = seatRound(dx === 0 ? 0 : dx * (width + step) * ring);
      const shiftY = seatRound(dy === 0 ? 0 : dy * (height + step) * ring);
      const moved = anchors.map(point => ({ x: point.x + shiftX, y: point.y + shiftY }));
      if (moved.every(point => !seatBusy(point, taken, step))) return { dx: shiftX, dy: shiftY };
    }
  }
  return { dx: seatRound(width + step), dy: 0 };
}

export type CloneOptions = {
  /** Met la copie en fin de liste (dessus), au lieu de juste après la source. */
  atEnd?: boolean;
  /** Pose l’ancre à cette position, sans le décalage de 2 m. */
  to?: { x: number; y: number };
  /** Applique le décalage de 2 m (défaut : oui, sauf si `to` est fourni). */
  nudge?: boolean;
};

/** Texte YAML d’un item, avec son tiret et son indent. */
export function itemBody(source: string, ref: string): string | null {
  const doc = parseDocument(source);
  if (doc.errors.length) return null;
  const address = listAddress(pathOf(ref));
  if (!address) return null;
  const seq = doc.getIn(address.seq, true);
  if (!isSeq(seq) || address.index < 0 || address.index >= seq.items.length) return null;
  const span = nodeSpan(seq.items[address.index]);
  if (!span) return null;
  const line = source.lastIndexOf('\n', span[0] - 1);
  const start = line < 0 ? 0 : line + 1;
  const body = source.slice(start, span[1]).replace(/[ \t]+$/, '');
  return body.trim() ? body : null;
}

/** Position d’ancrage écrite (x/y ou p/pos). */
export function itemAnchor(source: string, ref: string): { x: number; y: number } | null {
  const doc = parseDocument(source);
  if (doc.errors.length) return null;
  const node = argsOf(nodeAt(doc, ref));
  if (!isMap(node)) return null;
  const x = readNum(node.get('x', true));
  const y = readNum(node.get('y', true));
  if (x != null && y != null) return { x, y };
  for (const key of ['p', 'pos', 'at']) {
    const spot = node.get(key, true);
    if (!isMap(spot)) continue;
    const sx = readNum(spot.get('x', true));
    const sy = readNum(spot.get('y', true));
    if (sx != null && sy != null) return { x: sx, y: sy };
  }
  return null;
}

export function ensureBlock(doc: Document, family: string, rank: (key: string) => number): { seq: YAMLSeq; index: number } | null {
  if (!isMap(doc.contents)) return null;
  let items = doc.contents.get('items', true);
  if (!isSeq(items)) {
    items = new YAMLSeq();
    doc.contents.set('items', items);
  }
  for (let i = 0; i < items.items.length; i += 1) {
    const one = oneKey(items.items[i]);
    if (one?.key === family && isSeq(one.value)) return { seq: one.value, index: i };
  }
  const seq = new YAMLSeq();
  const block = new YAMLMap();
  block.set(family, seq);
  const want = rank(family);
  let at = items.items.length;
  for (let i = 0; i < items.items.length; i += 1) {
    const key = oneKey(items.items[i])?.key || '';
    if (key && rank(key) > want) {
      at = i;
      break;
    }
  }
  items.items.splice(at, 0, block);
  return { seq, index: at };
}

function dropEmptyBlocks(seq: YAMLSeq) {
  for (let i = seq.items.length - 1; i >= 0; i -= 1) {
    const one = oneKey(seq.items[i]);
    if (!one || !isSeq(one.value)) continue;
    if (one.key === BLOCK_GROUP) {
      for (const group of one.value.items) {
        if (!isMap(group)) continue;
        const nested = group.get('items', true);
        if (isSeq(nested)) dropEmptyBlocks(nested);
      }
    }
    if (one.value.items.length === 0) seq.items.splice(i, 1);
  }
}

/** Ajoute une entrée dans le bloc de sa famille. `body` est le texte d’un item, avec son tiret. */
export function appendBody(source: string, body: string, family = ''): { source: string; ref: string } | null {
  const trimmed = body.replace(/\s+$/, '').replace(/^\s*-\s?/, '');
  if (!trimmed || !family || !isBlockKey(family)) return null;
  let entry: unknown;
  try { entry = parse(trimmed); } catch { return null; }
  const doc = parseDocument(source);
  if (doc.errors.length || !isMap(doc.contents)) return null;
  const block = ensureBlock(doc, family, key => blockRank(key));
  if (!block) return null;
  const node = doc.createNode(entry);
  block.seq.add(node);
  let text = doc.toString({ collectionStyle: 'any', lineWidth: 0 });
  if (!text.endsWith('\n')) text += '\n';
  text = formatSchema(text);
  const index = block.seq.items.length - 1;
  const named = oneKey(node);
  const scalar = isScalar(node) && node.value != null ? String(node.value) : '';
  const leaf = named ? `/${named.key}` : scalar ? `/${scalar}` : '';
  return { source: text, ref: `items/${block.index}/${family}/${index}${leaf}` };
}

/** Place l’item au-dessus des autres : `z-index` au-dessus du maximum connu. */
export function raiseFront(
  source: string,
  ref: string,
  library: { id: string; doc?: { 'z-index'?: number } }[] = []
): string {
  const doc = parseDocument(source);
  if (doc.errors.length || !isMap(doc.contents)) return source;
  const byId = new Map<string, LibraryEntry>(library.map(entry => [entry.id, entry as LibraryEntry]));
  const mine = callAt(ref)?.id || '';
  const band = bandOf(namedEntry(byId, mine), byId);
  const defaults = new Map(
    library.map(entry => [entry.id, typeof entry.doc?.['z-index'] === 'number' ? entry.doc['z-index'] as number : 0])
  );
  let max = 0;
  walkCalls(doc, (_ref, args, id) => {
    const other = namedEntry(byId, id);
    if (bandOf(other, byId) !== band) return;
    const written = readNum(args.get('z-index', true));
    const base = written ?? (other ? defaults.get(other.id) : undefined) ?? 0;
    if (base > max) max = base;
  });
  return setArg(source, ref, 'z-index', String(Math.floor(max) + 1));
}

/** Copie l’item. Par défaut juste après lui-même, décalé pour qu’on le voie. */
export function cloneItem(source: string, ref: string, options: CloneOptions = {}): { source: string; ref: string } | null {
  const doc = parseDocument(source);
  if (doc.errors.length) return null;
  const address = listAddress(pathOf(ref));
  if (!address) return null;
  const seq = doc.getIn(address.seq, true);
  if (!isSeq(seq) || address.index < 0 || address.index >= seq.items.length) return null;
  const body = itemBody(source, ref);
  if (!body) return null;
  const parts = ref.split('/');
  const place = callAt(ref);
  const index = place?.index ?? -1;
  if (!Number.isInteger(index) || index < 0 || !place) return null;
  const indexAt = place.seq.split('/').filter(Boolean).length;
  let inserted: string;
  let cloned: string;
  if (options.atEnd) {
    const last = nodeSpan(seq.items[seq.items.length - 1]);
    if (!last) return null;
    const gap = source[last[1] - 1] === '\n' ? '' : '\n';
    inserted = source.slice(0, last[1]) + gap + body + source.slice(last[1]);
    parts[indexAt] = String(seq.items.length);
    cloned = parts.join('/');
  } else {
    const span = nodeSpan(seq.items[address.index]);
    if (!span) return null;
    inserted = source.slice(0, span[1]) + '\n' + body + source.slice(span[1]);
    parts[indexAt] = String(index + 1);
    cloned = parts.join('/');
  }
  if (options.to) {
    const from = itemAnchor(inserted, cloned);
    if (from) return { source: slideClone(inserted, cloned, options.to.x - from.x, options.to.y - from.y), ref: cloned };
    return { source: movePoint(inserted, cloned, options.to.x, options.to.y), ref: cloned };
  }
  if (options.nudge === false) return { source: inserted, ref: cloned };
  return { source: nudgeClone(inserted, cloned), ref: cloned };
}

/** Translate un item : tracé `d`, sommets, puis position. */
export function shiftItem(source: string, ref: string, dx: number, dy: number): string {
  return slideClone(source, ref, dx, dy);
}

/** Décale la copie : le tracé `d`, les sommets, puis la position. */
function slideClone(source: string, ref: string, dx: number, dy: number): string {
  if (!dx && !dy) return source;
  const doc = parseDocument(source);
  if (doc.errors.length) return source;
  const node = argsOf(nodeAt(doc, ref));
  let next = source;
  if (isMap(node)) {
    const d = node.get('d');
    if (typeof d === 'string' && d) {
      next = writeToken(next, ref, 'd', JSON.stringify(mapPath(d, (value) => value + dx, (value) => value + dy)));
    }
    const points = node.get('points');
    if (typeof points === 'string' && points.trim()) {
      const values = points.trim().split(/[\s,]+/).map(Number);
      const pairs: string[] = [];
      for (let i = 0; i + 1 < values.length; i += 2) {
        if (!Number.isFinite(values[i]) || !Number.isFinite(values[i + 1])) continue;
        pairs.push(`${round(values[i] + dx)},${round(values[i + 1] + dy)}`);
      }
      if (pairs.length) next = writeToken(next, ref, 'points', JSON.stringify(pairs.join(' ')));
    }
  }
  return relocate(next, [], [{ ref, dx, dy }]);
}

function nudgeClone(source: string, ref: string): string {
  return slideClone(source, ref, CLONE_NUDGE, CLONE_NUDGE);
}

/** Retire plusieurs items. Les plus loin dans la liste partent d’abord, pour ne pas décaler les suivants. */
export function removeItems(source: string, refs: string[]): string {
  const ordered = [...new Set(refs)].sort((a, b) => compareRef(b, a));
  return ordered.reduce((text, ref) => removeItem(text, ref), source);
}

/** Retire l’item de sa liste. */
export function removeItem(source: string, ref: string): string {
  const doc = parseDocument(source);
  if (doc.errors.length) return source;
  const path = pathOf(ref);
  const address = listAddress(path);
  if (!address) return source;
  const { index } = address;
  const seq = doc.getIn(address.seq, true);
  if (!isSeq(seq) || index < 0 || index >= seq.items.length) return source;
  const listKey = String(address.seq.at(-1) ?? '');
  if (seq.items.length === 1 && isBlockKey(listKey)) {
    const blockPath = address.seq.slice(0, -1);
    const blockIndex = blockPath.at(-1);
    const parentPath = blockPath.slice(0, -1);
    const parent = parentPath.length ? doc.getIn(parentPath, true) : undefined;
    if (typeof blockIndex === 'number' && isSeq(parent)) {
      if (parent.items.length === 1 && parentPath.length === 1 && parentPath[0] === 'items' && isMap(doc.contents)) {
        return dropListKey(source, doc.contents, 'items') ?? source;
      }
      return removeSeqItem(source, parent, blockIndex) ?? source;
    }
  }
  if (seq.items.length === 1 && listKey === 'items') {
    const parentPath = address.seq.slice(0, -1);
    const parent = parentPath.length ? doc.getIn(parentPath, true) : doc.contents;
    if (isMap(parent)) return dropListKey(source, parent, listKey) ?? source;
  }
  const span = nodeSpan(seq.items[index]);
  if (!span) return source;
  let before = span[0];
  while (before > 0 && /[ \t]/.test(source[before - 1])) before -= 1;
  if (before > 0 && source[before - 1] === '-') {
    const start = withDash(source, span[0]);
    let end = span[1];
    if (source[end] === '\n') end += 1;
    return source.slice(0, start) + source.slice(end);
  }
  return removeSeqItem(source, seq, index) ?? source;
}

/** Écrit `wave` ou `amp`. Un trajet `[x, y]` devient un objet. */
export function setTravel(source: string, ref: string, key: 'wave' | 'amp', value: number): string {
  const doc = parseDocument(source);
  if (doc.errors.length) return source;
  const node = argsOf(nodeAt(doc, ref));
  if (isMap(node)) return writeScalar(source, ref, key, value);
  if (!isSeq(node) || node.items.length < 2) return source;
  const span = nodeSpan(node);
  const xs = scalarRange(node.items[0]);
  const ys = scalarRange(node.items[1]);
  if (!span || !xs || !ys) return source;
  const block = source.slice(span[0], span[1]);
  const text = `{ x: ${source.slice(xs[0], xs[1])}, y: ${source.slice(ys[0], ys[1])}, ${key}: ${round(value)} }${block.endsWith('\n') ? '\n' : ''}`;
  return source.slice(0, span[0]) + text + source.slice(span[1]);
}

/** Écrit l’angle de l’item, en degrés, sans reformater le reste du document. */
export function setAngle(source: string, ref: string, angle: number): string {
  return writeScalar(source, ref, 'angle', angle);
}

function walkMaps(node: unknown, visit: (map: YAMLMap) => void) {
  if (isMap(node)) {
    visit(node);
    for (const pair of node.items) walkMaps(pair.value, visit);
  } else if (isSeq(node)) {
    for (const item of node.items) walkMaps(item, visit);
  }
}

/** Une passe vise l'id de cette action (`to.at`). */
export function passAimsAt(source: string, actionRef: string): boolean {
  const id = readArg(source, actionRef, 'id');
  if (!id) return false;
  const doc = parseDocument(source);
  if (doc.errors.length) return false;
  let found = false;
  walkMaps(doc.contents, map => {
    if (found) return;
    const pass = map.get('pass', true);
    if (!isMap(pass)) return;
    const to = pass.get('to', true);
    if (!isMap(to)) return;
    const at = to.get('at', true);
    if (isScalar(at) && String(at.value ?? '') === id) found = true;
  });
  return found;
}

/** Texte d’un argument, s’il est écrit sur l’appel. */
export function readArg(source: string, ref: string, key: string): string | null {
  const doc = parseDocument(source);
  if (doc.errors.length) return null;
  const node = argsOf(nodeAt(doc, ref));
  if (!isMap(node) || !node.has(key)) return null;
  const value = node.get(key, true);
  return isScalar(value) ? String(value.value ?? '') : null;
}

/** Écrit un argument de l’item. Il l’emporte sur les defaults, la session et la déclaration. */
export function setArg(source: string, ref: string, key: string, value: string): string {
  if (!/^[\w-]+$/.test(key) || !/^[\w.-]+$/.test(value)) return source;
  return writeToken(source, ref, key, value);
}

/** Jeton YAML d’un scalaire. Les couleurs, les espaces et les `$` sont entre guillemets. */
export function yamlScalar(value: string): string {
  return yamlText(value);
}

/**
 * Écrit un argument, y compris une couleur `#hex`, un texte avec espace, ou une clé `$catégorie.champ`.
 * Une valeur vide retire la clé.
 */
export function writeArg(source: string, ref: string, key: string, value: string): string {
  if (!/^\$?[\w.-]+$/.test(key)) return source;
  if (!value) return clearArg(source, ref, key);
  return writeToken(source, ref, key, yamlText(value));
}

/** Écrit un jeton YAML déjà formé, par exemple une liste `[label]`. */
export function writeArgToken(source: string, ref: string, key: string, token: string): string {
  if (!/^\$?[\w.-]+$/.test(key) || !token.trim()) return source;
  return writeToken(source, ref, key, token.trim());
}

/** Le tampon d’un joueur sans numéro n’en invente pas un. Un numéro écrit garde le suivant. Le ballon se copie. */
export function blankCopiedPlayer(before: string, from: string, after: string, created: string): string {
  const raw = readArg(before, from, 'name');
  let next = raw != null && raw.trim() !== '' ? after : writeArgToken(after, created, 'name', '""');
  if (readArg(before, from, 'ball') === 'true') next = setArg(next, created, 'ball', 'true');
  return next;
}

function cutRange(source: string, keyStart: number, valueEnd: number): Edit {
  let start = keyStart;
  let end = valueEnd;
  let after = end;
  while (after < source.length && /[ \t]/.test(source[after])) after += 1;
  let before = start;
  while (before > 0 && /[ \t]/.test(source[before - 1])) before -= 1;
  if (before > 0 && source[before - 1] === ',') start = before - 1;
  else if (source[after] === ',') {
    end = after + 1;
    if (source[end] === ' ') end += 1;
  }
  return { start, end, text: '' };
}

function insertKeys(source: string, map: YAMLMap, lines: string[]): Edit | null {
  if (!map.range || !lines.length) return null;
  const end = map.range[1];
  if (source[end - 1] === '}') {
    let at = end - 1;
    while (at > map.range[0] && /\s/.test(source[at - 1])) at -= 1;
    return { start: at, end: at, text: `, ${lines.join(', ')} ` };
  }
  const indent = source.slice(map.range[0], end).match(/\n([ \t]+)\S/)?.[1] ?? '  ';
  const at = source[end - 1] === '\n' ? end - 1 : end;
  return { start: at, end: at, text: `\n${lines.map(line => `${indent}${line}`).join('\n')}` };
}

const PLACED_KEYS = ['x', 'y', 'w', 'h', 'unit', 'z-index', 'locked', 'rotate', 'mirror', 'fill', 'alpha', 'title'] as const;

/** Change seulement la clé de l’appel. Les arguments restent. */
export function renameCall(source: string, ref: string, nextId: string): string {
  if (!/^[\w.-]+$/.test(nextId)) return source;
  const doc = parseDocument(source);
  if (doc.errors.length) return source;
  const path = storedPath(doc, ref);
  const name = path.at(-1);
  if (typeof name !== 'string' || name === nextId) return source;
  const parent = doc.getIn(path.slice(0, -1), true);
  if (isScalar(parent) && String(parent.value ?? '') === name) {
    const span = scalarRange(parent);
    if (!span) return source;
    return source.slice(0, span[0]) + nextId + source.slice(span[1]);
  }
  if (!isMap(parent) || parent.items.length !== 1 || !isScalar(parent.items[0]?.key)) return source;
  if (String(parent.items[0].key.value ?? '') !== name) return source;
  const span = scalarRange(parent.items[0].key);
  if (!span) return source;
  return source.slice(0, span[0]) + nextId + source.slice(span[1]);
}

/** Le groupe a un cadre écrit : largeur et hauteur. « Dégrouper » ne le concerne pas. */
export function groupHasBox(source: string, ref: string): boolean {
  const w = Number(readArg(source, ref, 'w'));
  const h = Number(readArg(source, ref, 'h'));
  return Number.isFinite(w) && Number.isFinite(h);
}

function entryArgs(item: unknown): YAMLMap {
  const one = oneKey(item);
  if (one && isMap(one.value)) return one.value;
  if (isMap(item) && !one) return item;
  return new YAMLMap();
}

/** L’appel devient un groupe. Il garde sa place et sa peinture, et reçoit la définition. */
export function inlineGroup(source: string, ref: string, defSource: string): string {
  let plain: { params?: unknown; items?: unknown };
  try { plain = parse(defSource) as { params?: unknown; items?: unknown }; }
  catch { return source; }
  const doc = parseDocument(source);
  if (doc.errors.length || !isMap(doc.contents)) return source;
  const address = listAddress(storedPath(doc, ref));
  if (!address) return source;
  const seq = doc.getIn(address.seq, true);
  if (!isSeq(seq)) return source;
  const args = entryArgs(seq.items[address.index]);
  const body = new YAMLMap();
  for (const key of PLACED_KEYS) {
    const node = args.get(key, true);
    if (isScalar(node)) body.set(key, node.value);
  }
  if (Array.isArray(plain.params) && plain.params.length) body.set('params', plain.params);
  if (Array.isArray(plain.items)) body.set('items', plain.items);
  seq.items.splice(address.index, 1);
  const items = doc.contents.get('items', true);
  if (isSeq(items)) dropEmptyBlocks(items);
  const block = ensureBlock(doc, BLOCK_GROUP, key => blockRank(key));
  if (!block) return source;
  block.seq.add(body);
  let text = doc.toString({ collectionStyle: 'any', lineWidth: 0 });
  if (!text.endsWith('\n')) text += '\n';
  return formatSchema(text);
}

function placedKey(key: string): boolean {
  return (PLACED_KEYS as readonly string[]).includes(key);
}

function plainAt(value: unknown, ref: string): unknown {
  let node = value;
  for (const part of ref.split('/').filter(Boolean)) {
    if (!node || typeof node !== 'object') return undefined;
    if (Array.isArray(node)) {
      const index = Number(part);
      if (!Number.isInteger(index)) return undefined;
      node = node[index];
      continue;
    }
    node = (node as Record<string, unknown>)[part];
  }
  return node;
}

/** Le groupe comme schéma éditable. La place et la peinture restent sur le schéma parent. */
export function groupSchema(source: string, ref: string): string | null {
  let root: unknown;
  try { root = parse(source); }
  catch { return null; }
  const body = plainAt(root, ref);
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
  const schema: Record<string, unknown> = { version: 'fccn-schema:1', items: [] as unknown[] };
  const blocks = schema.items as unknown[];
  for (const [key, value] of Object.entries(body as Record<string, unknown>)) {
    if (placedKey(key)) continue;
    if (key === 'params') {
      schema.params = value;
      continue;
    }
    if (key === 'items' && Array.isArray(value)) blocks.push(...value);
  }
  const next = new Document(schema);
  let text = next.toString({ collectionStyle: 'any', lineWidth: 0 });
  if (!text.endsWith('\n')) text += '\n';
  return formatSchema(text);
}

/** Remplace la définition du groupe. x, y, w, h et la peinture restent. */
export function replaceGroup(source: string, ref: string, defSource: string): string {
  let plain: Record<string, unknown>;
  try {
    const parsed = parse(defSource);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return source;
    plain = parsed as Record<string, unknown>;
  } catch { return source; }
  if (!Array.isArray(plain.items)) return source;
  const doc = parseDocument(source);
  if (doc.errors.length) return source;
  const node = nodeAt(doc, ref);
  if (!isMap(node)) return source;
  const gone = node.items.flatMap(pair => {
    if (!isScalar(pair.key)) return [];
    const key = String(pair.key.value ?? '');
    return key && !placedKey(key) ? [key] : [];
  });
  for (const key of gone) node.delete(key);
  if (plain.params !== undefined) node.set('params', plain.params);
  node.set('items', plain.items.filter(block => block && typeof block === 'object' && !Array.isArray(block)));
  let text = doc.toString({ collectionStyle: 'any', lineWidth: 0 });
  if (!text.endsWith('\n')) text += '\n';
  return formatSchema(text);
}

/** Un appel `{ type: { } }` redevient le scalaire `type`. */
function bareCall(source: string, ref: string): string {
  const doc = parseDocument(source);
  if (doc.errors.length) return source;
  const path = storedPath(doc, ref);
  const name = path.at(-1);
  if (typeof name !== 'string') return source;
  const item = doc.getIn(path.slice(0, -1), true);
  if (!isMap(item) || item.items.length !== 1) return source;
  const key = item.items[0]?.key;
  const value = item.items[0]?.value;
  if (!isScalar(key) || String(key.value ?? '') !== name || !isMap(value) || value.items.length) return source;
  const span = nodeSpan(item);
  if (!span) return source;
  return source.slice(0, span[0]) + name + source.slice(span[1]);
}

/** Retire un argument de l’item. La valeur revient aux defaults, puis à la session, puis à la déclaration. */
export function clearArg(source: string, ref: string, key: string): string {
  if (!/^\$?[\w.-]+$/.test(key)) return source;
  const doc = parseDocument(source);
  if (doc.errors.length) return source;
  const node = argsOf(nodeAt(doc, ref));
  if (!isMap(node)) return source;
  const next = removeKey(source, node, key);
  return next == null ? source : bareCall(next, ref);
}

function titleToken(text: string, dx: number, dy: number): string {
  const ox = Math.round(dx * 1000) / 1000;
  const oy = Math.round(dy * 1000) / 1000;
  if (Math.abs(ox) < 1e-9 && Math.abs(oy) < 1e-9) return yamlText(text);
  const parts = [`text: ${yamlText(text)}`];
  if (Math.abs(ox) >= 1e-9) parts.push(`dx: ${ox}`);
  if (Math.abs(oy) >= 1e-9) parts.push(`dy: ${oy}`);
  return `{ ${parts.join(', ')} }`;
}

function blankTitle(text: string, dx: number, dy: number): boolean {
  return !text.trim() && Math.abs(dx) < 1e-9 && Math.abs(dy) < 1e-9;
}

function writeRootKey(source: string, key: string, token: string | null): string {
  const doc = parseDocument(source);
  if (doc.errors.length || !isMap(doc.contents)) return source;
  const map = doc.contents;
  if (token == null) {
    const cut = removeKey(source, map, key);
    return cut ?? source;
  }
  const span = ownSpan(map.get(key, true));
  if (span) return source.slice(0, span[0]) + token + source.slice(span[1]);
  const end = map.range?.[1] ?? source.length;
  const at = end > 0 && source[end - 1] === '\n' ? end - 1 : end;
  return source.slice(0, at) + `\n${key}: ${token}` + source.slice(at);
}

function putTitle(source: string, map: YAMLMap, text: string, dx: number, dy: number): string {
  if (blankTitle(text, dx, dy)) {
    const cut = removeKey(source, map, 'title');
    return cut ?? source;
  }
  const token = titleToken(text, dx, dy);
  const span = ownSpan(map.get('title', true));
  if (span) return source.slice(0, span[0]) + token + source.slice(span[1]);
  const end = map.range?.[1];
  if (end == null) return source;
  if (source[end - 1] === '}') {
    let at = end - 1;
    while (at > (map.range?.[0] ?? 0) && /\s/.test(source[at - 1])) at -= 1;
    return source.slice(0, at) + `, title: ${token} ` + source.slice(end - 1);
  }
  const indent = source.slice(map.range?.[0] ?? 0, end).match(/\n([ \t]+)\S/)?.[1] ?? '  ';
  const at = source[end - 1] === '\n' ? end - 1 : end;
  return source.slice(0, at) + `\n${indent}title: ${token}` + source.slice(at);
}

/** Écrit le texte d’un appel, ou de la page quand `ref` est vide ou `page`. */
export function writeTitle(source: string, ref: string, text: string, dx = 0, dy = 0): string {
  if (!ref || ref === 'page') return writeRootKey(source, 'title', blankTitle(text, dx, dy) ? null : titleToken(text, dx, dy));
  const doc = parseDocument(source);
  if (doc.errors.length) return source;
  const raw = nodeAt(doc, ref);
  if (isScalar(raw) && typeof raw.value === 'string') {
    if (blankTitle(text, dx, dy)) return source;
    const span = scalarRange(raw);
    if (!span) return source;
    return source.slice(0, span[0]) + `${raw.value}: { title: ${titleToken(text, dx, dy)} }` + source.slice(span[1]);
  }
  const node = argsOf(raw);
  if (!isMap(node)) return source;
  return putTitle(source, node, text, dx, dy);
}

/** Écrit le texte d’un nœud : départ `p` (ou `from`), arrivée `to`, passage `via`. */
export function writeKnotTitle(source: string, ref: string, role: 'start' | 'via' | 'end', index: number, text: string, dx = 0, dy = 0): string {
  const doc = parseDocument(source);
  if (doc.errors.length) return source;
  const node = argsOf(nodeAt(doc, ref));
  if (!isMap(node)) return source;
  if (role === 'via') {
    const via = node.get('via', true);
    const point = isSeq(via) ? via.items[index] : null;
    if (!isMap(point)) return source;
    return putTitle(source, point, text, dx, dy);
  }
  const key = role === 'end' ? 'to' : node.has('from') ? 'from' : 'p';
  const point = node.get(key, true);
  if (isMap(point)) return putTitle(source, point, text, dx, dy);
  if (blankTitle(text, dx, dy)) return source;
  return writeToken(source, ref, key, titleToken(text, dx, dy));
}

function titleOfNode(value: unknown): TitleValue {
  if (isMap(value)) {
    return readTitle({ text: value.get('text'), dx: value.get('dx'), dy: value.get('dy') }) || { text: '', dx: 0, dy: 0 };
  }
  return readTitle(isScalar(value) ? value.value : value) || { text: '', dx: 0, dy: 0 };
}

/** Texte de l’appel, ou de la page si `ref` est vide ou `page`. */
export function readTitleAt(source: string, ref: string): TitleValue {
  const doc = parseDocument(source);
  if (doc.errors.length || !isMap(doc.contents)) return { text: '', dx: 0, dy: 0 };
  if (!ref || ref === 'page') return titleOfNode(doc.contents.get('title', true));
  const node = argsOf(nodeAt(doc, ref));
  if (!isMap(node)) return { text: '', dx: 0, dy: 0 };
  return titleOfNode(node.get('title', true));
}

/** Texte d’un nœud. */
export function readKnotTitle(source: string, ref: string, role: 'start' | 'via' | 'end', index: number): TitleValue {
  const doc = parseDocument(source);
  if (doc.errors.length) return { text: '', dx: 0, dy: 0 };
  const node = argsOf(nodeAt(doc, ref));
  if (!isMap(node)) return { text: '', dx: 0, dy: 0 };
  if (role === 'via') {
    const via = node.get('via', true);
    const point = isSeq(via) ? via.items[index] : null;
    return isMap(point) ? titleOfNode(point.get('title', true)) : { text: '', dx: 0, dy: 0 };
  }
  const key = role === 'end' ? 'to' : node.has('from') ? 'from' : 'p';
  const point = node.get(key, true);
  return isMap(point) ? titleOfNode(point.get('title', true)) : { text: '', dx: 0, dy: 0 };
}

/** Écrit la taille de l’item. Une valeur nulle laisse l’axe inchangé. x et y suivent le centre si le bord opposé reste fixe. */
export function setSize(source: string, ref: string, w: number | null, h: number | null, x?: number | null, y?: number | null): string {
  let next = source;
  if (w != null) next = writeScalar(next, ref, 'w', w);
  if (h != null) next = writeScalar(next, ref, 'h', h);
  if (x != null) next = writeScalar(next, ref, 'x', x);
  if (y != null) next = writeScalar(next, ref, 'y', y);
  return next;
}

const JOIN = 0.001;

interface ZoneBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface ZoneSides {
  left: number;
  right: number;
  bottom: number;
  top: number;
}

function joined(a: number, b: number): boolean {
  return Math.abs(a - b) <= JOIN;
}

function overlaps(a0: number, a1: number, b0: number, b1: number): boolean {
  return Math.min(a1, b1) - Math.max(a0, b0) > JOIN;
}

/** Centre et taille d’une zone. `w` et `h` valent 1, le centre est au milieu, comme `retargetZone`. */
function zoneBox(args: YAMLMap | null): ZoneBox {
  const w = args ? readNum(args.get('w', true)) ?? 1 : 1;
  const h = args ? readNum(args.get('h', true)) ?? 1 : 1;
  const x = args ? readNum(args.get('x', true)) ?? w / 2 : 0.5;
  const y = args ? readNum(args.get('y', true)) ?? h / 2 : 0.5;
  return { x, y, w, h };
}

function zoneSides(box: ZoneBox): ZoneSides {
  return {
    left: box.x - box.w / 2,
    right: box.x + box.w / 2,
    bottom: box.y - box.h / 2,
    top: box.y + box.h / 2
  };
}

function zoneUnit(args: YAMLMap | null): string {
  if (!args) return '';
  const node = args.get('unit', true);
  return isScalar(node) ? String(node.value ?? '') : '';
}

function zoneCall(item: unknown): { name: string; args: YAMLMap | null } | null {
  if (isScalar(item) && typeof item.value === 'string' && item.value) return { name: item.value, args: null };
  if (!isMap(item) || item.items.length !== 1 || !isScalar(item.items[0]?.key)) return null;
  const name = String(item.items[0].key.value ?? '');
  if (!name) return null;
  const value = item.items[0].value;
  return { name, args: isMap(value) ? value : null };
}

/**
 * La voisine qui partageait le bord tiré suit. `source` est le schéma avant
 * le redimensionnement de `ref`, `next` le schéma une fois cette case écrite.
 * La voisine s’agrandit quand la case rétrécit. Son autre côté reste fixe.
 */
export function resizeJoined(source: string, ref: string, next: string): string {
  const name = callAt(ref)?.id || '';
  if (genreOf(name) !== 'zone') return next;
  const before = parseDocument(source);
  const after = parseDocument(next);
  if (before.errors.length || after.errors.length) return next;
  const address = listAddress(storedPath(before, ref));
  if (!address) return next;
  const previous = before.getIn(address.seq, true);
  const updated = after.getIn(address.seq, true);
  if (!isSeq(previous) || !isSeq(updated) || previous.items.length !== updated.items.length) return next;
  const moved = zoneCall(previous.items[address.index]);
  const resized = zoneCall(updated.items[address.index]);
  if (!moved || !resized || moved.name !== name) return next;
  const was = zoneSides(zoneBox(moved.args));
  const now = zoneSides(zoneBox(resized.args));
  const pulled = {
    left: !joined(was.left, now.left),
    right: !joined(was.right, now.right),
    bottom: !joined(was.bottom, now.bottom),
    top: !joined(was.top, now.top)
  };
  if (!pulled.left && !pulled.right && !pulled.bottom && !pulled.top) return next;
  const ownUnit = zoneUnit(resized.args);
  let result = next;
  updated.items.forEach((item, index) => {
    if (index === address.index) return;
    const call = zoneCall(item);
    if (!call || genreOf(call.name) !== 'zone') return;
    if ((ownUnit === 'meters') !== (zoneUnit(call.args) === 'meters')) return;
    const old = zoneSides(zoneBox(call.args));
    let left = old.left;
    let right = old.right;
    let bottom = old.bottom;
    let top = old.top;
    const touchY = overlaps(old.bottom, old.top, was.bottom, was.top);
    const touchX = overlaps(old.left, old.right, was.left, was.right);
    if (pulled.right && touchY && joined(old.left, was.right)) left = now.right;
    if (pulled.left && touchY && joined(old.right, was.left)) right = now.left;
    if (pulled.top && touchX && joined(old.bottom, was.top)) bottom = now.top;
    if (pulled.bottom && touchX && joined(old.top, was.bottom)) top = now.bottom;
    if (joined(left, old.left) && joined(right, old.right) && joined(bottom, old.bottom) && joined(top, old.top)) return;
    if (!(right - left > JOIN) || !(top - bottom > JOIN)) return;
    const sibling = [...address.seq, index, call.name].join('/');
    result = setSize(
      result,
      sibling,
      joined(left, old.left) && joined(right, old.right) ? null : right - left,
      joined(bottom, old.bottom) && joined(top, old.top) ? null : top - bottom,
      joined(left, old.left) && joined(right, old.right) ? null : (left + right) / 2,
      joined(bottom, old.bottom) && joined(top, old.top) ? null : (bottom + top) / 2
    );
  });
  return result;
}

/** Position du curseur : l’abscisse de l’item, sinon le début de l’item. */
export function itemOffset(source: string, ref: string): number | null {
  const doc = parseDocument(source);
  if (doc.errors.length) return null;
  const node = argsOf(nodeAt(doc, ref));
  if (!isMap(node)) return startOf(node);
  const point = node.get('p', true) || node.get('pos', true);
  const x = isMap(point) ? point.get('x', true) : node.has('x') ? node.get('x', true) : null;
  return startOf(x) ?? startOf(node);
}

function ownSpan(node: unknown): [number, number] | null {
  if (!node || typeof node !== 'object' || !('range' in node) || !Array.isArray(node.range)) return null;
  const [start, end] = node.range as number[];
  return typeof start === 'number' && typeof end === 'number' ? [start, end] : null;
}

function nodeSpan(node: unknown): [number, number] | null {
  if (!node || typeof node !== 'object' || !('range' in node) || !Array.isArray(node.range)) return null;
  const [start, , end] = node.range as number[];
  return typeof start === 'number' && typeof end === 'number' ? [start, end] : null;
}

/** Étend le début jusqu’au tiret de liste, sans remonter à la ligne précédente. */
function withDash(source: string, start: number): number {
  let at = start;
  while (at > 0 && (source[at - 1] === ' ' || source[at - 1] === '\t')) at -= 1;
  if (at > 0 && source[at - 1] === '-') at -= 1;
  while (at > 0 && (source[at - 1] === ' ' || source[at - 1] === '\t')) at -= 1;
  return at;
}

/** Référence de l’élément sous le curseur. */
export function itemAt(source: string, offset: number): string {
  const doc = parseDocument(source);
  if (doc.errors.length || !isMap(doc.contents)) return '';
  const spans: { ref: string; start: number; end: number }[] = [];
  const add = (node: unknown, ref: string) => {
    const span = nodeSpan(node);
    if (span) spans.push({ ref, start: withDash(source, span[0]), end: span[1] });
  };
  const addActions = (map: YAMLMap, ref: string) => {
    const actions = map.get('actions', true);
    if (!isSeq(actions)) return;
    actions.items.forEach((action, actionIndex) => {
      if (!isMap(action)) return;
      const kind = ACTION_KINDS.find(key => action.has(key));
      if (!kind) return;
      const body = action.get(kind, true);
      const actionRef = `${ref}/actions/${actionIndex}/${kind}`;
      add(action, actionRef);
      if (body) add(body, actionRef);
    });
  };
  const addEntries = (seq: YAMLSeq, family: string, path: string) => {
    seq.items.forEach((entry, index) => {
      if (isScalar(entry) && typeof entry.value === 'string' && entry.value.trim()) {
        add(entry, `${path}${index}/${entry.value.trim()}`);
        return;
      }
      const one = oneKey(entry);
      if (one) {
        const ref = `${path}${index}/${one.key}`;
        add(entry, ref);
        if (family === 'player' && isMap(one.value)) addActions(one.value, ref);
        return;
      }
      if (isMap(entry)) {
        const ref = `${path}${index}`;
        add(entry, ref);
        if (family === 'player') addActions(entry, ref);
      }
    });
  };
  const addGroup = (group: YAMLMap, ref: string) => {
    add(group, ref);
    const nested = group.get('items', true);
    if (isSeq(nested)) walkItems(nested, `${ref}/`);
  };
  const walkItems = (items: unknown, path: string) => {
    if (!isSeq(items)) return;
    items.items.forEach((item, index) => {
      const one = oneKey(item);
      if (!one || !isSeq(one.value)) return;
      if (TEST_BLOCK.test(one.key)) {
        walkItems(one.value, `${path}items/${index}/${one.key}/`);
        return;
      }
      if (one.key === BLOCK_GROUP) {
        one.value.items.forEach((group, groupIndex) => {
          if (isMap(group)) addGroup(group, `${path}items/${index}/$group/${groupIndex}`);
        });
        return;
      }
      if (one.key === BLOCK_DRAW || isFamily(one.key)) addEntries(one.value, one.key, `${path}items/${index}/${one.key}/`);
    });
  };
  walkItems(doc.contents.get('items', true), '');
  const trajectory = nodeAt(doc, 'trajectory');
  if (trajectory) add(trajectory, 'trajectory');
  const inside = spans.filter(span => offset >= span.start && offset < span.end);
  const hits = inside.length ? inside : spans.filter(span => span.end === offset);
  let best = '';
  let size = Infinity;
  for (const span of hits) {
    const width = span.end - span.start;
    if (width < size) {
      best = span.ref;
      size = width;
    }
  }
  return best;
}

export interface GroupFrame {
  /** Rectangle du groupe, dans le repère du document. */
  group: { x: number; y: number; w: number; h: number };
  /** Rectangle du groupe parent. Les parts d’une zone s’y recalculent. */
  parent: { x: number; y: number; w: number; h: number };
}

function roundNum(value: number): number {
  const n = Math.round(value * 1000) / 1000;
  return Object.is(n, -0) ? 0 : n;
}

function barePitch(node: unknown): boolean {
  if (isScalar(node)) return true;
  const one = oneKey(node);
  if (!one) return isMap(node) && !node.has('x') && !node.has('y');
  if (!isMap(one.value)) return true;
  return !one.value.has('x') && !one.value.has('y');
}

function retargetZone(args: YAMLMap, frame: GroupFrame) {
  const w = readNum(args.get('w', true)) ?? 1;
  const h = readNum(args.get('h', true)) ?? 1;
  const x = readNum(args.get('x', true)) ?? w / 2;
  const y = readNum(args.get('y', true)) ?? h / 2;
  const worldX = frame.group.x + x * frame.group.w;
  const worldY = frame.group.y + y * frame.group.h;
  const width = frame.parent.w || 1;
  const height = frame.parent.h || 1;
  args.set('x', roundNum((worldX - frame.parent.x) / width));
  args.set('y', roundNum((worldY - frame.parent.y) / height));
  args.set('w', roundNum(w * frame.group.w / width));
  args.set('h', roundNum(h * frame.group.h / height));
  args.set('unit', 'relative');
}

function offsetChild(node: unknown, gx: number, gy: number, frame: GroupFrame, family: string): unknown {
  if (isScalar(node) && typeof node.value === 'string') {
    if (!gx && !gy) return node;
    const args = new YAMLMap();
    args.set('x', roundNum(gx));
    args.set('y', roundNum(gy));
    const item = new YAMLMap();
    item.set(node.value, args);
    return item;
  }
  if (isMap(node) && !oneKey(node)) {
    node.set('x', roundNum((readNum(node.get('x', true)) ?? 0) + gx));
    node.set('y', roundNum((readNum(node.get('y', true)) ?? 0) + gy));
    return node;
  }
  if (!isMap(node) || node.items.length !== 1 || !isScalar(node.items[0]?.key)) return node;
  if (!isMap(node.items[0].value)) node.items[0].value = new YAMLMap();
  const args = node.items[0].value as YAMLMap;
  if (family === 'zone' && !args.has('r')) {
    retargetZone(args, frame);
    return node;
  }
  args.set('x', roundNum((readNum(args.get('x', true)) ?? 0) + gx));
  args.set('y', roundNum((readNum(args.get('y', true)) ?? 0) + gy));
  return node;
}

function groupFamilies(group: YAMLMap): { family: string; nodes: unknown[] }[] {
  const nested = group.get('items', true);
  if (!isSeq(nested)) return [];
  const out: { family: string; nodes: unknown[] }[] = [];
  for (const block of nested.items) {
    const one = oneKey(block);
    if (!one || !isSeq(one.value)) continue;
    if (!isFamily(one.key) && one.key !== BLOCK_DRAW) continue;
    out.push({ family: one.key, nodes: one.value.items });
  }
  return out;
}

function blockHasBarePitch(seq: YAMLSeq): boolean {
  return seq.items.some(node => {
    const one = oneKey(node);
    return one?.key === 'pitch' && isSeq(one.value) && one.value.items.some(barePitch);
  });
}

/** Le groupe et son parent ont déjà chacun un terrain. */
export function groupBlocksUngroup(source: string, ref: string): boolean {
  const doc = parseDocument(source);
  if (doc.errors.length) return false;
  const address = listAddress(pathOf(ref));
  if (!address) return false;
  const seq = doc.getIn(address.seq, true);
  if (!isSeq(seq) || !isMap(seq.items[address.index])) return false;
  const nested = seq.items[address.index].get('items', true);
  if (!isSeq(nested) || !blockHasBarePitch(nested)) return false;
  const parent = doc.getIn(address.seq.slice(0, -2), true);
  if (isSeq(parent)) return blockHasBarePitch(parent);
  if (isMap(parent)) {
    const outer = parent.get('items', true);
    return isSeq(outer) && blockHasBarePitch(outer);
  }
  return false;
}

function callName(node: unknown): string {
  if (isScalar(node) && typeof node.value === 'string') return node.value.trim();
  if (isMap(node) && node.items.length === 1 && isScalar(node.items[0]?.key)) return String(node.items[0].key.value ?? '');
  return '';
}

/** Chemins des enfants une fois le groupe défait, dans l’ordre. */
export function groupChildRefs(source: string, ref: string): string[] {
  const doc = parseDocument(source);
  if (doc.errors.length) return [];
  const address = listAddress(pathOf(ref));
  if (!address) return [];
  const seq = doc.getIn(address.seq, true);
  if (!isSeq(seq) || !isMap(seq.items[address.index])) return [];
  const hostPath = address.seq.slice(0, -2);
  const host = doc.getIn(hostPath, true);
  const extra = new Map<string, number>();
  const out: string[] = [];
  for (const { family, nodes } of groupFamilies(seq.items[address.index])) {
    let base = 0;
    let blockIndex = 0;
    if (isSeq(host)) {
      const groupAt = address.seq.at(-2);
      const leaving = typeof groupAt === 'number' ? groupAt : -1;
      let found = false;
      host.items.forEach((node, index) => {
        const one = oneKey(node);
        if (one?.key === family && isSeq(one.value)) {
          found = true;
          blockIndex = index;
          base = one.value.items.length;
        }
      });
      if (!found) {
        const want = blockRank(family);
        const present = host.items.map((node, index) => ({ node, index })).filter(item => item.index !== leaving);
        blockIndex = present.length;
        for (let i = 0; i < present.length; i += 1) {
          const key = oneKey(present[i].node)?.key || '';
          if (key && blockRank(key) > want) {
            blockIndex = present[i].index > leaving ? present[i].index - 1 : present[i].index;
            break;
          }
        }
      }
    }
    for (const child of nodes) {
      const at = base + (extra.get(family) || 0);
      extra.set(family, (extra.get(family) || 0) + 1);
      const name = callName(child);
      const head = isSeq(host)
        ? `${hostPath.join('/')}/${blockIndex}/${family}/${at}`
        : `${hostPath.join('/')}/${family}/${at}`;
      out.push(name ? `${head}/${name}` : head);
    }
  }
  return out.filter(Boolean);
}

function blockIn(seq: YAMLSeq, family: string): { seq: YAMLSeq; index: number } {
  for (let i = 0; i < seq.items.length; i += 1) {
    const one = oneKey(seq.items[i]);
    if (one?.key === family && isSeq(one.value)) return { seq: one.value, index: i };
  }
  const list = new YAMLSeq();
  const block = new YAMLMap();
  block.set(family, list);
  const want = blockRank(family);
  let at = seq.items.length;
  for (let i = 0; i < seq.items.length; i += 1) {
    const key = oneKey(seq.items[i])?.key || '';
    if (key && blockRank(key) > want) {
      at = i;
      break;
    }
  }
  seq.items.splice(at, 0, block);
  return { seq: list, index: at };
}

function mergeLifted(doc: Document, host: unknown, lifted: { family: string; node: unknown }[]) {
  const seq = isSeq(host)
    ? host
    : isMap(host) && isSeq(host.get('items', true))
      ? host.get('items', true)
      : null;
  const target = seq || (isMap(doc.contents) ? doc.contents.get('items', true) : undefined);
  if (!isSeq(target)) return;
  const buckets = new Map<string, unknown[]>();
  for (const item of lifted) {
    const list = buckets.get(item.family) || [];
    list.push(item.node);
    buckets.set(item.family, list);
  }
  for (const [family, nodes] of buckets) {
    const block = blockIn(target, family);
    for (const node of nodes) block.seq.add(node);
  }
}

/** Plusieurs items du même conteneur deviennent un groupe. */
export function groupItems(source: string, refs: string[], library: LibraryEntry[] = []): { source: string; ref: string } | null {
  const doc = parseDocument(source);
  if (doc.errors.length || !isMap(doc.contents) || refs.length < 2) return null;
  const homes = refs.map(listHome);
  if (homes.some(item => !item || item !== homes[0])) return null;
  const rows = refs.map(ref => {
    const address = listAddress(pathOf(ref));
    const seq = address ? doc.getIn(address.seq, true) : undefined;
    if (!address || !isSeq(seq) || seq.items[address.index] === undefined) return null;
    return { address, seq, family: String(address.seq.at(-1) ?? ''), node: seq.items[address.index] };
  });
  if (rows.some(item => !item)) return null;
  const picked = rows as NonNullable<(typeof rows)[number]>[];
  const bySeq = new Map<YAMLSeq, number[]>();
  for (const row of picked) {
    const list = bySeq.get(row.seq) || [];
    list.push(row.address.index);
    bySeq.set(row.seq, list);
  }
  for (const [seq, indexes] of bySeq) {
    for (const index of [...new Set(indexes)].sort((a, b) => b - a)) seq.items.splice(index, 1);
  }
  const body = new YAMLMap();
  body.set('x', 0);
  body.set('y', 0);
  const buckets = new Map<string, YAMLSeq>();
  for (const row of picked) {
    if (!row.family) continue;
    let bucket = buckets.get(row.family);
    if (!bucket) {
      bucket = new YAMLSeq();
      buckets.set(row.family, bucket);
    }
    bucket.add(row.node);
  }
  const nested = new YAMLSeq();
  for (const family of [...buckets.keys()].sort((a, b) => blockRank(a) - blockRank(b))) {
    const block = new YAMLMap();
    block.set(family, buckets.get(family));
    nested.add(block);
  }
  body.set('items', nested);
  const items = doc.contents.get('items', true);
  if (isSeq(items)) dropEmptyBlocks(items);
  const names = new Map(library.map(entry => [entry.id, entry]));
  const home = homes[0];
  const host = doc.getIn(pathOf(home), true);
  let groupRef = '';
  if (isSeq(host) && home !== 'items') {
    const block = blockIn(host, BLOCK_GROUP);
    block.seq.add(body);
    groupRef = `${home}/${block.index}/$group/${block.seq.items.length - 1}`;
  } else if (isMap(host)) {
    let list = host.get('items', true);
    if (!isSeq(list)) {
      list = new YAMLSeq();
      host.set('items', list);
    }
    const block = blockIn(list, BLOCK_GROUP);
    block.seq.add(body);
    groupRef = `${home}/items/${block.index}/$group/${block.seq.items.length - 1}`;
  } else {
    const block = ensureBlock(doc, BLOCK_GROUP, key => blockRank(key, names));
    if (!block) return null;
    block.seq.add(body);
    let blockIndex = block.index;
    const fresh = doc.contents.get('items', true);
    if (isSeq(fresh)) {
      fresh.items.forEach((node, index) => {
        if (oneKey(node)?.key === BLOCK_GROUP) blockIndex = index;
      });
    }
    groupRef = `items/${blockIndex}/$group/${block.seq.items.length - 1}`;
  }
  let text = doc.toString({ collectionStyle: 'any', lineWidth: 0 });
  if (!text.endsWith('\n')) text += '\n';
  return { source: formatSchema(text), ref: groupRef };
}

/** Les enfants reprennent la place du groupe. Le dessin ne bouge pas. */
export function ungroupItems(source: string, ref: string, frame: GroupFrame): string | null {
  if (groupBlocksUngroup(source, ref)) return null;
  const doc = parseDocument(source);
  if (doc.errors.length || !isMap(doc.contents)) return null;
  const address = listAddress(pathOf(ref));
  if (!address) return null;
  const seq = doc.getIn(address.seq, true);
  if (!isSeq(seq) || !isMap(seq.items[address.index])) return null;
  const group = seq.items[address.index];
  const gx = readNum(group.get('x', true)) ?? 0;
  const gy = readNum(group.get('y', true)) ?? 0;
  const lifted = groupFamilies(group).flatMap(item => item.nodes.map(node => ({
    family: item.family,
    node: offsetChild(node, gx, gy, frame, item.family)
  })));
  seq.items.splice(address.index, 1);
  const host = doc.getIn(address.seq.slice(0, -2), true);
  mergeLifted(doc, host, lifted);
  const items = doc.contents.get('items', true);
  if (isSeq(items)) dropEmptyBlocks(items);
  let text = doc.toString({ collectionStyle: 'any', lineWidth: 0 });
  if (!text.endsWith('\n')) text += '\n';
  return formatSchema(text);
}
