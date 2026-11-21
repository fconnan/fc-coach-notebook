import { callOf, unwrap } from './items';
import { isSvgTag } from './svgShape';
import type { CallArgs, ItemSpec, LibraryEntry, SchemaDoc } from './types';

/** Comportement lu sur les settings. Un champ absent ne déclenche rien, il s’hérite. */
export interface ElementBehavior {
  frame: boolean;
  fill: boolean;
  box: 'full' | 'content';
  inheritOrigin: boolean;
  wash: boolean;
  actor?: 'player' | 'ball' | 'arrow';
  insert?: 'field' | 'group' | 'number' | 'path' | 'point';
}

const QUIET: ElementBehavior = {
  frame: false,
  fill: false,
  box: 'content',
  inheritOrigin: false,
  wash: false
};

function actorOf(value: unknown): ElementBehavior['actor'] {
  return value === 'player' || value === 'ball' || value === 'arrow' ? value : undefined;
}

function insertOf(value: unknown): ElementBehavior['insert'] {
  return value === 'field' || value === 'group' || value === 'number' || value === 'path' || value === 'point' ? value : undefined;
}

function qualify(kind: string, key: string): string {
  if (!key) return '';
  return key.includes('.') ? key : `${kind}.${key}`;
}

/** L’unique appel sans position : la base, avec ses arguments. */
export function inheritedCall(doc: { items?: ItemSpec[] } | undefined): { type: string; args: CallArgs } | null {
  const items = (doc?.items || []).filter(item => !unwrap(item)).filter(item => {
    const call = callOf(item);
    return Boolean(call && call.type !== 'svg' && !isSvgTag(call.type));
  });
  if (items.length !== 1) return null;
  const call = callOf(items[0]);
  if (!call) return null;
  const args = call.args;
  if (args.x !== undefined || args.y !== undefined || args.p !== undefined || args.w !== undefined || args.h !== undefined) return null;
  return call;
}

/** Élément visé par un appel. `pitch: nom` reste la syntaxe d’un terrain nommé. */
export function resolveCall(
  library: Map<string, LibraryEntry>,
  call: { type: string; args: CallArgs },
  genre = 'object'
): LibraryEntry | undefined {
  if (call.type === 'pitch') {
    const name = call.args.name;
    if (name === undefined || name === '') return undefined;
    return library.get(qualify('pitch', String(name)));
  }
  if (library.has(call.type)) return library.get(call.type);
  const qualified = qualify(genre, call.type);
  if (library.has(qualified)) return library.get(qualified);
  for (const kind of ['pitch', 'zone', 'formation', 'shape', 'object', 'player', 'arrow']) {
    const id = qualify(kind, call.type);
    if (library.has(id)) return library.get(id);
  }
  return undefined;
}

function linkedEntry(doc: SchemaDoc, library: Map<string, LibraryEntry>): LibraryEntry | undefined {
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
  const linked = depth > 6 ? undefined : linkedEntry(doc, library);
  const base = linked && linked.doc !== doc ? behaviorOf(linked.doc, library, depth + 1) : QUIET;
  return {
    frame: doc.frame !== undefined ? doc.frame === true : base.frame,
    fill: doc.fill !== undefined ? doc.fill === 'parent' : base.fill,
    box: doc.box === 'full' || doc.box === 'content' ? doc.box : base.box,
    inheritOrigin: doc['inherit-origin'] !== undefined ? doc['inherit-origin'] === true : base.inheritOrigin,
    wash: doc.wash !== undefined ? doc.wash === true : base.wash,
    actor: actorOf(doc.actor) || base.actor,
    insert: insertOf(doc.insert) || base.insert
  };
}

/** Premier appel sans position dont l’élément a `frame`. Un siège, qui a x ou y, ne compte pas. */
export function frameCall(
  doc: { items?: ItemSpec[] } | undefined,
  library: Map<string, LibraryEntry>
): { id: string; type: string; args: CallArgs; ref: string } | null {
  if (!doc) return null;
  const items = doc.items || [];
  for (let index = 0; index < items.length; index += 1) {
    if (unwrap(items[index])) continue;
    const call = callOf(items[index]);
    if (!call || call.type === 'svg' || isSvgTag(call.type)) continue;
    const entry = resolveCall(library, call);
    if (!entry || !behaviorOf(entry.doc, library).frame) continue;
    if (call.args.x !== undefined || call.args.y !== undefined) continue;
    return { id: entry.id, type: call.type, args: call.args, ref: `items/${index}/${call.type}` };
  }
  return null;
}

/** Enfant positionné dont la cible a `frame` et porte cet identifiant. */
export function frameSeat(
  doc: { items?: ItemSpec[] } | undefined,
  library: Map<string, LibraryEntry>,
  targetId: string
): CallArgs | null {
  if (!doc || !targetId) return null;
  for (const item of doc.items || []) {
    const wrapped = unwrap(item);
    const call = callOf(wrapped ? wrapped.item : item);
    if (!call || (call.args.x === undefined && call.args.y === undefined)) continue;
    const entry = resolveCall(library, call);
    if (!entry || entry.id !== targetId || !behaviorOf(entry.doc, library).frame) continue;
    return call.args;
  }
  return null;
}
