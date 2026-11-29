import { anchorOf, type Anchor } from './anchor';
import { paintArrow } from './arrowPaint';
import { fitMode } from './fit';
import { behaviorOf, frameCall, frameCalls, frameSeat, inheritedCall, resolveCall } from './behavior';
import { callOf, genreHits, genreOf, hitsByGenre, plainItems, GENRES, type Genre } from './items';
import { instanceSetting, normalizeSchema, readSchema, SchemaLayoutError } from './layout';
import { ballBeside, ballMarkup, ballRadius, playerTokenRadius } from './ball';
import { applyParams } from './params';
import { dashArray, type LineDash } from './shapeStyle';
import { glyphFactor, realExtent, resolveMin } from './size';
import { callDefaults, leafOf, paramValues, pickAsset, resolveParams, testOf, type ParamSession } from './parameters';
import { pathAnchors, setPathKind } from '$lib/editor/pathEdit';
import { drawSvg, isSvgTag, type InkBox } from './svgShape';
import { generateTrajectory, TrajectoryError, type MotifKind } from '$lib/trajectory';
import { compareRef } from './order';
import type {
  ArrowMark,
  BoxInset,
  CallArgs,
  ItemSpec,
  LibraryEntry,
  MoveSpec,
  PaintLayer,
  PlacedMark,
  PlacedPlayer,
  PlacedZone,
  Scene,
  SchemaDoc,
  SchemaUnit,
  SvgAsset,
  TrajectorySpec,
  Travel
} from './types';
import { SCHEMA_VERSION } from './types';
import { frameOfSize, hasStretch, stretchSvg, viewBoxOf as parsedBox } from './stretch';
import { wrapUpright } from './upright';

/** `object.ball.svg` ou `pitch.half-attack.yaml` donne `object.ball`. Un fichier sans point, comme `player.svg` ou `arrow.svg`, est la base d’une famille. Un troisième point, comme `pitch.rect.cross.svg`, reste une variante. */
export function dottedId(filename: string): string {
  const base = filename.replace(/\.(svg|ya?ml)$/i, '');
  const parts = base.split('.');
  if (!base || parts.some(part => !part) || parts.length > 2) return '';
  return base;
}

/** Premier segment : object, pitch, shape, formation, zone, player, arrow. */
export function elementKind(id: string): string {
  return id.split('.')[0] || '';
}

export function elementKey(id: string): string {
  return id;
}

export function isPlayerId(id: string): boolean {
  return id === 'player' || id.startsWith('player.');
}

export function isBallId(id: string): boolean {
  return id === 'object.ball';
}

export function isArrowId(id: string): boolean {
  return id === 'arrow' || id.startsWith('arrow.');
}

export { callOf };

/** Élément dont l’identifiant pointé est celui de l’appel. */
export function resolveElement(library: Map<string, LibraryEntry>, id: string): LibraryEntry | undefined {
  return id ? library.get(elementKey(id)) : undefined;
}

function parts(value: string): string[] {
  return value.split('/').filter(Boolean);
}

function score(exerciseDir: string, schemaDir: string): [number, number] | null {
  const ex = parts(exerciseDir);
  const sc = parts(schemaDir);
  const global = sc[0] === 'elements';
  let shared = 0;
  while (shared < ex.length && shared < sc.length && ex[shared] === sc[shared]) shared += 1;
  const insideExercise = shared === ex.length;
  const onAncestor = shared === sc.length;
  const localLibrary = shared > 0 && sc[shared] === 'library';
  if (!global && !insideExercise && !onAncestor && !localLibrary) return null;
  return [shared, -(sc.length - shared)];
}

export function libraryFor(exerciseDir: string, entries: LibraryEntry[], exerciseFile = ''): Map<string, LibraryEntry> {
  const best = new Map<string, { entry: LibraryEntry; rank: [number, number] }>();
  for (const entry of entries) {
    if (!entry.id || entry.file === exerciseFile) continue;
    const rank = score(exerciseDir, entry.dir);
    if (!rank) continue;
    const key = elementKey(entry.id);
    const current = best.get(key);
    if (!current || rank[0] > current.rank[0] || (rank[0] === current.rank[0] && rank[1] > current.rank[1])) {
      best.set(key, { entry, rank });
    }
  }
  return new Map([...best.entries()].map(([key, item]) => [key, item.entry]));
}

function num(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function pointOf(value: unknown): [number, number] | null {
  if (Array.isArray(value) && value.length >= 2) return [num(value[0]), num(value[1])];
  if (value && typeof value === 'object') {
    const spot = value as { x?: unknown; y?: unknown };
    if (typeof spot.x === 'number' && typeof spot.y === 'number') return [spot.x, spot.y];
  }
  return null;
}

function optionalNum(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

function viaOf(value: unknown): { x: number; y: number }[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const spots: { x: number; y: number }[] = [];
  for (const item of value) {
    const point = pointOf(item);
    if (point) spots.push({ x: point[0], y: point[1] });
  }
  return spots.length ? spots : undefined;
}

function travelOf(value: unknown): Travel | null {
  const point = pointOf(value);
  if (!point) return null;
  if (!value || typeof value !== 'object' || Array.isArray(value)) return { x: point[0], y: point[1] };
  const spot = value as Travel;
  const side = spot.side === -1 || spot.side === 1 ? spot.side : undefined;
  return {
    x: point[0],
    y: point[1],
    arrow: typeof spot.arrow === 'string' ? spot.arrow : undefined,
    via: viaOf(spot.via),
    wave: optionalNum(spot.wave),
    amp: optionalNum(spot.amp),
    phase: optionalNum(spot.phase),
    side,
    taper: optionalNum(spot.taper),
    neck: optionalNum(spot.neck),
    width: optionalNum(spot.width),
    dash: typeof spot.dash === 'string' ? spot.dash : undefined,
    ink: typeof spot.ink === 'string' ? spot.ink : undefined
  };
}

function placedAt(item: { x?: number; y?: number; at?: unknown; pos?: unknown }): [number, number] | null {
  const pos = pointOf(item.pos);
  if (pos) return pos;
  if (typeof item.x === 'number' || typeof item.y === 'number') return [num(item.x), num(item.y)];
  return pointOf(item.at);
}

function idOf(value: string | number | undefined): string {
  return value === undefined ? '' : String(value);
}

type Box = [number, number, number, number];
type Unit = SchemaUnit;

interface Xform {
  mirror: boolean;
  rotate: boolean;
  /** Origine du document dont on pose les items : en mètres (`x`, `y`) et en part du cadre (`u`, `v`). Le miroir et le demi-tour s’appliquent ensuite. */
  lift?: { x: number; y: number; u: number; v: number };
}

const IDENTITY: Xform = { mirror: false, rotate: false };

interface PendingArrow {
  id: string;
  args: CallArgs;
  box: Box;
  unit: Unit;
  xform: Xform;
  ref?: string;
  own: boolean;
}

interface PlaceBag {
  library: Map<string, LibraryEntry>;
  /** Arguments des appels englobants, le plus proche d’abord. */
  parents: Array<Record<string, string>>;
  /** `defaults` des documents, le plus extérieur d’abord. */
  docs: Array<Record<string, Record<string, string>>>;
  /** Paramètres d’affichage, les plus faibles. */
  session: ParamSession;
  frameLength: number;
  /** Document en cours et son cadre, en mètres. */
  host?: SchemaDoc;
  frame: Box;
  players: PlacedPlayer[];
  marks: PlacedMark[];
  zones: PlacedZone[];
  drawings: string[];
  ink: string[];
  inkBounds: InkBox[];
  arrows: ArrowMark[];
  /** Dessins et tracés, chacun avec son z. Le terrain à l’écran reste un fragment à part. */
  layers: PaintLayer[];
  /** Rectangles posés, pour l’emprise d’un groupe sans terrain. */
  boxes: Box[];
  /** Un rectangle écrit (w, h) couvre ses enfants : ils n’élargissent pas le groupe. */
  seal: boolean;
  /** Verrou de l’objet en cours : ses parties, qui portent sa référence, le suivent. */
  held: boolean;
  /** Vrai pendant qu’on pose les parties d’un objet. Elles ne redeviennent pas un terrain bloqué. */
  holding: boolean;
  anchors: Map<string, Anchor>;
  /** Flèches posées après les autres objets, pour résoudre les liaisons. */
  pending: PendingArrow[];
  ballHolder: {
    id: string;
    svg: string;
    ref?: string;
    radius: number;
    radiusY?: number;
    real: number;
    fit?: 'ratio' | 'free';
    min?: number;
    fixed?: boolean;
    locked?: boolean;
    ox?: number;
    oy?: number;
    sx?: number;
    sy?: number;
    relative?: boolean;
    z?: number;
    guard?: boolean;
  };
}

function qualify(kind: string, key: string): string {
  if (!key) return '';
  return key.includes('.') ? key : `${kind}.${key}`;
}

/** Identifiant d’un appel : le nom du fichier, rien d’autre. */
function callId(type: string, library: Map<string, LibraryEntry>): string {
  if (!type) return '';
  if (library.has(type) || type === 'group' || type === 'svg' || isSvgTag(type)) return type;
  const entry = resolveCall(library, { type, args: {} });
  return entry?.id || type;
}

function entryOf(library: Map<string, LibraryEntry>, doc: SchemaDoc): LibraryEntry | undefined {
  return doc.id ? library.get(elementKey(doc.id)) : undefined;
}

function stringArgs(args: CallArgs): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(args)) {
    if (typeof value === 'string' || typeof value === 'number') out[key] = String(value);
  }
  return out;
}

function paramsOf(bag: PlaceBag, entry: LibraryEntry | undefined, callType: string, args: CallArgs): Record<string, string> {
  return resolveParams({
    entry,
    library: bag.library,
    callType,
    args,
    parents: bag.parents,
    docs: bag.docs,
    session: bag.session
  });
}

function faceOf(entry: LibraryEntry | undefined, params: Record<string, string>) {
  return pickAsset(entry?.svgs, params);
}

function halfTurn(value: unknown): boolean {
  return (((num(value, 0) % 360) + 360) % 360) === 180;
}

function turnOf(args: CallArgs): Xform {
  return { mirror: args.mirror === true, rotate: halfTurn(args.rotate) };
}

function compose(outer: Xform, inner: Xform): Xform {
  return { mirror: outer.mirror !== inner.mirror, rotate: outer.rotate !== inner.rotate };
}

/** Sens d’un terrain, y compris le terrain qu’il reprend. */
function facingOf(doc: SchemaDoc | undefined, library: Map<string, LibraryEntry>, depth = 0): Xform {
  if (!doc || depth > 6) return IDENTITY;
  const frame = frameCall(doc, library);
  if (!frame) return IDENTITY;
  const base = resolveElement(library, frame.id);
  return compose(turnOf(frame.args), base ? facingOf(base.doc, library, depth + 1) : IDENTITY);
}

function callPitchId(args: CallArgs, doc: SchemaDoc | undefined, library: Map<string, LibraryEntry>): string {
  if (typeof args.pitch === 'string' && args.pitch) return callId(args.pitch, library);
  return frameCall(doc, library)?.id || '';
}

function sameBox(a: Box, b: Box): boolean {
  return a.every((value, index) => Math.abs(value - b[index]) < 1e-9);
}

/**
 * Rectangle d’un demi-terrain nommé sur le terrain du document, posé depuis le cadre du document.
 * La zone du terrain hôte donne la place de l’origine du demi-terrain, dans le repère du terrain hôte.
 * Le demi-tour n’est ajouté que si le sens du fichier et celui de la zone diffèrent.
 */
function pitchSlot(bag: PlaceBag, doc: SchemaDoc | undefined, args: CallArgs, parent: Box): { x: number; y: number; w: number; h: number; turn: boolean } | null {
  if (typeof args.w === 'number' && typeof args.h === 'number') return null;
  if (!bag.host || bag.frame[2] <= 0 || bag.frame[3] <= 0 || !sameBox(parent, bag.frame)) return null;
  const targetId = callPitchId(args, doc, bag.library);
  if (!targetId) return null;
  const hostId = frameCall(bag.host, bag.library)?.id || '';
  if (!hostId || hostId === targetId) return null;
  const hostPitch = resolveElement(bag.library, hostId)?.doc;
  const seat = frameSeat(hostPitch, bag.library, targetId);
  if (!hostPitch || !seat) return null;
  const target = resolveElement(bag.library, targetId)?.doc;
  const size = target ? sizeOf(target, bag.library, 0) : null;
  if (!target || !size) return null;
  const written = args.rotate !== undefined || args.mirror !== undefined;
  const from = facingOf(doc, bag.library);
  const to = facingOf(target, bag.library);
  const rel = fractional((seat.unit || 'meters') as Unit);
  const host = pitchOrigin(hostPitch, bag.library);
  const own = turnSpot(pitchOrigin(target, bag.library), turnOf(seat), size.width, size.length);
  return {
    x: num(seat.x) * (rel ? bag.frame[2] : 1) + host.x - own.x,
    y: num(seat.y) * (rel ? bag.frame[3] : 1) + host.y - own.y,
    w: size.width,
    h: size.length,
    turn: !written && (from.mirror !== to.mirror || from.rotate !== to.rotate)
  };
}

/** Le miroir échange les extrémités. Le demi-tour échange aussi les côtés. Le demi-tour est appliqué d’abord. Les deux tournent autour du centre du viewBox. */
function turnDrawing(drawing: string, xform: Xform, width: number, length: number, left = 0, top = 0): string {
  if (!drawing) return '';
  const parts: string[] = [];
  if (xform.mirror) parts.push(`translate(0 ${2 * top + length}) scale(1 -1)`);
  if (xform.rotate) parts.push(`translate(${2 * left + width} ${2 * top + length}) scale(-1 -1)`);
  if (!parts.length) return drawing;
  return `<g transform="${parts.join(' ')}">${drawing}</g>`;
}

function applyXform(u: number, v: number, xform: Xform): [number, number] {
  let x = u;
  let y = v;
  if (xform.rotate) {
    x = 1 - x;
    y = 1 - y;
  }
  if (xform.mirror) y = 1 - y;
  return [x, y];
}

function transformBox(box: Box, parent: Box, xform: Xform): Box {
  if (!xform.mirror && !xform.rotate) return box;
  if (parent[2] === 0 || parent[3] === 0) return box;
  const corners: [number, number][] = [
    [box[0], box[1]],
    [box[0] + box[2], box[1]],
    [box[0], box[1] + box[3]],
    [box[0] + box[2], box[1] + box[3]]
  ];
  const mapped = corners.map(([x, y]) => {
    const [u, v] = applyXform((x - parent[0]) / parent[2], (y - parent[1]) / parent[3], xform);
    return [parent[0] + u * parent[2], parent[1] + v * parent[3]] as [number, number];
  });
  const xs = mapped.map(point => point[0]);
  const ys = mapped.map(point => point[1]);
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  return [minX, minY, Math.max(...xs) - minX, Math.max(...ys) - minY];
}

function mapPoint(at: [number, number], box: Box, relative: boolean): [number, number] {
  if (!relative) return [box[0] + at[0], box[1] + at[1]];
  return [box[0] + at[0] * box[2], box[1] + at[1] * box[3]];
}

/** Décalage de l’origine du document, en mètres du cadre. */
function liftAt(xform: Xform, box: Box, relative: boolean): [number, number] {
  const lift = xform.lift;
  if (!lift) return [0, 0];
  return relative ? [lift.u * box[2], lift.v * box[3]] : [lift.x, lift.y];
}

function mapLocal(at: [number, number], box: Box, relative: boolean, xform: Xform): [number, number] {
  const [dx, dy] = liftAt(xform, box, relative);
  const [x, y] = mapPoint(at, [box[0] + dx, box[1] + dy, box[2], box[3]], relative);
  if ((!xform.mirror && !xform.rotate) || box[2] === 0 || box[3] === 0) return [x, y];
  const [u, v] = applyXform((x - box[0]) / box[2], (y - box[1]) / box[3], xform);
  return [box[0] + u * box[2], box[1] + v * box[3]];
}

function inheritedUnit(doc: SchemaDoc): Unit {
  if (doc.units === 'relative' || doc.units === 'meters' || doc.units === 'fill') return doc.units;
  return 'meters';
}

/** `fill` et `relative` sont des fractions du rectangle parent. `1` couvre tout le côté. */
function fractional(unit: Unit): boolean {
  return unit === 'relative' || unit === 'fill';
}

function depthOf(value: unknown): number {
  const n = typeof value === 'number' ? value : typeof value === 'string' && value.trim() ? Number(value) : 0;
  return Number.isFinite(n) ? n : 0;
}

function readFlag(value: unknown): boolean | undefined {
  if (value === true || value === 'true') return true;
  if (value === false || value === 'false') return false;
  return undefined;
}

/** Argument écrit, sinon un terrain est bloqué. Une partie suit l’objet qui la contient. */
function shownGuard(args: CallArgs, type: string, bag: PlaceBag): boolean {
  const written = readFlag(args.locked);
  if (written !== undefined) return written;
  if (bag.holding) return bag.held;
  return genreOf(type) === 'pitch';
}

function zOf(args: CallArgs, doc: SchemaDoc | undefined, bag: PlaceBag, id: string, callType: string): number {
  const raw = readSetting('z-index', args, bag, id, callType);
  return depthOf(raw !== undefined ? raw : doc?.['z-index']);
}

/** L’unité écrite l’emporte. Une zone en `units: fill` se pose en fractions quand l’appel n’en donne pas. */
function callUnit(args: CallArgs, parent: Unit, doc: SchemaDoc | undefined): Unit {
  if (args.unit === 'meters' || args.unit === 'relative' || args.unit === 'fill') return args.unit;
  // Une zone sans taille couvre son parent. Une taille écrite reste dans l’unité du parent.
  if (doc?.units === 'fill' && args.w === undefined && args.h === undefined) return 'fill';
  return parent;
}

function pushLayer(bag: PlaceBag, layer: Omit<PaintLayer, 'seq'>): void {
  bag.layers.push({ ...layer, seq: bag.layers.length });
}

function rankAttrs(z: number, guard: boolean): string {
  return ` data-z="${z}"${guard ? ' data-locked="1"' : ''}`;
}

interface Insets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

function edgesOf(value: BoxInset | undefined, sx: number, sy: number): Insets {
  if (typeof value === 'number') return { top: value * sy, right: value * sx, bottom: value * sy, left: value * sx };
  if (!value) return { top: 0, right: 0, bottom: 0, left: 0 };
  if (value.top !== undefined || value.right !== undefined || value.bottom !== undefined || value.left !== undefined) {
    return {
      top: num(value.top) * sy,
      right: num(value.right) * sx,
      bottom: num(value.bottom) * sy,
      left: num(value.left) * sx
    };
  }
  return { top: num(value.y) * sy, right: num(value.x) * sx, bottom: num(value.y) * sy, left: num(value.x) * sx };
}

function insetBox(box: Box, edges: Insets): Box | null {
  const w = box[2] - edges.left - edges.right;
  const h = box[3] - edges.bottom - edges.top;
  if (w <= 0 || h <= 0) return null;
  return [box[0] + edges.left, box[1] + edges.bottom, w, h];
}

type Spot = { x: number; y: number };

function turnSpot(spot: Spot, xform: Xform, width: number, length: number): Spot {
  let { x, y } = spot;
  if (xform.rotate) {
    x = width - x;
    y = length - y;
  }
  if (xform.mirror) y = length - y;
  return { x, y };
}

/** `inherit-origin` reprend l’origine du terrain cité. Un exercice ne l’écrit pas : ses coordonnées restent au coin bas gauche. */
function inheritsOrigin(doc: SchemaDoc, library: Map<string, LibraryEntry>): boolean {
  return behaviorOf(doc, library).inheritOrigin;
}

/** Origine écrite par le document, sinon celle du terrain qu’il reprend, tournée avec lui. En mètres depuis le coin bas gauche. */
function declaredOrigin(doc: SchemaDoc, library: Map<string, LibraryEntry>, depth = 0): Spot | null {
  if (depth > 6) return null;
  const own = doc.origin;
  if (own && (typeof own.x === 'number' || typeof own.y === 'number')) return { x: num(own.x), y: num(own.y) };
  if (depth === 0 && !inheritsOrigin(doc, library)) return null;
  const frame = frameCall(doc, library);
  if (!frame) return null;
  const base = resolveElement(library, frame.id);
  if (!base || base.doc === doc) return null;
  const inner = declaredOrigin(base.doc, library, depth + 1);
  if (!inner) return null;
  const size = sizeOf(base.doc, library, 0);
  return size ? turnSpot(inner, turnOf(frame.args), size.width, size.length) : inner;
}

/** Point du terrain qui doit coïncider avec l’origine du document. */
function pitchOrigin(doc: SchemaDoc, library: Map<string, LibraryEntry>): Spot {
  return declaredOrigin(doc, library) ?? { x: 0, y: 0 };
}

/** Les items d’un document partent de son origine. */
function liftOf(doc: SchemaDoc, library: Map<string, LibraryEntry>): Xform['lift'] {
  const origin = declaredOrigin(doc, library);
  if (!origin || (!origin.x && !origin.y)) return undefined;
  const size = sizeOf(doc, library, 0);
  return {
    x: origin.x,
    y: origin.y,
    u: size ? origin.x / size.width : 0,
    v: size ? origin.y / size.length : 0
  };
}

function sizeOf(doc: SchemaDoc, library: Map<string, LibraryEntry>, depth: number): { width: number; length: number } | null {
  if (depth > 6) return null;
  const ownW = num(doc.width, 0);
  const ownL = num(doc.length, 0);
  const frame = frameCall(doc, library);
  const base = frame ? resolveElement(library, frame.id) : undefined;
  const inner = base ? sizeOf(base.doc, library, depth + 1) : null;
  const width = ownW || num(frame?.args.width, 0) || inner?.width || 0;
  const length = ownL || num(frame?.args.length, 0) || inner?.length || 0;
  if (!width || !length) return null;
  return { width, length };
}

export function frameSize(doc: SchemaDoc, library: Map<string, LibraryEntry>): { width: number; length: number; margin: number; boundary: string } {
  const frame = frameCall(doc, library);
  const args = frame?.args ?? {};
  const base = frame ? resolveElement(library, frame.id) : undefined;
  const inner = base ? frameSize(base.doc, library) : null;
  const sized = sizeOf(doc, library, 0);
  let width = num(args.width, 0) || num(doc.width, 0) || sized?.width || inner?.width || 0;
  let length = num(args.length, 0) || num(doc.length, 0) || sized?.length || inner?.length || 0;
  const margin = typeof args.margin === 'number'
    ? args.margin
    : doc.margin !== undefined
      ? num(doc.margin)
      : inner?.margin ?? 0;
  const boundary = args.boundary || doc.boundary || inner?.boundary || '';
  if (!width || !length) {
    width = width || 20;
    length = length || 20;
  }
  return { width, length, margin, boundary };
}

/** Terrain cadre : son rectangle dans le repère du document, coin sud-ouest. */
export function recenterFrame(
  doc: SchemaDoc,
  library: Map<string, LibraryEntry>
): { x: number; y: number; width: number; length: number } | null {
  if (!frameCall(doc, library)) return null;
  const size = sizeOf(doc, library, 0);
  if (!size) return null;
  const origin = pitchOrigin(doc, library);
  return { x: -origin.x, y: -origin.y, width: size.width, length: size.length };
}

/** Terrains posés (avec x ou y). Le rectangle part de leur coin sud-ouest. */
export function seatedPitchBoxes(
  doc: SchemaDoc,
  library: Map<string, LibraryEntry>
): { x: number; y: number; width: number; length: number }[] {
  const found: { x: number; y: number; width: number; length: number }[] = [];
  const walk = (items: ItemSpec[] | undefined, dx: number, dy: number) => {
    for (const item of items || []) {
      const call = callOf(item);
      if (!call) continue;
      if (call.type === 'group' && Array.isArray(call.args.items)) {
        const placed = call.args.x !== undefined || call.args.y !== undefined;
        walk(call.args.items as ItemSpec[], placed ? dx + num(call.args.x) : dx, placed ? dy + num(call.args.y) : dy);
        continue;
      }
      if (genreOf(call.type) !== 'pitch' || (call.args.x === undefined && call.args.y === undefined)) continue;
      const child = resolveElement(library, call.type)?.doc;
      const size = child ? sizeOf(child, library, 0) : null;
      if (!child || !size) continue;
      const spot = turnSpot(declaredOrigin(child, library) ?? { x: 0, y: 0 }, turnOf(call.args), size.width, size.length);
      found.push({
        x: dx + num(call.args.x) - spot.x,
        y: dy + num(call.args.y) - spot.y,
        width: size.width,
        length: size.length
      });
    }
  };
  walk(doc.items, 0, 0);
  return found;
}

function partPath(path: string): { id: string; key: string } | null {
  const cut = path.lastIndexOf('.');
  if (cut <= 0) return null;
  let id = path.slice(0, cut);
  if (!id.includes('.')) id = qualify('pitch', id);
  return { id, key: path.slice(cut + 1) };
}

function markField(source: object, key: string): number {
  const value = (source as Record<string, unknown>)[key];
  return typeof value === 'number' ? value : 0;
}

/** Origine de l’élément dans le repère du document. La zone du terrain hôte donne cette origine dans le repère du terrain hôte. */
function markOrigin(bag: PlaceBag, elementId: string): Spot {
  const host = bag.host;
  if (!host) return { x: 0, y: 0 };
  const hostId = frameCall(host, bag.library)?.id || '';
  const hostPitch = hostId ? resolveElement(bag.library, hostId)?.doc : host;
  if (!hostPitch) return { x: 0, y: 0 };
  const there = pitchOrigin(hostPitch, bag.library);
  const here = pitchOrigin(host, bag.library);
  const base = { x: there.x - here.x, y: there.y - here.y };
  if ((hostId || host.id) === elementId) return base;
  const seat = frameSeat(hostPitch, bag.library, elementId);
  if (seat) return { x: base.x + num(seat.x), y: base.y + num(seat.y) };
  return { x: 0, y: 0 };
}

/** Partie nommée d’un élément, dans son repère. Absente, elle vient du terrain repris, retournée avec lui. */
function namedPart(library: Map<string, LibraryEntry>, id: string, key: string, depth = 0): Record<string, unknown> | undefined {
  const doc = depth > 6 ? undefined : resolveElement(library, id)?.doc;
  if (!doc) return undefined;
  const own = doc.define?.[key] as Record<string, unknown> | undefined;
  if (own) return own;
  const frame = frameCall(doc, library);
  const args = frame?.args ?? {};
  const baseId = frame?.id || '';
  if (!baseId || baseId === id) return undefined;
  const inner = namedPart(library, baseId, key, depth + 1);
  if (!inner) return undefined;
  const xform = turnOf(args);
  const next = { ...inner };
  if (xform.rotate) next.x = -(markField(inner, 'x') + markField(inner, 'w'));
  if (xform.rotate !== xform.mirror) next.y = -(markField(inner, 'y') + markField(inner, 'h'));
  return next;
}

/** `p`, `s` et `r` remplissent la géométrie. Un nombre absent dans un groupe vaut 0. Un chemin est en mètres. */
function applyGeometry(args: CallArgs, bag: PlaceBag): CallArgs {
  const next: CallArgs = { ...args };
  let meters = false;
  if (args.r && typeof args.r === 'object') {
    next.x = markField(args.r, 'x');
    next.y = markField(args.r, 'y');
    next.w = markField(args.r, 'w');
    next.h = markField(args.r, 'h');
  } else if (typeof args.r === 'string') {
    const parts = partPath(args.r);
    const rect = parts ? namedPart(bag.library, parts.id, parts.key) : undefined;
    if (parts && rect) {
      const origin = markOrigin(bag, parts.id);
      next.x = origin.x + markField(rect, 'x');
      next.y = origin.y + markField(rect, 'y');
      next.w = markField(rect, 'w');
      next.h = markField(rect, 'h');
      meters = true;
    }
  }
  if (!args.r && !args.p && args.c && typeof args.c === 'object') {
    next.x = markField(args.c, 'x');
    next.y = markField(args.c, 'y');
  } else if (!args.r && !args.p && typeof args.c === 'string') {
    const parts = partPath(args.c);
    const circle = parts ? namedPart(bag.library, parts.id, parts.key) : undefined;
    if (parts && circle) {
      const origin = markOrigin(bag, parts.id);
      next.x = origin.x + markField(circle, 'x');
      next.y = origin.y + markField(circle, 'y');
      meters = true;
    }
  }
  if (args.p && typeof args.p === 'object') {
    next.x = markField(args.p, 'x');
    next.y = markField(args.p, 'y');
  } else if (typeof args.p === 'string') {
    const parts = partPath(args.p);
    const point = parts ? namedPart(bag.library, parts.id, parts.key) : undefined;
    if (parts && point) {
      const origin = markOrigin(bag, parts.id);
      next.x = origin.x + markField(point, 'x');
      next.y = origin.y + markField(point, 'y');
      meters = true;
    }
  }
  if (args.s && typeof args.s === 'object') {
    next.w = markField(args.s, 'w');
    next.h = markField(args.s, 'h');
  }
  if (meters) next.unit = 'meters';
  return next;
}

function boxOf(args: CallArgs, parent: Box, unit: Unit, intrinsic: { width: number; length: number } | null, inset: boolean): { border: Box; content: Box } | null {
  let outer: Box;
  if (typeof args.w === 'number' && typeof args.h === 'number') {
    const x = num(args.x);
    const y = num(args.y);
    outer = fractional(unit)
      ? [parent[0] + x * parent[2], parent[1] + y * parent[3], args.w * parent[2], args.h * parent[3]]
      : [parent[0] + x, parent[1] + y, args.w, args.h];
  } else if (!inset && typeof args.width === 'number' && typeof args.length === 'number') {
    outer = [parent[0] + num(args.x), parent[1] + num(args.y), args.width, args.length];
  } else if (!inset && intrinsic) {
    outer = [parent[0] + num(args.x), parent[1] + num(args.y), intrinsic.width, intrinsic.length];
  } else {
    outer = [parent[0], parent[1], parent[2], parent[3]];
  }
  const scaleX = fractional(unit) ? parent[2] : 1;
  const scaleY = fractional(unit) ? parent[3] : 1;
  const border = insetBox(outer, edgesOf(inset ? args.margin : undefined, scaleX, scaleY));
  if (!border) return null;
  const content = insetBox(border, edgesOf(args.padding, scaleX, scaleY));
  if (!content) return null;
  return { border, content };
}

function resolvePercents(markup: string, w: number, h: number): string {
  return markup.replace(/([\w:-]+)="(-?[\d.]+)%"/g, (_all, name: string, raw: string) => {
    const vertical = /^(y|y1|y2|height|cy|ry)$/.test(name);
    const value = (Number(raw) / 100) * (vertical ? h : w);
    const rounded = Math.round(value * 1000) / 1000;
    return `${name}="${rounded}"`;
  });
}

function fine(value: number): string {
  const n = Math.round(value * 10000) / 10000;
  return String(Object.is(n, -0) ? 0 : n);
}

function dashPeriod(dash: string): number {
  const parts = dash.trim().split(/[\s,]+/).map(Number).filter(part => Number.isFinite(part) && part > 0);
  if (!parts.length) return 0;
  const pattern = parts.length % 2 === 1 ? [...parts, ...parts] : parts;
  return pattern.reduce((sum, part) => sum + part, 0);
}

function wrapPeriod(value: number, period: number): number {
  if (!(period > 0)) return 0;
  const rest = value % period;
  return rest < 0 ? rest + period : rest;
}

/** Le demi-tour est appliqué d’abord, puis le miroir, comme le `transform` de `turnDrawing`. */
function turnedPoint(x: number, y: number, left: number, top: number, width: number, length: number, xform: Xform): [number, number] {
  let px = x;
  let py = y;
  if (xform.rotate) {
    px = 2 * left + width - px;
    py = 2 * top + length - py;
  }
  if (xform.mirror) py = 2 * top + length - py;
  return [px, py];
}

function borderAttrs(raw: string): Map<string, string> {
  const attrs = new Map<string, string>();
  for (const match of raw.matchAll(/([\w:-]+)\s*=\s*"([^"]*)"/g)) attrs.set(match[1], match[2]);
  return attrs;
}

function fillRect(raw: string): string {
  let attrs = raw
    .replace(/\s*\bdata-border\s*=\s*"[^"]*"/g, '')
    .replace(/\s*\bstroke-dasharray\s*=\s*"[^"]*"/g, '')
    .replace(/\s*\bstroke-dashoffset\s*=\s*"[^"]*"/g, '');
  if (/\bstroke\s*=/.test(attrs)) attrs = attrs.replace(/\bstroke\s*=\s*"[^"]*"/, 'stroke="none"');
  else attrs += ' stroke="none"';
  return attrs;
}

/**
 * Un `<rect data-border="1">` garde son fond. Ses quatre côtés deviennent des lignes
 * en coordonnées d’écran, toujours dans le même sens, avec un pointillé calé sur l’axe.
 */
function splitBorders(markup: string, xform: Xform, width: number, length: number, left: number, top: number, box: Box, frameLength: number, ref = ''): { markup: string; lines: string } {
  if (!/\bdata-border\s*=\s*"1"/.test(markup)) return { markup, lines: '' };
  const scaleX = width > 0 ? box[2] / width : 1;
  const scaleY = length > 0 ? box[3] / length : 1;
  const screenTop = frameLength - (box[1] + box[3]);
  const lines: string[] = [];
  const next = markup.replace(/<rect\b([^>]*?)\/?>/gi, (full, raw: string) => {
    if (!/\bdata-border\s*=\s*"1"/.test(raw)) return full;
    const body = raw.replace(/\/\s*$/, '');
    const attrs = borderAttrs(body);
    const x = Number(attrs.get('x') ?? 0);
    const y = Number(attrs.get('y') ?? 0);
    const w = Number(attrs.get('width'));
    const h = Number(attrs.get('height'));
    if (!Number.isFinite(w) || !Number.isFinite(h)) return full;
    const corners = [
      turnedPoint(x, y, left, top, width, length, xform),
      turnedPoint(x + w, y, left, top, width, length, xform),
      turnedPoint(x, y + h, left, top, width, length, xform),
      turnedPoint(x + w, y + h, left, top, width, length, xform)
    ];
    const minX = Math.min(...corners.map(point => point[0]));
    const maxX = Math.max(...corners.map(point => point[0]));
    const minY = Math.min(...corners.map(point => point[1]));
    const maxY = Math.max(...corners.map(point => point[1]));
    const stroke = attrs.get('stroke');
    const strokeWidth = attrs.get('stroke-width');
    const dash = attrs.get('stroke-dasharray') ?? '';
    const period = dashPeriod(dash);
    const paint = (offset: number) => {
      let text = '';
      if (stroke != null) text += ` stroke="${escAttr(stroke)}"`;
      if (strokeWidth != null) text += ` stroke-width="${escAttr(strokeWidth)}"`;
      if (dash) text += ` stroke-dasharray="${escAttr(dash)}"`;
      if (period > 0) text += ` stroke-dashoffset="${fine(offset)}"`;
      return `${text} stroke-linecap="butt" pointer-events="none"`;
    };
    const xOf = (vx: number) => box[0] + (vx - left) * scaleX;
    const yOf = (vy: number) => screenTop + (vy - top) * scaleY;
    const horizontal = period > 0 ? wrapPeriod(xOf(minX), period) : 0;
    const vertical = period > 0 ? wrapPeriod(yOf(minY), period) : 0;
    const across = paint(horizontal);
    const along = paint(vertical);
    const mark = ` data-border="1"${ref ? ` data-field="${escAttr(ref)}"` : ''}`;
    const edge = (side: string, x1: number, y1: number, x2: number, y2: number, ink: string) =>
      `<line${mark} data-edge="${side}" x1="${fine(x1)}" y1="${fine(y1)}" x2="${fine(x2)}" y2="${fine(y2)}"${ink}/>`;
    lines.push(
      edge('w', xOf(minX), yOf(minY), xOf(minX), yOf(maxY), along),
      edge('e', xOf(maxX), yOf(minY), xOf(maxX), yOf(maxY), along),
      edge('n', xOf(minX), yOf(minY), xOf(maxX), yOf(minY), across),
      edge('s', xOf(minX), yOf(maxY), xOf(maxX), yOf(maxY), across)
    );
    return `<rect${fillRect(body)}/>`;
  });
  return { markup: next, lines: lines.join('') };
}

function emitDrawing(entry: LibraryEntry | undefined, params: Record<string, string>, box: Box, xform: Xform, bag: PlaceBag, args: CallArgs = {}, title = '', ref = '', z = 0, guard = false) {
  const asset = faceOf(entry, params);
  if (!asset?.markup || box[2] <= 0 || box[3] <= 0) return;
  const percent = /="[^"]*%"/.test(asset.markup);
  const values = paintFor(entry, asset, args, params, bag.library);
  if (title) values.title = title;
  if (typeof args.fill === 'string' && args.fill && args.alpha === undefined && values.alpha === undefined) values.alpha = '0.2';
  const markup = applyParams(percent ? resolvePercents(asset.markup, box[2], box[3]) : asset.markup, values);
  const width = percent ? box[2] : num(entry?.doc.width, 0) || box[2];
  const length = percent ? box[3] : num(entry?.doc.length, 0) || box[3];
  const origin = !percent && entry ? declaredOrigin(entry.doc, bag.library) : null;
  const left = origin ? -origin.x : 0;
  const top = origin ? origin.y - length : 0;
  const split = splitBorders(markup, xform, width, length, left, top, box, bag.frameLength, ref);
  const turned = turnDrawing(split.markup, xform, width, length, left, top);
  const fixed = asset.fixed ? ' data-fixed="1"' : '';
  const field = ref ? ` data-field="${escAttr(ref)}"` : '';
  const rank = ref ? rankAttrs(z, guard) : '';
  // Le dessin reste dans le repère de l’écran, comme avant le retournement du groupe.
  // Le placer dans le groupe déjà retourné projetait le terrain de l’autre côté de sa ligne de but.
  const screenY = bag.frameLength - (box[1] + box[3]);
  const svg = `<svg x="${box[0]}" y="${screenY}" width="${box[2]}" height="${box[3]}" viewBox="${left} ${top} ${width} ${length}" overflow="visible"${fixed}${field}${rank}>${turned}</svg>${split.lines}`;
  bag.drawings.push(svg);
  pushLayer(bag, { z, ref, space: 'screen', markup: svg });
}

function zoneCalls(doc: { items?: ItemSpec[]; zone?: ItemSpec[] } | undefined): ItemSpec[] {
  return genreHits(doc).filter(hit => hit.genre === 'zone').map(hit => hit.item);
}

function settingNames(id: string, callType: string): string[] {
  const names: string[] = [];
  const add = (key: string) => {
    if (key && !names.includes(key)) names.push(key);
  };
  add(callType);
  add(id);
  const cut = (key: string) => {
    const dot = key.lastIndexOf('.');
    if (dot > 0) add(key.slice(dot + 1));
    add(key.split('.')[0] || '');
  };
  cut(id);
  cut(callType);
  return names;
}

function readSetting(key: string, args: CallArgs, bag: PlaceBag, id: string, callType: string): unknown {
  return instanceSetting(key, args as unknown as Record<string, unknown>, bag.docs, settingNames(id, callType));
}

function posedAsset(asset: SvgAsset | undefined, args: CallArgs, bag: PlaceBag, id: string, callType: string): SvgAsset | undefined {
  if (!asset) return asset;
  const read = (key: string) => readSetting(key, args, bag, id, callType);
  let size = asset.size ? { ...asset.size } : undefined;
  let stretch = asset.stretch ? { ...asset.stretch } : undefined;
  let upright = asset.upright;
  let fixed = asset.fixed;
  const realW = read('real-w');
  const realH = read('real-h');
  if (realW !== undefined || realH !== undefined) {
    const w = realW !== undefined ? Number(realW) : size?.realW;
    const h = realH !== undefined ? Number(realH) : size?.realH;
    size = {
      ...size,
      realW: typeof w === 'number' && Number.isFinite(w) ? w : size?.realW,
      realH: typeof h === 'number' && Number.isFinite(h) ? h : size?.realH
    };
  }
  const sx = read('stretch-x');
  const sy = read('stretch-y');
  if (sx !== undefined || sy !== undefined) {
    stretch = {
      x: typeof sx === 'string' && sx.trim() ? sx : stretch?.x,
      y: typeof sy === 'string' && sy.trim() ? sy : stretch?.y
    };
  }
  const up = read('upright');
  if (Array.isArray(up)) upright = up.filter((item): item is string => typeof item === 'string');
  else if (typeof up === 'string' && up.trim()) upright = up.trim().split(/\s+/);
  const held = read('fixed');
  if (held === true || held === 'true') fixed = true;
  else if (held === false || held === 'false') fixed = undefined;
  return { ...asset, size, stretch, upright, fixed };
}

function isInheritance(doc: { items?: ItemSpec[] }, call: { type: string; args: CallArgs }): boolean {
  const link = inheritedCall(doc);
  if (!link || link.type !== call.type) return false;
  const args = call.args;
  return args.x === undefined && args.y === undefined && args.p === undefined && args.w === undefined && args.h === undefined;
}

function hasPlaceable(doc: SchemaDoc): boolean {
  const content = genreHits(doc).filter(hit => {
    const call = callOf(hit.item);
    return Boolean(call && call.type !== 'svg' && !isInheritance(doc, call));
  });
  return content.length > 0;
}

/** Flag de la pose : l’argument, puis `defaults`, puis le YAML de l’élément, puis le SVG. Un dessin à bandes est déformable. */
function placedFit(args: CallArgs, doc: SchemaDoc | undefined, asset: SvgAsset | undefined, chosen?: unknown): 'ratio' | 'free' | undefined {
  const written = (value: unknown) => value !== undefined && String(value).trim() !== '';
  const raw = written(chosen) ? chosen : written(doc?.fit) ? doc?.fit : asset?.fit;
  if (written(raw)) {
    const mode = fitMode(raw);
    return mode === 'none' ? undefined : mode;
  }
  if (hasStretch(asset?.stretch)) return 'free';
  return undefined;
}

function meterOf(value: number | undefined, relative: boolean, span: number): number | undefined {
  if (typeof value !== 'number') return undefined;
  return relative ? value * span : value;
}

function placeBall(elementId: string, args: CallArgs, box: Box, local: Unit, xform: Xform, bag: PlaceBag, ref: string | undefined, own: boolean) {
  const def = resolveElement(bag.library, elementId) || resolveElement(bag.library, 'object.ball');
  const params = paramsOf(bag, def, 'ball', args);
  const id = def?.id || 'object.ball';
  const asset = posedAsset(faceOf(def, params), args, bag, id, 'ball');
  const svg = asset?.markup || '';
  if (svg) bag.ballHolder.svg = svg;
  const extent = realExtent(asset?.size, parsedBox(asset?.viewBox || ''));
  const declared = Boolean(asset?.size?.realW || asset?.size?.realH);
  const diameter = declared ? extent.w : ballRadius * 2;
  const width = meterOf(args.w, fractional(local), box[2]);
  const height = meterOf(args.h, fractional(local), box[3]);
  const rx = Math.max(0.025, width !== undefined ? width / 2 : diameter / 2);
  const ry = Math.max(0.025, height !== undefined ? height / 2 : diameter / 2);
  bag.ballHolder.radius = rx;
  bag.ballHolder.radiusY = ry;
  bag.ballHolder.fit = placedFit(args, def?.doc, asset, readSetting('fit', args, bag, id, 'ball'));
  bag.ballHolder.real = Math.max(rx, ry) * 2;
  bag.ballHolder.min = resolveMin(bag.host?.sizes, id, asset?.size?.min, readSetting('min-size', args, bag, id, 'ball'));
  bag.ballHolder.fixed = asset?.fixed;
  bag.ballHolder.z = zOf(args, def?.doc, bag, id, id);
  bag.ballHolder.guard = shownGuard(args, id, bag);
  const at = placedAt(args);
  const meta = spotMeta(ref, own && Boolean(at), box, fractional(local), xform);
  if (meta.ref) {
    bag.ballHolder.ref = meta.ref;
    bag.ballHolder.locked = meta.locked;
    bag.ballHolder.ox = meta.ox;
    bag.ballHolder.oy = meta.oy;
    bag.ballHolder.sx = meta.sx;
    bag.ballHolder.sy = meta.sy;
    bag.ballHolder.relative = meta.relative;
  }
  if (args.player !== undefined && !at) {
    bag.ballHolder.id = idOf(args.player);
    return;
  }
  if (at) {
    const placed = mapLocal(at, box, fractional(local), xform);
    bag.ballHolder.id = `@${placed[0]},${placed[1]}`;
    return;
  }
  if (args.player !== undefined) bag.ballHolder.id = idOf(args.player);
}

function heldBall(holder: PlaceBag['ballHolder'], x: number, y: number): NonNullable<Scene['ball']> {
  return {
    x,
    y,
    svg: holder.svg,
    ref: holder.ref,
    radius: holder.radius,
    radiusY: holder.radiusY,
    fit: holder.fit,
    real: holder.real,
    min: holder.min,
    fixed: holder.fixed,
    locked: holder.locked,
    ox: holder.ox,
    oy: holder.oy,
    sx: holder.sx,
    sy: holder.sy,
    relative: holder.relative,
    z: holder.z,
    guard: holder.guard
  };
}

function spotMeta(ref: string | undefined, own: boolean, box: Box, relative: boolean, xform: Xform): {
  ref?: string;
  locked?: boolean;
  ox?: number;
  oy?: number;
  sx?: number;
  sy?: number;
  relative?: boolean;
} {
  if (!ref) return {};
  const [dx, dy] = liftAt(xform, box, relative);
  return {
    ref,
    locked: !own || xform.mirror || xform.rotate,
    ox: box[0] + dx,
    oy: box[1] + dy,
    sx: box[2],
    sy: box[3],
    relative
  };
}

function arrowLeaf(id: string): { kind: 'dribble' | 'run' | 'pass'; arrow?: string } {
  const leaf = id.startsWith('arrow.') ? id.slice('arrow.'.length) : '';
  if (leaf === 'dribble' || leaf === 'run' || leaf === 'pass') return { kind: leaf };
  if (!leaf) return { kind: 'pass', arrow: 'arrow' };
  return { kind: 'run', arrow: leaf };
}

function paintArgs(args: CallArgs): Pick<ArrowMark, 'wave' | 'amp' | 'phase' | 'side' | 'taper' | 'neck' | 'width' | 'dash' | 'ink' | 'head' | 'curve' | 'motif'> {
  const side = args.side === -1 || args.side === 1 ? args.side : undefined;
  const head = args.head === 'none' || args.head === 'start' || args.head === 'end' || args.head === 'both' ? args.head : undefined;
  const curve = args.curve === 'line' || args.curve === 'smooth' || args.curve === 'free' ? args.curve : undefined;
  const motif = args.motif === 'none' || args.motif === 'sine' || args.motif === 'zigzag' ? args.motif : undefined;
  return {
    wave: optionalNum(args.wave),
    amp: optionalNum(args.amp),
    phase: optionalNum(args.phase),
    side,
    taper: optionalNum(args.taper),
    neck: optionalNum(args.neck),
    width: optionalNum(args.width),
    dash: typeof args.dash === 'string' ? args.dash : undefined,
    ink: typeof args.ink === 'string' ? args.ink : undefined,
    head,
    curve,
    motif
  };
}

function boundEnd(value: unknown): { link: string; at: string } | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const spot = value as { link?: unknown; at?: unknown };
  if (typeof spot.link !== 'string' || !spot.link) return null;
  return { link: spot.link, at: typeof spot.at === 'string' && spot.at ? spot.at : 'c' };
}

/** Bout d’une flèche, en mètres du monde. Une liaison manquante garde le dernier x, y. */
function arrowEnd(value: unknown, box: Box, relative: boolean, xform: Xform, bag: PlaceBag): [number, number] | null {
  const bound = boundEnd(value);
  if (bound) {
    const player = bag.players.find(item => item.id === bound.link);
    if (player) return [player.x, player.y];
    const hit = anchorOf(bag.anchors, bound.link, bound.at);
    if (hit) return [hit.x, hit.y];
  }
  const raw = pointOf(value);
  if (!raw) return null;
  return mapLocal(raw, box, relative, xform);
}

function rememberAnchor(bag: PlaceBag, id: unknown, x: number, y: number, w: number, h: number, knots?: { x: number; y: number }[]) {
  if (typeof id !== 'string' || !id) return;
  bag.anchors.set(id, { id, x, y, w, h, knots });
}

/** Flèche posée comme un élément : départ `p`, arrivée `to`, points de passage `via`. */
function placeArrow(id: string, args: CallArgs, box: Box, unit: Unit, xform: Xform, bag: PlaceBag, ref: string | undefined, own: boolean) {
  const local = args.unit || unit;
  const relative = fractional(local);
  const start = arrowEnd(args.p, box, relative, xform, bag) || (() => {
    const from = placedAt(args);
    return from ? mapLocal(from, box, relative, xform) : null;
  })();
  const end = arrowEnd(args.to, box, relative, xform, bag);
  if (!start || !end) return;
  const via = (viaOf(args.via) || []).map(spot => {
    const at = mapLocal([spot.x, spot.y], box, relative, xform);
    return { x: at[0], y: at[1] };
  });
  const preset = arrowLeaf(id);
  const meta = spotMeta(ref, own, box, relative, xform);
  rememberBox(bag, [
    Math.min(start[0], end[0]),
    Math.min(start[1], end[1]),
    Math.abs(end[0] - start[0]),
    Math.abs(end[1] - start[1])
  ]);
  const fromBound = boundEnd(args.p);
  const toBound = boundEnd(args.to);
  bag.arrows.push({
    x1: start[0],
    y1: start[1],
    x2: end[0],
    y2: end[1],
    via: via.length ? via : undefined,
    kind: preset.kind,
    fromLink: fromBound?.link,
    fromAt: fromBound?.at,
    toLink: toBound?.link,
    toAt: toBound?.at,
    arrow: typeof args.arrow === 'string' ? args.arrow : preset.arrow,
    start: 'free',
    z: zOf(args, resolveElement(bag.library, id)?.doc, bag, id, id),
    guard: shownGuard(args, id, bag),
    ...paintArgs(args),
    ...meta
  });
}

const PAINT_KEYS = ['fill', 'ink', 'line', 'dash', 'width', 'stroke', 'alpha', 'line-width', 'line-dash'];

function paintFor(entry: LibraryEntry | undefined, asset: SvgAsset | undefined, args: CallArgs, params: Record<string, string>, library: Map<string, LibraryEntry>): Record<string, string | undefined> {
  const values: Record<string, string | undefined> = {};
  for (const [key, value] of Object.entries(asset?.params || {})) values[key] = String(value);
  for (const [key, value] of Object.entries(paramValues(entry, params, library))) {
    if (key === 'name') continue;
    values[key] = value;
  }
  const bag = args as Record<string, unknown>;
  for (const key of new Set([...Object.keys(values), ...PAINT_KEYS, 'name', 'title'])) {
    const value = bag[key];
    if (typeof value === 'string' || typeof value === 'number') values[key] = String(value);
  }
  return values;
}

function placePoint(id: string, callType: string, args: CallArgs, box: Box, unit: Unit, xform: Xform, bag: PlaceBag, ref: string | undefined, own: boolean) {
  const local = args.unit || unit;
  const def = resolveElement(bag.library, id);
  const actor = behaviorOf(def?.doc, bag.library).actor;
  if (actor === 'ball') {
    placeBall(def?.id || id, args, box, local, xform, bag, ref, own);
    return;
  }
  const at = placedAt(args) ?? [0, 0];
  const spot = mapLocal(at, box, fractional(local), xform);
  const meta = spotMeta(ref, own, box, fractional(local), xform);
  const params = paramsOf(bag, def, callType, args);
  const asset = posedAsset(faceOf(def, params), args, bag, id, callType);
  const sourceBox = parsedBox(asset?.viewBox || '');
  const extent = realExtent(asset?.size, sourceBox);
  const givenW = meterOf(args.w, fractional(local), box[2]);
  const givenH = meterOf(args.h, fractional(local), box[3]);
  if (actor === 'player') {
    const face = asset;
    const faceExtent = realExtent(face?.size, parsedBox(face?.viewBox || ''));
    const sx = givenW !== undefined ? Math.max(givenW / faceExtent.w, 0.05) : 1;
    const sy = givenH !== undefined ? Math.max(givenH / faceExtent.h, 0.05) : 1;
    const values = paintFor(def, face, args, params, bag.library);
    if (args.name !== undefined) values.name = idOf(args.name);
    const side = params.team || '';
    bag.players.push({
      id: `${side}:${idOf(args.name)}`,
      team: side,
      x: spot[0],
      y: spot[1],
      angle: num(args.angle) + (xform.mirror ? 180 : 0) + (xform.rotate ? 180 : 0),
      element: def?.id || id,
      params,
      svg: applyParams(face?.markup || '', values),
      ux: faceExtent.ux * sx,
      uy: faceExtent.uy * sy,
      radius: playerTokenRadius * faceExtent.ux * Math.max(sx, sy),
      real: Math.max(faceExtent.w * sx, faceExtent.h * sy),
      min: resolveMin(bag.host?.sizes, 'player', face?.size?.min, readSetting('min-size', args, bag, id, callType)),
      fit: placedFit(args, def?.doc, face, readSetting('fit', args, bag, id, callType)),
      upright: face?.upright,
      fixed: face?.fixed,
      z: zOf(args, def?.doc, bag, id, callType),
      guard: shownGuard(args, callType, bag),
      ...meta
    });
    const radius = playerTokenRadius * faceExtent.ux * Math.max(sx, sy);
    rememberBox(bag, [spot[0] - radius, spot[1] - radius, radius * 2, radius * 2]);
    rememberAnchor(bag, `${side}:${idOf(args.name)}`, spot[0], spot[1], 0, 0);
    return;
  }
  const markup = applyParams(asset?.markup || '', paintFor(def, asset, args, params, bag.library));
  if (!markup) return;
  const presetW = num(def?.doc.width, 0);
  const presetH = num(def?.doc.length, 0);
  const widthM = givenW ?? (presetW > 0 ? presetW : (sourceBox ? extent.w : undefined));
  const heightM = givenH ?? (presetH > 0 ? presetH : (sourceBox ? extent.h : undefined));
  const rules = hasStretch(asset?.stretch);
  let svg = markup;
  if (asset && sourceBox && widthM && heightM && (rules || givenW !== undefined || givenH !== undefined)) {
    const drawn = stretchSvg({ ...asset, markup }, widthM / extent.ux, heightM / extent.uy);
    svg = rules
      ? `<g data-mold="1" display="none">${markup}</g><g data-ink="1">${drawn.markup}</g>`
      : drawn.markup;
  }
  bag.marks.push({
    svg,
    x: spot[0],
    y: spot[1],
    element: def?.id || id,
    params,
    angle: num(args.angle) + (xform.mirror ? 180 : 0) + (xform.rotate ? 180 : 0),
    w: widthM,
    h: heightM,
    box: rules && sourceBox ? sourceBox : undefined,
    stretch: rules ? asset?.stretch : undefined,
    ux: extent.ux,
    uy: extent.uy,
    real: widthM && heightM ? Math.max(widthM, heightM) : undefined,
    min: resolveMin(bag.host?.sizes, def?.id || id, asset?.size?.min, readSetting('min-size', args, bag, id, callType)),
    fit: placedFit(args, def?.doc, asset, readSetting('fit', args, bag, id, callType)),
    upright: asset?.upright,
    fixed: asset?.fixed,
    z: zOf(args, def?.doc, bag, id, callType),
    guard: shownGuard(args, callType, bag),
    link: typeof args.id === 'string' ? args.id : undefined,
    ...meta
  });
  const halfW = (widthM || 0) / 2;
  const halfH = (heightM || 0) / 2;
  rememberBox(bag, [spot[0] - halfW, spot[1] - halfH, halfW * 2, halfH * 2]);
  rememberAnchor(bag, args.id, spot[0] - halfW, spot[1] - halfH, halfW * 2, halfH * 2);
}

interface ZoneInk {
  fill?: string;
  alpha?: number;
  title?: string;
}

function withInk(args: CallArgs, ink: ZoneInk | undefined): CallArgs {
  if (!ink) return args;
  return { ...args, fill: args.fill ?? ink.fill, alpha: args.alpha ?? ink.alpha };
}

function inkOf(args: CallArgs): ZoneInk | undefined {
  if (args.fill === undefined && args.alpha === undefined && args.title === undefined) return undefined;
  return { fill: args.fill, alpha: args.alpha, title: args.title };
}

/**
 * `x` et `y` d’un élément posé partent de l’origine du document hôte et visent l’origine de l’élément.
 * Le cadre se calcule ensuite depuis son coin bas gauche.
 */
function seatArgs(args: CallArgs, xform: Xform, unit: Unit, parent: Box, child: SchemaDoc | undefined, intrinsic: { width: number; length: number } | null, library: Map<string, LibraryEntry>): CallArgs {
  const sized = typeof args.w === 'number' && typeof args.h === 'number';
  const lift = xform.lift;
  let dx = 0;
  let dy = 0;
  if (lift) {
    const relative = fractional(unit);
    if (sized) {
      dx = relative ? lift.u : lift.x;
      dy = relative ? lift.v : lift.y;
    } else {
      [dx, dy] = liftAt(xform, parent, relative);
    }
  }
  const origin = child ? declaredOrigin(child, library) : null;
  const size = child && origin ? sizeOf(child, library, 0) : null;
  if (origin && size) {
    const own = turnSpot(origin, turnOf(args), size.width, size.length);
    const u = own.x / size.width;
    const v = own.y / size.length;
    if (sized) {
      dx -= u * (args.w as number);
      dy -= v * (args.h as number);
    } else if (typeof args.width === 'number' && typeof args.length === 'number') {
      dx -= u * args.width;
      dy -= v * args.length;
    } else if (intrinsic) {
      dx -= u * intrinsic.width;
      dy -= v * intrinsic.length;
    }
  }
  if (!dx && !dy) return args;
  return { ...args, x: num(args.x) + dx, y: num(args.y) + dy };
}

/** Groupe copié : ses réglages et ses items tiennent lieu de définition. */
function boxedSchema(args: CallArgs): SchemaDoc | null {
  if (typeof args.w !== 'number' || typeof args.h !== 'number') return null;
  const settings = (args as { settings?: unknown }).settings;
  if (settings === undefined && args.items === undefined) return null;
  return normalizeSchema({ version: SCHEMA_VERSION, settings, items: args.items });
}

/** x et y visent le centre, comme un rectangle. Le cadre part de son coin. */
function seatedZone(args: CallArgs, unit: Unit, doc: SchemaDoc | undefined): { args: CallArgs; seat: boolean } {
  const painted: CallArgs = { ...args };
  const placedUnit = callUnit(painted, unit, doc);
  if (placedUnit === 'fill' && typeof painted.w !== 'number') painted.w = 1;
  if (placedUnit === 'fill' && typeof painted.h !== 'number') painted.h = 1;
  if (placedUnit !== 'fill' && typeof painted.w === 'number' && typeof painted.h !== 'number') painted.h = 1;
  if (placedUnit !== 'fill' && typeof painted.h === 'number' && typeof painted.w !== 'number') painted.w = 1;
  if (placedUnit === 'fill' && !painted.unit) painted.unit = 'fill';
  if (typeof painted.w === 'number' && typeof painted.h === 'number') {
    const cx = typeof painted.x === 'number' ? painted.x : painted.w / 2;
    const cy = typeof painted.y === 'number' ? painted.y : painted.h / 2;
    painted.x = cx - painted.w / 2;
    painted.y = cy - painted.h / 2;
  }
  return { args: painted, seat: !fractional(placedUnit) };
}

function placeCall(
  id: string,
  callType: string,
  args: CallArgs,
  parent: Box,
  unit: Unit,
  parentXform: Xform,
  mode: 'full' | 'content',
  bag: PlaceBag,
  depth: number,
  ref: string | undefined,
  own: boolean,
  seat = true,
  inline?: SchemaDoc
) {
  if (depth > 8 || !id) return;
  const local = args.unit || unit;
  const def = inline
    ? { id: 'group', name: 'group', type: 'group', file: '', dir: '', doc: inline, svgs: [] }
    : resolveElement(bag.library, id);
  const behavior = behaviorOf(def?.doc, bag.library);
  const inset = behavior.fill;
  const slot = inset ? pitchSlot(bag, def?.doc, args, parent) : null;
  const intrinsic = !inset && def ? sizeOf(def.doc, bag.library, 0) : null;
  const along = slot ? bag.frame : parent;
  const placed = slot
    ? {
        ...args,
        x: typeof args.x === 'number' ? (fractional(local) ? args.x * bag.frame[2] : args.x) : slot.x,
        y: typeof args.y === 'number' ? (fractional(local) ? args.y * bag.frame[3] : args.y) : slot.y,
        w: slot.w,
        h: slot.h
      }
    : seat ? seatArgs(args, parentXform, local, parent, inset ? undefined : def?.doc, intrinsic, bag.library) : args;
  const boxes = boxOf(placed, along, slot ? 'meters' : local, intrinsic, inset);
  if (!boxes) return;
  const border = transformBox(boxes.border, along, parentXform);
  const content = transformBox(boxes.content, along, parentXform);
  rememberBox(bag, border);
  const sealed = bag.seal;
  let xform = compose(parentXform, turnOf(args));
  if (slot?.turn) xform = compose(xform, { mirror: false, rotate: true });
  const group = behavior.wash && zoneCalls(def?.doc).length > 0;
  const z = zOf(args, def?.doc, bag, id, callType);
  const guard = shownGuard(args, callType, bag);
  const carried = guard;
  const outerHeld = bag.held;
  const outerHolding = bag.holding;
  if (behavior.wash && ((own && ref) || !group)) {
    const host = transformBox(along, along, parentXform);
    const fractionalZone = fractional(slot ? 'meters' : local);
    const [liftX, liftY] = fractionalZone ? [0, 0] : liftAt(parentXform, along, false);
    bag.zones.push({
      name: args.name === undefined ? '' : String(args.name),
      x: border[0],
      y: border[1],
      w: border[2],
      h: border[3],
      ref: own ? ref : undefined,
      z,
      guard: own ? guard : false,
      ox: host[0] + liftX,
      oy: host[1] + liftY,
      sx: host[2],
      sy: host[3],
      relative: fractionalZone,
      link: typeof args.id === 'string' ? args.id : undefined
    });
    rememberAnchor(bag, args.id, border[0], border[1], border[2], border[3]);
  }
  bag.docs.push(callDefaults(def?.doc));
  bag.parents.unshift(stringArgs(args));
  try {
    bag.held = carried;
    bag.holding = true;
    if (typeof args.w === 'number' && typeof args.h === 'number') bag.seal = true;
    const params = paramsOf(bag, def, callType, args);
    if (mode === 'full' && def) {
      emitDrawing(def, params, border, xform, bag, args, args.title === undefined ? '' : String(args.title), ref || '', z, carried);
      const nested = frameCall(def.doc, bag.library);
      if (nested && nested.id !== id) {
        const folded = compose(xform, turnOf(nested.args));
        const { margin: _margin, width: _width, length: _length, w: _w, h: _h, x: _x, y: _y, ...rest } = nested.args;
        placeCall(nested.id, nested.type, {
          ...rest,
          x: 0,
          y: 0,
          w: border[2],
          h: border[3],
          unit: 'meters',
          mirror: folded.mirror,
          rotate: folded.rotate ? 180 : 0
        }, border, 'meters', IDENTITY, 'full', bag, depth + 1, ref, false, false);
      }
    }
    const ink = inkOf(args);
    if (inline) {
      const childBase = own && ref ? `${ref}/` : undefined;
      placeLists(inline, content, inheritedUnit(inline), { ...xform, lift: liftOf(inline, bag.library) }, bag, depth + 1, childBase, childBase ? undefined : ref, params, ink);
    } else if (def) {
      placeLists(def.doc, content, inheritedUnit(def.doc), { ...xform, lift: liftOf(def.doc, bag.library) }, bag, depth + 1, undefined, ref, params, ink);
    }
    if (!inline && own && ref) {
      bag.held = false;
      bag.holding = false;
      placeLists(args, content, local, xform, bag, depth + 1, `${ref}/`, undefined, params, ink);
    }
  } finally {
    bag.seal = sealed;
    bag.held = outerHeld;
    bag.holding = outerHolding;
    bag.parents.shift();
    bag.docs.pop();
  }
}

function rememberBox(bag: PlaceBag, box: Box) {
  if (!bag.seal) bag.boxes.push(box);
}

function unionOf(boxes: Box[]): Box | null {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const [x, y, w, h] of boxes) {
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x + (Number.isFinite(w) ? w : 0));
    maxY = Math.max(maxY, y + (Number.isFinite(h) ? h : 0));
  }
  if (!Number.isFinite(minX)) return null;
  return [minX, minY, Math.max(0, maxX - minX), Math.max(0, maxY - minY)];
}

/** Groupe : un terrain au plus, puis le contenu, puis les zones sur le rectangle. */
function placeGroup(args: CallArgs, parent: Box, unit: Unit, xform: Xform, bag: PlaceBag, depth: number, ref: string, own: boolean) {
  if (depth > 8) return;
  const items = Array.isArray(args.items) ? args.items : [];
  const frames = frameCalls(items, bag.library);
  if (frames.length > 1) throw new SchemaLayoutError('un groupe n’a qu’un seul terrain');
  const childUnit: Unit = args.unit === 'relative' || args.unit === 'meters' || args.unit === 'fill' ? args.unit : unit;
  const shiftX = fractional(childUnit) ? num(args.x) * parent[2] : num(args.x);
  const shiftY = fractional(childUnit) ? num(args.y) * parent[3] : num(args.y);
  const drawnAt = bag.drawings.length;
  const host = { items };
  let rect: Box;
  if (frames.length === 1) {
    const frame = frames[0];
    const entry = resolveElement(bag.library, frame.id);
    const sized = entry ? sizeOf(entry.doc, bag.library, 0) : null;
    const width = num(frame.args.width, 0) || sized?.width || 0;
    const length = num(frame.args.length, 0) || sized?.length || 0;
    if (!width || !length) throw new SchemaLayoutError('terrain sans taille');
    const spot = entry ? (declaredOrigin(entry.doc, bag.library) ?? { x: 0, y: 0 }) : { x: 0, y: 0 };
    const anchor = mapLocal([0, 0], parent, false, xform);
    rect = [anchor[0] + shiftX - spot.x, anchor[1] + shiftY - spot.y, width, length];
    const { margin: _margin, width: _width, length: _length, w: _w, h: _h, x: _x, y: _y, ...rest } = frame.args;
    placeCall(frame.id, frame.type, {
      ...rest, x: 0, y: 0, w: width, h: length, unit: 'meters'
    }, rect, 'meters', xform, 'full', bag, depth + 1, own ? `${ref}/items/${frame.index}/${frame.type}` : undefined, false, false);
    placeLists(host, rect, childUnit, {
      mirror: xform.mirror,
      rotate: xform.rotate,
      lift: { x: spot.x, y: spot.y, u: width ? spot.x / width : 0, v: length ? spot.y / length : 0 }
    }, bag, depth + 1, own ? ref : undefined, undefined, {});
  } else {
    const moved: Xform = {
      mirror: xform.mirror,
      rotate: xform.rotate,
      lift: {
        x: num(xform.lift?.x) + shiftX,
        y: num(xform.lift?.y) + shiftY,
        u: num(xform.lift?.u) + (parent[2] ? shiftX / parent[2] : 0),
        v: num(xform.lift?.v) + (parent[3] ? shiftY / parent[3] : 0)
      }
    };
    const before = bag.boxes.length;
    placeLists(host, parent, childUnit, moved, bag, depth + 1, own ? ref : undefined, undefined, {}, undefined, 'rest');
    const spanned = unionOf(bag.boxes.slice(before));
    const anchor = mapLocal([0, 0], parent, false, moved);
    rect = spanned && (spanned[2] > 0 || spanned[3] > 0)
      ? [spanned[0], spanned[1], spanned[2] > 0 ? spanned[2] : 1, spanned[3] > 0 ? spanned[3] : 1]
      : [anchor[0], anchor[1], parent[2] || 1, parent[3] || 1];
    placeLists(host, rect, 'relative', { mirror: xform.mirror, rotate: xform.rotate }, bag, depth + 1, own ? ref : undefined, undefined, {}, undefined, 'zones');
  }
  rememberBox(bag, rect);
  if (!own || !ref) return;
  const mine = bag.drawings.splice(drawnAt);
  const [ox, oy] = mapLocal([0, 0], parent, false, xform);
  const rel = fractional(unit) ? '1' : '0';
  const z = depthOf(args['z-index']);
  const guard = readFlag(args.locked) === true;
  const rank = rankAttrs(z, guard);
  const screenY = bag.frameLength - (rect[1] + rect[3]);
  const hit = `<rect data-field="${escAttr(ref)}" data-kind="group" data-pick="${escAttr(ref)}" data-ref="${escAttr(ref)}" data-handle="1" data-gx="${num(args.x)}" data-gy="${num(args.y)}" data-ox="${ox}" data-oy="${oy}" data-sx="${parent[2]}" data-sy="${parent[3]}" data-rel="${rel}"${rank} x="${rect[0]}" y="${screenY}" width="${rect[2]}" height="${rect[3]}" fill="none" pointer-events="none"/>`;
  const shell = `<g data-group="${escAttr(ref)}" data-kind="group" data-pick="${escAttr(ref)}" data-gx="${num(args.x)}" data-gy="${num(args.y)}" data-sx="${parent[2]}" data-sy="${parent[3]}" data-rel="${rel}"${rank}>${hit}</g>`;
  bag.drawings.push(`<g data-group="${escAttr(ref)}" data-kind="group" data-pick="${escAttr(ref)}" data-gx="${num(args.x)}" data-gy="${num(args.y)}" data-sx="${parent[2]}" data-sy="${parent[3]}" data-rel="${rel}">${hit}${mine.join('')}</g>`);
  pushLayer(bag, { z, ref, space: 'screen', markup: shell });
}

function placeLists(
  doc: { items?: ItemSpec[] },
  box: Box,
  unit: Unit,
  xform: Xform,
  bag: PlaceBag,
  depth: number,
  basePath: string | undefined,
  anchor: string | undefined,
  params: Record<string, string>,
  ink?: ZoneInk,
  which: 'all' | 'zones' | 'rest' = 'all'
) {
  const grouped = hitsByGenre(doc, basePath ?? '');
  const placeItem = (genre: Genre, item: ItemSpec, ref: string | undefined, editable: boolean) => {
    const zone = genre === 'zone';
    if (which === 'zones' && !zone) return;
    if (which === 'rest' && zone) return;
    const test = testOf(item);
    if (test) {
      const body = item[test.raw];
      if (params[test.key] !== test.value || !Array.isArray(body)) return;
      for (const child of body as ItemSpec[]) placeItem(genre, child, ref, false);
      return;
    }
    const call = callOf(item);
    if (!call || call.type === 'svg') return;
    const args = call.args;
    if (call.type === 'group') {
      const inline = boxedSchema(args);
      if (inline) {
        const behavior = behaviorOf(inline, bag.library);
        let painted = applyGeometry(withInk(args, ink), bag);
        let seat = true;
        if (behavior.wash && painted.r === undefined) {
          const seated = seatedZone(painted, unit, inline);
          painted = seated.args;
          seat = seated.seat;
        }
        placeCall('group', 'group', painted, box, unit, xform, behavior.box, bag, depth, ref || '', Boolean(editable && basePath !== undefined), seat, inline);
        return;
      }
      placeGroup(args, box, unit, xform, bag, depth, ref || '', Boolean(editable && basePath !== undefined));
      return;
    }
    if (zone) {
      for (const key of ['items', 'shape', 'formation'] as const) {
        if (Array.isArray(args[key])) throw new SchemaLayoutError('une zone ne porte pas d’items');
      }
    }
    const id = callId(call.type, bag.library);
    const def = resolveElement(bag.library, id);
    const behavior = behaviorOf(def?.doc, bag.library);
    let painted = applyGeometry(withInk(args, ink), bag);
    let seat = true;
    if (zone && painted.r === undefined) {
      const seated = seatedZone(painted, unit, def?.doc);
      painted = seated.args;
      seat = seated.seat;
    }
    if (behavior.frame && args.x === undefined && args.y === undefined) return;
    const ownRef = editable && basePath !== undefined ? ref : anchor;
    const own = editable && basePath !== undefined;
    if (isSvgTag(call.type) && (genre === 'object' || !bag.library.has(id))) {
      const drawn = drawSvg(call.type, item[call.type], (x, y) => mapLocal([x, y], box, fractional(unit), xform), own && ownRef ? ownRef : '');
      if (drawn) {
        const z = depthOf(args['z-index']);
        const guard = shownGuard(args, call.type, bag);
        const link = typeof args.id === 'string' && args.id ? ` data-link="${escAttr(args.id)}"` : '';
        const markup = `<g${rankAttrs(z, guard)}${link}>${drawn.markup}</g>`;
        bag.ink.push(markup);
        bag.inkBounds.push(drawn.box);
        pushLayer(bag, { z, ref: own && ownRef ? ownRef : '', space: 'world', markup });
        const width = drawn.box.maxX - drawn.box.minX;
        const height = drawn.box.maxY - drawn.box.minY;
        rememberBox(bag, [drawn.box.minX, drawn.box.minY, width, height]);
        const knots = call.type === 'path' ? pathAnchors(drawn.markup.match(/\bd="([^"]*)"/)?.[1] || '') : undefined;
        rememberAnchor(bag, args.id, drawn.box.minX, drawn.box.minY, width, height, knots);
      }
      return;
    }
    if (isInheritance(doc, { type: call.type, args })) return;
    if (behavior.wash && painted.title === undefined && ink?.title) painted.title = ink.title;
    const scene = transformBox(box, box, xform);
    if (behavior.trace) {
      bag.pending.push({ id, args: painted, box: scene, unit: painted.unit || unit, xform, ref: ownRef, own });
      return;
    }
    const point = behavior.actor === 'player' || behavior.actor === 'ball'
      || (!behavior.frame && !behavior.fill && behavior.insert !== 'group' && behavior.box !== 'full');
    if (point) {
      placePoint(id, call.type, painted, scene, painted.unit || unit, xform, bag, ownRef, own);
      return;
    }
    placeCall(id, call.type, painted, box, unit, xform, behavior.box, bag, depth + 1, ownRef, own, seat);
  };
  for (const genre of GENRES) {
    for (const hit of grouped[genre]) placeItem(genre, hit.item, hit.ref, true);
  }
}

function placeDocument(doc: SchemaDoc, box: Box, xform: Xform, mode: 'full' | 'content', bag: PlaceBag, depth: number, own: boolean) {
  if (depth > 8) return;
  const self = entryOf(bag.library, doc);
  bag.docs.push(callDefaults(doc));
  try {
    const params = paramsOf(bag, self, leafOf(doc.id), {});
    if (frameCalls(doc.items, bag.library).length > 1) throw new SchemaLayoutError('un groupe n’a qu’un seul terrain');
    if (mode === 'full') {
      emitDrawing(self, params, box, xform, bag);
      const frame = frameCall(doc, bag.library);
      if (frame) {
        const { margin: _margin, width: _width, length: _length, w: _w, h: _h, x: _x, y: _y, ...rest } = frame.args;
        placeCall(frame.id, frame.type, { ...rest, x: 0, y: 0, w: box[2], h: box[3], unit: 'meters' }, box, 'meters', xform, 'full', bag, depth + 1, own ? frame.ref : undefined, false, false);
      }
    }
    placeLists(doc, box, inheritedUnit(doc), { ...xform, lift: liftOf(doc, bag.library) }, bag, depth, own ? '' : undefined, undefined, params);
    if (depth === 0) flushArrows(bag);
  } finally {
    bag.docs.pop();
  }
}

function flushArrows(bag: PlaceBag) {
  const waiting = bag.pending.splice(0);
  for (const arrow of waiting) placeArrow(arrow.id, arrow.args, arrow.box, arrow.unit, arrow.xform, bag, arrow.ref, arrow.own);
}

/** Une passe sans ballon posé reprend le dessin du ballon. S'il n'a pas de taille propre, il reste lisible à côté du jeton : environ la moitié de son rayon. */
function primeBall(bag: PlaceBag) {
  if (bag.ballHolder.id) return;
  const def = resolveElement(bag.library, 'object.ball');
  const params = paramsOf(bag, def, 'ball', {});
  const asset = faceOf(def, params);
  const svg = asset?.markup || '';
  if (svg) bag.ballHolder.svg = svg;
  const extent = realExtent(asset?.size, parsedBox(asset?.viewBox || ''));
  const declared = Boolean(asset?.size?.realW || asset?.size?.realH);
  const diameter = declared ? extent.w : ballRadius * 2;
  bag.ballHolder.radius = diameter / 2;
  bag.ballHolder.real = diameter;
  const sizes = bag.host?.sizes;
  bag.ballHolder.min = resolveMin(sizes, def?.id || 'object.ball', asset?.size?.min, undefined);
  const explicit = sizes?.ball !== undefined || sizes?.['object.ball'] !== undefined;
  const span = Math.max(bag.frame[2], bag.frame[3]);
  if (explicit || !((sizes?.scale ?? 1) > 0) || !(span > 0) || !bag.players.length) return;
  let playerR = 0;
  for (const token of bag.players) playerR = Math.max(playerR, shownRadius(token.radius ?? playerTokenRadius, token.real, token.min, span));
  const share = playerR / span;
  if (share > (bag.ballHolder.min ?? 0)) bag.ballHolder.min = share;
}

function emptyBag(library: Map<string, LibraryEntry>, frameLength: number, session: ParamSession = {}): PlaceBag {
  return {
    library,
    parents: [],
    docs: [],
    session,
    frameLength,
    frame: [0, 0, 0, 0],
    players: [],
    marks: [],
    zones: [],
    drawings: [],
    ink: [],
    inkBounds: [],
    arrows: [],
    layers: [],
    boxes: [],
    seal: false,
    held: false,
    holding: false,
    anchors: new Map(),
    pending: [],
    ballHolder: { id: '', svg: '', radius: ballRadius, real: ballRadius * 2 }
  };
}

function cornerMarks([left, bottom, width, length]: Box, boundary: string, library: Map<string, LibraryEntry>): PlacedMark[] {
  if (!boundary) return [];
  let entry: LibraryEntry | undefined;
  for (const item of library.values()) {
    if ((item.id === boundary || item.name === boundary || item.id === qualify('object', boundary)) && item.svgs.length) {
      entry = item;
      break;
    }
  }
  const svg = faceOf(entry, {})?.markup || '';
  if (!svg) return [];
  const right = left + width;
  const top = bottom + length;
  const spots: [number, number][] = [[left, bottom], [right, bottom], [left, top], [right, top]];
  return spots.map(([x, y]) => ({ svg, x, y }));
}
function matches(player: PlacedPlayer, token: string | number | undefined): boolean {
  const key = idOf(token);
  return player.id === key || player.id.endsWith(`:${key}`);
}

function findPlayer(players: PlacedPlayer[], token: string | number | undefined): PlacedPlayer | undefined {
  return players.find(player => matches(player, token) && player.team === 'blue')
    || players.find(player => matches(player, token));
}

function applyMove(players: PlacedPlayer[], move: MoveSpec) {
  const who = findPlayer(players, move.player);
  const dest = pointOf(move.dribble) || pointOf(move.run);
  if (who && dest) {
    who.x = dest[0];
    who.y = dest[1];
  }
}

function shownRadius(radius: number, real: number | undefined, min: number | undefined, span: number): number {
  return radius * glyphFactor(real ?? radius * 2, min, span);
}

function round3(value: number): number {
  return Math.round(value * 1000) / 1000;
}

function paintDash(dash: string | undefined, width: number, factor: number): string | undefined {
  if (!dash || dash === 'none' || dash === 'plein') return undefined;
  if (dash === 'pointille' || dash === 'tirets' || dash === 'tiret-point') return dashArray(dash as LineDash, width);
  return scaleDash(dash, factor);
}

function scaleDash(dash: string, factor: number): string {
  if (dash === 'none') return dash;
  return dash.split(/[\s,]+/).filter(Boolean).map(part => {
    const n = Number(part);
    return Number.isFinite(n) ? String(round3(n * factor)) : part;
  }).join(' ');
}

function asNum(value: unknown, fallback: number): number {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() && Number.isFinite(Number(value))) return Number(value);
  return fallback;
}

function presetIdOf(arrow: ArrowMark): string {
  if (!arrow.arrow || arrow.arrow === 'none') return `arrow.${arrow.kind}`;
  if (arrow.arrow === 'arrow') return 'arrow';
  return qualify('arrow', arrow.arrow);
}

function routeOf(arrow: ArrowMark): number {
  const points: { x: number; y: number }[] = [{ x: arrow.x1, y: arrow.y1 }];
  for (const spot of arrow.via || []) {
    if (typeof spot.x === 'number' && typeof spot.y === 'number') points.push({ x: spot.x, y: spot.y });
  }
  points.push({ x: arrow.x2, y: arrow.y2 });
  let total = 0;
  for (let i = 1; i < points.length; i += 1) {
    total += Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
  }
  return total;
}

/** Un seul tracé, en mètres de scène. Le préréglage est recouvert par le mouvement. */
function trackArrow(library: Map<string, LibraryEntry>, arrow: ArrowMark, span: number, host: SchemaDoc, presetDoc?: SchemaDoc): ArrowMark {
  const hidden = arrow.arrow === 'none';
  const presetId = presetIdOf(arrow);
  const preset = presetDoc ?? resolveElement(library, presetId)?.doc;
  const asset = faceOf(resolveElement(library, preset?.id || presetId), {})
    || faceOf(resolveElement(library, 'arrow'), {});
  if (routeOf(arrow) < 0.05 || (!hidden && !asset)) return arrow;
  const box = parsedBox(asset?.viewBox || '');
  const extent = realExtent(asset?.size, box);
  const factor = asset
    ? glyphFactor(extent.h, resolveMin(host.sizes, preset?.id || presetId, asset.size?.min, undefined), span)
    : 1;
  const spec = hidden ? undefined : preset?.trace ?? preset?.trajectory;
  const params = { ...(asset?.params || {}), ...(preset?.params || {}) };
  const motif = (arrow.motif ?? spec?.motif ?? 'none') as MotifKind;
  const curve = arrow.curve ?? spec?.curve;
  const head = arrow.head ?? spec?.head ?? 'end';
  const via = (arrow.via || []).filter((spot): spot is { x: number; y: number } => typeof spot.x === 'number' && typeof spot.y === 'number');
  const neck = arrow.neck ?? spec?.neck ?? (motif === 'none' ? 0 : 0.4);
  try {
    const path = generateTrajectory({
      start: { x: arrow.x1, y: arrow.y1 },
      end: { x: arrow.x2, y: arrow.y2 },
      via,
      motif,
      wave: (arrow.wave ?? spec?.wave ?? (motif === 'none' ? 0 : 0.7)) * factor,
      amp: (arrow.amp ?? spec?.amp ?? (motif === 'none' ? 0 : 0.2)) * factor,
      phase: arrow.phase ?? spec?.phase ?? 0,
      side: (arrow.side ?? spec?.side) === -1 ? -1 : 1,
      taper: (arrow.taper ?? spec?.taper ?? 0) * factor,
      neck: (head === 'end' || head === 'both' ? neck : 0) * factor,
      lead: (head === 'start' || head === 'both' ? neck : 0) * factor,
      trim: spec?.trim ?? 0,
      curve
    });
    const kept = {
      ...arrow,
      curve,
      motif,
      wave: arrow.wave ?? spec?.wave ?? (motif === 'none' ? undefined : 0.7),
      amp: arrow.amp ?? spec?.amp ?? (motif === 'none' ? undefined : 0.2),
      length: path.length,
      pointAt: path.pointAt,
      line: path.line
    };
    if (hidden || !path.d || !asset) return kept;
    const width = round3((arrow.width ?? spec?.width ?? asNum(params?.width, 0.1)) * factor);
    const values: Record<string, string | undefined> = {
      width: String(width),
      head
    };
    const ink = arrow.ink ?? spec?.ink ?? (params?.ink !== undefined ? String(params.ink) : undefined);
    const dash = arrow.dash ?? spec?.dash ?? (params?.dash !== undefined ? String(params.dash) : undefined);
    if (ink) values.ink = ink;
    const painted = paintDash(dash, width, factor);
    if (painted) values.dash = painted;
    return { ...kept, head, svg: paintArrow(asset.markup, path.d, values), world: true, angle: 0, glyph: 1 };
  } catch (err) {
    if (!(err instanceof TrajectoryError)) throw err;
    return arrow;
  }
}

function paintOf(trip: Travel | null): Omit<ArrowMark, 'x1' | 'y1' | 'x2' | 'y2' | 'kind'> {
  return {
    arrow: trip?.arrow,
    via: trip?.via,
    wave: trip?.wave,
    amp: trip?.amp,
    phase: trip?.phase,
    side: trip?.side,
    taper: trip?.taper,
    neck: trip?.neck,
    width: trip?.width,
    dash: trip?.dash,
    ink: trip?.ink
  };
}

function arrowsFor(before: PlacedPlayer[], after: PlacedPlayer[], moves: MoveSpec[], phaseIndex: number): ArrowMark[] {
  const arrows: ArrowMark[] = [];
  moves.forEach((move, index) => {
    if (move.dribble || move.run) {
      const from = findPlayer(before, move.player);
      const to = from ? after.find(player => player.id === from.id) : undefined;
      const trip = travelOf(move.dribble) || travelOf(move.run);
      const key = move.dribble ? 'dribble' : 'run';
      if (from && to) arrows.push({
        x1: from.x, y1: from.y, x2: to.x, y2: to.y,
        kind: key,
        actor: from.id,
        start: 'player',
        ref: `phases/${phaseIndex}/moves/${index}/${key}`,
        ...paintOf(trip)
      });
    }
    if (move.pass !== undefined && move.from !== undefined) {
      const from = findPlayer(before, move.from);
      const trip = travelOf(move.pass);
      const target = trip ? [trip.x, trip.y] as [number, number] : null;
      const mate = typeof move.pass === 'number' || typeof move.pass === 'string'
        ? findPlayer(after, move.pass)
        : null;
      const ref = `phases/${phaseIndex}/moves/${index}/pass`;
      if (from && mate) arrows.push({ x1: from.x, y1: from.y, x2: mate.x, y2: mate.y, kind: 'pass', start: 'player', tip: false, ref, ...paintOf(trip) });
      else if (from && target) arrows.push({ x1: from.x, y1: from.y, x2: target[0], y2: target[1], kind: 'pass', start: 'player', ref, ...paintOf(trip) });
    }
  });
  return arrows;
}

function rideEnd(value: unknown, players: PlacedPlayer[], anchors: Map<string, Anchor>, box: Box): { x: number; y: number } | null {
  const bound = boundEnd(value);
  if (bound) {
    const player = players.find(item => item.id === bound.link) || findPlayer(players, bound.link);
    if (player) return { x: player.x, y: player.y };
    const hit = anchorOf(anchors, bound.link, bound.at);
    if (hit) return hit;
  }
  const raw = pointOf(value);
  if (!raw) return null;
  return { x: box[0] + raw[0], y: box[1] + raw[1] };
}

function linkedPlayer(value: unknown, players: PlacedPlayer[]): string | undefined {
  const bound = boundEnd(value);
  if (!bound) return undefined;
  return (players.find(item => item.id === bound.link) || findPlayer(players, bound.link))?.id;
}

/** Flèches d’action d’une phase, résolues sur les positions de début de phase. */
function phaseActions(
  items: ItemSpec[] | undefined,
  players: PlacedPlayer[],
  anchors: Map<string, Anchor>,
  library: Map<string, LibraryEntry>,
  box: Box,
  phaseIndex: number
): { mark: ArrowMark; receiver?: string }[] {
  const actions: { mark: ArrowMark; receiver?: string }[] = [];
  (items || []).forEach((item, index) => {
    const call = callOf(item);
    if (!call) return;
    const def = resolveElement(library, call.type);
    const actor = behaviorOf(def?.doc, library).actor;
    if (actor !== 'player_run' && actor !== 'player_move' && actor !== 'ball_move') return;
    const start = rideEnd(call.args.p, players, anchors, box);
    const end = rideEnd(call.args.to, players, anchors, box);
    if (!start || !end) return;
    const kind = actor === 'ball_move' ? 'pass' : actor === 'player_move' ? 'dribble' : 'run';
    const follower = actor === 'ball_move' ? undefined : linkedPlayer(call.args.p, players);
    const fromBound = boundEnd(call.args.p);
    const toBound = boundEnd(call.args.to);
    const via = (viaOf(call.args.via) || []).map(spot => ({ x: box[0] + spot.x, y: box[1] + spot.y }));
    actions.push({
      receiver: actor === 'ball_move' ? linkedPlayer(call.args.to, players) : undefined,
      mark: {
        x1: start.x,
        y1: start.y,
        x2: end.x,
        y2: end.y,
        kind,
        actor: follower,
        start: follower ? 'player' : 'free',
        tip: actor !== 'ball_move',
        ref: `phases/${phaseIndex}/items/${index}/${call.type}`,
        via: via.length ? via : undefined,
        fromLink: fromBound?.link,
        fromAt: fromBound?.at,
        toLink: toBound?.link,
        toAt: toBound?.at,
        arrow: typeof call.args.arrow === 'string' ? call.args.arrow : arrowLeaf(call.type).arrow,
        ...paintArgs(call.args)
      }
    });
  });
  return actions;
}

function settlePhase(players: PlacedPlayer[], holder: { id: string }, actions: { mark: ArrowMark; receiver?: string }[]) {
  for (const action of actions) {
    if (action.mark.actor) {
      const who = players.find(item => item.id === action.mark.actor);
      if (who) {
        who.x = action.mark.x2;
        who.y = action.mark.y2;
      }
    }
    if (action.receiver) holder.id = action.receiver;
  }
}

export function buildScene(
  doc: SchemaDoc,
  library: Map<string, LibraryEntry>,
  phaseIndex: number,
  progress: number,
  session: ParamSession = {}
): Scene {
  const frame = frameSize(doc, library);
  const bag = emptyBag(library, frame.length, session);
  bag.host = doc;
  const origin = pitchOrigin(doc, library);
  const field: Box = [-origin.x, -origin.y, frame.width, frame.length];
  bag.frame = field;
  bag.marks.push(...cornerMarks(field, frame.boundary, library));
  placeDocument(doc, field, IDENTITY, 'full', bag, 0, true);
  primeBall(bag);
  const { players, marks, zones } = bag;
  const ballHolder = bag.ballHolder;
  const span = Math.max(frame.width, frame.length);
  const phases = (doc.phases || []).map(phase => ({
    name: phase.name || 'Phase',
    duration: num(phase.duration, 4)
  }));
  const index = phases.length ? Math.max(0, Math.min(phaseIndex, phases.length - 1)) : -1;
  for (let i = 0; i < index; i += 1) {
    for (const move of doc.phases?.[i]?.moves || []) applyMove(players, move);
    settlePhase(players, ballHolder, phaseActions(doc.phases?.[i]?.items, players, bag.anchors, library, field, i));
  }
  const placed = bag.arrows.map(arrow => trackArrow(library, arrow, span, doc));
  let rides: ArrowMark[] = [];
  const t = Math.max(0, Math.min(progress, 1));
  if (index >= 0) {
    const moves = doc.phases?.[index]?.moves || [];
    const before = players.map(player => ({ ...player }));
    const after = players.map(player => ({ ...player }));
    for (const move of moves) applyMove(after, move);
    const actions = phaseActions(doc.phases?.[index]?.items, before, bag.anchors, library, field, index);
    for (const action of actions) {
      if (!action.mark.actor) continue;
      const who = after.find(item => item.id === action.mark.actor);
      if (who) {
        who.x = action.mark.x2;
        who.y = action.mark.y2;
      }
    }
    rides = [
      ...arrowsFor(before, after, moves, index).map(arrow => trackArrow(library, arrow, span, doc)),
      ...actions.map(action => trackArrow(library, action.mark, span, doc))
    ];
    for (const player of players) {
      const start = before.find(item => item.id === player.id);
      const end = after.find(item => item.id === player.id);
      if (!start || !end) continue;
      const ride = rides.find(arrow => arrow.actor === player.id && arrow.pointAt);
      if (ride?.pointAt) {
        const at = ride.pointAt(t);
        player.x = at.x;
        player.y = at.y;
      } else {
        player.x = start.x + (end.x - start.x) * t;
        player.y = start.y + (end.y - start.y) * t;
      }
    }
  }
  let ball: Scene['ball'] = null;
  if (ballHolder.id.startsWith('@')) {
    const [x, y] = ballHolder.id.slice(1).split(',').map(Number);
    ball = heldBall(ballHolder, x, y);
  } else if (ballHolder.id) {
    const carrier = findPlayer(players, ballHolder.id);
    if (carrier) ball = heldBall(ballHolder, carrier.x, carrier.y);
  }
  const lastPass = [...rides].reverse().find(arrow => arrow.kind === 'pass');
  if (lastPass) {
    const passer = players.reduce<{ d: number; player: PlacedPlayer } | null>((best, player) => {
      const d = Math.hypot(player.x - lastPass.x1, player.y - lastPass.y1);
      return !best || d < best.d ? { d, player } : best;
    }, null);
    const gap = shownRadius(passer?.player.radius ?? playerTokenRadius, passer?.player.real, passer?.player.min, span)
      + shownRadius(ballHolder.radius, ballHolder.real, ballHolder.min, span) * 0.4;
    const total = lastPass.length || Math.hypot(lastPass.x2 - lastPass.x1, lastPass.y2 - lastPass.y1) || 1;
    const along = lastPass.pointAt
      ? lastPass.pointAt((total <= gap * 2 ? total * 0.5 : gap + (total - gap * 2) * t) / total)
      : null;
    const start = ballBeside(lastPass.x1, lastPass.y1, lastPass.x2, lastPass.y2, gap);
    const end = ballBeside(lastPass.x2, lastPass.y2, lastPass.x1, lastPass.y1, gap);
    ball = heldBall(
      ballHolder,
      along?.x ?? start.x + (end.x - start.x) * t,
      along?.y ?? start.y + (end.y - start.y) * t
    );
  }
  return {
    width: frame.width,
    length: frame.length,
    margin: frame.margin,
    pitchX: origin.x,
    pitchY: origin.y,
    drawing: bag.drawings.join(''),
    layers: bag.layers,
    ink: bag.ink.join(''),
    inkBounds: bag.inkBounds,
    zones,
    players,
    marks,
    arrows: [...placed, ...rides],
    ball,
    phases
  };
}

function esc(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function escAttr(value: string): string {
  return esc(value).replace(/"/g, '&quot;');
}

function pickAttrs(node: { ref?: string; locked?: boolean; fit?: 'ratio' | 'free'; z?: number; guard?: boolean }, kind: 'player' | 'mark'): string {
  if (!node.ref) return '';
  const drag = node.locked === false
    ? ` data-ref="${escAttr(node.ref)}"${kind === 'mark' ? ' data-handle="1" data-ox="0" data-oy="0"' : ''}`
    : '';
  const fit = node.fit ? ` data-fit="${node.fit}"` : '';
  return ` data-pick="${escAttr(node.ref)}" data-kind="${kind}"${rankAttrs(node.z ?? 0, node.guard === true)}${fit}${drag}`;
}

/** Parts of `u` (one hundredth of the figure). Chosen so the handles stay the same size on every pitch and remain grabbable when the figure fits the preview. */
export const chrome = {
  pad: 0.5,
  handle: 2.4,
  knob: 2.4,
  knobHit: 3.4,
  knobGap: 0.7,
  knobStroke: 0.35,
  frame: 1.6,
  ring: 1.7,
  ringStroke: 0.8,
  ringPad: 0.35,
  ballRing: 1.6,
  ballPad: 0.3
};

function resizeHandles(x: number, y: number, w: number, h: number, size: number): string {
  const spot = (axis: string, cx: number, cy: number) =>
    `<rect class="fc-handle" data-resize="${axis}" x="${cx - size / 2}" y="${cy - size / 2}" width="${size}" height="${size}" rx="${(size * 0.2).toFixed(4)}" stroke-width="${(size * 0.2).toFixed(4)}" fill-opacity="0" stroke-opacity="0" pointer-events="none"/>`;
  return spot('x', x + w, y + h / 2) + spot('y', x + w / 2, y + h) + spot('xy', x + w, y + h);
}

function markFrame(mark: PlacedMark, u: number, glyph: number): string {
  if (!mark.ref) return '';
  const pad = chrome.pad * u;
  let x: number;
  let y: number;
  let w: number;
  let h: number;
  if (mark.box && mark.w && mark.h) {
    const frame = frameOfSize(mark.box, mark.w, mark.h);
    x = frame.x * glyph - pad;
    y = frame.y * glyph - pad;
    w = frame.w * glyph + pad * 2;
    h = frame.h * glyph + pad * 2;
  } else {
    const box = markExtent(mark.svg);
    const ux = (mark.ux ?? 1) * glyph;
    const uy = (mark.uy ?? 1) * glyph;
    const minX = (box ? box.minX : -0.6) * ux;
    const minY = (box ? box.minY : -0.6) * uy;
    const maxX = (box ? box.maxX : 0.6) * ux;
    const maxY = (box ? box.maxY : 0.6) * uy;
    x = minX - pad;
    y = -maxY - pad;
    w = maxX - minX + pad * 2;
    h = maxY - minY + pad * 2;
  }
  const handles = mark.box && mark.locked === false ? resizeHandles(x, y, w, h, chrome.handle * u) : '';
  return `<rect data-frame="1" data-pick="${escAttr(mark.ref)}" x="${x}" y="${y}" width="${w}" height="${h}" fill="transparent" stroke="transparent" stroke-width="${(chrome.frame * u).toFixed(4)}"/>${handles}`;
}

function ring(node: { ref?: string; locked?: boolean; x: number; y: number; ox?: number; oy?: number; sx?: number; sy?: number; relative?: boolean; z?: number; guard?: boolean }, kind: 'player' | 'mark', radius: number, u: number): string {
  if (!node.ref || kind !== 'player') return '';
  const handle = node.locked === false
    ? ` data-ref="${escAttr(node.ref)}" data-handle="1" data-ox="${node.ox ?? 0}" data-oy="${node.oy ?? 0}" data-sx="${node.sx ?? 0}" data-sy="${node.sy ?? 0}" data-rel="${node.relative ? 1 : 0}"`
    : '';
  return `<circle data-pick="${escAttr(node.ref)}" data-kind="${kind}"${rankAttrs(node.z ?? 0, node.guard === true)}${handle} cx="${node.x}" cy="${node.y}" r="${radius}" fill="transparent" stroke="transparent" stroke-width="${(chrome.ringStroke * u).toFixed(4)}"/>`;
}

function attrMap(source: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  for (const match of source.matchAll(/([\w:-]+)="([^"]*)"/g)) attrs[match[1]] = match[2];
  return attrs;
}

function markExtent(svg: string): { minX: number; minY: number; maxX: number; maxY: number } | null {
  const xs: number[] = [];
  const ys: number[] = [];
  const add = (x: number, y: number) => {
    if (Number.isFinite(x) && Number.isFinite(y)) {
      xs.push(x);
      ys.push(y);
    }
  };
  for (const match of svg.matchAll(/<rect\b([^>]*?)\/?>/gi)) {
    const attrs = attrMap(match[1]);
    const x = num(Number(attrs.x));
    const y = num(Number(attrs.y));
    add(x, y);
    add(x + num(Number(attrs.width)), y + num(Number(attrs.height)));
  }
  for (const match of svg.matchAll(/<(?:polygon|polyline)\b([^>]*?)\/?>/gi)) {
    const points = (attrMap(match[1]).points || '').trim().split(/[\s,]+/).map(Number);
    for (let i = 0; i + 1 < points.length; i += 2) add(points[i], points[i + 1]);
  }
  for (const match of svg.matchAll(/<circle\b([^>]*?)\/?>/gi)) {
    const attrs = attrMap(match[1]);
    const radius = num(Number(attrs.r));
    add(num(Number(attrs.cx)) - radius, num(Number(attrs.cy)) - radius);
    add(num(Number(attrs.cx)) + radius, num(Number(attrs.cy)) + radius);
  }
  for (const match of svg.matchAll(/<ellipse\b([^>]*?)\/?>/gi)) {
    const attrs = attrMap(match[1]);
    const rx = num(Number(attrs.rx));
    const ry = num(Number(attrs.ry));
    add(num(Number(attrs.cx)) - rx, num(Number(attrs.cy)) - ry);
    add(num(Number(attrs.cx)) + rx, num(Number(attrs.cy)) + ry);
  }
  for (const match of svg.matchAll(/<line\b([^>]*?)\/?>/gi)) {
    const attrs = attrMap(match[1]);
    add(num(Number(attrs.x1)), num(Number(attrs.y1)));
    add(num(Number(attrs.x2)), num(Number(attrs.y2)));
  }
  if (!xs.length) return null;
  let stroke = 0;
  for (const match of svg.matchAll(/stroke-width="([\d.]+)"/gi)) stroke = Math.max(stroke, num(Number(match[1])));
  const ink = stroke / 2;
  return { minX: Math.min(...xs) - ink, minY: Math.min(...ys) - ink, maxX: Math.max(...xs) + ink, maxY: Math.max(...ys) + ink };
}

function frameOf(scene: Scene): { left: number; right: number; top: number; bottom: number } {
  const room = scene.margin || 0;
  const gap = room > 0 ? room : 1;
  let left = room;
  let right = room;
  let top = room;
  let bottom = room;
  const cover = (x: number, y: number, pad = 0) => {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    left = Math.max(left, gap + pad - x);
    right = Math.max(right, x + pad - scene.width + gap);
    bottom = Math.max(bottom, gap + pad - y);
    top = Math.max(top, y + pad - scene.length + gap);
  };
  for (const mark of scene.marks) {
    const box = markExtent(mark.svg);
    if (!box) {
      cover(mark.x, mark.y);
      continue;
    }
    const angle = (mark.angle || 0) * Math.PI / 180;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    for (const [sx, sy] of [[box.minX, box.minY], [box.maxX, box.minY], [box.minX, box.maxY], [box.maxX, box.maxY]] as [number, number][]) {
      const px = sx;
      const py = -sy;
      cover(mark.x + px * cos - py * sin, mark.y + px * sin + py * cos);
    }
  }
  for (const player of scene.players) cover(player.x, player.y, player.radius || 0);
  for (const zone of scene.zones) {
    cover(zone.x, zone.y);
    cover(zone.x + zone.w, zone.y + zone.h);
  }
  for (const arrow of scene.arrows) {
    cover(arrow.x1, arrow.y1);
    cover(arrow.x2, arrow.y2);
    for (const spot of arrow.via || []) {
      if (typeof spot.x === 'number' && typeof spot.y === 'number') cover(spot.x, spot.y);
    }
  }
  if (scene.ball) cover(scene.ball.x, scene.ball.y, scene.ball.radius || 0);
  const pitchX = scene.pitchX || 0;
  const pitchY = scene.pitchY || 0;
  if (pitchX || pitchY) {
    cover(-pitchX, -pitchY);
    cover(-pitchX + scene.width, -pitchY + scene.length);
  }
  for (const box of scene.inkBounds) {
    cover(box.minX, box.minY);
    cover(box.maxX, box.maxY);
  }
  return { left, right, top, bottom };
}

/** Forme sans terrain : objets dans le repère du fichier, sans rectangle. */
function piecesScene(doc: SchemaDoc, library: Map<string, LibraryEntry>, session: ParamSession = {}): Scene {
  const sample = composePieces(doc, library, 1, session);
  const span = spanOf(sample);
  const reach = reachOf(sample);
  const side = span > 0.001 ? Math.max(1, reach * 3 / span) : Math.max(1, reach * 2);
  const bag = side === 1 ? sample : composePieces(doc, library, side, session);
  let ball: Scene['ball'] = null;
  if (bag.ballHolder.id.startsWith('@')) {
    const [x, y] = bag.ballHolder.id.slice(1).split(',').map(Number);
    ball = heldBall(bag.ballHolder, x, y);
  } else if (bag.ballHolder.id) {
    const carrier = findPlayer(bag.players, bag.ballHolder.id);
    if (carrier) ball = heldBall(bag.ballHolder, carrier.x, carrier.y);
  }
  return {
    width: side,
    length: side,
    margin: 0,
    drawing: bag.drawings.join(''),
    layers: bag.layers,
    ink: bag.ink.join(''),
    inkBounds: bag.inkBounds,
    zones: bag.zones,
    players: bag.players,
    marks: bag.marks,
    arrows: bag.arrows.map(arrow => trackArrow(library, arrow, Math.max(side, 1), doc)),
    ball,
    phases: []
  };
}

function composePieces(doc: SchemaDoc, library: Map<string, LibraryEntry>, side: number, session: ParamSession = {}): PlaceBag {
  const self = entryOf(library, doc);
  const bag = emptyBag(library, side, session);
  bag.host = doc;
  bag.docs.push(callDefaults(doc));
  const params = paramsOf(bag, self, leafOf(doc.id), {});
  placeLists(doc, [0, 0, side, side], inheritedUnit(doc), IDENTITY, bag, 0, '', undefined, params);
  bag.docs.pop();
  return bag;
}

function spanOf(bag: PlaceBag): number {
  const xs: number[] = [];
  const ys: number[] = [];
  for (const mark of bag.marks) { xs.push(mark.x); ys.push(mark.y); }
  for (const player of bag.players) { xs.push(player.x); ys.push(player.y); }
  for (const arrow of bag.arrows) {
    xs.push(arrow.x1, arrow.x2);
    ys.push(arrow.y1, arrow.y2);
    for (const spot of arrow.via || []) {
      if (typeof spot.x === 'number' && typeof spot.y === 'number') {
        xs.push(spot.x);
        ys.push(spot.y);
      }
    }
  }
  for (const box of bag.inkBounds) {
    xs.push(box.minX, box.maxX);
    ys.push(box.minY, box.maxY);
  }
  if (xs.length < 2) return 0;
  return Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
}

function reachOf(bag: PlaceBag): number {
  let reach = 0;
  for (const mark of bag.marks) {
    const box = markExtent(mark.svg);
    if (!box) continue;
    reach = Math.max(reach, box.maxX - box.minX, box.maxY - box.minY);
  }
  if (bag.players.length) reach = Math.max(reach, playerTokenRadius * 2);
  for (const box of bag.inkBounds) reach = Math.max(reach, box.maxX - box.minX, box.maxY - box.minY);
  return reach;
}

function stripXml(svg: string): string {
  return svg.replace(/<\?xml[\s\S]*?\?>\s*/, '');
}

/** Flèche de démonstration, environ 12 m, avec la géométrie du préréglage. */
function arrowDemo(doc: SchemaDoc, library: Map<string, LibraryEntry>): Scene {
  const host: SchemaDoc = { ...doc, sizes: doc.sizes ?? { scale: 0 } };
  const spec = doc.trace ?? doc.trajectory;
  return {
    width: 16,
    length: 6,
    margin: 1,
    drawing: '',
    ink: '',
    inkBounds: [],
    zones: [],
    players: [],
    marks: [],
    arrows: [trackArrow(library, {
      x1: 2, y1: 3, x2: 14, y2: 3,
      kind: 'pass',
      ref: 'trajectory',
      start: 'player',
      tip: false,
      via: viaOf(spec?.via),
      wave: spec?.wave,
      amp: spec?.amp,
      phase: spec?.phase,
      side: spec?.side,
      taper: spec?.taper,
      neck: spec?.neck,
      head: spec?.head,
      curve: spec?.curve
    }, 16, host, doc)],
    ball: null,
    phases: []
  };
}

/** Aperçu d’un élément, selon son identifiant. Le fichier reste la seule copie sur disque. */
export function elementScene(doc: SchemaDoc, library: Map<string, LibraryEntry>, phase = 0, progress = 0, picks = false, session: ParamSession = {}): string {
  const behavior = behaviorOf(doc, library);
  const field = frameCall(doc, library);
  if (behavior.trace) return stripXml(renderSvg(arrowDemo(doc, library), picks));
  if (behavior.frame || behavior.wash || behavior.inheritOrigin || field) {
    return stripXml(renderSvg(buildScene(doc, library, phase, progress, session), picks));
  }
  if (behavior.insert === 'group' || behavior.fill || hasPlaceable(doc)) {
    const scene = field ? buildScene(doc, library, phase, progress, session) : piecesScene(doc, library, session);
    return stripXml(renderSvg(scene, picks, Boolean(field)));
  }
  if (doc.type === 'sample') {
    return stripXml(renderSvg({
      width: 1,
      length: 1,
      margin: 0,
      drawing: '',
      ink: '',
      inkBounds: [],
      zones: [],
      players: [],
      marks: [],
      arrows: [],
      ball: null,
      phases: []
    }, picks, false));
  }
  const self = entryOf(library, doc);
  const params = resolveParams({
    entry: self,
    library,
    callType: leafOf(doc.id),
    docs: [callDefaults(doc)],
    session
  });
  const asset = faceOf(self, params);
  const box = asset ? parsedBox(asset.viewBox) : null;
  const extent = realExtent(asset?.size, box);
  const presetW = num(doc.width, 0);
  const presetH = num(doc.length, 0);
  const drawn = asset && box && (hasStretch(asset.stretch) || presetW > 0 || presetH > 0)
    ? stretchSvg(asset, (presetW > 0 ? presetW : extent.w) / extent.ux, (presetH > 0 ? presetH : extent.h) / extent.uy)
    : null;
  const viewBox = drawn?.viewBox || asset?.viewBox || '-1 -1 2 2';
  const [x, y, w, h] = viewBox.trim().split(/[\s,]+/).map(Number);
  const bg = [x, y, w, h].every(Number.isFinite)
    ? `<rect class="fc-ground" x="${x}" y="${y}" width="${w}" height="${h}"/>`
    : '';
  const values = paintFor(self, asset, {}, params, library);
  for (const [key, value] of Object.entries(doc.params || {})) {
    if (value !== undefined) values[key] = String(value);
  }
  const markup = applyParams(drawn?.markup || asset?.markup || '', values);
  return `<svg viewBox="${viewBox}" xmlns="http://www.w3.org/2000/svg">${bg}${markup}</svg>`;
}

/** Cadre collé au dessin, trait compris, sans marge. */
function framePreview(svg: string): string {
  if (typeof document === 'undefined' || typeof DOMParser === 'undefined') return svg;
  const parsed = new DOMParser().parseFromString(svg, 'image/svg+xml');
  const root = parsed.documentElement;
  if (!(root instanceof SVGSVGElement) || parsed.querySelector('parsererror')) return svg;
  root.style.cssText = 'position:fixed;left:0;top:0;width:512px;height:512px;visibility:hidden;pointer-events:none';
  document.body.appendChild(root);
  try {
    const toUser = root.getScreenCTM()?.inverse();
    if (!toUser) return svg;
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const node of root.querySelectorAll('path, circle, ellipse, rect, line, polygon, polyline, text')) {
      if (!(node instanceof SVGGraphicsElement)) continue;
      const rect = node.getBoundingClientRect();
      if (!(rect.width > 0) || !(rect.height > 0)) continue;
      const style = getComputedStyle(node);
      const stroke = style.stroke && style.stroke !== 'none' ? parseFloat(style.strokeWidth) || 0 : 0;
      const ctm = node.getScreenCTM();
      const half = ctm ? (stroke * Math.hypot(ctm.a, ctm.b)) / 2 : 0;
      const left = rect.left - half;
      const right = rect.right + half;
      const top = rect.top - half;
      const bottom = rect.bottom + half;
      for (const [px, py] of [[left, top], [right, top], [left, bottom], [right, bottom]]) {
        const point = new DOMPoint(px, py).matrixTransform(toUser);
        minX = Math.min(minX, point.x);
        minY = Math.min(minY, point.y);
        maxX = Math.max(maxX, point.x);
        maxY = Math.max(maxY, point.y);
      }
    }
    const width = maxX - minX;
    const height = maxY - minY;
    if (!(width > 0) || !(height > 0)) return svg;
    return svg.replace(/viewBox="[^"]+"/, `viewBox="${minX} ${minY} ${width} ${height}"`);
  } finally {
    root.remove();
  }
}

/** Vignette d’un appel, cadrée sur le dessin. */
export function callPreview(callType: string, args: Record<string, unknown>, library: Map<string, LibraryEntry>): string {
  try {
    const drawn = elementScene({ version: SCHEMA_VERSION, items: [{ [callType]: args } as ItemSpec] }, library);
    return drawn.includes('<svg') ? framePreview(drawn) : '';
  } catch {
    return '';
  }
}

/** Vignette d’un objet posé, avec une seule valeur de paramètre changée. */
export function paramChoicePreview(source: string, library: Map<string, LibraryEntry>, ref: string, key: string, value: string): string {
  let doc: SchemaDoc;
  try { doc = readSchema(source); } catch { return ''; }
  const hit = genreHits(doc).find(item => item.ref === ref);
  const call = callOf(hit?.item);
  if (!call) return '';
  const args: Record<string, unknown> = { ...call.args };
  if (value) args[key] = value;
  else delete args[key];
  if (key === 'curve' && typeof args.d === 'string' && (value === 'line' || value === 'smooth' || value === 'free')) {
    args.d = setPathKind(args.d, value);
  }
  return callPreview(call.type, args, library);
}

function knotSpot(role: string, index: number, x: number, y: number, radius: number, stroke: number, fixed: boolean): string {
  if (fixed) {
    return `<circle data-role="${role}" data-index="${index}" cx="${x}" cy="${y}" r="0" visibility="hidden" pointer-events="none"/>`;
  }
  return `<circle class="fc-handle" data-knot="1" data-role="${role}" data-index="${index}" cx="${x}" cy="${y}" r="${radius}" stroke-width="${stroke}"/>`;
}

function arrowKnots(arrow: ArrowMark, u: number): string {
  if (!arrow.ref || arrow.locked || !arrow.line) return '';
  const radius = (chrome.handle * u * 0.46).toFixed(4);
  const stroke = (chrome.handle * u * 0.12).toFixed(4);
  const parts = [
    knotSpot('start', 0, arrow.x1, arrow.y1, Number(radius), Number(stroke), arrow.start !== 'free')
  ];
  (arrow.via || []).forEach((spot, index) => {
    if (typeof spot.x === 'number' && typeof spot.y === 'number') {
      parts.push(knotSpot('via', index, spot.x, spot.y, Number(radius), Number(stroke), false));
    }
  });
  parts.push(knotSpot('end', 0, arrow.x2, arrow.y2, Number(radius), Number(stroke), arrow.tip === false));
  const rel = arrow.relative ? ' data-rel="1"' : '';
  return `<g data-knots="${escAttr(arrow.ref)}" data-ox="${arrow.ox ?? 0}" data-oy="${arrow.oy ?? 0}" data-sx="${arrow.sx ?? 0}" data-sy="${arrow.sy ?? 0}"${rel} display="none">${parts.join('')}</g>`;
}

function arrowBody(arrow: ArrowMark, picks: boolean, u: number): string {
  const drawn = arrow.svg ? `<g>${arrow.svg}</g>` : '';
  if (!picks || !arrow.ref || arrow.locked) return drawn;
  const width = Math.max(chrome.handle * u * 2.4, 0.5).toFixed(4);
  const hit = arrow.line
    ? `<path data-line="1" d="${escAttr(arrow.line)}" fill="none" stroke="transparent" stroke-width="${width}" stroke-linecap="round" pointer-events="stroke"/>`
    : '';
  const wave = typeof arrow.wave === 'number' ? ` data-wave="${arrow.wave}"` : '';
  const amp = typeof arrow.amp === 'number' ? ` data-amp="${arrow.amp}"` : '';
  const from = arrow.fromLink ? ` data-from="${escAttr(arrow.fromLink)}" data-from-at="${escAttr(arrow.fromAt || 'c')}"` : '';
  const to = arrow.toLink ? ` data-to="${escAttr(arrow.toLink)}" data-to-at="${escAttr(arrow.toAt || 'c')}"` : '';
  const ends = ` data-x1="${arrow.x1}" data-y1="${arrow.y1}" data-x2="${arrow.x2}" data-y2="${arrow.y2}"`;
  const curve = arrow.curve ? ` data-curve="${arrow.curve}"` : '';
  return `<g data-pick="${escAttr(arrow.ref)}" data-kind="arrow" data-ref="${escAttr(arrow.ref)}" data-motif="${arrow.motif || 'none'}"${rankAttrs(arrow.z ?? 0, arrow.guard === true)}${wave}${amp}${curve}${from}${to}${ends}>${drawn}${hit}</g>`;
}

function zoneMarkup(zone: PlacedZone, picks: boolean): string {
  const editable = picks && zone.ref && !zone.guard;
  const pick = picks && zone.ref
      ? ` data-zone="${escAttr(zone.ref)}" data-pick="${escAttr(zone.ref)}" data-kind="zone" data-fit="free"${rankAttrs(zone.z ?? 0, zone.guard === true)}${zone.link ? ` data-link="${escAttr(zone.link)}"` : ''}${editable ? ` data-handle="1" data-ref="${escAttr(zone.ref)}" data-ox="${zone.ox ?? 0}" data-oy="${zone.oy ?? 0}" data-sx="${zone.sx ?? 0}" data-sy="${zone.sy ?? 0}" data-rel="${zone.relative ? 1 : 0}"` : ''}`
    : '';
  const hit = zone.ref ? ' pointer-events="all"' : ' pointer-events="none"';
  return `<rect${pick}${hit} fill="none" x="${zone.x}" y="${zone.y}" width="${zone.w}" height="${zone.h}"/>`;
}

function pitchScreen(layer: PaintLayer): boolean {
  return layer.space === 'screen' && /(?:^|\/)pitch(?:\/|\.|$)/.test(layer.ref);
}

function byLayer(a: PaintLayer, b: PaintLayer): number {
  if (a.z !== b.z) return a.z - b.z;
  const ap = pitchScreen(a);
  const bp = pitchScreen(b);
  if (ap !== bp) return ap ? -1 : 1;
  const ref = compareRef(a.ref, b.ref);
  if (ref) return ref;
  if (a.space !== b.space) return a.space === 'screen' ? -1 : 1;
  return a.seq - b.seq;
}

function paramAttrs(node: { element?: string; params?: Record<string, string> }): string {
  if (!node.element && !node.params) return '';
  const element = node.element ? ` data-element="${escAttr(node.element)}"` : '';
  const params = node.params ? ` data-params="${escAttr(JSON.stringify(node.params))}"` : '';
  return `${element}${params}`;
}

interface BorderLine {
  start: number;
  end: number;
  raw: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  vertical: boolean;
  offset: number;
  period: number;
  dash: string;
}

/** Deux bords posés à quelques centimètres l’un de l’autre sont le même trait. L’arrondi du YAML les écarte. */
const BORDER_GAP = 0.05;

function borderLine(match: RegExpMatchArray): BorderLine | null {
  const raw = match[1] ?? '';
  const num = (name: string) => {
    const value = Number(raw.match(new RegExp(`\\b${name}="([^"]*)"`))?.[1]);
    return Number.isFinite(value) ? value : 0;
  };
  const x1 = num('x1');
  const y1 = num('y1');
  const x2 = num('x2');
  const y2 = num('y2');
  const vertical = Math.abs(x1 - x2) <= Math.abs(y1 - y2);
  const dash = raw.match(/\bstroke-dasharray="([^"]*)"/)?.[1] ?? '';
  return {
    start: match.index ?? 0,
    end: (match.index ?? 0) + match[0].length,
    raw,
    x1, y1, x2, y2,
    vertical,
    offset: num('stroke-dashoffset'),
    period: dashPeriod(dash),
    dash
  };
}

function dashKey(dash: string): string {
  return dash.trim().split(/[\s,]+/).filter(Boolean).join(' ');
}

function lineAttr(raw: string, name: string): string {
  return raw.match(new RegExp(`\\b${name}="([^"]*)"`))?.[1] ?? '';
}

function setLineAttr(raw: string, name: string, value: string): string {
  const re = new RegExp(`\\b${name}="[^"]*"`);
  const token = `${name}="${escAttr(value)}"`;
  return re.test(raw) ? raw.replace(re, token) : `${raw} ${token}`;
}

/** Le haut et le bas d’une mosaïque prolongent le contour qui les encadre. Les séparations verticales gardent leur motif. */
function harmonizeContour(lines: BorderLine[]) {
  const horizontal = lines.filter(line => !line.vertical && line.x2 >= line.x1);
  const pending = new Set(horizontal);
  const tune = (chain: BorderLine[]) => {
    if (chain.length < 2) return;
    const left = chain[0];
    const right = chain[chain.length - 1];
    if (dashKey(left.dash) !== dashKey(right.dash)) return;
    if (lineAttr(left.raw, 'stroke') !== lineAttr(right.raw, 'stroke')) return;
    if (lineAttr(left.raw, 'stroke-width') !== lineAttr(right.raw, 'stroke-width')) return;
    for (const line of chain) followContour(line, left);
  };
  for (const seed of horizontal) {
    if (!pending.has(seed)) continue;
    const row = horizontal
      .filter(line => pending.has(line) && Math.abs(line.y1 - seed.y1) <= BORDER_GAP)
      .sort((a, b) => a.x1 - b.x1 || a.x2 - b.x2);
    let chain: BorderLine[] = [];
    const flush = () => {
      tune(chain);
      for (const line of chain) pending.delete(line);
      chain = [];
    };
    for (const line of row) {
      const prev = chain.at(-1);
      if (!prev) {
        chain.push(line);
        continue;
      }
      const gap = line.x1 - prev.x2;
      if (gap > BORDER_GAP) flush();
      if (prev.x2 - line.x1 > BORDER_GAP) {
        flush();
        pending.delete(line);
        continue;
      }
      chain.push(line);
    }
    flush();
  }
}

function followContour(line: BorderLine, model: BorderLine) {
  const stroke = lineAttr(model.raw, 'stroke');
  const width = lineAttr(model.raw, 'stroke-width');
  if (dashKey(line.dash) === dashKey(model.dash) && lineAttr(line.raw, 'stroke') === stroke && lineAttr(line.raw, 'stroke-width') === width) return;
  line.dash = model.dash;
  line.period = dashPeriod(model.dash);
  line.offset = line.period > 0 ? wrapPeriod(line.x1, line.period) : 0;
  let raw = line.raw;
  if (model.dash) raw = setLineAttr(raw, 'stroke-dasharray', model.dash);
  else raw = raw.replace(/\s*\bstroke-dasharray="[^"]*"/, '').replace(/\s*\bstroke-dashoffset="[^"]*"/, '');
  if (stroke) raw = setLineAttr(raw, 'stroke', stroke);
  if (width) raw = setLineAttr(raw, 'stroke-width', width);
  line.raw = raw;
}

/** Motif du contour englobant : les extrémités horizontales portent le même trait. */
function contourKey(lines: BorderLine[]): string | null {
  const horizontal = lines.filter(line => !line.vertical && line.x2 >= line.x1);
  if (horizontal.length < 2) return null;
  const left = horizontal.reduce((best, line) => line.x1 < best.x1 ? line : best);
  const right = horizontal.reduce((best, line) => line.x2 > best.x2 ? line : best);
  if (left === right) return null;
  const key = dashKey(left.dash);
  return key && key === dashKey(right.dash) ? key : null;
}

/**
 * À motif égal, le trait peint ensuite reste. Un motif choisi l’emporte sur le pointillé d’origine.
 * Sur un bord vertical, le motif qui diffère du contour englobant reste.
 */
function covers(cover: BorderLine, target: BorderLine, coverLater: boolean, contour: string | null): boolean {
  const chosen = dashKey(cover.dash);
  const underneath = dashKey(target.dash);
  const usual = '0.8 0.5';
  if (cover.vertical && target.vertical && contour && chosen !== underneath && chosen !== usual && underneath !== usual) {
    if (chosen === contour && underneath !== contour) return false;
    if (chosen !== contour && underneath === contour) return true;
  }
  if (chosen === underneath) return coverLater;
  if (underneath === usual && chosen !== usual) return true;
  if (chosen === usual && underneath !== usual) return false;
  return coverLater;
}

function cutBorder(line: BorderLine, from: number, to: number): BorderLine {
  const start = line.vertical ? line.y1 : line.x1;
  const next = { ...line };
  const delta = from - start;
  if (line.vertical) {
    next.y1 = from;
    next.y2 = to;
  } else {
    next.x1 = from;
    next.x2 = to;
  }
  if (line.period > 0) next.offset = wrapPeriod(line.offset + delta, line.period);
  return next;
}

/** Retire d’un trait la partie déjà couverte par un trait peint ensuite. */
function trimBorder(line: BorderLine, cover: BorderLine): BorderLine[] {
  if (line.vertical !== cover.vertical) return [line];
  const same = line.vertical ? Math.abs(line.x1 - cover.x1) : Math.abs(line.y1 - cover.y1);
  if (same > BORDER_GAP) return [line];
  const a0 = line.vertical ? line.y1 : line.x1;
  const a1 = line.vertical ? line.y2 : line.x2;
  const b0 = cover.vertical ? Math.min(cover.y1, cover.y2) : Math.min(cover.x1, cover.x2);
  const b1 = cover.vertical ? Math.max(cover.y1, cover.y2) : Math.max(cover.x1, cover.x2);
  const lo = Math.max(a0, b0);
  const hi = Math.min(a1, b1);
  if (hi - lo <= 0.001) return [line];
  const parts: BorderLine[] = [];
  if (lo - a0 > 0.001) parts.push(cutBorder(line, a0, lo));
  if (a1 - hi > 0.001) parts.push(cutBorder(line, hi, a1));
  return parts;
}

function paintBorder(line: BorderLine): string {
  let raw = line.raw
    .replace(/\bx1="[^"]*"/, `x1="${fine(line.x1)}"`)
    .replace(/\by1="[^"]*"/, `y1="${fine(line.y1)}"`)
    .replace(/\bx2="[^"]*"/, `x2="${fine(line.x2)}"`)
    .replace(/\by2="[^"]*"/, `y2="${fine(line.y2)}"`);
  if (line.period > 0) {
    const offset = `stroke-dashoffset="${fine(line.offset)}"`;
    raw = /\bstroke-dashoffset=/.test(raw) ? raw.replace(/\bstroke-dashoffset="[^"]*"/, offset) : `${raw} ${offset}`;
  }
  return `<line${raw}/>`;
}

/**
 * Sur un segment commun, un seul pointillé reste : celui de la zone peinte ensuite.
 * Le trait du dessous ne bouche plus les trous de celui du dessus.
 */
export function unifyBorders(svg: string): string {
  const found = [...svg.matchAll(/<line\b([^>]*\bdata-border="1"[^>]*)\/>/g)]
    .map(borderLine)
    .filter((line): line is BorderLine => line != null);
  if (found.length < 2) return svg;
  const born = found.map(line => ({ dash: line.dash, offset: line.offset }));
  harmonizeContour(found);
  const contour = contourKey(found);
  const edits: { start: number; end: number; text: string }[] = [];
  found.forEach((line, index) => {
    let pieces = [line];
    found.forEach((other, otherIndex) => {
      if (otherIndex === index || !covers(other, line, otherIndex > index, contour)) return;
      pieces = pieces.flatMap(piece => trimBorder(piece, other));
    });
    const piece = pieces[0];
    const same = pieces.length === 1
      && piece.x1 === line.x1 && piece.y1 === line.y1
      && piece.x2 === line.x2 && piece.y2 === line.y2
      && dashKey(piece.dash) === dashKey(born[index].dash)
      && Math.abs(piece.offset - born[index].offset) < 0.00005;
    if (same) return;
    edits.push({ start: line.start, end: line.end, text: pieces.map(paintBorder).join('') });
  });
  let next = svg;
  for (const edit of edits.sort((a, b) => b.start - a.start)) {
    next = next.slice(0, edit.start) + edit.text + next.slice(edit.end);
  }
  return next;
}

export function renderSvg(scene: Scene, picks = false, ground = true): string {
  const frame = frameOf(scene);
  const width = scene.width + frame.left + frame.right;
  const height = scene.length + frame.top + frame.bottom;
  const span = Math.max(scene.width, scene.length);
  const u = Math.max(span, 1) / 100;
  const playerNodes = scene.players.map(player => {
    const factor = glyphFactor(player.real ?? 0, player.min, span);
    const ux = (player.ux ?? 1) * factor;
    const uy = (player.uy ?? 1) * factor;
    const shown = (player.radius ?? playerTokenRadius) * factor;
    const angle = player.angle || 0;
    const face = picks ? paramAttrs(player) : '';
    const held = player.fixed ? ' data-fixed="1"' : '';
    const drawn = wrapUpright(player.svg, player.upright, angle, ux, -uy);
    const ringShown = picks && !player.fixed
      ? ring(player, 'player', Math.max(chrome.ring * u, shown + chrome.ringPad * u), u)
      : '';
    return {
      z: player.z ?? 0,
      ref: player.ref || '',
      markup: `<g transform="translate(${player.x} ${player.y}) rotate(${angle})" data-x="${player.x}" data-y="${player.y}" data-link="${escAttr(player.id)}" data-angle="${angle}" data-radius="${shown}"${face}${held}${picks && !player.fixed ? pickAttrs(player, 'player') : ''}>
      <g transform="scale(${ux} ${-uy})">${drawn}</g>
    </g>${ringShown}`
    };
  });
  const zoneNodes = scene.zones.map(zone => ({
    z: zone.z ?? 0,
    ref: zone.ref || '',
    markup: zoneMarkup(zone, picks)
  }));
  const markNodes = scene.marks.map(mark => {
    const angle = mark.angle || 0;
    const factor = glyphFactor(mark.real ?? 0, mark.min, span);
    const frame = picks && mark.ref ? markFrame(mark, u, factor) : '';
    const rules = mark.box
      ? ` data-vx="${mark.box.x}" data-vy="${mark.box.y}" data-vw="${mark.box.w}" data-vh="${mark.box.h}" data-stretch-x="${escAttr(mark.stretch?.x || '')}" data-stretch-y="${escAttr(mark.stretch?.y || '')}" data-mw="${mark.w ?? ''}" data-mh="${mark.h ?? ''}"${mark.relative ? ` data-rel="1" data-sx="${mark.sx ?? 0}" data-sy="${mark.sy ?? 0}"` : ''}`
      : '';
    const ux = (mark.ux ?? 1) * factor;
    const uy = (mark.uy ?? 1) * factor;
    const drawn = wrapUpright(mark.svg, mark.upright, angle, ux, -uy);
    const held = mark.fixed ? ' data-fixed="1"' : '';
    return {
      z: mark.z ?? 0,
      ref: mark.ref || '',
      markup: `<g transform="translate(${mark.x} ${mark.y}) rotate(${angle})" data-x="${mark.x}" data-y="${mark.y}" data-angle="${angle}"${mark.link ? ` data-link="${escAttr(mark.link)}"` : ''} data-glyph="${factor}" data-ux="${mark.ux ?? 1}" data-uy="${mark.uy ?? 1}" data-min="${mark.min ?? 0}" data-span="${span}" data-u="${u}"${rules}${held}${picks && !mark.fixed ? paramAttrs(mark) + pickAttrs(mark, 'mark') : ''}>
      <g data-draw="1" transform="scale(${ux} ${-uy})">${drawn}</g>${frame}
    </g>`
    };
  });
  const arrowNodes = scene.arrows.map(arrow => ({
    z: arrow.z ?? 0,
    ref: arrow.ref || '',
    markup: `${arrowBody(arrow, picks, u)}${picks ? arrowKnots(arrow, u) : ''}`
  }));
  const ballFactor = scene.ball ? glyphFactor(scene.ball.real ?? 0, scene.ball.min, span) : 1;
  const ballRadiusShown = scene.ball ? (scene.ball.radius ?? ballRadius) * ballFactor : ballRadius;
  const ballRadiusYShown = scene.ball ? (scene.ball.radiusY ?? scene.ball.radius ?? ballRadius) * ballFactor : ballRadiusShown;
  const ballBody = scene.ball
    ? ballMarkup(scene.ball.x, scene.ball.y, picks && !scene.ball.fixed, scene.ball.svg, ballRadiusShown, ballRadiusYShown, scene.ball.fit)
      .replace('<g', `<g${rankAttrs(scene.ball.z ?? 0, scene.ball.guard === true)}${scene.ball.fixed ? ' data-fixed="1"' : ''}`)
    : '';
  const ballRing = picks && scene.ball?.ref && !scene.ball.fixed
    ? ring(scene.ball, 'player', Math.max(chrome.ballRing * u, Math.max(ballRadiusShown, ballRadiusYShown) + chrome.ballPad * u), u)
    : '';
  const meta = ` data-left="${frame.left}" data-top="${frame.top}" data-length="${scene.length}"`;
  const bare = ground ? '' : ' class="fc-bare"';
  const spread = Math.max(width, height, 1) * 40;
  const groundRect = ground
    ? `<rect class="fc-ground" x="${-spread}" y="${-spread}" width="${width + spread * 2}" height="${height + spread * 2}"/>`
    : '';
  let body: string;
  if (scene.layers) {
    const frags: PaintLayer[] = [...scene.layers];
    const add = (z: number, ref: string, markup: string) => {
      if (markup) frags.push({ z, ref, space: 'world', markup, seq: frags.length });
    };
    for (const node of zoneNodes) add(node.z, node.ref, node.markup);
    for (const node of markNodes) add(node.z, node.ref, node.markup);
    for (const node of arrowNodes) add(node.z, node.ref, node.markup);
    for (const node of playerNodes) add(node.z, node.ref, node.markup);
    if (scene.ball) add(scene.ball.z ?? 0, scene.ball.ref || '', `${ballBody}${ballRing}`);
    body = frags.sort(byLayer).map(layer => {
      const shift = layer.space === 'screen'
        ? `translate(${frame.left} ${frame.top})`
        : `translate(${frame.left} ${frame.top + scene.length}) scale(1 -1)`;
      return `<g transform="${shift}">${layer.markup}</g>`;
    }).join('');
  } else {
    body = `<g transform="translate(${frame.left} ${frame.top})">${scene.drawing}</g>
  <g transform="translate(${frame.left} ${frame.top + scene.length}) scale(1 -1)">
    ${zoneNodes.map(node => node.markup).join('')}
    ${scene.ink}
    ${markNodes.map(node => node.markup).join('')}
    ${arrowNodes.map(node => node.markup).join('')}
    ${playerNodes.map(node => node.markup).join('')}
    ${ballBody}
    ${ballRing}
  </g>`;
  }
  return unifyBorders(`<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="100%" height="100%"${bare}${meta}>
  ${groundRect}
  ${body}
</svg>`);
}
