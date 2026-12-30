import { baseId, namedEntry } from './family';
import { callOf, genreOf, itemRef } from './items';
import { SchemaLayoutError } from './layout';
import { isSvgTag } from './svgShape';
import type { CallArgs, ItemSpec, LibraryEntry, SchemaDoc } from './types';

/** Comportement lu sur les settings. Un champ absent ne déclenche rien, il s’hérite. */
export interface ElementBehavior {
  frame: boolean;
  fill: boolean;
  box: 'full' | 'content';
  inheritOrigin: boolean;
  wash: boolean;
  actor?: 'player' | 'ball' | 'player_run' | 'player_move' | 'ball_move';
  /** L’élément est une flèche : il porte un réglage `trace` (ou l’ancien `trajectory`). */
  trace: boolean;
  insert?: 'field' | 'group' | 'number' | 'path' | 'point';
}

const QUIET: ElementBehavior = {
  frame: false,
  fill: false,
  box: 'content',
  inheritOrigin: false,
  wash: false,
  trace: false
};

function actorOf(value: unknown): ElementBehavior['actor'] {
  return value === 'player' || value === 'ball' || value === 'player_run' || value === 'player_move' || value === 'ball_move'
    ? value
    : undefined;
}

function insertOf(value: unknown): ElementBehavior['insert'] {
  return value === 'field' || value === 'group' || value === 'number' || value === 'path' || value === 'point' ? value : undefined;
}

/** L’unique appel sans position : la base, avec ses arguments. Une zone, une forme ou une formation est du contenu. */
export function inheritedCall(doc: { items?: ItemSpec[] } | undefined): { type: string; args: CallArgs } | null {
  const items = (doc?.items || []).filter(item => {
    const call = callOf(item);
    if (!call) return false;
    const kind = genreOf(call.type);
    return kind !== 'group' && kind !== 'svg' && kind !== 'zone' && kind !== 'shape' && kind !== 'formation';
  });
  if (items.length !== 1) return null;
  const call = callOf(items[0]);
  if (!call) return null;
  const args = call.args;
  if (args.x !== undefined || args.y !== undefined || args.p !== undefined || args.w !== undefined || args.h !== undefined) return null;
  return call;
}

/** Élément visé par un appel. L’identifiant est celui du fichier. Un nom court est une erreur. */
export function resolveCall(
  library: Map<string, LibraryEntry>,
  call: { type: string; args: CallArgs }
): LibraryEntry | undefined {
  if (!call.type || call.type === 'group' || call.type === 'svg' || isSvgTag(call.type)) return undefined;
  if (/^[\w-]+=[\w.-]+$/.test(call.type)) return undefined;
  const named = namedEntry(library, call.type);
  if (named) return named;
  const dot = call.type.lastIndexOf('.');
  const leaf = dot > 0 ? call.type.slice(dot + 1) : call.type;
  const matches = [...library.keys()].filter(id => id === leaf || id.endsWith(`.${leaf}`));
  const hint = matches.length === 1 ? `, écrire ${matches[0]}` : '';
  throw new SchemaLayoutError(`nom inconnu : ${call.type}${hint}`);
}

const ELEMENT_KINDS = new Set(['object', 'pitch', 'shape', 'formation', 'zone', 'player', 'arrow']);

function linkedEntry(doc: SchemaDoc, library: Map<string, LibraryEntry>): LibraryEntry | undefined {
  // Un schéma pose ses objets. Le dernier terrain restant n’en fait pas une variante.
  if (doc.type ? !ELEMENT_KINDS.has(doc.type) : !doc.id) return undefined;
  const link = inheritedCall(doc);
  if (!link) return undefined;
  return resolveCall(library, link);
}

export function behaviorOf(
  doc: SchemaDoc | undefined,
  library: Map<string, LibraryEntry>,
  depth = 0
): ElementBehavior {
  if (!doc) return { ...QUIET };
  const parent = depth > 6 ? undefined : library.get(baseId(doc)) || linkedEntry(doc, library);
  const base = parent && parent.doc !== doc ? behaviorOf(parent.doc, library, depth + 1) : QUIET;
  return {
    frame: doc.frame !== undefined ? doc.frame === true : base.frame,
    fill: doc.fill !== undefined ? doc.fill === 'parent' : base.fill,
    box: doc.box === 'full' || doc.box === 'content' ? doc.box : base.box,
    inheritOrigin: doc['inherit-origin'] !== undefined ? doc['inherit-origin'] === true : base.inheritOrigin,
    wash: doc.wash !== undefined ? doc.wash === true : base.wash,
    actor: actorOf(doc.actor) || base.actor,
    trace: Boolean(doc.trace || doc.trajectory) || base.trace,
    insert: insertOf(doc.insert) || base.insert
  };
}

/** Terrain cité par `$field.guide`. Il cadre l’édition et la vignette, il n’est pas un item. */
export function guideCall(
  doc: { guide?: string } | undefined,
  library: Map<string, LibraryEntry>
): { id: string; type: string; args: CallArgs; ref: string } | null {
  const name = typeof doc?.guide === 'string' ? doc.guide.trim() : '';
  if (!name) return null;
  const entry = namedEntry(library, name);
  if (!entry || genreOf(entry.id, library) !== 'pitch') return null;
  return { id: entry.id, type: name, args: {}, ref: '' };
}

/** Terrain qui donne la taille et l’origine : l’item, sinon le guide d’édition. */
export function layoutFrame(
  doc: { items?: ItemSpec[]; guide?: string } | undefined,
  library: Map<string, LibraryEntry>
): { id: string; type: string; args: CallArgs; ref: string } | null {
  return frameCall(doc, library) ?? guideCall(doc, library);
}

/** Premier appel sans position dont l’élément a `frame`. Un siège, qui a x ou y, ne compte pas. */
export function frameCall(
  doc: { items?: ItemSpec[] } | undefined,
  library: Map<string, LibraryEntry>
): { id: string; type: string; args: CallArgs; ref: string } | null {
  if (!doc) return null;
  const found = frameCalls(doc.items, library);
  return found[0] ?? null;
}

/** Terrains du groupe, sans position. Un second est une erreur. */
export function frameCalls(
  items: unknown[] | undefined,
  library: Map<string, LibraryEntry>
): { id: string; type: string; args: CallArgs; ref: string; index: number }[] {
  const found: { id: string; type: string; args: CallArgs; ref: string; index: number }[] = [];
  const list = items || [];
  for (let index = 0; index < list.length; index += 1) {
    const call = callOf(list[index]);
    const entry = call ? namedEntry(library, call.type) : undefined;
    if (!call || !entry || genreOf(entry.id, library) !== 'pitch') continue;
    if (!behaviorOf(entry.doc, library).frame) continue;
    if (call.args.x !== undefined || call.args.y !== undefined) continue;
    found.push({ id: entry.id, type: call.type, args: call.args, ref: itemRef(list[index]) || `items/${index}/${call.type}`, index });
  }
  return found;
}

/** Enfant positionné dont la cible a `frame` et porte cet identifiant. */
export function frameSeat(
  doc: { items?: ItemSpec[] } | undefined,
  library: Map<string, LibraryEntry>,
  targetId: string
): CallArgs | null {
  if (!doc || !targetId) return null;
  for (const item of doc.items || []) {
    const call = callOf(item);
    if (!call || genreOf(call.type) === 'group' || (call.args.x === undefined && call.args.y === undefined)) continue;
    const entry = resolveCall(library, call);
    if (!entry || entry.id !== targetId || !behaviorOf(entry.doc, library).frame) continue;
    return call.args;
  }
  return null;
}
