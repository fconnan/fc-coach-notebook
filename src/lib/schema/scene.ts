import { anchorOf, type Anchor } from './anchor';
import { callAt } from './blocks';
import { paintArrow } from './arrowPaint';
import { fitMode } from './fit';
import { behaviorOf, frameCall, frameCalls, frameSeat, guideCall, layoutFrame, resolveCall } from './behavior';
import { bandOf, baseChain, baseId, inheritedValue, namedEntry } from './family';
import { callOf, genreHits, genreOf, hitsByGenre, plainItems, GENRES, type Genre } from './items';
import { instanceSetting, normalizeSchema, readSchema, SchemaLayoutError } from './layout';
import { ballBeside, ballMarkup, ballOnPlayer, ballRadius, playerTokenRadius } from './ball';
import { applyParams, isColorValue } from './params';
import { applyStyle, partValues, type PaintMode } from './partStyle';

export type { PaintMode };
import { dashArray, type LineDash } from './shapeStyle';
import { displayScale, hasDeclaredSize, realExtent, resolveDisplay, type DisplaySize, type SceneDisplay } from './size';
import { callDefaults, declaredParams, displayFactor, heldParams, instanceDisplayCategory, leafOf, paramText, paramValues, pickAsset, resolveParams, schemaFactor, snapAngle, testOf, type ParamSession } from './parameters';
import { expandRepeats, hasRepeat } from './repeat';
import { pathAnchors, setPathKind } from '$lib/editor/pathEdit';
import { drawSvg, isSvgTag, type InkBox } from './svgShape';
import { generateTrajectory, TrajectoryError, type MotifKind } from '$lib/trajectory';
import { compareRef } from './order';
import { ACTION_SPEED, isPlayerTarget, paceOf, resolvePlay, type ActionSpeed, type PlayAction, type ResolvedAction, type SampleBall } from './play';
import { readTitle, titleSeat, type PlacedTitle, type TitleSeat } from './title';
import { moveShapeKnot, shapeKnots } from '$lib/editor/shapeModel';
import type {
  ArrowMark,
  BoxInset,
  CallArgs,
  ItemSpec,
  LibraryEntry,
  PaintLayer,
  PlacedBall,
  PlacedMark,
  PlacedPlayer,
  PlacedZone,
  Scene,
  SchemaDoc,
  SchemaUnit,
  SvgAsset,
  TrajectorySpec
} from './types';
import { SCHEMA_VERSION } from './types';
import { frameOfSize, hasStretch, stretchSvg, viewBoxOf as parsedBox } from './stretch';
import { wrapUpright } from './upright';

/** `equipement.ball.svg` ou `pitch.half-attack.yaml` donne `equipement.ball`. Un fichier sans point, comme `player.svg` ou `arrow.svg`, est la base d’une famille. Un troisième point reste une variante, pas un élément. */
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
  return id === 'equipement.ball' || id === 'ball';
}

export function isArrowId(id: string): boolean {
  return id === 'arrow' || id.startsWith('arrow.');
}

export { callOf };

/** Élément dont l’identifiant pointé est celui de l’appel. */
export function resolveElement(library: Map<string, LibraryEntry>, id: string): LibraryEntry | undefined {
  return id ? namedEntry(library, elementKey(id)) : undefined;
}

function parts(value: string): string[] {
  return value.split('/').filter(Boolean);
}

function score(exerciseDir: string, schemaDir: string): [number, number] | null {
  const ex = parts(exerciseDir);
  const sc = parts(schemaDir);
  const global = sc[0] === 'components' || sc[0] === 'elements';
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
  /** Apparence commune des ballons portés, lue sur equipement.ball. */
  ballFace: BallFace;
  /** Ballons posés à une position, donc libres au départ. */
  freeBalls: PlacedBall[];
  /** Actions d'un joueur, déjà en mètres du monde. */
  scripts: Map<string, PlayAction[]>;
  /** Tracé d'une action, par sa référence. */
  paints: Map<string, ActionPaint>;
  /** Un terrain englobant a déjà décidé des bandes. */
  fieldOwner?: boolean;
  /** z du terrain qui a pris les bandes. Les tracés imbriqués sans z propre le suivent. */
  fieldZ?: number;
  /** Identifiant du terrain sélectionnable. Les moitiés imbriquées le reprennent. */
  fieldElement?: string;
  /** Paramètres du terrain sélectionnable, y compris le tracé U11. */
  fieldParams?: Record<string, string>;
  /** Fond des objets en cours : le terrain, sinon le schéma, sinon l’interface. */
  mode: PaintMode;
  /** Le mode demandé pour la scène. Un terrain ne le remplace pas. */
  holdMode?: boolean;
  /** Vignette : un objet extensible reste court. */
  thumb?: boolean;
  /** Les aplats d’herbe laissent voir les bandes. */
  striped?: boolean;
  /** Couleur de fond décidée par le terrain. */
  ground?: string;
  /** Pixels par mètre du display résolu. Les tailles en pixels s'y convertissent. */
  ppm: number;
  /** Édition : les objets masqués restent dessinés, en transparence. */
  picks?: boolean;
  /** L’objet en cours est masqué : ses parties le restent. */
  ghost?: boolean;
  /** Références masquées, encore sélectionnables en édition. */
  hiddenRefs: Set<string>;
  /** Textes à projeter après la mise en place, hors du SVG. */
  titleNotes: TitleNote[];
  /** Pose de l’hôte dont les enfants lisent `$at`, `$from` et `$to`. */
  pose?: HostPose;
}

interface HostPose {
  args: CallArgs;
  box: Box;
  unit: Unit;
  xform: Xform;
}

interface TitleNote {
  ref: string;
  text: string;
  dx: number;
  dy: number;
  seat: TitleSeat;
  follow:
    | { kind: 'fixed'; x: number; y: number; w: number; h: number; radius: number }
    | { kind: 'player'; ref: string }
    | { kind: 'arrow'; ref: string; at: 'mid' | 'start' | 'end' | 'via'; index: number; x: number; y: number };
}

interface BallFace {
  svg: string;
  viewBox?: string;
  radius: number;
  radiusY?: number;
  real: number;
  fit?: 'ratio' | 'free';
  pixels?: boolean;
  z?: number;
  guard?: boolean;
}

interface ActionPaint {
  arrow?: string;
  wave?: number;
  amp?: number;
  phase?: number;
  side?: 1 | -1;
  taper?: number;
  neck?: number;
  width?: number;
  dash?: string;
  ink?: string;
  head?: 'none' | 'start' | 'end' | 'both';
  curve?: 'line' | 'smooth' | 'free';
  motif?: 'none' | 'sine' | 'zigzag';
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
    const text = paramText(value);
    if (text !== undefined) out[key] = text;
  }
  return out;
}

function paramInput(bag: PlaceBag, entry: LibraryEntry | undefined, callType: string, args: CallArgs) {
  return {
    entry,
    library: bag.library,
    callType,
    args,
    parents: bag.parents,
    docs: bag.docs,
    session: bag.session
  };
}

function paramsOf(bag: PlaceBag, entry: LibraryEntry | undefined, callType: string, args: CallArgs): Record<string, string> {
  return resolveParams(paramInput(bag, entry, callType, args));
}

function heldOf(bag: PlaceBag, entry: LibraryEntry | undefined, callType: string, args: CallArgs): Record<string, string> {
  return heldParams(paramInput(bag, entry, callType, args));
}

function faceOf(entry: LibraryEntry | undefined, params: Record<string, string>) {
  const assets = entry?.svgs;
  const steps = [...new Set((assets || []).flatMap(asset => {
    const raw = asset.when?.angle;
    if (raw === undefined) return [];
    const step = Number(raw);
    return Number.isFinite(step) ? [step] : [];
  }))];
  if (!steps.length || params.angle === undefined) return pickAsset(assets, params);
  // Les vues du fichier avancent à l'opposé de l'angle de la poignée.
  const drawn = snapAngle(String(-Number(params.angle)), steps);
  return pickAsset(assets, { ...params, angle: drawn });
}

function halfTurn(value: unknown): boolean {
  return (((num(value, 0) % 360) + 360) % 360) === 180;
}

function turnOf(args: CallArgs): Xform {
  return { mirror: false, rotate: halfTurn(args.rotate) };
}

function compose(outer: Xform, inner: Xform): Xform {
  return { mirror: outer.mirror !== inner.mirror, rotate: outer.rotate !== inner.rotate };
}

/** Sens d’un terrain, y compris le terrain qu’il reprend. */
function facingOf(doc: SchemaDoc | undefined, library: Map<string, LibraryEntry>, depth = 0): Xform {
  if (!doc || depth > 6) return IDENTITY;
  const frame = layoutFrame(doc, library);
  const base = frame ? resolveElement(library, frame.id) : undefined;
  const turned = frame ? compose(turnOf(frame.args), base ? facingOf(base.doc, library, depth + 1) : IDENTITY) : IDENTITY;
  const origin = declaredOrigin(doc, library);
  const size = sizeOf(doc, library, 0);
  if (origin && size && origin.y > size.length * 0.75 && !turned.mirror && !turned.rotate) {
    return { mirror: true, rotate: false };
  }
  return turned;
}

function callPitchId(args: CallArgs, doc: SchemaDoc | undefined, library: Map<string, LibraryEntry>): string {
  if (typeof args.pitch === 'string' && args.pitch) return callId(args.pitch, library);
  return layoutFrame(doc, library)?.id || '';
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
  const slot = namedPitchSlot(bag.host, bag.frame, doc, targetId, bag.library, args.rotate !== undefined);
  const half = halfSide(layoutFrame(bag.host, bag.library)?.id);
  return slot ?? (half && halfSide(targetId) && half !== halfSide(targetId) && args.rotate === undefined
    ? { x: 0, y: 0, w: parent[2], h: parent[3], turn: true }
    : null);
}

function namedPitchSlot(hostDoc: SchemaDoc, frame: Box, doc: SchemaDoc | undefined, targetId: string, library: Map<string, LibraryEntry>, written = false) {
  const hostId = layoutFrame(hostDoc, library)?.id || '';
  if (!hostId || hostId === targetId) return null;
  const hostPitch = resolveElement(library, hostId)?.doc;
  const seat = frameSeat(hostPitch, library, targetId);
  if (!hostPitch || !seat) return null;
  const target = resolveElement(library, targetId)?.doc;
  const size = target ? sizeOf(target, library, 0) : null;
  const hostSize = sizeOf(hostPitch, library, 0);
  if (!target || !size || !hostSize) return null;
  const from = facingOf(doc, library);
  const to = facingOf(target, library);
  const rel = fractional((seat.unit || 'meters') as Unit);
  const host = pitchOrigin(hostPitch, library);
  const own = turnSpot(pitchOrigin(target, library), turnOf(seat), size.width, size.length);
  const sx = frame[2] / hostSize.width;
  const sy = frame[3] / hostSize.length;
  return {
    x: (num(seat.x) * (rel ? hostSize.width : 1) + host.x - own.x) * sx,
    y: (num(seat.y) * (rel ? hostSize.length : 1) + host.y - own.y) * sy,
    w: size.width * sx,
    h: size.length * sy,
    turn: !written && (from.mirror !== to.mirror || from.rotate !== to.rotate)
  };
}

export type FormationSide = 'defense' | 'attack';

function halfSide(id: string | undefined): FormationSide | undefined {
  if (id === 'pitch.half-defense') return 'defense';
  if (id === 'pitch.half-attack') return 'attack';
}

function formationDoc(entry: LibraryEntry, library: Map<string, LibraryEntry>): SchemaDoc {
  return {
    ...entry.doc,
    guide: inheritedValue(entry, library, 'guide'),
    units: inheritedValue(entry, library, 'units'),
    origin: inheritedValue(entry, library, 'origin')
  };
}

/** Un choix n’est proposé que si le terrain contient les deux moitiés. */
export function formationSides(host: SchemaDoc, entry: LibraryEntry, library: Map<string, LibraryEntry>): { preferred: FormationSide; choices: FormationSide[] } {
  const hostFrame = layoutFrame(host, library);
  const pitch = hostFrame && resolveElement(library, hostFrame.id);
  const half = halfSide(hostFrame?.id);
  const guide = halfSide(layoutFrame(formationDoc(entry, library), library)?.id) ?? 'defense';
  const choices = (['attack', 'defense'] as const).filter(side => frameSeat(pitch?.doc, library, `pitch.half-${side}`));
  return { preferred: half ?? (choices.length && !choices.includes(guide) ? choices[0] : guide), choices };
}

/** Snapshot des joueurs, dans le repère d’écriture du terrain hôte. */
export function formationPlayers(host: SchemaDoc, entry: LibraryEntry, library: Map<string, LibraryEntry>, side?: FormationSide, overrides: Record<string, string | number> = {}): { id: string; args: CallArgs }[] {
  const doc = formationDoc(entry, library);
  const { preferred, choices } = formationSides(host, entry, library);
  const chosen = side ?? preferred;
  if (side && !(choices.length ? choices.includes(side) : side === preferred)) {
    throw new SchemaLayoutError('Ce côté n’est pas disponible sur le terrain.');
  }
  const frame = frameSize(host, library);
  const origin = pitchOrigin(host, library);
  const field: Box = [-origin.x, -origin.y, frame.width, frame.length];
  const targetId = `pitch.half-${chosen}`;
  const slot = namedPitchSlot(host, field, doc, targetId, library);
  const guideSide = halfSide(layoutFrame(doc, library)?.id);
  const hostSide = halfSide(layoutFrame(host, library)?.id);
  const turn = slot?.turn ?? Boolean(guideSide && hostSide && guideSide !== hostSide);
  const box: Box = slot ? [field[0] + slot.x, field[1] + slot.y, slot.w, slot.h] : field;
  const xform = { mirror: false, rotate: turn, lift: liftOf(doc, library) };
  const [dx, dy] = liftAt({ ...IDENTITY, lift: liftOf(host, library) }, field, false);
  const defaults = baseChain(entry, library).reverse().reduce<Record<string, Record<string, string>>>((all, base) => {
    for (const [id, args] of Object.entries(callDefaults(base.doc))) all[id] = { ...all[id], ...args };
    return all;
  }, {});
  const players: { id: string; args: CallArgs }[] = [];
  for (const item of plainItems(itemsOf(doc, library))) {
    const call = callOf(item);
    if (!call || genreOf(call.type, library) !== 'player') continue;
    const id = callId(call.type, library);
    const args = { ...defaults.player, ...defaults[id], ...overrides, ...call.args } as CallArgs & { pos?: unknown; at?: unknown };
    const relative = fractional(args.unit || inheritedUnit(doc));
    const map = (at: [number, number]) => {
      const [x, y] = mapLocal(at, box, relative, xform);
      return { x: Number((x - field[0] - dx).toFixed(6)), y: Number((y - field[1] - dy).toFixed(6)) };
    };
    const { x, y, pos, at, $at, unit, ...body } = args;
    const placed = map(pointOf($at) ?? placedAt(args) ?? [0, 0]);
    if (relative) {
      if (typeof body.w === 'number') body.w *= box[2];
      if (typeof body.h === 'number') body.h *= box[3];
    }
    if (turn) body.angle = (num(body.angle) + 180) % 360;
    if (Array.isArray(body.actions)) {
      body.actions = body.actions.map(action => {
        const key = (['run', 'dribble', 'pass', 'shoot'] as const).find(kind => action[kind]);
        const step = key && action[key];
        if (!key || !step) return action;
        const to = pointOf(step.to);
        const via = viaOf(step.via);
        return { ...action, [key]: {
          ...step,
          ...(to ? { to: map(to) } : {}),
          ...(via?.length ? { via: via.map(point => map([point.x, point.y])) } : {})
        } };
      });
    }
    players.push({ id, args: { ...body, ...placed, ...(fractional(inheritedUnit(host)) ? { unit: 'meters' as const } : {}) } });
  }
  return players;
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

/** Valeur du paramètre sur l’appel, sinon le défaut écrit dans le document. */
function paramOn(doc: SchemaDoc | undefined, args: CallArgs, key: string): string | undefined {
  const direct = (args as Record<string, unknown>)[key];
  if (direct !== undefined && direct !== null && String(direct) !== '') return String(direct);
  let fallback: string | undefined;
  for (const item of doc?.parameters || []) {
    const value = item[key];
    if (typeof value === 'string' || typeof value === 'number') fallback = String(value);
  }
  return fallback;
}

/** Réglage d’un test `param=valeur` dont la condition est vraie. Le dernier l’emporte. */
function matchedSetting(doc: SchemaDoc | undefined, args: CallArgs, key: string): unknown {
  if (!doc?.whenSettings?.length) return undefined;
  let found: unknown;
  for (const rule of doc.whenSettings) {
    if (paramOn(doc, args, rule.param) !== rule.value) continue;
    const value = (rule.doc as Record<string, unknown>)[key];
    if (value !== undefined) found = value;
  }
  return found;
}

function zOf(args: CallArgs, doc: SchemaDoc | undefined, bag: PlaceBag, id: string, callType: string): number {
  const raw = readSetting('z-index', args, bag, id, callType);
  if (raw !== undefined) return depthOf(raw);
  const conditional = matchedSetting(doc, args, 'z-index');
  if (conditional !== undefined) return depthOf(conditional);
  const entry = resolveElement(bag.library, id);
  const inherited = entry ? inheritedValue(entry, bag.library, 'z-index') : doc?.['z-index'];
  return depthOf(inherited);
}

/** L’unité écrite l’emporte. Une zone en `units: fill` se pose en fractions quand l’appel n’en donne pas. */
function callUnit(args: CallArgs, parent: Unit, doc: SchemaDoc | undefined): Unit {
  if (args.unit === 'meters' || args.unit === 'relative' || args.unit === 'fill') return args.unit;
  // Une zone sans taille couvre son parent. Une taille écrite reste dans l’unité du parent.
  if (doc?.units === 'fill' && args.w === undefined && args.h === undefined) return 'fill';
  return parent;
}

function layerBand(bag: PlaceBag, ref: string): number {
  const id = callAt(ref)?.id || '';
  const entry = id ? resolveElement(bag.library, id) : undefined;
  return bandOf(entry, bag.library);
}

function pushLayer(bag: PlaceBag, layer: Omit<PaintLayer, 'seq' | 'band'> & { band?: number }): void {
  bag.layers.push({ ...layer, band: layer.band ?? layerBand(bag, layer.ref), seq: bag.layers.length });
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
  const frame = layoutFrame(doc, library);
  if (!frame) return null;
  const base = resolveElement(library, frame.id);
  if (!base || base.doc === doc) return null;
  const inner = declaredOrigin(base.doc, library, depth + 1);
  if (!inner) return null;
  const size = sizeOf(base.doc, library, 0);
  return size ? turnSpot(inner, turnOf(frame.args), size.width, size.length) : inner;
}

/** 0 ou 90. Toute autre valeur écrite sur le terrain cadre est refusée. */
function pitchQuarter(value: unknown): 0 | 90 {
  if (value === undefined || value === null || value === '') return 0;
  const raw = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(raw)) throw new SchemaLayoutError('l’angle du terrain vaut 0 ou 90');
  const turn = ((raw % 360) + 360) % 360;
  if (turn === 0 || turn === 90) return turn;
  throw new SchemaLayoutError('l’angle du terrain vaut 0 ou 90');
}

/** Point du terrain qui coïncide avec l’origine du document, avant la projection. */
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
  const frame = layoutFrame(doc, library);
  const base = frame ? resolveElement(library, frame.id) : undefined;
  const inner = base ? sizeOf(base.doc, library, depth + 1) : null;
  const width = ownW || num(frame?.args.width, 0) || inner?.width || 0;
  const length = ownL || num(frame?.args.length, 0) || inner?.length || 0;
  if (!width || !length) return null;
  return { width, length };
}

export function frameSize(doc: SchemaDoc, library: Map<string, LibraryEntry>): { width: number; length: number; margin: number; boundary: string } {
  const frame = layoutFrame(doc, library);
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
  if (!layoutFrame(doc, library)) return null;
  const size = sizeOf(doc, library, 0);
  if (!size) return null;
  const frame = frameSize(doc, library);
  const origin = pitchOrigin(doc, library);
  return { x: -origin.x, y: -origin.y, width: frame.width, length: frame.length };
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
      const turn = pitchQuarter(call.args.angle);
      const raw = declaredOrigin(child, library) ?? { x: 0, y: 0 };
      const width = turn === 90 ? size.length : size.width;
      const length = turn === 90 ? size.width : size.length;
      const origin = turn === 90 && (raw.x || raw.y) ? { x: raw.y, y: size.width - raw.x } : raw;
      const spot = turnSpot(origin, turnOf(call.args), width, length);
      found.push({
        x: dx + num(call.args.x) - spot.x,
        y: dy + num(call.args.y) - spot.y,
        width,
        length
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
  const hostId = layoutFrame(host, bag.library)?.id || '';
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

const PART_FIELDS = ['x', 'y', 'w', 'h', 'radius'];

/** Groupe nommé dans les paramètres : `surface.x`, `surface.y`. Cité par un appel, ses champs sont des nombres. */
function namedGroup(doc: SchemaDoc, key: string): Record<string, unknown> | undefined {
  const prefix = `${key}.`;
  const part: Record<string, unknown> = {};
  for (const item of doc.parameters || []) {
    if (!item || typeof item !== 'object') continue;
    for (const [path, value] of Object.entries(item)) {
      if (!path.startsWith(prefix)) continue;
      const field = path.slice(prefix.length);
      if (!field || field.includes('.')) continue;
      part[field] = value;
    }
  }
  if (!Object.keys(part).length) return undefined;
  for (const [field, value] of Object.entries(part)) {
    if (!PART_FIELDS.includes(field)) throw new SchemaLayoutError(`Clé ${field} inconnue dans ${key}`);
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      throw new SchemaLayoutError(`${key}.${field} doit être un nombre`);
    }
  }
  return part;
}

/** Partie nommée d’un élément, dans son repère. Absente, elle vient du terrain repris, retournée avec lui. */
function namedPart(library: Map<string, LibraryEntry>, id: string, key: string, depth = 0): Record<string, unknown> | undefined {
  const doc = depth > 6 ? undefined : resolveElement(library, id)?.doc;
  if (!doc) return undefined;
  const own = namedGroup(doc, key);
  if (own) return own;
  const frame = layoutFrame(doc, library);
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
  const side = Math.min(w, h);
  const sized = markup.replace(/<text\b[^>]*>/gi, tag => tag.replace(/\bfont-size="(-?[\d.]+)%"/, (_all, raw: string) => {
    const value = (Number(raw) / 100) * side;
    const rounded = Math.round(value * 1000) / 1000;
    return `font-size="${rounded}"`;
  }));
  return sized.replace(/([\w:-]+)="(-?[\d.]+)%"/g, (_all, name: string, raw: string) => {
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

const STRIPE = '#72a653';
const SHADE = '#5e9d44';
/** Longueur du terrain entier : `lines` compte toujours ces bandes-là. */
const FULL_LENGTH = 105;

function wholeLines(value: unknown): number {
  const raw = String(value ?? '').trim();
  if (!/^\d+$/.test(raw)) return 0;
  return Number(raw);
}

function stripeCount(params: Record<string, string>): number {
  return wholeLines(params.lines);
}

/** Une bande posée fixe le nombre de bandes du terrain. */
function bandCount(bag: PlaceBag): number | undefined {
  if (!bag.host) return undefined;
  let found: number | undefined;
  for (const hit of genreHits(bag.host)) {
    const call = callOf(hit.item);
    if (!call) continue;
    if (call.type !== 'bande' && !call.type.startsWith('bande.')) continue;
    const written = wholeLines(stringArgs(call.args).lines);
    if (written > 0) {
      found = written;
      continue;
    }
    const entry = resolveElement(bag.library, call.type.startsWith('bande.') || call.type === 'bande' ? call.type : `bande.${call.type}`);
    const declared = declaredParams(entry, bag.library).find(item => item.key === 'lines');
    const n = wholeLines(declared?.value);
    if (n > 0) found = n;
  }
  return found;
}

/** Portion du terrain entier couverte par ce dessin. Le demi d’attaque prend la fin. */
function stripeSlice(doc: SchemaDoc | undefined, library: Map<string, LibraryEntry>, pitchLength: number): { start: number; length: number } {
  const length = pitchLength > 0 ? pitchLength : FULL_LENGTH;
  const facing = facingOf(doc, library);
  const origin = doc ? declaredOrigin(doc, library) : null;
  const size = doc ? sizeOf(doc, library, 0) : null;
  const attack = facing.rotate || Boolean(origin && size && origin.y > size.length * 0.75);
  const start = attack ? Math.max(0, FULL_LENGTH - length) : 0;
  return { start, length };
}

/**
 * Bandes du terrain entier, première au but défense.
 * Un demi ne reprend que sa moitié : avec 12, les deux buts n’ont pas la même couleur.
 */
function paintStripes(
  bag: PlaceBag,
  box: Box,
  count: number,
  stripe: string,
  shade: string,
  ref: string,
  z: number,
  guard: boolean,
  slice: { start: number; length: number },
  flip: boolean
) {
  const parts: string[] = [];
  const steps = Math.max(1, count);
  const band = count > 0 ? FULL_LENGTH / count : FULL_LENGTH;
  const sliceEnd = slice.start + slice.length;
  for (let i = 0; i < steps; i += 1) {
    const lo = Math.max(slice.start, i * band);
    const hi = Math.min(sliceEnd, (i + 1) * band);
    if (hi <= lo + 1e-9) continue;
    let y0 = lo - slice.start;
    let y1 = hi - slice.start;
    if (flip) {
      const top = slice.length - y0;
      y0 = slice.length - y1;
      y1 = top;
    }
    const fill = i % 2 === 0 ? stripe : shade;
    parts.push(`<rect data-stripe="1" x="${fine(box[0])}" y="${fine(bag.frameLength - (box[1] + y1))}" width="${fine(box[2])}" height="${fine(y1 - y0)}" fill="${escAttr(fill)}" pointer-events="none"/>`);
  }
  const field = ref ? ` data-field="${escAttr(ref)}"` : '';
  const markup = `<g data-stripes="1"${field}${ref ? rankAttrs(z, guard) : ''}>${parts.join('')}</g>`;
  bag.drawings.push(markup);
  pushLayer(bag, { z, ref, space: 'screen', markup });
}

/** Le premier aplat du dessin laisse passer les bandes, tout en restant cliquable. */
function clearGrass(markup: string): string {
  let done = false;
  return markup.replace(/<rect\b[^>]*>/gi, (full) => {
    if (done || !/\bfill\s*=\s*"/.test(full) || /\bfill\s*=\s*"none"/.test(full)) return full;
    done = true;
    let next = full.replace(/\bfill\s*=\s*"[^"]*"/, 'fill="none"');
    if (!/\bpointer-events\s*=/.test(next)) next = next.replace(/\/?>$/, (end) => ` pointer-events="all"${end}`);
    return next;
  });
}

function emitDrawing(entry: LibraryEntry | undefined, params: Record<string, string>, box: Box, xform: Xform, bag: PlaceBag, args: CallArgs = {}, title = '', ref = '', z = 0, guard = false) {
  const asset = faceOf(entry, params);
  if (!asset?.markup || box[2] <= 0 || box[3] <= 0) return;
  const percent = /="[^"]*%"/.test(asset.markup);
  const values = paintFor(entry, asset, args, params, bag.library, bag.mode, heldOf(bag, entry, leafOf(entry?.id), args));
  if (title) values.title = title;
  if (typeof args.fill === 'string' && args.fill && args.alpha === undefined && values.alpha === undefined) values.alpha = '0.2';
  const source = percent ? resolvePercents(asset.markup, box[2], box[3]) : asset.markup;
  const painted = applyParts(source, entry, asset, values, bag.library);
  const markup = bag.striped ? clearGrass(painted) : painted;
  const width = percent ? box[2] : num(entry?.doc.width, 0) || box[2];
  const length = percent ? box[3] : num(entry?.doc.length, 0) || box[3];
  const origin = !percent && entry ? declaredOrigin(entry.doc, bag.library) : null;
  const left = origin ? -origin.x : 0;
  const top = origin ? origin.y - length : 0;
  const split = splitBorders(markup, xform, width, length, left, top, box, bag.frameLength, ref);
  const turned = keepUpright(turnDrawing(split.markup, xform, width, length, left, top), asset.upright, xform);
  const borders = split.lines;
  const fixed = asset.fixed ? ' data-fixed="1"' : '';
  const field = ref ? ` data-field="${escAttr(ref)}"` : '';
  const rank = ref ? rankAttrs(z, guard) : '';
  const pitch = entry?.type === 'pitch' || Boolean(entry?.id?.startsWith('pitch'));
  const host = bag.fieldElement || entry?.id || '';
  const shown = bag.fieldParams || params;
  const named = pitch
    ? `${ref ? ` data-pick="${escAttr(ref)}"` : ''}${paramAttrs({ element: host, params: shown })}`
    : '';
  // Le dessin reste dans le repère de l’écran, comme avant le retournement du groupe.
  // Le placer dans le groupe déjà retourné projetait le terrain de l’autre côté de sa ligne de but.
  const screenY = bag.frameLength - (box[1] + box[3]);
  const svg = `<svg x="${box[0]}" y="${screenY}" width="${box[2]}" height="${box[3]}" viewBox="${left} ${top} ${width} ${length}" overflow="visible"${fixed}${field}${named}${rank}>${turned}</svg>${borders}`;
  bag.drawings.push(svg);
  pushLayer(bag, { z, ref, space: 'screen', markup: svg });
}

function zoneCalls(doc: { items?: ItemSpec[]; zone?: ItemSpec[] } | undefined): ItemSpec[] {
  const hits = genreHits(doc).filter(hit => hit.genre === 'zone').map(hit => hit.item);
  if (hits.length || !hasRepeat(doc?.items)) return hits;
  return [{ zone: {} }];
}

/** Contre le miroir et le demi-tour du dessin, pour que le numéro reste droit. */
function keepUpright(markup: string, parts: string[] | undefined, xform: Xform): string {
  if (!markup || !parts?.length || (!xform.mirror && !xform.rotate)) return markup;
  const angle = xform.rotate ? 180 : 0;
  const sy = xform.mirror !== Boolean(xform.rotate) ? -1 : 1;
  return wrapUpright(markup, parts, angle, 1, sy, false);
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
  const ownW = read('display-w');
  const ownH = read('display-h');
  const entry = resolveElement(bag.library, id);
  const category = instanceDisplayCategory(entry, bag.library, paramsOf(bag, entry, callType, args));
  const factor = (schemaFactor(bag.host) ?? 1) * (category ? (displayFactor(bag.host, category.id) ?? 1) : 1);
  const scaled = (own: unknown, component: number | undefined) => {
    if (own !== undefined) return own;
    if (factor === 1 || component === undefined) return undefined;
    return component * factor;
  };
  const displayW = scaled(ownW, size?.displayW);
  const displayH = scaled(ownH, size?.displayH);
  if (displayW !== undefined || displayH !== undefined) {
    const w = displayW !== undefined ? Number(displayW) : size?.displayW;
    const h = displayH !== undefined ? Number(displayH) : size?.displayH;
    size = {
      ...size,
      displayW: typeof w === 'number' && Number.isFinite(w) ? w : size?.displayW,
      displayH: typeof h === 'number' && Number.isFinite(h) ? h : size?.displayH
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
  if (bag.thumb && size) {
    const scale = previewScale(bag.host, bag.library);
    const previewW = size.previewW ?? size.realW;
    const previewH = size.previewH ?? size.realH;
    size = {
      realW: previewW !== undefined ? previewW * scale : undefined,
      realH: previewH !== undefined ? previewH * scale : undefined,
      previewW: previewW !== undefined ? previewW * scale : size.previewW,
      previewH: previewH !== undefined ? previewH * scale : size.previewH
    };
  }
  return { ...asset, size, stretch, upright, fixed };
}

/** L'appel sans position que `frameCall` pose déjà comme cadre. */
function isFrameBody(doc: SchemaDoc, call: { type: string; args: CallArgs }, library: Map<string, LibraryEntry>): boolean {
  const frame = frameCall(doc, library);
  if (!frame || frame.type !== call.type) return false;
  const args = call.args;
  return args.x === undefined && args.y === undefined && args.p === undefined && args.w === undefined && args.h === undefined;
}

function hasPlaceable(doc: SchemaDoc, library: Map<string, LibraryEntry>): boolean {
  const listed = withItems(doc, library);
  const content = genreHits(listed).filter(hit => {
    const call = callOf(hit.item);
    return Boolean(call && call.type !== 'svg' && !isFrameBody(listed, call, library));
  });
  return content.length > 0 || hasRepeat(listed.items);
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
  const at = placedAt(args);
  if (!at) return;
  const def = resolveElement(bag.library, elementId) || resolveElement(bag.library, 'equipement.ball');
  const params = paramsOf(bag, def, 'equipement.ball', args);
  const id = def?.id || 'equipement.ball';
  const asset = posedAsset(faceOf(def, params), args, bag, id, 'ball');
  const painted = applyParts(asset?.markup || '', def, asset, paintFor(def, asset, args, params, bag.library, bag.mode, heldOf(bag, def, 'equipement.ball', args)), bag.library);
  const extent = realExtent(asset?.size, parsedBox(asset?.viewBox || ''), bag.ppm, bag.thumb);
  const declared = hasDeclaredSize(asset?.size);
  const diameter = declared ? extent.w : ballRadius * 2;
  const width = meterOf(args.w, fractional(local), box[2]);
  const height = meterOf(args.h, fractional(local), box[3]);
  const rx = Math.max(0.025, width !== undefined ? width / 2 : diameter / 2);
  const ry = Math.max(0.025, height !== undefined ? height / 2 : diameter / 2);
  const placed = mapLocal(at, box, fractional(local), xform);
  const meta = spotMeta(ref, own, box, fractional(local), xform);
  bag.freeBalls.push({
    x: placed[0],
    y: placed[1],
    svg: painted,
    viewBox: asset?.viewBox,
    radius: rx,
    radiusY: ry,
    fit: placedFit(args, def?.doc, asset, readSetting('fit', args, bag, id, 'ball')),
    real: Math.max(rx, ry) * 2,
    pixels: Boolean(asset?.size?.displayW || asset?.size?.displayH) || undefined,
    fixed: asset?.fixed,
    z: zOf(args, def?.doc, bag, id, id),
    guard: shownGuard(args, id, bag),
    ...meta
  });
}

function facedBall(face: BallFace, x: number, y: number, extra?: Partial<PlacedBall>): PlacedBall {
  return {
    x,
    y,
    svg: extra?.svg || face.svg,
    viewBox: extra?.viewBox || face.viewBox,
    radius: extra?.radius ?? face.radius,
    radiusY: extra?.radiusY ?? face.radiusY,
    fit: extra?.fit ?? face.fit,
    real: extra?.real ?? face.real,
    pixels: extra?.pixels ?? face.pixels,
    fixed: extra?.fixed,
    z: extra?.z ?? face.z,
    guard: extra?.guard ?? face.guard,
    ref: extra?.ref,
    locked: extra?.locked,
    ox: extra?.ox,
    oy: extra?.oy,
    sx: extra?.sx,
    sy: extra?.sy,
    relative: extra?.relative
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

function localOfWorld(world: { x: number; y: number }, box: Box, relative: boolean, xform: Xform): { x: number; y: number } | null {
  if (relative || xform.mirror || xform.rotate) return null;
  const [dx, dy] = liftAt(xform, box, false);
  return { x: world.x - box[0] - dx, y: world.y - box[1] - dy };
}

/** Ramène une extrémité de ligne ou de chemin sur sa cible, dans le repère du YAML. */
function shapeWithEnds(tag: string, raw: unknown, box: Box, relative: boolean, xform: Xform, bag: PlaceBag): { raw: unknown; from: { link: string; at: string } | null; to: { link: string; at: string } | null } {
  const from = raw && typeof raw === 'object' && !Array.isArray(raw) ? boundEnd((raw as { from?: unknown }).from) : null;
  const to = raw && typeof raw === 'object' && !Array.isArray(raw) ? boundEnd((raw as { to?: unknown }).to) : null;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { raw, from, to };
  if (tag !== 'line' && tag !== 'path' && tag !== 'polyline' && tag !== 'polygon') return { raw, from, to };
  const copy: Record<string, unknown> = { ...(raw as Record<string, unknown>) };
  const hostEnd = (key: '$from' | '$to', end: 'start' | 'end') => {
    const name = copy[key];
    if (typeof name !== 'string' || !name) return;
    const world = hostWorld(bag, name);
    if (!world) return;
    const local = localOfHost(world, box, relative, xform);
    if (tag === 'line') {
      if (end === 'start') { copy.x1 = local.x; copy.y1 = local.y; }
      else { copy.x2 = local.x; copy.y2 = local.y; }
    }
  };
  hostEnd('$from', 'start');
  hostEnd('$to', 'end');
  const put = (end: 'start' | 'end', bind: { link: string; at: string } | null) => {
    if (!bind) return;
    const world = anchorOf(bag.anchors, bind.link, bind.at);
    const local = world ? localOfWorld(world, box, relative, xform) : null;
    if (!local) return;
    if (tag === 'line') {
      if (end === 'start') { copy.x1 = local.x; copy.y1 = local.y; }
      else { copy.x2 = local.x; copy.y2 = local.y; }
      return;
    }
    const attrs: Record<string, string> = {};
    if (typeof copy.d === 'string') attrs.d = copy.d;
    if (typeof copy.points === 'string') attrs.points = copy.points;
    const knots = shapeKnots(tag, attrs);
    const anchors = knots.map((knot, index) => ({ knot, index })).filter(item => item.knot.role === 'anchor');
    const index = end === 'start' ? anchors[0]?.index : anchors[anchors.length - 1]?.index;
    if (index == null || index < 0) return;
    const moved = moveShapeKnot(tag, attrs, index, local.x, local.y);
    if (moved.d) copy.d = moved.d;
    if (moved.points) copy.points = moved.points;
  };
  put('start', from);
  put('end', to);
  return { raw: copy, from, to };
}

function markEnds(markup: string, from: { link: string; at: string } | null, to: { link: string; at: string } | null): string {
  if (!from && !to) return markup;
  const extra = `${from ? ` data-from="${escAttr(from.link)}" data-from-at="${escAttr(from.at)}"` : ''}${to ? ` data-to="${escAttr(to.link)}" data-to-at="${escAttr(to.at)}"` : ''}`;
  return markup.replace('data-kind="svg"', `data-kind="svg"${extra}`);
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
  if (typeof args.id === 'string' && args.id) {
    rememberAnchor(bag, args.id, Math.min(start[0], end[0]), Math.min(start[1], end[1]), Math.abs(end[0] - start[0]), Math.abs(end[1] - start[1]), [
      { x: start[0], y: start[1] },
      { x: end[0], y: end[1] }
    ]);
  }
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
    anchorId: typeof args.id === 'string' && args.id ? args.id : undefined,
    arrow: typeof args.arrow === 'string' ? args.arrow : preset.arrow,
    start: 'free',
    z: zOf(args, resolveElement(bag.library, id)?.doc, bag, id, id),
    guard: shownGuard(args, id, bag),
    ...paintArgs(args),
    ...meta
  });
  if (ref) {
    noteArrow(bag, ref, args.title, 'mid', 0, (start[0] + end[0]) / 2, (start[1] + end[1]) / 2);
    noteArrow(bag, `${ref}@start`, pointTitle(args.p), 'start', 0, start[0], start[1]);
    noteArrow(bag, `${ref}@end`, pointTitle(args.to), 'end', 0, end[0], end[1]);
    (Array.isArray(args.via) ? args.via : []).forEach((spot, index) => {
      const at = via[index];
      if (at) noteArrow(bag, `${ref}@via:${index}`, pointTitle(spot), 'via', index, at.x, at.y);
    });
  }
}

function pointTitle(value: unknown): unknown {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  return (value as { title?: unknown }).title;
}

/** Setup posé comme une ligne : `p` et `to`, décors liés, poignées de tracé. */
function placePathHost(
  id: string,
  callType: string,
  args: CallArgs,
  box: Box,
  unit: Unit,
  xform: Xform,
  bag: PlaceBag,
  depth: number,
  ref: string | undefined,
  own: boolean
) {
  const def = resolveElement(bag.library, id);
  const local = args.unit || unit;
  const relative = fractional(local);
  const reach = pathReach(def, bag.library, box);
  const fallbackP = relative ? { x: 0.15, y: 0.5 } : { x: 0, y: 0 };
  const startAt = pointOf(args.p) || boundEnd(args.p) ? args.p : (placedAt(args) ? { x: placedAt(args)![0], y: placedAt(args)![1] } : fallbackP);
  const start = arrowEnd(startAt, box, relative, xform, bag) || mapLocal(pointOf(startAt) || [0, 0], box, relative, xform);
  const fallbackTo = relative
    ? { x: (pointOf(startAt)?.[0] ?? 0.15) + 0.7, y: pointOf(startAt)?.[1] ?? 0.5 }
    : { x: (pointOf(startAt)?.[0] ?? 0) + reach, y: pointOf(startAt)?.[1] ?? 0 };
  const endAt = pointOf(args.to) || boundEnd(args.to) ? args.to : fallbackTo;
  const end = arrowEnd(endAt, box, relative, xform, bag) || mapLocal(pointOf(endAt) || [reach, 0], box, relative, xform);
  const posed = { ...args, p: startAt, to: endAt };
  const outerPose = bag.pose;
  bag.pose = { args: posed, box, unit: local, xform };
  const params = paramsOf(bag, def, callType, posed);
  bag.parents.unshift({ ...params, ...stringArgs(posed) });
  bag.docs.push(callDefaults(def?.doc));
  try {
    if (def) {
      placeLists(withItems(def.doc, bag.library), box, inheritedUnit(def.doc), xform, bag, depth + 1, undefined, own ? undefined : ref, params);
    }
  } finally {
    bag.docs.pop();
    bag.parents.shift();
    bag.pose = outerPose;
  }
  rememberBox(bag, [
    Math.min(start[0], end[0]),
    Math.min(start[1], end[1]),
    Math.abs(end[0] - start[0]),
    Math.abs(end[1] - start[1])
  ]);
  const meta = spotMeta(ref, own, box, relative, xform);
  bag.arrows.push({
    x1: start[0],
    y1: start[1],
    x2: end[0],
    y2: end[1],
    kind: 'pass',
    arrow: 'none',
    start: 'free',
    z: zOf(args, def?.doc, bag, id, callType),
    guard: shownGuard(args, callType, bag),
    ...meta
  });
}

function paintFor(entry: LibraryEntry | undefined, asset: SvgAsset | undefined, args: CallArgs, params: Record<string, string>, library: Map<string, LibraryEntry>, mode: PaintMode = 'dark', held: Record<string, string> = {}): Record<string, string | undefined> {
  const values: Record<string, string | undefined> = {};
  for (const param of declaredParams(entry, library)) values[param.key] = param.value;
  for (const [key, value] of Object.entries(asset?.params || {})) values[key] = String(value);
  for (const [key, value] of Object.entries(params)) {
    if (key.startsWith('$') || !value) continue;
    values[key] = value;
  }
  for (const [key, value] of Object.entries(paramValues(entry, { ...params, '$render.theme': mode }, library))) {
    if (key === 'name') continue;
    values[key] = value;
  }
  for (const [key, value] of Object.entries(held)) {
    if (key.startsWith('$') || !value) continue;
    values[key] = value;
  }
  const bag = args as Record<string, unknown>;
  for (const key of new Set([...Object.keys(values), 'name', 'title'])) {
    const value = bag[key];
    if (typeof value === 'boolean') values[key] = value ? 'true' : 'false';
    else if (typeof value === 'string' || typeof value === 'number') values[key] = String(value);
  }
  const tone = values.color && isColorValue(values.color) ? values.color : '';
  if (tone) {
    if (values.ink !== undefined && !inkIsLabel(asset)) values.ink = tone;
    if (values.edge !== undefined) values.edge = tone;
    if (values.fill !== undefined) values.fill = tone;
  }
  return values;
}

/** L’encre d’un numéro ou d’un libellé reste distincte de la couleur d’équipe. */
function inkIsLabel(asset: SvgAsset | undefined): boolean {
  const parts = asset?.parts;
  if (!parts) return false;
  return Object.entries(parts).some(([id, attrs]) =>
    (id === 'label' || id.endsWith('label')) && Object.values(attrs).includes('ink')
  );
}

/** Un trait `$draw` peut nommer un paramètre, par exemple `stroke: color`. */
function paintDraw(raw: unknown, params: Record<string, string>): unknown {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return raw;
  const next = { ...(raw as Record<string, unknown>) };
  for (const key of ['stroke', 'fill'] as const) {
    const value = next[key];
    if (typeof value !== 'string' || isColorValue(value) || value === 'none') continue;
    const linked = params[value];
    if (linked && isColorValue(linked)) next[key] = linked;
  }
  return next;
}

/** Jetons du dessin, puis attributs des parties. Une valeur qui nomme un param lit sa valeur résolue. */
function paintMarkup(markup: string, entry: LibraryEntry | undefined, asset: SvgAsset | undefined, args: CallArgs, params: Record<string, string>, library: Map<string, LibraryEntry>, mode: PaintMode, held: Record<string, string> = {}): string {
  const values = paintFor(entry, asset, args, params, library, mode, held);
  return applyParts(markup, entry, asset, values, library);
}

function applyParts(markup: string, entry: LibraryEntry | undefined, asset: SvgAsset | undefined, values: Record<string, string | undefined>, library: Map<string, LibraryEntry>): string {
  const declared = new Set(declaredParams(entry, library).map(param => param.key));
  return applyStyle(applyParams(markup, values), partValues(asset?.parts, values, declared));
}

function playerTarget(value: unknown): { team: string; name: string; at?: string } | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const spot = value as { team?: unknown; name?: unknown; x?: unknown; y?: unknown; at?: unknown };
  if (typeof spot.x === 'number' && typeof spot.y === 'number') return null;
  if (typeof spot.team !== 'string' || !spot.team) return null;
  if (typeof spot.name !== 'string' && typeof spot.name !== 'number') return null;
  const at = typeof spot.at === 'string' && spot.at ? spot.at : undefined;
  return at ? { team: spot.team, name: String(spot.name), at } : { team: spot.team, name: String(spot.name) };
}

/** Actions du joueur, ramenées au repère du monde. */
function pointLink(value: unknown): string | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const link = (value as { link?: unknown }).link;
  return typeof link === 'string' && link ? link : undefined;
}

function pointAt(value: unknown): string | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const at = (value as { at?: unknown }).at;
  return typeof at === 'string' && at ? at : undefined;
}

function readActions(args: CallArgs, box: Box, relative: boolean, xform: Xform, ref: string, bag: PlaceBag): PlayAction[] {
  if (!Array.isArray(args.actions)) return [];
  const out: PlayAction[] = [];
  args.actions.forEach((item, index) => {
    if (!item || typeof item !== 'object') return;
    const kind = (['run', 'dribble', 'pass', 'shoot'] as const).find(key => item[key]);
    if (!kind) return;
    const body = item[kind];
    if (!body) return;
    const aimed = playerTarget(body.to);
    const raw = pointOf(body.to);
    if (!aimed && !raw) return;
    const to = aimed
      ? aimed
      : (() => {
        const at = mapLocal(raw as [number, number], box, relative, xform);
        return { x: at[0], y: at[1] };
      })();
    const via = (viaOf(body.via) || []).map(spot => {
      const at = mapLocal([spot.x, spot.y], box, relative, xform);
      return { x: at[0], y: at[1] };
    });
    const actionRef = `${ref}/actions/${index}/${kind}`;
    const paint = paintArgs(body as CallArgs);
    const pace = optionalNum(body.speed);
    bag.paints.set(actionRef, { ...paint, arrow: typeof body.arrow === 'string' ? body.arrow : undefined });
    out.push({
      kind,
      to,
      via,
      id: typeof body.id === 'string' && body.id ? body.id : undefined,
      wait: optionalNum(body.wait),
      with: typeof body.with === 'string' ? body.with : undefined,
      after: typeof body.after === 'string' ? body.after : undefined,
      duration: optionalNum(body.duration),
      speed: pace !== undefined && pace > 0 ? pace : undefined,
      link: aimed ? undefined : pointLink(body.to),
      linkAt: aimed ? undefined : pointAt(body.to),
      meet: body.meet === 'hold' || body.meet === 'float' ? body.meet : undefined,
      ref: actionRef
    });
    const tx = 'x' in to && typeof to.x === 'number' ? to.x : 0;
    const ty = 'y' in to && typeof to.y === 'number' ? to.y : 0;
    noteArrow(bag, actionRef, body.title, 'mid', 0, tx, ty);
    noteArrow(bag, `${actionRef}@start`, pointTitle(body.p), 'start', 0, 0, 0);
    noteArrow(bag, `${actionRef}@end`, pointTitle(body.to), 'end', 0, tx, ty);
    if (Array.isArray(body.via)) {
      body.via.forEach((spot: unknown, at) => {
        const placed = via[at];
        noteArrow(bag, `${actionRef}@via:${at}`, pointTitle(spot), 'via', at, placed?.x ?? 0, placed?.y ?? 0);
      });
    }
  });
  return out;
}

/** Autres vues du même objet, quand le dessin choisi est déjà une orientation. */
function turnedFaces(entry: LibraryEntry | undefined, asset: SvgAsset | undefined): SvgAsset[] {
  if (!entry || asset?.when?.angle === undefined) return [];
  return entry.svgs.filter(item => {
    if (item.when?.angle === undefined) return false;
    const keys = new Set([...Object.keys(item.when), ...Object.keys(asset.when || {})]);
    for (const key of keys) {
      if (key === 'angle') continue;
      if ((item.when[key] ?? '') !== (asset.when?.[key] ?? '')) return false;
    }
    return true;
  });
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
  const sideGoal = callType === 'goal-u11' || callType.endsWith('.goal-u11') || id === 'goal-u11' || id.endsWith('.goal-u11');
  const summed = num(args.angle) + (xform.mirror && !sideGoal ? 180 : 0) + (xform.rotate ? 180 : 0);
  const facing = params.angle !== undefined ? { ...params, angle: String(summed) } : params;
  const asset = posedAsset(faceOf(def, facing), args, bag, id, callType);
  const posed = asset?.when?.angle !== undefined;
  const sourceBox = parsedBox(asset?.viewBox || '');
  const extent = realExtent(asset?.size, sourceBox, bag.ppm, bag.thumb);
  const givenW = meterOf(args.w, fractional(local), box[2]);
  const givenH = meterOf(args.h, fractional(local), box[3]);
  if (actor === 'player') {
    const face = asset;
    const faceExtent = realExtent(face?.size, parsedBox(face?.viewBox || ''), bag.ppm, bag.thumb);
    const sx = givenW !== undefined ? Math.max(givenW / faceExtent.w, 0.05) : 1;
    const sy = givenH !== undefined ? Math.max(givenH / faceExtent.h, 0.05) : 1;
    const values = paintFor(def, face, args, params, bag.library, bag.mode, heldOf(bag, def, callType, args));
    if (bag.host?.numbers === false) values.name = '';
    else if (args.name !== undefined) values.name = idOf(args.name);
    else if (!bag.thumb) values.name = '';
    const writtenTeam = args.team;
    const carriedTeam = bag.parents.find(frame => frame.team)?.team;
    const side = typeof writtenTeam === 'string' || typeof writtenTeam === 'number'
      ? String(writtenTeam)
      : (params.team || carriedTeam || '');
    const jersey = idOf(args.name).trim();
    const playerId = jersey ? `${side}:${jersey}` : (ref || `${side}:`);
    const script = ref ? readActions(args, box, fractional(local), xform, ref, bag) : [];
    if (ref) bag.scripts.set(ref, script);
    else if (playerId) bag.scripts.set(playerId, script);
    for (const action of script) {
      if (!action.id || isPlayerTarget(action.to)) continue;
      rememberAnchor(bag, action.id, spot[0], spot[1], 0, 0, [
        { x: spot[0], y: spot[1] },
        { x: action.to.x, y: action.to.y }
      ]);
    }
    bag.players.push({
      id: playerId,
      team: side,
      name: jersey,
      ball: args.ball === true,
      x: spot[0],
      y: spot[1],
      angle: num(args.angle) + (xform.mirror ? 180 : 0) + (xform.rotate ? 180 : 0),
      element: def?.id || id,
      params,
      svg: applyParts(face?.markup || '', def, face, values, bag.library),
      ux: faceExtent.ux * sx,
      uy: faceExtent.uy * sy,
      radius: playerTokenRadius * faceExtent.ux * Math.max(sx, sy),
      real: Math.max(faceExtent.w * sx, faceExtent.h * sy),
      realW: faceExtent.w * sx,
      realH: faceExtent.h * sy,
      pixels: Boolean(face?.size?.displayW || face?.size?.displayH) || undefined,
      fit: placedFit(args, def?.doc, face, readSetting('fit', args, bag, id, callType)),
      upright: face?.upright,
      fixed: face?.fixed,
      z: zOf(args, def?.doc, bag, id, callType),
      guard: shownGuard(args, callType, bag),
      ...meta
    });
    const radius = playerTokenRadius * faceExtent.ux * Math.max(sx, sy);
    rememberBox(bag, [spot[0] - radius, spot[1] - radius, radius * 2, radius * 2]);
    if (jersey) rememberAnchor(bag, `${side}:${jersey}`, spot[0], spot[1], 0, 0);
    const playerTitle = readTitle(args.title);
    if (playerTitle && ref) {
      noteTitle(bag, { ref, ...playerTitle, seat: 'above', follow: { kind: 'player', ref } });
    }
    return;
  }
  const markup = paintMarkup(asset?.markup || '', def, asset, args, params, bag.library, bag.mode, heldOf(bag, def, callType, args));
  if (!markup) return;
  const presetW = num(def?.doc.width, 0);
  const presetH = num(def?.doc.length, 0);
  const rules = hasStretch(asset?.stretch);
  let widthM = givenW ?? (presetW > 0 ? presetW : (sourceBox ? extent.w : undefined));
  let heightM = givenH ?? (presetH > 0 ? presetH : (sourceBox ? extent.h : undefined));
  if (bag.thumb && rules && widthM && heightM) {
    const capped = thumbSpan(widthM, heightM);
    widthM = capped.w;
    heightM = capped.h;
  }
  let svg = markup;
  let viewBox = asset?.viewBox;
  if (asset && sourceBox && widthM && heightM && (rules || givenW !== undefined || givenH !== undefined)) {
    const drawn = stretchSvg({ ...asset, markup }, widthM / extent.ux, heightM / extent.uy);
    svg = rules
      ? `<g data-mold="1" display="none">${markup}</g><g data-ink="1">${drawn.markup}</g>`
      : drawn.markup;
    viewBox = drawn.viewBox;
  }
  const faces = rules ? [] : turnedFaces(def, asset);
  const posedViews = faces.length > 1
    ? faces.flatMap(face => {
      const at = Number(face.when?.angle);
      const painted = paintMarkup(face.markup, def, face, args, params, bag.library, bag.mode, heldOf(bag, def, callType, args));
      return Number.isFinite(at) && painted ? [{ angle: at, markup: painted }] : [];
    })
    : [];
  const poses = posedViews.length > 1 ? posedViews : undefined;
  bag.marks.push({
    svg,
    viewBox,
    x: spot[0],
    y: spot[1],
    element: def?.id || id,
    params,
    angle: posed ? 0 : summed,
    posed: posed || undefined,
    heading: posed ? summed : undefined,
    poses,
    pose: poses ? Number(asset?.when?.angle) : undefined,
    w: widthM,
    h: heightM,
    box: rules && sourceBox ? sourceBox : undefined,
    stretch: rules ? asset?.stretch : undefined,
    ux: extent.ux,
    uy: extent.uy,
    real: widthM && heightM ? Math.max(widthM, heightM) : undefined,
    pixels: Boolean(asset?.size?.displayW || asset?.size?.displayH) || undefined,
    fit: placedFit(args, def?.doc, asset, readSetting('fit', args, bag, id, callType)),
    upright: asset?.upright,
    fixed: asset?.fixed,
    z: bag.holding ? fieldDrawZ(bag, zOf(args, def?.doc, bag, id, callType)) : zOf(args, def?.doc, bag, id, callType),
    guard: shownGuard(args, callType, bag),
    link: typeof args.id === 'string' ? args.id : undefined,
    ...meta
  });
  const halfW = (widthM || 0) / 2;
  const halfH = (heightM || 0) / 2;
  rememberBox(bag, [spot[0] - halfW, spot[1] - halfH, halfW * 2, halfH * 2]);
  rememberAnchor(bag, args.id, spot[0] - halfW, spot[1] - halfH, halfW * 2, halfH * 2);
  noteFixed(bag, ref || '', args.title, 'center', spot[0], spot[1], halfW * 2, halfH * 2);
}

interface ZoneInk {
  fill?: string;
  alpha?: number;
  title?: CallArgs['title'];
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
  const params = (args as { params?: unknown }).params;
  if (params === undefined && args.items === undefined) return null;
  const doc = normalizeSchema({ version: SCHEMA_VERSION, params, items: [] });
  if (Array.isArray(args.items)) doc.items = args.items as ItemSpec[];
  return doc;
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

interface FieldSnap {
  marks: number;
  zones: number;
  drawings: number;
  ink: number;
  inkBounds: number;
  layers: number;
  boxes: number;
  titles: number;
  anchors: Set<string>;
}

function snapBag(bag: PlaceBag): FieldSnap {
  return {
    marks: bag.marks.length,
    zones: bag.zones.length,
    drawings: bag.drawings.length,
    ink: bag.ink.length,
    inkBounds: bag.inkBounds.length,
    layers: bag.layers.length,
    boxes: bag.boxes.length,
    titles: bag.titleNotes.length,
    anchors: new Set(bag.anchors.keys())
  };
}

function round6(value: number): number {
  const rounded = Math.round(value * 1e6) / 1e6;
  return Object.is(rounded, -0) ? 0 : rounded;
}

/** Quart de tour horaire à l’écran, autour du centre. L’axe y du monde monte. */
function spinPoint(x: number, y: number, cx: number, cy: number): { x: number; y: number } {
  return { x: round6(cx + (y - cy)), y: round6(cy - (x - cx)) };
}

function spinBox(box: Box, cx: number, cy: number): Box {
  const corners = [
    spinPoint(box[0], box[1], cx, cy),
    spinPoint(box[0] + box[2], box[1], cx, cy),
    spinPoint(box[0], box[1] + box[3], cx, cy),
    spinPoint(box[0] + box[2], box[1] + box[3], cx, cy)
  ];
  const minX = Math.min(...corners.map(point => point.x));
  const minY = Math.min(...corners.map(point => point.y));
  const maxX = Math.max(...corners.map(point => point.x));
  const maxY = Math.max(...corners.map(point => point.y));
  return [minX, minY, round6(maxX - minX), round6(maxY - minY)];
}

function screenMatrix(cx: number, cy: number, frameLength: number): string {
  const sx = cx;
  const sy = frameLength - cy;
  return `matrix(0 1 -1 0 ${fine(sx + sy)} ${fine(sy - sx)})`;
}

function worldMatrix(cx: number, cy: number): string {
  return `matrix(0 -1 1 0 ${fine(cx - cy)} ${fine(cy + cx)})`;
}

function wrapTurn(markup: string, matrix: string): string {
  return markup ? `<g transform="${matrix}">${markup}</g>` : markup;
}

function spinHost(ox: number | undefined, oy: number | undefined, sx: number | undefined, sy: number | undefined, cx: number, cy: number): Box | null {
  if (ox === undefined || oy === undefined || sx === undefined || sy === undefined) return null;
  return spinBox([ox, oy, sx, sy], cx, cy);
}

/** Tourne ce que l’appel du terrain a ajouté. Le contenu posé ensuite garde ses mètres. */
function turnFieldOutputs(bag: PlaceBag, snap: FieldSnap, cx: number, cy: number) {
  const screen = screenMatrix(cx, cy, bag.frameLength);
  const world = worldMatrix(cx, cy);
  for (let index = snap.drawings; index < bag.drawings.length; index += 1) {
    bag.drawings[index] = wrapTurn(bag.drawings[index], screen);
  }
  for (let index = snap.ink; index < bag.ink.length; index += 1) {
    bag.ink[index] = wrapTurn(bag.ink[index], world);
  }
  for (let index = snap.layers; index < bag.layers.length; index += 1) {
    const layer = bag.layers[index];
    layer.markup = wrapTurn(layer.markup, layer.space === 'screen' ? screen : world);
  }
  for (let index = snap.marks; index < bag.marks.length; index += 1) {
    const mark = bag.marks[index];
    if (!mark.relative) {
      const at = spinPoint(mark.x, mark.y, cx, cy);
      mark.x = at.x;
      mark.y = at.y;
    }
    if (mark.posed) {
      if (typeof mark.heading === 'number') mark.heading -= 90;
    } else mark.angle = (mark.angle ?? 0) - 90;
    const host = spinHost(mark.ox, mark.oy, mark.sx, mark.sy, cx, cy);
    if (host) {
      mark.ox = host[0];
      mark.oy = host[1];
      mark.sx = host[2];
      mark.sy = host[3];
    }
  }
  for (let index = snap.zones; index < bag.zones.length; index += 1) {
    const zone = bag.zones[index];
    if (!zone.relative) {
      const box = spinBox([zone.x, zone.y, zone.w, zone.h], cx, cy);
      zone.x = box[0];
      zone.y = box[1];
      zone.w = box[2];
      zone.h = box[3];
    }
    const host = spinHost(zone.ox, zone.oy, zone.sx, zone.sy, cx, cy);
    if (host) {
      zone.ox = host[0];
      zone.oy = host[1];
      zone.sx = host[2];
      zone.sy = host[3];
    }
  }
  for (let index = snap.inkBounds; index < bag.inkBounds.length; index += 1) {
    const box = bag.inkBounds[index];
    const corners = [
      spinPoint(box.minX, box.minY, cx, cy),
      spinPoint(box.maxX, box.minY, cx, cy),
      spinPoint(box.minX, box.maxY, cx, cy),
      spinPoint(box.maxX, box.maxY, cx, cy)
    ];
    box.minX = Math.min(...corners.map(point => point.x));
    box.minY = Math.min(...corners.map(point => point.y));
    box.maxX = Math.max(...corners.map(point => point.x));
    box.maxY = Math.max(...corners.map(point => point.y));
  }
  for (let index = snap.boxes; index < bag.boxes.length; index += 1) {
    bag.boxes[index] = spinBox(bag.boxes[index], cx, cy);
  }
  for (let index = snap.titles; index < bag.titleNotes.length; index += 1) {
    const note = bag.titleNotes[index];
    if (note.follow.kind !== 'fixed') continue;
    const at = spinPoint(note.follow.x, note.follow.y, cx, cy);
    note.follow.x = at.x;
    note.follow.y = at.y;
    const wide = note.follow.w;
    note.follow.w = note.follow.h;
    note.follow.h = wide;
  }
  for (const [id, anchor] of bag.anchors) {
    if (snap.anchors.has(id)) continue;
    const box = spinBox([anchor.x, anchor.y, anchor.w, anchor.h], cx, cy);
    anchor.x = box[0];
    anchor.y = box[1];
    anchor.w = box[2];
    anchor.h = box[3];
    if (anchor.knots) anchor.knots = anchor.knots.map(knot => spinPoint(knot.x, knot.y, cx, cy));
  }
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
  if (bag.ghost && !bag.picks) return;
  if (bag.ghost && ref) bag.hiddenRefs.add(ref);
  const outerGhost = bag.ghost;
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
  const framed = genreOf(id, bag.library) === 'shape' && inset && typeof placed.w === 'number' && typeof placed.h === 'number';
  const geometry = framed ? seatedZone(placed, slot ? 'meters' : local, def?.doc).args : placed;
  const boxes = boxOf(geometry, along, slot ? 'meters' : local, intrinsic, inset);
  if (!boxes) {
    bag.ghost = outerGhost;
    return;
  }
  let border = transformBox(boxes.border, along, parentXform);
  let content = transformBox(boxes.content, along, parentXform);
  const quarter = behavior.insert === 'field' && bag.fieldOwner !== true ? pitchQuarter(args.angle) : 0;
  if (quarter === 90 && intrinsic) {
    const cx = bag.frame[0] + bag.frame[2] / 2;
    const cy = bag.frame[1] + bag.frame[3] / 2;
    const padX = content[0] - border[0];
    const padY = content[1] - border[1];
    const padW = border[2] - content[2];
    const padH = border[3] - content[3];
    border = [cx - intrinsic.width / 2, cy - intrinsic.length / 2, intrinsic.width, intrinsic.length];
    content = [border[0] + padX, border[1] + padY, border[2] - padW, border[3] - padH];
  }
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
      link: typeof args.id === 'string' ? args.id : undefined,
      element: own && ref ? (def?.id || id) : undefined
    });
    rememberAnchor(bag, args.id, border[0], border[1], border[2], border[3]);
  }
  if (framed && own && ref) {
    const host = transformBox(along, along, parentXform);
    const fractionalZone = fractional(slot ? 'meters' : local);
    const [liftX, liftY] = fractionalZone ? [0, 0] : liftAt(parentXform, along, false);
    bag.zones.push({
      name: '',
      x: border[0],
      y: border[1],
      w: border[2],
      h: border[3],
      ref,
      z,
      guard,
      ox: host[0] + liftX,
      oy: host[1] + liftY,
      sx: host[2],
      sy: host[3],
      relative: fractionalZone,
      element: def?.id || id
    });
  }
  bag.docs.push(callDefaults(def?.doc));
  const spinSnap = quarter === 90 ? snapBag(bag) : null;
  const spinHub = quarter === 90
    ? { x: bag.frame[0] + bag.frame[2] / 2, y: bag.frame[1] + bag.frame[3] / 2 }
    : null;
  let releaseField: (() => void) | undefined;
  try {
    bag.held = carried;
    bag.holding = true;
    if (typeof args.w === 'number' && typeof args.h === 'number') bag.seal = true;
    const params = paramsOf(bag, def, callType, args);
    bag.parents.unshift({ ...params, ...stringArgs(args) });
    if (own && ref) {
      for (let index = bag.zones.length - 1; index >= 0; index -= 1) {
        if (bag.zones[index].ref !== ref) break;
        bag.zones[index].params = params;
        bag.zones[index].element = def?.id || id;
      }
    }
    if (behavior.insert === 'field' && bag.fieldOwner !== true) {
      releaseField = claimField(bag, def?.doc, border, params, ref || '', z, carried, def?.id || id, xform);
    }
    if (mode === 'full' && def) {
      const seat = genreOf(callType) === 'zone' ? 'top' : titleSeat(genreOf(callType));
      noteFixed(bag, ref || '', args.title, seat, border[0] + border[2] / 2, border[1] + border[3] / 2, border[2], border[3]);
      emitDrawing(def, params, border, xform, bag, args, '', ref || '', behavior.insert === 'field' ? fieldDrawZ(bag, z) : z, carried);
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
          rotate: folded.rotate ? 180 : 0
        }, border, 'meters', IDENTITY, 'full', bag, depth + 1, ref, false, false);
      }
    }
    const ink = inkOf(args);
    const outerPose = bag.pose;
    bag.pose = { args, box: content, unit: def ? inheritedUnit(def.doc) : local, xform };
    try {
      if (inline) {
        const childBase = own && ref ? `${ref}/` : undefined;
        placeLists(inline, content, inheritedUnit(inline), { ...xform, lift: liftOf(inline, bag.library) }, bag, depth + 1, childBase, childBase ? undefined : ref, params, ink);
      } else if (def) {
        placeLists(withItems(def.doc, bag.library), content, inheritedUnit(def.doc), { ...xform, lift: liftOf(def.doc, bag.library) }, bag, depth + 1, undefined, framed ? undefined : ref, params, ink);
      }
      if (!inline && own && ref) {
        bag.held = false;
        bag.holding = false;
        placeLists(args, content, local, xform, bag, depth + 1, `${ref}/`, undefined, params, ink);
      }
    } finally {
      bag.pose = outerPose;
    }
    if (spinSnap && spinHub) turnFieldOutputs(bag, spinSnap, spinHub.x, spinHub.y);
  } finally {
    releaseField?.();
    bag.seal = sealed;
    bag.held = outerHeld;
    bag.holding = outerHolding;
    bag.parents.shift();
    bag.docs.pop();
    bag.ghost = outerGhost;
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
    }, rect, 'meters', xform, 'full', bag, depth + 1, own ? frame.ref : undefined, false, false);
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

function familyLoaded(library: Map<string, LibraryEntry>, type: string): boolean {
  const head = type.split('.')[0];
  if (!head || !library.size) return false;
  if (library.has(head)) return true;
  const prefix = `${head}.`;
  for (const id of library.keys()) if (id.startsWith(prefix)) return true;
  return false;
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
  const listed = expandRepeats(doc.items, params);
  const grouped = hitsByGenre({ items: listed }, basePath ?? '');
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
    const type = paramCall(call.type, params, bag);
    const args = call.args;
    if (bag.ghost && !bag.picks) return;
    const ownRef = editable && basePath !== undefined ? ref : anchor;
    if (bag.ghost && ownRef) bag.hiddenRefs.add(ownRef);
    const outerGhost = bag.ghost;
    const goalCall = type === 'goal' || type === 'goal-u11' || type.endsWith('.goal') || type.endsWith('.goal-u11');
    const hideGoals = params.buts === 'false' || (params.buts !== 'true' && bag.parents.some(frame => frame.buts === 'false'));
    if (goalCall && hideGoals) {
      bag.ghost = outerGhost;
      return;
    }
    const u11Goal = type === 'goal-u11' || type.endsWith('.goal-u11');
    const foot8 = params.foot8 === 'true' || (params.foot8 !== 'false' && bag.parents.some(frame => frame.foot8 === 'true'));
    if (u11Goal && !foot8) {
      bag.ghost = outerGhost;
      return;
    }
    if (type === 'group') {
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
        bag.ghost = outerGhost;
        return;
      }
      placeGroup(args, box, unit, xform, bag, depth, ref || '', Boolean(editable && basePath !== undefined));
      bag.ghost = outerGhost;
      return;
    }
    if (zone) {
      for (const key of ['items', 'shape', 'formation'] as const) {
        if (Array.isArray(args[key])) throw new SchemaLayoutError('une zone ne porte pas d’items');
      }
    }
    const id = callId(type, bag.library);
    const def = resolveElement(bag.library, id);
    if (!def && !isSvgTag(type) && type !== 'svg' && familyLoaded(bag.library, type)) {
      throw new SchemaLayoutError(`${type} est inconnu dans sa famille. Le nom se cherche dans le bloc, par exemple equipement puis silhouette.`);
    }
    const behavior = behaviorOf(def?.doc, bag.library);
    let painted = bindHost(applyGeometry(withInk(args, ink), bag), bag, box, unit, xform);
    let seat = true;
    if (zone && painted.r === undefined) {
      const seated = seatedZone(painted, unit, def?.doc);
      painted = seated.args;
      seat = seated.seat;
    }
    if (behavior.frame && args.x === undefined && args.y === undefined) {
      bag.ghost = outerGhost;
      return;
    }
    const own = editable && basePath !== undefined;
    if (isSvgTag(type) && (genre === 'object' || !bag.library.has(id))) {
      const placed = shapeWithEnds(type, paintDraw(item[call.type], params), box, fractional(unit), xform, bag);
        const drawn = drawSvg(type, placed.raw, (x, y) => mapLocal([x, y], box, fractional(unit), xform), own && ownRef ? ownRef : '');
      if (drawn) {
        const z = depthOf(args['z-index']);
        const guard = shownGuard(args, call.type, bag);
        const link = typeof args.id === 'string' && args.id ? ` data-link="${escAttr(args.id)}"` : '';
        const markup = `<g${rankAttrs(z, guard)}${link}>${markEnds(drawn.markup, placed.from, placed.to)}</g>`;
        bag.ink.push(markup);
        bag.inkBounds.push(drawn.box);
        pushLayer(bag, { z, ref: own && ownRef ? ownRef : '', space: 'world', markup });
        const width = drawn.box.maxX - drawn.box.minX;
        const height = drawn.box.maxY - drawn.box.minY;
        rememberBox(bag, [drawn.box.minX, drawn.box.minY, width, height]);
        const body = placed.raw && typeof placed.raw === 'object' && !Array.isArray(placed.raw) ? placed.raw as Record<string, unknown> : {};
        const attrs: Record<string, string> = {};
        if (typeof body.d === 'string') attrs.d = body.d;
        if (typeof body.points === 'string') attrs.points = body.points;
        for (const key of ['x1', 'y1', 'x2', 'y2'] as const) {
          if (typeof body[key] === 'number') attrs[key] = String(body[key]);
        }
        const traced = type === 'line' || type === 'path' || type === 'polyline' || type === 'polygon'
          ? shapeKnots(type, attrs).filter(knot => knot.role === 'anchor').map(knot => {
            const at = mapLocal([knot.x, knot.y], box, fractional(unit), xform);
            return { x: at[0], y: at[1] };
          })
          : undefined;
        const knots = traced?.length
          ? traced
          : type === 'path' ? pathAnchors(drawn.markup.match(/\bd="([^"]*)"/)?.[1] || '') : undefined;
        rememberAnchor(bag, args.id, drawn.box.minX, drawn.box.minY, width, height, knots);
        noteFixed(bag, own && ownRef ? ownRef : '', args.title, 'center', drawn.box.minX + width / 2, drawn.box.minY + height / 2, width, height);
      }
      bag.ghost = outerGhost;
      return;
    }
    if (isFrameBody(doc, { type, args }, bag.library)) {
      bag.ghost = outerGhost;
      return;
    }
    if (behavior.wash && painted.title === undefined && ink?.title) painted.title = ink.title;
    const scene = transformBox(box, box, xform);
    if (behavior.trace) {
      bag.pending.push({ id, args: painted, box: scene, unit: painted.unit || unit, xform, ref: ownRef, own });
      bag.ghost = outerGhost;
      return;
    }
    if (behavior.insert === 'path') {
      placePathHost(id, type, painted, box, unit, xform, bag, depth, ownRef, own);
      bag.ghost = outerGhost;
      return;
    }
    const point = behavior.actor === 'player' || behavior.actor === 'ball'
      || (!behavior.frame && !behavior.fill && behavior.insert !== 'group' && behavior.box !== 'full');
    if (point) {
      placePoint(id, type, painted, scene, painted.unit || unit, xform, bag, ownRef, own);
      bag.ghost = outerGhost;
      return;
    }
    placeCall(id, type, painted, box, unit, xform, behavior.box, bag, depth + 1, ownRef, own, seat);
    bag.ghost = outerGhost;
  };
  for (const genre of GENRES) {
    for (const hit of grouped[genre]) placeItem(genre, hit.item, hit.ref, true);
  }
}

function readMode(doc: SchemaDoc | undefined): PaintMode | undefined {
  return doc?.mode === 'light' || doc?.mode === 'dark' ? doc.mode : undefined;
}

/** `$render.theme` du document, sinon de sa base. */
function modeOf(doc: SchemaDoc | undefined, library: Map<string, LibraryEntry>): PaintMode | undefined {
  const direct = readMode(doc);
  if (direct) return direct;
  if (!doc) return undefined;
  const entry = doc.id ? namedEntry(library, doc.id) : undefined;
  if (entry) {
    const inherited = inheritedValue(entry, library, 'mode');
    if (inherited === 'light' || inherited === 'dark') return inherited;
  }
  let current = library.get(baseId(doc))?.doc;
  for (let depth = 0; current && depth < 8; depth += 1) {
    const mode = readMode(current);
    if (mode) return mode;
    current = library.get(baseId(current))?.doc;
  }
  return undefined;
}

/**
 * Thème d’une vignette : schéma ouvert, puis document, puis terrain cadre ou guide,
 * puis `pitch.full`. Le thème de l’application n’entre pas.
 */
export function previewTheme(doc: SchemaDoc | undefined, library: Map<string, LibraryEntry>, host?: SchemaDoc | null): PaintMode {
  const fromHost = modeOf(host || undefined, library);
  if (fromHost) return fromHost;
  const fromDoc = modeOf(doc, library);
  if (fromDoc) return fromDoc;
  const frame = doc ? layoutFrame(doc, library) : null;
  if (frame) {
    const pitch = modeOf(resolveElement(library, frame.id)?.doc, library);
    if (pitch) return pitch;
  }
  return modeOf(resolveElement(library, 'pitch.full')?.doc, library) || 'dark';
}

function inkLight(color: string): boolean {
  const hex = /^#([0-9a-f]{3,8})$/i.exec(color.trim());
  if (!hex) return color.trim().toLowerCase() === 'white';
  let body = hex[1];
  if (body.length === 3 || body.length === 4) body = [...body.slice(0, 3)].map(channel => channel + channel).join('');
  if (body.length < 6) return false;
  const r = parseInt(body.slice(0, 2), 16);
  const g = parseInt(body.slice(2, 4), 16);
  const b = parseInt(body.slice(4, 6), 16);
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255 >= 0.6;
}

/** Fond et trait d’une vignette de dessin, selon le terrain et le thème résolu. */
export function previewDraw(session: ParamSession, theme: PaintMode): { fill: string; ink: string } {
  const look = pitchLook(session);
  const light = inkLight(look.ink);
  const ink = theme === 'dark' ? (light ? look.ink : '#ffffff') : (light ? '#111827' : look.ink);
  return { fill: look.fill, ink };
}

/** Herbe peinte du terrain, quand il n’est pas rayé. */
function grassFill(doc: SchemaDoc | undefined, params: Record<string, string>, bag: PlaceBag): string {
  if (!doc) return '';
  const entry = entryOf(bag.library, doc);
  const asset = faceOf(entry, params);
  if (!asset?.markup) return '';
  const painted = paintMarkup(asset.markup, entry, asset, {}, params, bag.library, bag.mode, heldOf(bag, entry, leafOf(entry?.id), {}));
  const tag = painted.match(/<[^>]*\bid="grass"[^>]*>/i)?.[0] || '';
  const tagged = tag.match(/\bfill="([^"]+)"/i)?.[1] || '';
  if (tagged && tagged !== 'none') return tagged;
  return painted.match(/\bfill="(#[0-9a-fA-F]{3,8})"/)?.[1] || '';
}

/** Un style est posé dans la session, sous `pitch.styled`. */
function styleOn(bag: PlaceBag): boolean {
  return bag.session.pitch?.styled === '1';
}

/** Pourtour écrit sur le schéma. Celui d’un fichier de terrain laisse passer le style. */
function hostAround(bag: PlaceBag): string {
  const host = bag.host;
  if (!host || host.insert === 'field') return '';
  return typeof host.around === 'string' ? host.around.trim() : '';
}

/** `around` du terrain, y compris celui qu’un demi-terrain retourné ne fait que citer. */
function fieldAround(doc: SchemaDoc | undefined, library: Map<string, LibraryEntry>, depth = 0): string {
  if (!doc || depth > 6) return '';
  if (typeof doc.around === 'string' && doc.around.trim()) return doc.around;
  const frame = frameCall(doc, library);
  if (!frame || frame.id === doc.id) return '';
  return fieldAround(resolveElement(library, frame.id)?.doc, library, depth + 1);
}

/** Fond du schéma : la couleur autour du terrain, sinon la bande principale, sinon l’herbe. */
function fieldColor(doc: SchemaDoc | undefined, params: Record<string, string>, bag: PlaceBag): string {
  const written = hostAround(bag);
  if (written) return written;
  if (styleOn(bag)) {
    const painted = bag.session.pitch?.around || '';
    if (painted) return painted;
  }
  const around = fieldAround(doc, bag.library);
  if (around) return around;
  if (stripeCount(params) >= 2) return params.stripe || STRIPE;
  return grassFill(doc, params, bag) || STRIPE;
}

/** Le terrain décide des bandes et du fond. Le fond reste pour les objets posés à côté. */
/** Un demi-terrain imbriqué n’a souvent pas de z-index. Il suit le terrain qui porte les bandes. */
function fieldDrawZ(bag: PlaceBag, z: number): number {
  return bag.fieldOwner === true && typeof bag.fieldZ === 'number' ? Math.max(z, bag.fieldZ) : z;
}

function claimField(bag: PlaceBag, doc: SchemaDoc | undefined, border: Box, params: Record<string, string>, ref: string, z: number, guard: boolean, element = '', xform: Xform = IDENTITY): () => void {
  const owner = bag.fieldOwner === true;
  const striped = bag.striped === true;
  const fieldZ = bag.fieldZ;
  const fieldElement = bag.fieldElement;
  const fieldParams = bag.fieldParams;
  bag.fieldOwner = true;
  bag.fieldZ = z;
  if (element) bag.fieldElement = element;
  bag.fieldParams = params;
  if (!bag.ground) bag.ground = fieldColor(doc, params, bag);
  const mode = readMode(doc);
  if (mode && !bag.holdMode) bag.mode = mode;
  const count = bandCount(bag) ?? stripeCount(params);
  const solid = styleOn(bag) && count <= 1;
  if (count >= 2 || solid) {
    const pitchLength = sizeOf(doc || {}, bag.library, 0)?.length || border[3];
    const slice = stripeSlice(doc, bag.library, pitchLength);
    const flip = xform.rotate || slice.start > 0;
    paintStripes(bag, border, count >= 2 ? count : 1, params.stripe || STRIPE, params.shade || SHADE, ref, z, guard, slice, flip);
    bag.striped = true;
  }
  return () => {
    bag.fieldOwner = owner;
    bag.striped = striped;
    bag.fieldZ = fieldZ;
    bag.fieldElement = fieldElement;
    bag.fieldParams = fieldParams;
  };
}

function placeDocument(doc: SchemaDoc, box: Box, xform: Xform, mode: 'full' | 'content', bag: PlaceBag, depth: number, own: boolean) {
  if (depth > 8) return;
  const self = entryOf(bag.library, doc);
  const previous = bag.mode;
  if (depth === 0 && !bag.holdMode) {
    const declared = readMode(doc);
    if (declared) bag.mode = declared;
  }
  bag.docs.push(callDefaults(doc));
  let release: (() => void) | undefined;
  try {
    const params = paramsOf(bag, self, leafOf(doc.id), {});
    if (frameCalls(doc.items, bag.library).length > 1) throw new SchemaLayoutError('un groupe n’a qu’un seul terrain');
    if (mode === 'full') {
      const owns = depth === 0 && doc.insert === 'field' && bag.fieldOwner !== true;
      if (owns) release = claimField(bag, doc, box, params, '', 0, false, self?.id || doc.id || '', xform);
      emitDrawing(self, params, box, xform, bag);
      const frame = frameCall(doc, bag.library);
      const guide = !frame && depth === 0 ? guideCall(doc, bag.library) : null;
      const shown = frame || guide;
      if (shown) {
        // Le quart de tour du terrain cadre s’applique à toute la scène, au rendu.
        const { angle: _angle, margin: _margin, width: _width, length: _length, w: _w, h: _h, x: _x, y: _y, ...rest } = shown.args;
        const ref = frame && own ? frame.ref : undefined;
        placeCall(shown.id, shown.type, { ...rest, x: 0, y: 0, w: box[2], h: box[3], unit: 'meters' }, box, 'meters', xform, 'full', bag, depth + 1, ref, false, false);
      }
    }
    placeLists(withItems(doc, bag.library), box, inheritedUnit(doc), { ...xform, lift: liftOf(doc, bag.library) }, bag, depth, own ? '' : undefined, undefined, params);
    if (depth === 0) flushArrows(bag);
  } finally {
    release?.();
    bag.mode = previous;
    bag.docs.pop();
  }
}

function flushArrows(bag: PlaceBag) {
  const waiting = bag.pending.splice(0);
  for (const arrow of waiting) placeArrow(arrow.id, arrow.args, arrow.box, arrow.unit, arrow.xform, bag, arrow.ref, arrow.own);
}

/** Apparence des ballons portés, lue sur l'élément equipement.ball. Les défauts du schéma sont encore là : ils ont été retirés de la pile après la pose. */
function primeBall(bag: PlaceBag) {
  const def = resolveElement(bag.library, 'equipement.ball');
  const params = resolveParams({
    entry: def,
    library: bag.library,
    callType: 'ball',
    parents: bag.parents,
    docs: bag.host ? [...bag.docs, callDefaults(bag.host)] : bag.docs,
    session: bag.session
  });
  const asset = faceOf(def, params);
  const svg = asset
    ? applyParts(asset.markup || '', def, asset, paintFor(def, asset, {}, params, bag.library, bag.mode, heldParams({ entry: def, library: bag.library, callType: 'ball', parents: bag.parents, docs: bag.host ? [...bag.docs, callDefaults(bag.host)] : bag.docs, session: bag.session })), bag.library)
    : '';
  if (svg) bag.ballFace.svg = svg;
  if (asset?.viewBox) bag.ballFace.viewBox = asset.viewBox;
  const extent = realExtent(asset?.size, parsedBox(asset?.viewBox || ''), bag.ppm, bag.thumb);
  const declared = hasDeclaredSize(asset?.size);
  const diameter = declared ? extent.w : ballRadius * 2;
  bag.ballFace.radius = diameter / 2;
  bag.ballFace.real = diameter;
  bag.ballFace.pixels = Boolean(asset?.size?.displayW || asset?.size?.displayH) || undefined;
  bag.ballFace.z = def?.doc?.['z-index'];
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
    ballFace: { svg: '', radius: ballRadius, real: ballRadius * 2 },
    freeBalls: [],
    scripts: new Map(),
    paints: new Map(),
    titleNotes: [],
    mode: 'dark',
    ppm: 0,
    hiddenRefs: new Set()
  };
}

/** Items de l’élément, sinon ceux de sa base. Un dérivé sans `items` reprend le dessin. */
function itemsOf(doc: SchemaDoc | undefined, library: Map<string, LibraryEntry>, depth = 0): ItemSpec[] | undefined {
  if (!doc || depth > 8) return doc?.items;
  if (doc.items?.length) return doc.items;
  const parent = library.get(baseId(doc));
  return parent ? itemsOf(parent.doc, library, depth + 1) : doc.items;
}

function withItems(doc: SchemaDoc, library: Map<string, LibraryEntry>): SchemaDoc {
  const items = itemsOf(doc, library);
  return items === doc.items ? doc : { ...doc, items };
}

function previewCanvas(doc: SchemaDoc, library: Map<string, LibraryEntry>): { width: number; length: number } | null {
  let current: SchemaDoc | undefined = doc;
  for (let depth = 0; current && depth < 8; depth += 1) {
    const width = num(current['preview-w'], 0);
    const height = num(current['preview-h'], 0);
    if (width > 0 && height > 0) return { width, length: height };
    current = library.get(baseId(current))?.doc;
  }
  return null;
}

/** Rectangle de pose des compositions relatives. Il ne cadre plus la vignette. */
function layoutCanvas(doc: SchemaDoc, library: Map<string, LibraryEntry>): { width: number; length: number } {
  const written = previewCanvas(doc, library);
  if (written) return written;
  let current: SchemaDoc | undefined = doc;
  for (let depth = 0; current && depth < 8; depth += 1) {
    const unit = inheritedUnit(current);
    if (unit === 'relative' || unit === 'fill') {
      const id = current.id || '';
      const base = baseId(current);
      if (id === 'formation' || id.startsWith('formation.') || base === 'formation' || base.startsWith('formation.')) {
        return { width: 12, length: 16 };
      }
      return { width: 8, length: 6 };
    }
    current = library.get(baseId(current))?.doc;
  }
  const path = previewPath(doc, library);
  if (path) {
    return {
      width: Math.max(1, Math.max(path.p.x, path.to.x) + 1),
      length: Math.max(1, Math.max(path.p.y, path.to.y) + 1)
    };
  }
  return { width: 1, length: 1 };
}

function meterPoint(value: unknown): { x: number; y: number } | null {
  if (!value || typeof value !== 'object') return null;
  const point = value as { x?: unknown; y?: unknown };
  if (typeof point.x !== 'number' || !Number.isFinite(point.x) || typeof point.y !== 'number' || !Number.isFinite(point.y)) return null;
  return { x: point.x, y: point.y };
}

/** `$preview.scale` du document, sinon de sa base. Absent ou 1 : taille `$preview` de l’objet. */
function previewScale(doc: SchemaDoc | undefined, library: Map<string, LibraryEntry>): number {
  let current = doc;
  for (let depth = 0; current && depth < 8; depth += 1) {
    const value = current['preview-scale'];
    if (typeof value === 'number' && Number.isFinite(value) && value > 0) return value;
    current = library.get(baseId(current))?.doc;
  }
  return 1;
}

function previewPath(doc: SchemaDoc, library: Map<string, LibraryEntry>): { p: { x: number; y: number }; to: { x: number; y: number } } | null {
  let start: { x: number; y: number } | null = null;
  let end: { x: number; y: number } | null = null;
  let current: SchemaDoc | undefined = doc;
  for (let depth = 0; current && depth < 8; depth += 1) {
    if (!start) start = meterPoint(current['preview-p']);
    if (!end) end = meterPoint(current['preview-to']);
    if (start && end) return { p: start, to: end };
    current = library.get(baseId(current))?.doc;
  }
  return null;
}

function pitchLook(session: ParamSession): { fill: string; around: string; ink: string } {
  const pitch = session.pitch || {};
  return {
    fill: pitch.stripe || '#72a653',
    around: pitch.around || '#6d7e50',
    ink: pitch.ink || '#ffffff'
  };
}

function paramCall(type: string, params: Record<string, string>, bag: PlaceBag): string {
  const dot = type.lastIndexOf('.');
  const leaf = dot < 0 ? type : type.slice(dot + 1);
  if (!leaf.startsWith('$') || leaf.length < 2) return type;
  const key = leaf.slice(1);
  const value = params[key] || bag.parents.find(frame => frame[key])?.[key] || '';
  if (!value) return type;
  return dot < 0 ? value : `${type.slice(0, dot)}.${value}`;
}

function hostField(bag: PlaceBag, name: string): unknown {
  if (!bag.pose || !name) return undefined;
  return (bag.pose.args as Record<string, unknown>)[name];
}

function hostWorld(bag: PlaceBag, name: string): { x: number; y: number } | null {
  const pose = bag.pose;
  if (!pose) return null;
  const value = hostField(bag, name);
  const end = arrowEnd(value, pose.box, fractional(pose.args.unit || pose.unit), pose.xform, bag);
  if (end) return { x: end[0], y: end[1] };
  const spot = pointOf(value);
  if (!spot) return null;
  const mapped = mapLocal(spot, pose.box, fractional(pose.args.unit || pose.unit), pose.xform);
  return { x: mapped[0], y: mapped[1] };
}

function localOfHost(world: { x: number; y: number }, box: Box, relative: boolean, xform: Xform): { x: number; y: number } {
  const local = localOfWorld(world, box, relative, xform);
  if (local) return local;
  if (relative && box[2] && box[3]) {
    const [dx, dy] = liftAt(xform, box, true);
    return { x: (world.x - box[0] - dx) / box[2], y: (world.y - box[1] - dy) / box[3] };
  }
  return { x: world.x - box[0], y: world.y - box[1] };
}

/** `$at` pose l’objet sur l’hôte. Un nom cite un champ. Un point est en unités de l’hôte. */
function bindHost(args: CallArgs, bag: PlaceBag, box: Box, unit: Unit, xform: Xform): CallArgs {
  const at = args.$at;
  if (at === undefined) return args;
  if (typeof at === 'string') {
    const world = hostWorld(bag, at);
    if (!world) return args;
    const local = localOfHost(world, box, fractional(unit), xform);
    return { ...args, x: local.x, y: local.y };
  }
  if (at && typeof at === 'object') {
    return { ...args, x: num(at.x), y: num(at.y) };
  }
  return args;
}

function pathReach(def: LibraryEntry | undefined, library: Map<string, LibraryEntry>, _box: Box): number {
  const path = def ? previewPath(def.doc, library) : null;
  if (path) {
    const reach = Math.hypot(path.to.x - path.p.x, path.to.y - path.p.y);
    if (reach > 0) return reach;
  }
  return 3;
}

function noteTitle(bag: PlaceBag, note: TitleNote) {
  if (!note.ref || !note.text) return;
  bag.titleNotes.push(note);
}

function noteFixed(bag: PlaceBag, ref: string, value: unknown, seat: TitleSeat, x: number, y: number, w = 0, h = 0, radius = 0) {
  const title = readTitle(value);
  if (!title || !ref) return;
  noteTitle(bag, { ref, ...title, seat, follow: { kind: 'fixed', x, y, w, h, radius } });
}

function noteArrow(bag: PlaceBag, ref: string, value: unknown, at: 'mid' | 'start' | 'end' | 'via', index: number, x: number, y: number) {
  const title = readTitle(value);
  if (!title || !ref) return;
  noteTitle(bag, { ref, ...title, seat: 'center', follow: { kind: 'arrow', ref: ref.split('@')[0], at, index, x, y } });
}

function cornerMarks([left, bottom, width, length]: Box, boundary: string, library: Map<string, LibraryEntry>, ppm: number): PlacedMark[] {
  if (!boundary) return [];
  let entry: LibraryEntry | undefined;
  for (const item of library.values()) {
    if ((item.id === boundary || item.name === boundary || item.id === qualify('equipement', boundary)) && item.svgs.length) {
      entry = item;
      break;
    }
  }
  const face = faceOf(entry, {});
  const svg = face?.markup || '';
  if (!svg) return [];
  const viewBox = face?.viewBox;
  const right = left + width;
  const top = bottom + length;
  const extent = realExtent(face?.size, parsedBox(viewBox || ''), ppm);
  const pixels = Boolean(face?.size?.displayW || face?.size?.displayH) || undefined;
  const spots: [number, number][] = [[left, bottom], [right, bottom], [left, top], [right, top]];
  return spots.map(([x, y]) => ({ svg, viewBox, x, y, ux: extent.ux, uy: extent.uy, w: extent.w, h: extent.h, pixels }));
}
/** Mètres par unité du tracé. La hauteur réelle, en pixels ou en mètres, fixe l'épaisseur, l'onde et la pointe. */
function arrowUnit(asset: SvgAsset | undefined, ppm: number): number {
  if (!asset) return 1;
  const box = parsedBox(asset.viewBox || '');
  const extent = realExtent(asset.size, box, ppm);
  return box && box.h > 0 ? extent.h / box.h : 1;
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
function trackArrow(library: Map<string, LibraryEntry>, arrow: ArrowMark, span: number, host: SchemaDoc, presetDoc?: SchemaDoc, mode: PaintMode = 'dark', ppm = 0): ArrowMark {
  const hidden = arrow.arrow === 'none';
  const presetId = presetIdOf(arrow);
  const preset = presetDoc ?? resolveElement(library, presetId)?.doc;
  const asset = faceOf(resolveElement(library, preset?.id || presetId), {})
    || faceOf(resolveElement(library, 'arrow'), {});
  if (routeOf(arrow) < 0.05 || (!hidden && !asset)) return arrow;
  const factor = arrowUnit(asset, ppm);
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
    const entry = resolveElement(library, preset?.id || presetId);
    const resolved = paintFor(entry, asset, {}, {}, library, mode);
    const width = round3((arrow.width ?? spec?.width ?? asNum(resolved.thickness ?? params?.width, 0.1)) * factor);
    const values: Record<string, string | undefined> = {
      ...resolved,
      thickness: String(width),
      width: String(width),
      head
    };
    const ink = arrow.ink ?? spec?.ink ?? (resolved.ink !== undefined ? String(resolved.ink) : undefined);
    const dash = arrow.dash ?? spec?.dash ?? (resolved.dash !== undefined ? String(resolved.dash) : undefined);
    if (ink) values.ink = ink;
    const painted = paintDash(dash, width, factor);
    if (painted) values.dash = painted;
    const svg = applyParts(paintArrow(asset.markup, path.d, values), entry, asset, values, library);
    return { ...kept, head, svg, world: true, angle: 0 };
  } catch (err) {
    if (!(err instanceof TrajectoryError)) throw err;
    return arrow;
  }
}

/** Rayon du jeton tel qu’il est dessiné, en mètres de scène. */
function tokenRadius(player: PlacedPlayer): number {
  return player.radius ?? playerTokenRadius;
}

/** Longueur de pointe qui dépasse la fin du trait. Le marqueur est celui du dessin de flèche. */
function headPast(arrow: ArrowMark, library: Map<string, LibraryEntry>, span: number, host: SchemaDoc, ppm = 0): number {
  const presetId = presetIdOf(arrow);
  const preset = resolveElement(library, presetId)?.doc;
  const asset = faceOf(resolveElement(library, preset?.id || presetId), {})
    || faceOf(resolveElement(library, 'arrow'), {});
  if (!asset) return 0;
  const spec = preset?.trace ?? preset?.trajectory;
  const head = arrow.head ?? spec?.head ?? 'end';
  if (head !== 'end' && head !== 'both') return 0;
  const factor = arrowUnit(asset, ppm);
  const params = { ...(asset.params || {}), ...(preset?.params || {}) };
  const width = (arrow.width ?? spec?.width ?? asNum(params.thickness ?? params.width, 0.1)) * factor;
  const markup = asset.markup || '';
  const refX = Number(markup.match(/\brefX="([\d.]+)"/)?.[1]);
  const markerWidth = Number(markup.match(/\bmarkerWidth="([\d.]+)"/)?.[1]);
  const markerBox = Number(markup.match(/\bviewBox="0 0 ([\d.]+)/)?.[1]);
  if (!(width > 0) || !(refX > 0) || !(markerWidth > 0) || !(markerBox > refX)) return 0;
  return width * markerWidth * (markerBox - refX) / markerBox;
}

function lastSpot(arrow: ArrowMark): { x: number; y: number } {
  const via = arrow.via || [];
  for (let index = via.length - 1; index >= 0; index -= 1) {
    const spot = via[index];
    if (typeof spot.x === 'number' && typeof spot.y === 'number') return { x: spot.x, y: spot.y };
  }
  return { x: arrow.x1, y: arrow.y1 };
}

/**
 * La cible reste le centre du joueur. Le trait s'arrête au contour,
 * pour que la pointe et la poignée restent visibles.
 */
function clearToken(arrow: ArrowMark, players: PlacedPlayer[], span: number, library: Map<string, LibraryEntry>, host: SchemaDoc, ppm: number): ArrowMark {
  if (arrow.kind !== 'pass' && arrow.kind !== 'shoot') return arrow;
  const who = players.find(player => Math.hypot(player.x - arrow.x2, player.y - arrow.y2) < 0.08);
  if (!who) return arrow;
  const gap = tokenRadius(who) + headPast(arrow, library, span, host, ppm);
  const prev = lastSpot(arrow);
  const dx = arrow.x2 - prev.x;
  const dy = arrow.y2 - prev.y;
  const len = Math.hypot(dx, dy);
  if (!(len > 0.2) || !(gap > 0)) return arrow;
  const keep = Math.max(len - gap, Math.min(0.4, len * 0.45));
  if (keep > len - 0.02) return arrow;
  const scale = keep / len;
  return { ...arrow, x2: prev.x + dx * scale, y2: prev.y + dy * scale };
}

/** Identité de jeu : le chemin YAML, jamais le numéro. */
function playKeyOf(player: { ref?: string; id: string }, index: number): string {
  return player.ref || `${player.id}#${index}`;
}

function actionMarks(actions: ResolvedAction[], paints: Map<string, ActionPaint>, players: PlacedPlayer[], time: number, showPast: boolean): ArrowMark[] {
  const seen = new Set<string>();
  return actions.flatMap(action => {
    const past = action.end <= time + 1e-6;
    if (past && !showPast) {
      seen.add(action.playerId);
      return [];
    }
    const lead = !seen.has(action.playerId) && !past;
    seen.add(action.playerId);
    const paint = paints.get(action.ref) || {};
    const who = players.find((player, index) => playKeyOf(player, index) === action.playerId);
    const link = who?.id || action.playerId;
    const mark: ArrowMark = {
      x1: action.from.x,
      y1: action.from.y,
      x2: action.to.x,
      y2: action.to.y,
      kind: action.kind,
      via: action.via.length ? action.via : undefined,
      start: 'player',
      actor: link,
      fromLink: lead ? link : undefined,
      fromAt: lead ? 'c' : undefined,
      boundEnd: action.tied === true || action.received === 'end' || action.met === 'end',
      anchorId: action.id,
      ref: action.ref,
      invalid: action.invalid,
      z: 3,
      arrow: paint.arrow,
      wave: paint.wave,
      amp: paint.amp,
      phase: paint.phase,
      side: paint.side,
      taper: paint.taper,
      neck: paint.neck,
      width: paint.width,
      dash: paint.dash,
      head: paint.head,
      curve: paint.curve,
      motif: paint.motif,
      ink: action.invalid && !paint.ink ? '#b42318' : paint.ink,
      ox: who?.ox,
      oy: who?.oy,
      sx: who?.sx,
      sy: who?.sy,
      relative: who?.relative
    };
    return [mark];
  });
}

/** Conduite ou course en cours, ou tout juste finie si rien n’a commencé après. */
function carryRide(actions: ResolvedAction[], carrier: string, time: number): ResolvedAction | null {
  const live = actions.find(action =>
    action.playerId === carrier
    && (action.kind === 'run' || action.kind === 'dribble')
    && time + 1e-6 >= action.start
    && time < action.end - 1e-9
  );
  if (live) return live;
  const done = [...actions].reverse().find(action =>
    action.playerId === carrier
    && (action.kind === 'run' || action.kind === 'dribble')
    && time + 1e-6 >= action.end
  );
  if (!done) return null;
  const followed = actions.some(action =>
    action.playerId === carrier
    && action.index > done.index
    && time + 1e-6 >= action.start
  );
  return followed ? null : done;
}

/** Point assez loin devant le joueur pour que l’écart porté reste entier. */
function aheadOf(who: { x: number; y: number }, action: ResolvedAction, gap: number): { x: number; y: number } {
  const from = action.via.length ? action.via[action.via.length - 1] : action.from;
  const dx = who.x - from.x;
  const dy = who.y - from.y;
  const len = Math.hypot(dx, dy);
  const reach = gap / 0.45 + 1;
  if (len < 1e-4) return { x: who.x + reach, y: who.y };
  return { x: who.x + (dx / len) * reach, y: who.y + (dy / len) * reach };
}

/** Ballon porté : décalé du jeton vers la cible de l'action en cours. */
function sampleBall(item: SampleBall, bag: PlaceBag, actions: ResolvedAction[], time: number, span: number): PlacedBall {
  const free = item.ref ? bag.freeBalls.find(ball => ball.ref === item.ref) : undefined;
  const radius = free?.radius ?? bag.ballFace.radius;
    const face: BallFace = free
    ? { svg: free.svg, viewBox: free.viewBox, radius, radiusY: free.radiusY, real: free.real ?? radius * 2, fit: free.fit, pixels: free.pixels, z: free.z, guard: free.guard }
    : bag.ballFace;
  let x = item.x;
  let y = item.y;
  let stack = face.z;
  const leaving = !item.carrier
    ? actions.find(action =>
      (action.kind === 'pass' || action.kind === 'shoot')
      && time <= action.start + 1e-6
      && Math.hypot(item.x - action.from.x, item.y - action.from.y) < 0.05)
    : undefined;
  const carrier = item.carrier || leaving?.playerId;
  if (carrier) {
    const who = bag.players.find((player, index) => playKeyOf(player, index) === carrier);
    const next = actions.find(action => action.playerId === carrier && action.end > time)
      || [...actions].reverse().find(action => action.playerId === carrier);
    if (who) {
      const playerR = who.radius ?? playerTokenRadius;
      const ballR = face.radius;
      const gap = ballOnPlayer(playerR, ballR);
      stack = Math.max(face.z ?? 0, (who.z ?? 0) + 1);
      const riding = carryRide(actions, carrier, time);
      let aim = next?.to || leaving?.to;
      if (riding && aim && Math.hypot(aim.x - riding.to.x, aim.y - riding.to.y) < 0.25 && Math.hypot(aim.x - who.x, aim.y - who.y) < gap / 0.45) {
        aim = aheadOf(who, riding, gap);
      }
      if (aim) {
        const beside = ballBeside(who.x, who.y, aim.x, aim.y, gap);
        x = beside.x;
        y = beside.y;
      } else {
        const facing = ((who.angle || 0) * Math.PI) / 180;
        x = who.x - Math.sin(facing) * gap;
        y = who.y + Math.cos(facing) * gap;
      }
    }
  }
  return facedBall(bag.ballFace, x, y, {
    ...(free || {}),
    svg: face.svg,
    viewBox: face.viewBox,
    radius: face.radius,
    radiusY: face.radiusY,
    real: face.real,
    fit: face.fit,
    z: stack,
    guard: face.guard,
    x,
    y
  });
}

function writtenDisplay(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : undefined;
}

/** `$display` d'un schéma ou d'un terrain. Sur un objet, ces champs sont sa taille en pixels, pas le rectangle. */
function pageDisplay(doc: SchemaDoc): { width?: number; height?: number } | undefined {
  if (doc.type && doc.type !== 'pitch') return undefined;
  const width = writtenDisplay(doc['display-w']);
  const height = writtenDisplay(doc['display-h']);
  if (width === undefined && height === undefined) return undefined;
  return { width, height };
}

function pitchRect(doc: SchemaDoc, library: Map<string, LibraryEntry>): { width?: number; height?: number } | undefined {
  const frame = layoutFrame(doc, library);
  if (!frame) return undefined;
  const entry = resolveElement(library, frame.id);
  const width = writtenDisplay(inheritedValue(entry, library, 'display-w'));
  const height = writtenDisplay(inheritedValue(entry, library, 'display-h'));
  if (width === undefined && height === undefined) return undefined;
  return { width, height };
}

function hostScale(doc: SchemaDoc, library: Map<string, LibraryEntry>, widthM: number, lengthM: number, base?: DisplaySize): SceneDisplay {
  return displayScale(resolveDisplay(base, pitchRect(doc, library), pageDisplay(doc)), widthM, lengthM);
}

export function buildScene(
  doc: SchemaDoc,
  library: Map<string, LibraryEntry>,
  time = 0,
  session: ParamSession | number = {},
  speed?: Partial<ActionSpeed>,
  mode: PaintMode = 'dark',
  thumb = false,
  display?: DisplaySize,
  holdMode = false,
  picks = false
): Scene {
  const clock = typeof time === 'number' && Number.isFinite(time) ? Math.max(0, time) : 0;
  const params: ParamSession = session && typeof session === 'object' ? session : {};
  const frame = frameSize(doc, library);
  const turn = pitchQuarter(layoutFrame(doc, library)?.args.angle);
  const scale = hostScale(doc, library, frame.width, frame.length, display);
  const bag = emptyBag(library, frame.length, params);
  bag.mode = mode;
  bag.holdMode = holdMode;
  bag.thumb = thumb;
  bag.picks = picks;
  bag.host = doc;
  bag.ppm = scale.ppm;
  const origin = pitchOrigin(doc, library);
  const field: Box = [-origin.x, -origin.y, frame.width, frame.length];
  bag.frame = field;
  bag.marks.push(...cornerMarks(field, frame.boundary, library, scale.ppm));
  placeDocument(doc, field, IDENTITY, 'full', bag, 0, true);
  const span = Math.max(frame.width, frame.length);
  const played = settlePlay(bag, doc, library, clock, span, paceOf(paceOf(ACTION_SPEED, speed), doc.speed));
  return {
    ...(turn === 90 ? { turn } : {}),
    width: frame.width,
    length: frame.length,
    margin: frame.margin,
    pitchX: origin.x,
    pitchY: origin.y,
    drawing: bag.drawings.join(''),
    layers: bag.layers,
    library,
    ink: bag.ink.join(''),
    inkBounds: bag.inkBounds,
    zones: bag.zones,
    players: bag.players,
    marks: bag.marks,
    arrows: played.arrows,
    balls: played.balls,
    duration: played.duration,
    ground: bag.ground,
    titles: finishTitles(bag, played.arrows, doc, frame.width, frame.length, origin.x, origin.y),
    display: scale,
    hiddenRefs: bag.hiddenRefs
  };
}

function titleSpot(note: TitleNote, bag: PlaceBag, arrows: ArrowMark[]): { x: number; y: number; w: number; h: number; radius: number } | null {
  const follow = note.follow;
  if (follow.kind === 'fixed') return { x: follow.x, y: follow.y, w: follow.w, h: follow.h, radius: follow.radius };
  if (follow.kind === 'player') {
    const player = bag.players.find(item => item.ref === follow.ref);
    if (!player) return null;
    return { x: player.x, y: player.y, w: 0, h: 0, radius: player.radius ?? playerTokenRadius };
  }
  const arrow = arrows.find(item => item.ref === follow.ref);
  if (!arrow) return { x: follow.x, y: follow.y, w: 0, h: 0, radius: 0 };
  if (follow.at === 'start') return { x: arrow.x1, y: arrow.y1, w: 0, h: 0, radius: 0 };
  if (follow.at === 'end') return { x: arrow.x2, y: arrow.y2, w: 0, h: 0, radius: 0 };
  if (follow.at === 'via') {
    const spot = arrow.via?.[follow.index];
    if (spot && typeof spot.x === 'number' && typeof spot.y === 'number') return { x: spot.x, y: spot.y, w: 0, h: 0, radius: 0 };
    return { x: follow.x, y: follow.y, w: 0, h: 0, radius: 0 };
  }
  if (arrow.pointAt) {
    const mid = arrow.pointAt(0.5);
    return { x: mid.x, y: mid.y, w: 0, h: 0, radius: 0 };
  }
  return { x: (arrow.x1 + arrow.x2) / 2, y: (arrow.y1 + arrow.y2) / 2, w: 0, h: 0, radius: 0 };
}

function finishTitles(bag: PlaceBag, arrows: ArrowMark[], doc: SchemaDoc, width: number, length: number, pitchX = 0, pitchY = 0): PlacedTitle[] {
  const page = readTitle(doc.title);
  const notes = page
    ? [...bag.titleNotes, {
      ref: 'page',
      text: page.text,
      dx: page.dx,
      dy: page.dy,
      seat: 'center' as const,
      follow: { kind: 'fixed' as const, x: -pitchX + width / 2, y: -pitchY + length / 2, w: width, h: length, radius: 0 }
    }]
    : bag.titleNotes;
  const out: PlacedTitle[] = [];
  for (const note of notes) {
    const spot = titleSpot(note, bag, arrows);
    if (!spot) continue;
    out.push({ ref: note.ref, text: note.text, dx: note.dx, dy: note.dy, seat: note.seat, ...spot });
  }
  return out;
}

function settlePlay(bag: PlaceBag, doc: SchemaDoc, library: Map<string, LibraryEntry>, time: number, span: number, speed: ActionSpeed) {
  primeBall(bag);
  const play = resolvePlay(
    bag.players.map((player, index) => ({
      id: playKeyOf(player, index),
      team: player.team,
      name: player.name || '',
      x: player.x,
      y: player.y,
      ball: player.ball === true,
      actions: bag.scripts.get(player.ref || '') || bag.scripts.get(player.id) || []
    })),
    bag.freeBalls.map(ball => ({ x: ball.x, y: ball.y, ref: ball.ref })),
    speed
  );
  const sample = play.sampleAt(time);
  bag.players.forEach((player, index) => {
    const at = sample.players[index];
    if (at) {
      player.x = at.x;
      player.y = at.y;
    }
    const id = playKeyOf(player, index);
    const end = play.actions.reduce((max, action) => action.playerId === id ? Math.max(max, action.end) : max, 0);
    player.owns = play.holdsAfter(id, end);
  });
  const rides = actionMarks(play.actions, bag.paints, bag.players, time, doc.past === true);
  const drawn = bag.arrows.map(arrow => trackArrow(library, arrow, span, doc, undefined, bag.mode, bag.ppm));
  const painted = rides
    .map(arrow => trackArrow(library, clearToken(arrow, bag.players, span, library, doc, bag.ppm), span, doc, undefined, bag.mode, bag.ppm));
  return {
    arrows: [...drawn, ...painted],
    balls: sample.balls.map(item => sampleBall(item, bag, play.actions, time, span)),
    duration: play.duration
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

function markFrame(mark: PlacedMark, u: number): string {
  if (!mark.ref) return '';
  const pad = chrome.pad * u;
  let x: number;
  let y: number;
  let w: number;
  let h: number;
  if (mark.box && mark.w && mark.h) {
    const frame = frameOfSize(mark.box, mark.w, mark.h);
    x = frame.x - pad;
    y = frame.y - pad;
    w = frame.w + pad * 2;
    h = frame.h + pad * 2;
  } else {
    const box = markExtent(mark.svg);
    const ux = mark.ux ?? 1;
    const uy = mark.uy ?? 1;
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

interface Affine {
  a: number;
  b: number;
  c: number;
  d: number;
  e: number;
  f: number;
}

function identity(): Affine {
  return { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };
}

function multiply(left: Affine, right: Affine): Affine {
  return {
    a: left.a * right.a + left.c * right.b,
    b: left.b * right.a + left.d * right.b,
    c: left.a * right.c + left.c * right.d,
    d: left.b * right.c + left.d * right.d,
    e: left.a * right.e + left.c * right.f + left.e,
    f: left.b * right.e + left.d * right.f + left.f
  };
}

/** Liste SVG, de gauche à droite : la fonction de droite s’applique d’abord. */
function readTransform(raw: string | undefined): Affine {
  let next = identity();
  if (!raw) return next;
  const re = /(matrix|translate|scale|rotate)\s*\(([^)]*)\)/gi;
  let hit: RegExpExecArray | null;
  while ((hit = re.exec(raw))) {
    const nums = hit[2].trim().split(/[\s,]+/).map(Number).filter(value => Number.isFinite(value));
    const kind = hit[1].toLowerCase();
    let step = identity();
    if (kind === 'matrix' && nums.length >= 6) {
      step = { a: nums[0], b: nums[1], c: nums[2], d: nums[3], e: nums[4], f: nums[5] };
    } else if (kind === 'translate') {
      step.e = nums[0] || 0;
      step.f = nums[1] || 0;
    } else if (kind === 'scale') {
      step.a = nums[0] || 1;
      step.d = nums.length > 1 ? nums[1] : step.a;
    } else if (kind === 'rotate' && nums.length) {
      const rad = nums[0] * Math.PI / 180;
      const cos = Math.cos(rad);
      const sin = Math.sin(rad);
      step = { a: cos, b: sin, c: -sin, d: cos, e: 0, f: 0 };
      if (nums.length >= 3) {
        const around = { a: 1, b: 0, c: 0, d: 1, e: nums[1], f: nums[2] };
        const back = { a: 1, b: 0, c: 0, d: 1, e: -nums[1], f: -nums[2] };
        step = multiply(multiply(around, step), back);
      }
    }
    next = multiply(next, step);
  }
  return next;
}

function mapAffine(m: Affine, x: number, y: number): [number, number] {
  return [m.a * x + m.c * y + m.e, m.b * x + m.d * y + m.f];
}

function spread(m: Affine): number {
  return Math.max(Math.hypot(m.a, m.b), Math.hypot(m.c, m.d), 1);
}

/** Enveloppe du dessin, transforms des groupes comprises. */
function markExtent(svg: string): { minX: number; minY: number; maxX: number; maxY: number } | null {
  const xs: number[] = [];
  const ys: number[] = [];
  let ink = 0;
  const stack: Affine[] = [identity()];
  const tags = /<([A-Za-z][\w:.-]*)\b([^<>]*?)\/?>|<\/([A-Za-z][\w:.-]*)>/gi;
  let match: RegExpExecArray | null;
  while ((match = tags.exec(svg))) {
    if (match[3]) {
      if (stack.length > 1) stack.pop();
      continue;
    }
    const tag = match[1].toLowerCase();
    const attrs = attrMap(match[2]);
    const self = match[0].endsWith('/>');
    const local = multiply(stack[stack.length - 1], readTransform(attrs.transform));
    if ((tag === 'g' || tag === 'svg') && !self) stack.push(local);
    const add = (x: number, y: number) => {
      const [px, py] = mapAffine(local, x, y);
      if (Number.isFinite(px) && Number.isFinite(py)) {
        xs.push(px);
        ys.push(py);
      }
    };
    if (tag === 'rect') {
      const x = num(Number(attrs.x));
      const y = num(Number(attrs.y));
      add(x, y);
      add(x + num(Number(attrs.width)), y + num(Number(attrs.height)));
    } else if (tag === 'polygon' || tag === 'polyline') {
      const points = (attrs.points || '').trim().split(/[\s,]+/).map(Number);
      for (let i = 0; i + 1 < points.length; i += 2) add(points[i], points[i + 1]);
    } else if (tag === 'circle') {
      const radius = num(Number(attrs.r));
      add(num(Number(attrs.cx)) - radius, num(Number(attrs.cy)) - radius);
      add(num(Number(attrs.cx)) + radius, num(Number(attrs.cy)) + radius);
    } else if (tag === 'ellipse') {
      const rx = num(Number(attrs.rx));
      const ry = num(Number(attrs.ry));
      add(num(Number(attrs.cx)) - rx, num(Number(attrs.cy)) - ry);
      add(num(Number(attrs.cx)) + rx, num(Number(attrs.cy)) + ry);
    } else if (tag === 'line') {
      add(num(Number(attrs.x1)), num(Number(attrs.y1)));
      add(num(Number(attrs.x2)), num(Number(attrs.y2)));
    }
    const stroke = Number(attrs['stroke-width']);
    if (stroke > 0) ink = Math.max(ink, (stroke / 2) * spread(local));
  }
  if (!xs.length) return null;
  return { minX: Math.min(...xs) - ink, minY: Math.min(...ys) - ink, maxX: Math.max(...xs) + ink, maxY: Math.max(...ys) + ink };
}

function frameOf(scene: Scene): { left: number; right: number; top: number; bottom: number } {
  const room = scene.margin || 0;
  if (scene.tight) return { left: room, right: room, top: room, bottom: room };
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
    const ux = mark.ux ?? 1;
    const uy = mark.uy ?? 1;
    const angle = (mark.angle || 0) * Math.PI / 180;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    for (const [sx, sy] of [[box.minX, box.minY], [box.maxX, box.minY], [box.minX, box.maxY], [box.maxX, box.maxY]] as [number, number][]) {
      const px = sx * ux;
      const py = -(sy * uy);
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
  for (const ball of scene.balls) cover(ball.x, ball.y, ball.radius || 0);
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

const PREVIEW_PAD = 0.08;

function wrapShift(markup: string, dx: number, dy: number): string {
  return markup ? `<g transform="translate(${dx} ${dy})">${markup}</g>` : markup;
}

function shiftPlayed(arrows: ArrowMark[], balls: PlacedBall[], dx: number, dy: number) {
  for (const arrow of arrows) {
    arrow.x1 += dx;
    arrow.y1 += dy;
    arrow.x2 += dx;
    arrow.y2 += dy;
    for (const spot of arrow.via || []) {
      if (typeof spot.x === 'number') spot.x += dx;
      if (typeof spot.y === 'number') spot.y += dy;
    }
  }
  for (const ball of balls) {
    ball.x += dx;
    ball.y += dy;
  }
}

function shiftBag(bag: PlaceBag, dx: number, dy: number) {
  if (!dx && !dy) return;
  bag.drawings = bag.drawings.map(markup => wrapShift(markup, dx, dy));
  bag.ink = bag.ink.map(markup => wrapShift(markup, dx, dy));
  bag.layers = bag.layers.map(layer => ({ ...layer, markup: wrapShift(layer.markup, dx, dy) }));
  for (const mark of bag.marks) {
    mark.x += dx;
    mark.y += dy;
  }
  for (const player of bag.players) {
    player.x += dx;
    player.y += dy;
  }
  for (const ball of bag.freeBalls) {
    ball.x += dx;
    ball.y += dy;
  }
  for (const arrow of bag.arrows) {
    arrow.x1 += dx;
    arrow.y1 += dy;
    arrow.x2 += dx;
    arrow.y2 += dy;
    for (const spot of arrow.via || []) {
      if (typeof spot.x === 'number') spot.x += dx;
      if (typeof spot.y === 'number') spot.y += dy;
    }
  }
  for (const zone of bag.zones) {
    zone.x += dx;
    zone.y += dy;
  }
  for (const box of bag.inkBounds) {
    box.minX += dx;
    box.maxX += dx;
    box.minY += dy;
    box.maxY += dy;
  }
  for (const note of bag.titleNotes) {
    if (note.follow.kind === 'fixed' || note.follow.kind === 'arrow') {
      note.follow.x += dx;
      note.follow.y += dy;
    }
  }
}

function bagBounds(bag: PlaceBag, arrows: ArrowMark[], balls: PlacedBall[]): { minX: number; minY: number; maxX: number; maxY: number } | null {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  const cover = (x: number, y: number, pad = 0) => {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    minX = Math.min(minX, x - pad);
    minY = Math.min(minY, y - pad);
    maxX = Math.max(maxX, x + pad);
    maxY = Math.max(maxY, y + pad);
  };
  for (const mark of bag.marks) {
    const box = markSceneBox(mark);
    if (box) {
      cover(box.minX, box.minY);
      cover(box.maxX, box.maxY);
    } else cover(mark.x, mark.y);
  }
  for (const player of bag.players) cover(player.x, player.y, player.radius || playerTokenRadius);
  for (const zone of bag.zones) {
    cover(zone.x, zone.y);
    cover(zone.x + zone.w, zone.y + zone.h);
  }
  for (const arrow of arrows) {
    cover(arrow.x1, arrow.y1);
    cover(arrow.x2, arrow.y2);
    for (const spot of arrow.via || []) {
      if (typeof spot.x === 'number' && typeof spot.y === 'number') cover(spot.x, spot.y);
    }
  }
  for (const ball of balls) cover(ball.x, ball.y, ball.radius || ballRadius);
  for (const box of bag.inkBounds) {
    cover(box.minX, box.minY);
    cover(box.maxX, box.maxY);
  }
  if (!Number.isFinite(minX)) return null;
  return { minX, minY, maxX, maxY };
}

/** Forme sans terrain : objets dans le repère du fichier, sans rectangle. */
function piecesScene(doc: SchemaDoc, library: Map<string, LibraryEntry>, session: ParamSession = {}, speed?: Partial<ActionSpeed>, mode: PaintMode = 'dark', thumb = false, display?: DisplaySize, picks = false): Scene {
  const frame = frameSize(doc, library);
  const scale = hostScale(doc, library, frame.width, frame.length, display);
  const canvas = layoutCanvas(doc, library);
  const sample = composePieces(doc, library, canvas.width, canvas.length, session, mode, thumb, scale.ppm, picks);
  const relative = canvas.width !== 1 || canvas.length !== 1 || Boolean(previewCanvas(doc, library) || previewPath(doc, library));
  const span = spanOf(sample);
  const reach = reachOf(sample);
  const side = !relative && span > 0.001 ? Math.max(1, reach * 3 / span) : canvas.width === 1 && canvas.length === 1 ? Math.max(1, reach * 2) : 0;
  const bag = side > 1 ? composePieces(doc, library, side, side, session, mode, thumb, scale.ppm, picks) : sample;
  const played = settlePlay(bag, doc, library, 0, Math.max(canvas.width, canvas.length, side, 1), paceOf(paceOf(ACTION_SPEED, speed), doc.speed));
  const bounds = bagBounds(bag, played.arrows, played.balls);
  const rawW = bounds ? Math.max(bounds.maxX - bounds.minX, 0.05) : Math.max(canvas.width, side, 1);
  const rawH = bounds ? Math.max(bounds.maxY - bounds.minY, 0.05) : Math.max(canvas.length, side, 1);
  if (bounds) {
    shiftBag(bag, -bounds.minX, -bounds.minY);
    shiftPlayed(played.arrows, played.balls, -bounds.minX, -bounds.minY);
  }
  const look = pitchLook(session);
  const margin = Math.max(rawW, rawH) * PREVIEW_PAD;
  return {
    width: rawW,
    length: rawH,
    margin,
    drawing: bag.drawings.join(''),
    layers: bag.layers,
    library,
    ink: bag.ink.join(''),
    inkBounds: bag.inkBounds,
    zones: bag.zones,
    players: bag.players,
    marks: bag.marks,
    arrows: played.arrows,
    balls: played.balls,
    duration: played.duration,
    ground: look.fill,
    plate: { fill: look.fill },
    tight: true,
    titles: finishTitles(bag, played.arrows, doc, rawW, rawH),
    display: scale,
    hiddenRefs: bag.hiddenRefs
  };
}

function composePieces(doc: SchemaDoc, library: Map<string, LibraryEntry>, width: number, length: number, session: ParamSession = {}, mode: PaintMode = 'dark', thumb = false, ppm = 0, picks = false): PlaceBag {
  const listed = withItems(doc, library);
  const self = entryOf(library, listed);
  const bag = emptyBag(library, length, session);
  bag.mode = thumb ? mode : (readMode(listed) || mode);
  bag.thumb = thumb;
  bag.picks = picks;
  bag.ppm = ppm;
  bag.host = listed;
  bag.docs.push(callDefaults(listed));
  const params = paramsOf(bag, self, leafOf(listed.id), {});
  const box: Box = [0, 0, width, length];
  const behavior = behaviorOf(listed, library);
  if (behavior.insert === 'path' && !behavior.trace) {
    const path = previewPath(listed, library);
    placePathHost(listed.id || '', leafOf(listed.id), path ? { p: path.p, to: path.to } : {}, box, inheritedUnit(listed), IDENTITY, bag, 0, undefined, false);
  } else {
    placeLists(listed, box, inheritedUnit(listed), IDENTITY, bag, 0, '', undefined, params);
  }
  flushArrows(bag);
  bag.docs.pop();
  return bag;
}

/** Encombrement d’une marque, en unités de scène. */
function markSceneBox(mark: { svg: string; x: number; y: number; ux?: number; uy?: number; w?: number; h?: number; viewBox?: string }): { minX: number; minY: number; maxX: number; maxY: number } | null {
  const ux = mark.ux ?? 1;
  const uy = mark.uy ?? 1;
  const box = markExtent(mark.svg);
  if (box) {
    const yA = mark.y - box.minY * uy;
    const yB = mark.y - box.maxY * uy;
    return {
      minX: mark.x + box.minX * ux,
      maxX: mark.x + box.maxX * ux,
      minY: Math.min(yA, yB),
      maxY: Math.max(yA, yB)
    };
  }
  const width = mark.w && mark.w > 0 ? mark.w : 0;
  const height = mark.h && mark.h > 0 ? mark.h : 0;
  if (width > 0 || height > 0) {
    return {
      minX: mark.x - width / 2,
      maxX: mark.x + width / 2,
      minY: mark.y,
      maxY: mark.y + height
    };
  }
  return null;
}

function spanOf(bag: PlaceBag): number {
  const xs: number[] = [];
  const ys: number[] = [];
  for (const mark of bag.marks) {
    const box = markSceneBox(mark);
    if (box) {
      xs.push(box.minX, box.maxX);
      ys.push(box.minY, box.maxY);
    } else {
      xs.push(mark.x);
      ys.push(mark.y);
    }
  }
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
    const box = markSceneBox(mark);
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

/** Grand côté d’une vignette : au plus trois fois le petit, pour qu’une échelle montre quelques barreaux. */
function thumbSpan(width: number, height: number): { w: number; h: number } {
  const long = Math.max(width, height);
  const short = Math.min(width, height);
  if (!(short > 0) || long <= short * 3) return { w: width, h: height };
  const next = short * 3;
  return width >= height ? { w: next, h: height } : { w: width, h: next };
}

/** Flèche de démonstration, environ 5 m, avec la géométrie du préréglage. */
function arrowDemo(doc: SchemaDoc, library: Map<string, LibraryEntry>, mode: PaintMode = 'dark', display?: DisplaySize): Scene {
  const frame = frameSize(doc, library);
  const scale = hostScale(doc, library, frame.width, frame.length, display);
  const spec = doc.trace ?? doc.trajectory;
  return {
    width: 9,
    length: 4,
    margin: 1,
    drawing: '',
    ink: '',
    inkBounds: [],
    zones: [],
    players: [],
    marks: [],
    arrows: [trackArrow(library, {
      x1: 2, y1: 2, x2: 7, y2: 2,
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
    }, 9, doc, doc, mode, scale.ppm)],
    balls: [],
    duration: 0,
    display: scale
  };
}

/** Aperçu d’un élément, selon son identifiant. Le fichier reste la seule copie sur disque. */
export function elementScene(doc: SchemaDoc, library: Map<string, LibraryEntry>, time = 0, _progress = 0, picks = false, session: ParamSession = {}, speed?: Partial<ActionSpeed>, mode: PaintMode = 'dark', thumb = false, display?: DisplaySize, host?: SchemaDoc | null): string {
  return elementPicture(doc, library, time, picks, session, speed, mode, thumb, display, host).svg;
}

/** Dessin d’un élément et ses textes, issus de la même scène. */
export function elementPicture(doc: SchemaDoc, library: Map<string, LibraryEntry>, time = 0, picks = false, session: ParamSession = {}, speed?: Partial<ActionSpeed>, mode: PaintMode = 'dark', thumb = false, display?: DisplaySize, host?: SchemaDoc | null): { svg: string; titles: PlacedTitle[] } {
  const behavior = behaviorOf(doc, library);
  const field = frameCall(doc, library);
  const clock = typeof time === 'number' && Number.isFinite(time) ? time : 0;
  const paint = thumb ? previewTheme(doc, library, host) : mode;
  const hold = thumb;
  if (behavior.trace) return { svg: stripXml(renderSvg(arrowDemo(doc, library, paint, display), picks, false)), titles: [] };
  if (behavior.frame || behavior.wash || behavior.inheritOrigin || field) {
    const scene = buildScene(doc, library, clock, session, speed, paint, thumb, display, hold, picks);
    return { svg: stripXml(renderSvg(scene, picks)), titles: scene.titles || [] };
  }
  if (behavior.insert === 'group' || behavior.insert === 'path' || behavior.fill || hasPlaceable(doc, library)) {
    const scene = field ? buildScene(doc, library, clock, session, speed, paint, thumb, display, hold, picks) : piecesScene(doc, library, session, speed, paint, thumb, display, picks);
    return { svg: stripXml(renderSvg(scene, picks, Boolean(field) || Boolean(scene.plate))), titles: scene.titles || [] };
  }
  if (doc.type === 'sample') {
    return { svg: stripXml(renderSvg({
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
      balls: [],
      duration: 0
    }, picks, false)), titles: [] };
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
  const frame = frameSize(doc, library);
  const scale = hostScale(doc, library, frame.width, frame.length, display);
  const extent = realExtent(asset?.size, box, scale.ppm, thumb);
  const presetW = num(doc.width, 0);
  const presetH = num(doc.length, 0);
  const stretch = hasStretch(asset?.stretch);
  let drawW = presetW > 0 ? presetW : extent.w;
  let drawH = presetH > 0 ? presetH : extent.h;
  if (thumb && stretch) {
    const capped = thumbSpan(drawW, drawH);
    drawW = capped.w;
    drawH = capped.h;
  }
  const drawn = asset && box && (stretch || presetW > 0 || presetH > 0)
    ? stretchSvg(asset, drawW / extent.ux, drawH / extent.uy)
    : null;
  const viewBox = drawn?.viewBox || asset?.viewBox || '-1 -1 2 2';
  const [x, y, w, h] = viewBox.trim().split(/[\s,]+/).map(Number);
  const bg = [x, y, w, h].every(Number.isFinite)
    ? `<rect class="fc-ground" x="${x}" y="${y}" width="${w}" height="${h}"/>`
    : '';
  const values = paintFor(self, asset, {}, params, library, paint, heldParams({ entry: self, library, callType: leafOf(doc.id), docs: [callDefaults(doc)], session }));
  for (const [key, value] of Object.entries(doc.params || {})) {
    if (value !== undefined) values[key] = String(value);
  }
  const markup = applyParts(drawn?.markup || asset?.markup || '', self, asset, values, library);
  const sized = asset?.size?.realW !== undefined || asset?.size?.realH !== undefined
    ? ` data-frame="${viewBox}" data-real-w="${extent.w}" data-real-h="${extent.h}"`
    : '';
  return { svg: `<svg viewBox="${viewBox}" xmlns="http://www.w3.org/2000/svg" data-ppm="${scale.ppm}"${sized}>${bg}${markup}</svg>`, titles: [] };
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
      if (!(node instanceof SVGGraphicsElement) || node.classList.contains('fc-ground')) continue;
      if (node.getAttribute('fill') === 'none' && (node.getAttribute('stroke') === 'none' || node.getAttribute('stroke') === 'transparent' || !node.getAttribute('stroke'))) continue;
      if (node.getAttribute('pointer-events') === 'none' && node.getAttribute('fill') === 'none') continue;
      if (node.hasAttribute('data-field') || node.hasAttribute('data-pick') && node.getAttribute('fill') === 'none') continue;
      const rect = node.getBoundingClientRect();
      if (!(rect.width > 0) && !(rect.height > 0)) continue;
      const style = getComputedStyle(node);
      const stroke = style.stroke && style.stroke !== 'none' && style.stroke !== 'transparent' ? parseFloat(style.strokeWidth) || 0 : 0;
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
    root.setAttribute('viewBox', `${minX} ${minY} ${width} ${height}`);
    root.setAttribute('preserveAspectRatio', 'xMidYMid meet');
    root.removeAttribute('style');
    return root.outerHTML;
  } finally {
    root.remove();
  }
}

/** Vignette : le fond disparaît, le dessin est cadré. Un cadre déjà fitté garde son viewBox. */
export function thumbSvg(svg: string): string {
  const stripped = svg
    .replace(/<rect\b[^>]*\bfc-ground\b[^>]*\/?>/g, '')
    .replace(/<rect\b[^>]*\bfc-preview-edge\b[^>]*\/?>/g, '');
  if (/\bdata-preview="1"/.test(svg)) return stripped;
  return framePreview(stripped);
}

/** Couleur de fond écrite sur un schéma qui contient un terrain. */
export function groundColor(svg: string): string {
  return svg.match(/\bdata-ground="([^"]*)"/)?.[1] || '';
}

/**
 * Cadre de la carte au survol, en rem.
 * Le petit côté part d’une base et suit le viewBox.
 * Un jeton trop petit agrandit le cadre. Le grand côté reste au plus triple, puis plafonné.
 */
export function previewBox(svg: string): { width: number; height: number } {
  const parts = svg.match(/\bviewBox="([^"]+)"/)?.[1]?.trim().split(/[\s,]+/).map(Number) ?? [];
  const bw = parts[2];
  const bh = parts[3];
  if (!(bw > 0) || !(bh > 0)) return { width: 10.5, height: 6.5 };
  let token = Infinity;
  for (const match of svg.matchAll(/\bdata-radius="([0-9.]+)"/g)) {
    const radius = Number(match[1]);
    if (radius > 0) token = Math.min(token, radius);
  }
  const pad = 0.8;
  const base = 9;
  const cap = 30;
  const target = 0.85;
  let short = base;
  if (token < Infinity) short = Math.max(base, target * Math.min(bw, bh) / (token * 2) + pad);
  const aspect = bw / bh;
  const spread = Math.min(Math.max(aspect, 1 / aspect), 3);
  let width = aspect >= 1 ? short * spread : short;
  let height = aspect >= 1 ? short : short * spread;
  const long = Math.max(width, height);
  if (long > cap) {
    const scale = cap / long;
    width *= scale;
    height *= scale;
  }
  const round = (value: number) => Math.round(value * 100) / 100;
  return { width: round(width), height: round(height) };
}

/** Un schéma composé, ou une zone, se vignette tel quel. Posé en point, son trait devient un bloc. */
function previewDocument(entry: LibraryEntry, library: Map<string, LibraryEntry>): boolean {
  const behavior = behaviorOf(entry.doc, library);
  return behavior.trace || behavior.frame || behavior.wash || behavior.inheritOrigin || behavior.insert === 'field' || behavior.insert === 'group' || behavior.insert === 'path' || Boolean(frameCall(entry.doc, library)) || Boolean(previewCanvas(entry.doc, library)) || Boolean(previewPath(entry.doc, library)) || hasPlaceable(entry.doc, library);
}

/** La courbe choisie dans le dialogue se voit sur la flèche de démonstration. */
function previewDoc(doc: SchemaDoc, args: Record<string, unknown>): SchemaDoc {
  const curve = args.curve === 'line' || args.curve === 'smooth' || args.curve === 'free' ? args.curve : undefined;
  const motif = args.motif === 'none' || args.motif === 'sine' || args.motif === 'zigzag' ? args.motif : undefined;
  const head = args.head === 'none' || args.head === 'start' || args.head === 'end' || args.head === 'both' ? args.head : undefined;
  if (!curve && !motif && !head) return doc;
  return { ...doc, trace: { ...doc.trace, ...doc.trajectory, ...(curve ? { curve } : {}), ...(motif ? { motif } : {}), ...(head ? { head } : {}) } };
}

/** Arguments de vignette, lus comme la session : ils l’emportent sur la déclaration de l’élément. */
function previewSession(callType: string, args: Record<string, unknown>): ParamSession {
  const bag: Record<string, string> = {};
  for (const [key, value] of Object.entries(args)) {
    if (key === 'x' || key === 'y') continue;
    if (typeof value === 'string' || typeof value === 'number') bag[key] = String(value);
  }
  if (bag.around) bag.styled = '1';
  if (!Object.keys(bag).length) return {};
  const head = callType.split('.')[0] || callType;
  const leaf = callType.split('.').pop() || callType;
  const session: ParamSession = {};
  const put = (key: string) => {
    session[key] = { ...(session[key] || {}), ...bag };
  };
  put(callType);
  put(leaf);
  put(head);
  if (head === 'pitch' && (bag.post || bag.net || bag.goal)) {
    const color = bag.goal || bag.post || bag.net || '';
    const goal = {
      ...(color ? { post: color, net: color } : {}),
      ...(bag.post ? { post: bag.post } : {}),
      ...(bag.net ? { net: bag.net } : {})
    };
    session.goal = { ...(session.goal || {}), ...goal };
    session['equipement.goal'] = { ...(session['equipement.goal'] || {}), ...goal };
  }
  return session;
}

/** Vignette d’un appel, cadrée sur le dessin. En vignette, le thème vient du schéma ou du terrain. */
export function callPreview(callType: string, args: Record<string, unknown>, library: Map<string, LibraryEntry>, mode: PaintMode = 'dark', display?: DisplaySize, thumb = true, session: ParamSession = {}, host?: SchemaDoc | null): string {
  try {
    const entry = resolveElement(library, callType);
    const behavior = entry ? behaviorOf(entry.doc, library) : undefined;
    const placed = behavior?.insert === 'path' && !behavior.trace && args.p === undefined && args.to === undefined
      ? { ...args, p: { x: 0, y: 0 }, to: { x: 3, y: 0 } }
      : args;
    const doc = entry && previewDocument(entry, library)
      ? previewDoc({ ...entry.doc, id: entry.id, type: entry.doc.type || entry.type }, placed)
      : { version: SCHEMA_VERSION, items: [{ [callType]: placed } as ItemSpec] };
    const drawn = elementScene(doc, library, 0, 0, false, { ...session, ...previewSession(callType, args) }, undefined, mode, thumb, display, host);
    return drawn.includes('<svg') ? thumbSvg(drawn) : '';
  } catch {
    return '';
  }
}

/** Vignette d’un objet posé, avec une seule valeur de paramètre changée. */
export function paramChoicePreview(source: string, library: Map<string, LibraryEntry>, ref: string, key: string, value: string, session: ParamSession = {}, host?: SchemaDoc | null): string {
  let doc: SchemaDoc;
  try { doc = readSchema(source); } catch { return ''; }
  const hit = genreHits(doc).find(item => item.ref === ref);
  const call = callOf(hit?.item);
  if (!call) return '';
  const args: Record<string, unknown> = { ...call.args };
  if (value) args[key] = value;
  else delete args[key];
  delete args.actions;
  delete args.ball;
  if (key === 'curve' && typeof args.d === 'string' && (value === 'line' || value === 'smooth' || value === 'free')) {
    args.d = setPathKind(args.d, value);
  }
  return callPreview(call.type, args, library, 'dark', undefined, true, session, host);
}

function knotSpot(role: string, index: number, x: number, y: number, radius: number, stroke: number, fixed: boolean, bound = false): string {
  if (fixed) {
    return `<circle data-role="${role}" data-index="${index}" cx="${x}" cy="${y}" r="0" visibility="hidden" pointer-events="none"/>`;
  }
  const paint = bound ? 'fc-handle fc-bound' : 'fc-handle';
  return `<circle class="${paint}" data-knot="1" data-role="${role}" data-index="${index}" cx="${x}" cy="${y}" r="${radius}" stroke-width="${stroke}"/>`;
}

function arrowKnots(arrow: ArrowMark, u: number): string {
  if (!arrow.ref || arrow.locked || !arrow.line) return '';
  const radius = (chrome.handle * u * 0.46).toFixed(4);
  const stroke = (chrome.handle * u * 0.12).toFixed(4);
  const parts = [
    knotSpot('start', 0, arrow.x1, arrow.y1, Number(radius), Number(stroke), arrow.start !== 'free', arrow.start === 'free' && Boolean(arrow.fromLink))
  ];
  (arrow.via || []).forEach((spot, index) => {
    if (typeof spot.x === 'number' && typeof spot.y === 'number') {
      parts.push(knotSpot('via', index, spot.x, spot.y, Number(radius), Number(stroke), false));
    }
  });
  parts.push(knotSpot('end', 0, arrow.x2, arrow.y2, Number(radius), Number(stroke), arrow.tip === false, Boolean(arrow.toLink) || arrow.boundEnd === true));
  const rel = arrow.relative ? ' data-rel="1"' : '';
  return `<g data-knots="${escAttr(arrow.ref)}" data-ox="${arrow.ox ?? 0}" data-oy="${arrow.oy ?? 0}" data-sx="${arrow.sx ?? 0}" data-sy="${arrow.sy ?? 0}"${rel} display="none">${parts.join('')}</g>`;
}

function arrowBody(arrow: ArrowMark, picks: boolean, u: number): string {
  const drawn = arrow.svg ? `<g>${arrow.svg}</g>` : '';
  if (!picks || !arrow.ref || arrow.locked) return drawn;
  const width = Math.max(chrome.handle * u * 2.4, 0.5).toFixed(4);
  const hit = arrow.line
    ? `<path data-line="1" d="${escAttr(arrow.line)}" fill="none" stroke="transparent" stroke-width="${width}" stroke-linecap="round" pointer-events="stroke" cursor="grab"/>`
    : '';
  const wave = typeof arrow.wave === 'number' ? ` data-wave="${arrow.wave}"` : '';
  const amp = typeof arrow.amp === 'number' ? ` data-amp="${arrow.amp}"` : '';
  const from = arrow.fromLink ? ` data-from="${escAttr(arrow.fromLink)}" data-from-at="${escAttr(arrow.fromAt || 'c')}"` : '';
  const to = arrow.toLink ? ` data-to="${escAttr(arrow.toLink)}" data-to-at="${escAttr(arrow.toAt || 'c')}"` : '';
  const bound = arrow.boundEnd ? ' data-bound="end"' : '';
  const named = arrow.anchorId ? ` data-link="${escAttr(arrow.anchorId)}"` : '';
  const ends = ` data-x1="${arrow.x1}" data-y1="${arrow.y1}" data-x2="${arrow.x2}" data-y2="${arrow.y2}"`;
  const fault = arrow.invalid ? ` data-invalid="${escAttr(arrow.invalid)}"` : '';
  const curve = arrow.curve ? ` data-curve="${arrow.curve}"` : '';
  return `<g data-pick="${escAttr(arrow.ref)}" data-kind="arrow" data-ref="${escAttr(arrow.ref)}" data-motif="${arrow.motif || 'none'}"${rankAttrs(arrow.z ?? 0, arrow.guard === true)}${named}${wave}${amp}${curve}${from}${to}${bound}${ends}${fault}>${drawn}${hit}</g>`;
}

function zoneMarkup(zone: PlacedZone, picks: boolean): string {
  const editable = picks && zone.ref && !zone.guard;
  const pick = picks && zone.ref
      ? ` data-zone="${escAttr(zone.ref)}" data-pick="${escAttr(zone.ref)}" data-kind="zone" data-fit="free"${rankAttrs(zone.z ?? 0, zone.guard === true)}${zone.link ? ` data-link="${escAttr(zone.link)}"` : ''}${editable ? ` data-handle="1" data-ref="${escAttr(zone.ref)}" data-ox="${zone.ox ?? 0}" data-oy="${zone.oy ?? 0}" data-sx="${zone.sx ?? 0}" data-sy="${zone.sy ?? 0}" data-rel="${zone.relative ? 1 : 0}"` : ''}${paramAttrs(zone)}`
    : '';
  const hit = zone.ref ? ' pointer-events="all"' : ' pointer-events="none"';
  return `<rect${pick}${hit} fill="none" x="${zone.x}" y="${zone.y}" width="${zone.w}" height="${zone.h}"/>`;
}

function pitchScreen(layer: PaintLayer): boolean {
  return layer.space === 'screen' && /(?:^|\/)pitch(?:\/|\.|$)/.test(layer.ref);
}

function stripeLayer(layer: PaintLayer): boolean {
  return layer.markup.includes('data-stripes="1"');
}

function byLayer(a: PaintLayer, b: PaintLayer): number {
  if (a.band !== b.band) return a.band - b.band;
  if (a.z !== b.z) return a.z - b.z;
  const as = stripeLayer(a);
  const bs = stripeLayer(b);
  if (as !== bs) return as ? -1 : 1;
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
  const turn = scene.turn === 90;
  const span = Math.max(scene.width, scene.length);
  const u = Math.max(span, 1) / 100;
  const playerNodes = scene.players.map(player => {
    const ux = player.ux ?? 1;
    const uy = player.uy ?? 1;
    const shown = player.radius ?? playerTokenRadius;
    const angle = player.angle || 0;
    const face = picks ? paramAttrs(player) : '';
    const held = player.fixed ? ' data-fixed="1"' : '';
    const px = player.pixels ? ' data-px="1"' : '';
    const drawn = wrapUpright(player.svg, player.upright, angle - (turn ? 90 : 0), ux, -uy);
    const ringShown = picks && !player.fixed
      ? ring(player, 'player', Math.max(chrome.ring * u, shown + chrome.ringPad * u), u)
      : '';
    const placed = ` data-ox="${player.ox ?? 0}" data-oy="${player.oy ?? 0}"${player.relative ? ` data-rel="1" data-sx="${player.sx ?? 0}" data-sy="${player.sy ?? 0}"` : ''}`;
    return {
      z: player.z ?? 0,
      ref: player.ref || '',
      markup: `<g transform="translate(${player.x} ${player.y}) rotate(${angle})" data-x="${player.x}" data-y="${player.y}" data-link="${escAttr(player.id)}" data-owns="${player.owns ? 1 : 0}" data-ball="${player.ball ? 1 : 0}" data-angle="${angle}" data-radius="${shown}"${placed}${px}${face}${held}${picks && !player.fixed ? pickAttrs(player, 'player') : ''}>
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
    const angle = mark.posed ? 0 : (mark.angle || 0);
    const heading = mark.heading ?? mark.angle ?? 0;
    const ux = mark.ux ?? 1;
    const uy = mark.uy ?? 1;
    const px = mark.pixels ? ' data-px="1"' : '';
    const frame = picks && mark.ref ? markFrame(mark, u) : '';
    const rules = mark.box
      ? ` data-vx="${mark.box.x}" data-vy="${mark.box.y}" data-vw="${mark.box.w}" data-vh="${mark.box.h}" data-stretch-x="${escAttr(mark.stretch?.x || '')}" data-stretch-y="${escAttr(mark.stretch?.y || '')}" data-mw="${mark.w ?? ''}" data-mh="${mark.h ?? ''}"${mark.relative ? ` data-rel="1" data-sx="${mark.sx ?? 0}" data-sy="${mark.sy ?? 0}"` : ''}`
      : '';
    const inkOf = (markup: string) => wrapUpright(markup, mark.upright, angle - (turn ? 90 : 0), ux, -uy);
    const drawn = mark.poses?.length
      ? mark.poses.map(pose => {
        const hidden = pose.angle === mark.pose ? '' : ' display="none"';
        return `<g data-pose="${pose.angle}"${hidden}>${inkOf(pose.markup)}</g>`;
      }).join('')
      : inkOf(mark.svg);
    const held = mark.fixed ? ' data-fixed="1"' : '';
    const quiet = mark.ref ? '' : ' style="pointer-events:none"';
    return {
      z: mark.z ?? 0,
      ref: mark.ref || '',
      markup: `<g transform="translate(${mark.x} ${mark.y}) rotate(${angle})" data-x="${mark.x}" data-y="${mark.y}" data-angle="${heading}"${mark.posed ? ' data-baked="1"' : ''}${mark.link ? ` data-link="${escAttr(mark.link)}"` : ''}${quiet} data-ux="${mark.ux ?? 1}" data-uy="${mark.uy ?? 1}"${px} data-u="${u}"${rules}${held}${picks && !mark.fixed ? paramAttrs(mark) + pickAttrs(mark, 'mark') : ''}>
      <g data-draw="1" transform="scale(${ux} ${-uy})">${drawn}</g>${frame}
    </g>`
    };
  });
  const arrowNodes = scene.arrows.map(arrow => ({
    z: arrow.z ?? 0,
    ref: arrow.ref || '',
    markup: arrowBody(arrow, picks, u)
  }));
  const knotNodes = picks ? scene.arrows.map(arrow => ({
    z: 7,
    ref: arrow.ref || '',
    markup: arrowKnots(arrow, u)
  })) : [];
  const ballNodes = scene.balls.map(ball => {
    const shown = ball.radius ?? ballRadius;
    const shownY = ball.radiusY ?? ball.radius ?? ballRadius;
    const body = ballMarkup(ball.x, ball.y, picks && !ball.fixed, ball.svg, shown, shownY, ball.fit)
      .replace('<g', `<g${rankAttrs(ball.z ?? 0, ball.guard === true)}${ball.fixed ? ' data-fixed="1"' : ''}`);
    const halo = picks && ball.ref && !ball.fixed
      ? ring(ball, 'player', Math.max(chrome.ballRing * u, Math.max(shown, shownY) + chrome.ballPad * u), u)
      : '';
    return { z: ball.z ?? 0, ref: ball.ref || '', markup: `${body}${halo}` };
  });
  const meta = ` data-left="${turn ? frame.bottom : frame.left}" data-top="${turn ? frame.left : frame.top}" data-width="${turn ? scene.length : scene.width}" data-length="${turn ? scene.width : scene.length}"${turn ? ' data-field-turn="90"' : ''}${scene.display ? ` data-ppm="${scene.display.ppm}"` : ''}`;
  const named = scene.ground ? ` data-ground="${escAttr(scene.ground)}"` : '';
  const framed = scene.plate ? ' data-preview="1"' : '';
  const bare = ground ? '' : ' class="fc-bare"';
  const spread = Math.max(width, height, 1) * 40;
  const paint = scene.ground ? ` fill="${escAttr(scene.ground)}"` : '';
  const groundRect = ground
    ? `<rect class="fc-ground"${paint} x="${-spread}" y="${-spread}" width="${width + spread * 2}" height="${height + spread * 2}"/>`
    : '';
  const plate = scene.plate
    ? `<rect class="fc-preview" x="${frame.left}" y="${frame.top}" width="${scene.width}" height="${scene.length}" fill="${escAttr(scene.plate.fill)}"/>`
    : '';
  const plateEdge = scene.plate?.ink
    ? `<rect class="fc-preview-edge" x="${frame.left}" y="${frame.top}" width="${scene.width}" height="${scene.length}" fill="none" stroke="${escAttr(scene.plate.ink)}" stroke-width="${Math.max(scene.width, scene.length) * 0.02}"/>`
    : '';
  let body: string;
  if (scene.layers) {
    const frags: PaintLayer[] = [...scene.layers];
    const names = scene.library;
    const add = (z: number, ref: string, markup: string) => {
      if (!markup) return;
      const id = callAt(ref)?.id || '';
      const entry = names && id ? resolveElement(names, id) : undefined;
      frags.push({ z, ref, space: 'world', markup, band: names ? bandOf(entry, names) : 2, seq: frags.length });
    };
    for (const node of zoneNodes) add(node.z, node.ref, node.markup);
    for (const node of markNodes) add(node.z, node.ref, node.markup);
    for (const node of arrowNodes) add(node.z, node.ref, node.markup);
    for (const node of playerNodes) add(node.z, node.ref, node.markup);
    for (const node of ballNodes) add(node.z, node.ref, node.markup);
    for (const node of knotNodes) add(node.z, node.ref, node.markup);
    body = frags.sort(byLayer).map(layer => {
      const shift = layer.space === 'screen'
        ? `translate(${frame.left} ${frame.top})`
        : `translate(${frame.left} ${frame.top + scene.length}) scale(1 -1)`;
      const faded = layer.ref && scene.hiddenRefs?.has(layer.ref) ? ' opacity="0.35"' : '';
      return `<g transform="${shift}"${faded}>${layer.markup}</g>`;
    }).join('');
  } else {
    const fade = (ref: string, markup: string) => ref && scene.hiddenRefs?.has(ref) ? `<g opacity="0.35">${markup}</g>` : markup;
    body = `<g transform="translate(${frame.left} ${frame.top})">${scene.drawing}</g>
  <g transform="translate(${frame.left} ${frame.top + scene.length}) scale(1 -1)">
    ${zoneNodes.map(node => fade(node.ref, node.markup)).join('')}
    ${scene.ink}
    ${markNodes.map(node => fade(node.ref, node.markup)).join('')}
    ${arrowNodes.map(node => fade(node.ref, node.markup)).join('')}
    ${playerNodes.map(node => fade(node.ref, node.markup)).join('')}
    ${ballNodes.map(node => fade(node.ref, node.markup)).join('')}
    ${knotNodes.map(node => fade(node.ref, node.markup)).join('')}
  </g>`;
  }
  const content = `
  ${groundRect}
  ${plate}
  ${body}
  ${plateEdge}`;
  return unifyBorders(`<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${turn ? height : width} ${turn ? width : height}" width="100%" height="100%"${bare}${meta}${named}${framed}>${turn ? `<g transform="matrix(0 1 -1 0 ${height} 0)">${content}</g>` : content}
</svg>`);
}
