import { curvePath } from '$lib/trajectory';
import { parseDocument, YAMLMap, YAMLSeq } from 'yaml';
import { behaviorOf, frameCall } from './behavior';
import { BLOCK_DRAW, callParts } from './blocks';
import { ensureBlock } from './edit';
import { blockRank, inheritedValue } from './family';
import { genreHits, genreOf, plainItems } from './items';
import { readSchema } from './layout';
import { parseShare } from './size';
import { callOf, formationPlayers, type FormationSide } from './scene';
import { isSvgTag } from './svgShape';
import { formatSchema } from './format';
import type { LibraryEntry, SchemaDoc } from './types';

export function inFolder(entries: LibraryEntry[], dir: string): LibraryEntry[] {
  const prefix = dir.replace(/\/$/, '');
  return entries
    .filter(entry => entry.dir === prefix || entry.dir.startsWith(`${prefix}/`))
    .filter(entry => /\.ya?ml$/i.test(entry.file))
    .sort((a, b) => a.name.localeCompare(b.name, 'fr'));
}

/** Éléments dont le fichier est directement dans ce dossier. */
export function folderEntries(entries: LibraryEntry[], dir: string): LibraryEntry[] {
  const prefix = dir.replace(/\/$/, '');
  return entries
    .filter(entry => entry.dir === prefix && /\.ya?ml$/i.test(entry.file))
    .sort((a, b) => a.name.localeCompare(b.name, 'fr'));
}

/** Premier segment de chemin sous le dossier. */
export function childFolders(entries: LibraryEntry[], dir: string): string[] {
  const prefix = dir.replace(/\/$/, '');
  const names = new Set<string>();
  for (const entry of entries) {
    if (!entry.dir.startsWith(`${prefix}/`)) continue;
    const rest = entry.dir.slice(prefix.length + 1);
    const next = rest.split('/')[0];
    if (next) names.add(next);
  }
  return [...names].sort((a, b) => a.localeCompare(b, 'fr'));
}

function placedPitch(doc: SchemaDoc): { name: string; width: number; length: number } {
  for (const item of plainItems(doc.items)) {
    const call = callOf(item);
    if (!call || genreOf(call.type) !== 'pitch' || call.args.x !== undefined || call.args.y !== undefined) continue;
    const name = call.type.startsWith('pitch.') ? call.type.slice('pitch.'.length) : '';
    return {
      name,
      width: Number(call.args.width) || 0,
      length: Number(call.args.length) || 0
    };
  }
  return { name: '', width: 0, length: 0 };
}

export function pitchOfSource(source: string): string {
  try {
    const name = placedPitch(readSchema(source)).name;
    if (!name) return '';
    return name.includes('.') ? name : `pitch.${name}`;
  } catch {
    return '';
  }
}

function rewrite(source: string, change: (doc: ReturnType<typeof parseDocument>) => void): string {
  const doc = parseDocument(source);
  if (doc.errors.length) throw new Error('YAML illisible');
  change(doc);
  let next = doc.toString({ collectionStyle: 'any', lineWidth: 0 });
  if (!next.endsWith('\n')) next += '\n';
  return formatSchema(next);
}

function libraryMap(library: LibraryEntry[]): Map<string, LibraryEntry> {
  return new Map(library.map(entry => [entry.id, entry]));
}

function pitchCenter(source: string, library: LibraryEntry[]): { x: number; y: number } {
  let doc: SchemaDoc = {};
  try { doc = readSchema(source); } catch { /* centre par défaut */ }
  const map = libraryMap(library);
  const frame = frameCall(doc, map);
  const known = frame ? map.get(frame.id)?.doc : undefined;
  const cited = known ? frameCall(known, map) : null;
  const base = cited ? map.get(cited.id)?.doc : undefined;
  const width = Number(known?.width) || Number(frame?.args.width) || Number(base?.width) || 0;
  const length = Number(known?.length) || Number(frame?.args.length) || Number(base?.length) || 0;
  const count = doc.items?.length || 0;
  const shift = ((count % 4) - 1.5) * 3;
  if (!width || !length) {
    return { x: Math.round(shift * 100) / 100, y: 0 };
  }
  return {
    x: Math.round((width / 2 + shift) * 100) / 100,
    y: Math.round((length / 2) * 100) / 100
  };
}

/** Grand côté du schéma, ou du terrain qu’il porte. */
function hostSpan(source: string, library: LibraryEntry[]): number {
  let doc: SchemaDoc = {};
  try { doc = readSchema(source); } catch { return 0; }
  const own = Math.max(Number(doc.width) || 0, Number(doc.length) || 0);
  if (own > 0) return own;
  const map = libraryMap(library);
  const frame = frameCall(doc, map);
  const known = frame ? map.get(frame.id)?.doc : undefined;
  return Math.max(Number(known?.width) || Number(frame?.args.width) || 0, Number(known?.length) || Number(frame?.args.length) || 0);
}

/** Distance `$preview.p` → `$preview.to`, héritée de la base. */
function previewSpan(entry: LibraryEntry, library: LibraryEntry[]): number | undefined {
  const map = libraryMap(library);
  const start = inheritedValue(entry, map, 'preview-p');
  const end = inheritedValue(entry, map, 'preview-to');
  if (!start || !end) return undefined;
  const reach = Math.hypot(end.x - start.x, end.y - start.y);
  return reach > 0 ? Math.round(reach * 100) / 100 : undefined;
}

/** Longueur à l’insertion d’un chemin : distance de preview, sinon 3 m. */
function insertReach(entry: LibraryEntry, _source: string, library: LibraryEntry[]): number {
  return previewSpan(entry, library) ?? 3;
}

function dropAt(source: string, library: LibraryEntry[], view?: { x: number; y: number } | null): { x: number; y: number } {
  if (view && Number.isFinite(view.x) && Number.isFinite(view.y)) {
    return {
      x: Math.round(view.x * 100) / 100,
      y: Math.round(view.y * 100) / 100
    };
  }
  return pitchCenter(source, library);
}

function declaredTeam(entry: LibraryEntry): string {
  let team = 'blue';
  for (const item of entry.doc.parameters || []) {
    if (!item || typeof item !== 'object') continue;
    const value = item.team;
    if (typeof value === 'string' && value) team = value;
  }
  return team;
}

/** Prochain numéro libre de cette équipe. Une équipe sans numéro écrit compte pour `fallback`. */
export function nextPlayer(source: string, team: string, fallback = 'blue', start = 1): number {
  let doc: SchemaDoc = {};
  try { doc = readSchema(source); } catch { /* 1 */ }
  const used = new Set<number>();
  const walk = (node: { items?: SchemaDoc['items']; zone?: SchemaDoc['items']; formation?: SchemaDoc['items']; shape?: SchemaDoc['items'] } | undefined) => {
    if (!node) return;
    for (const hit of genreHits(node)) {
      const player = hit.item.player;
      if (player !== undefined && player !== null) {
        const args = typeof player === 'object' ? player : {};
        const own = typeof args.team === 'string' && args.team ? args.team : fallback;
        if (own === team) {
          const name = typeof player === 'object' ? player.name : player;
          const number = typeof name === 'number' ? name : Number(name);
          if (Number.isInteger(number)) used.add(number);
        }
      }
      const call = callOf(hit.item);
      if (call) walk(call.args);
    }
  };
  walk(doc);
  let number = Number.isInteger(start) && start > 0 ? start : 1;
  while (used.has(number)) number += 1;
  return number;
}

function meters(value: number): number {
  return Math.round(value * 100) / 100;
}

/** Géométrie d’une zone posée, en mètres. `x`/`y` est le centre, comme le rectangle. */
function zoneBody(x: number, y: number, viewSpan = 0): Record<string, unknown> {
  const seen = viewSpan > 0 ? viewSpan : 10;
  const span = meters(seen * 0.12);
  return { x: meters(x), y: meters(y), w: span, h: meters(span * 0.7), unit: 'meters' };
}

/** Rectangle libre, en mètres. `x`/`y` est le centre, comme un rectangle dessiné. */
function outlineBody(x: number, y: number, viewSpan = 0): Record<string, unknown> {
  const seen = viewSpan > 0 ? viewSpan : 10;
  const span = meters(seen * 0.12);
  return { x: meters(x), y: meters(y), w: span, h: meters(span * 0.7), unit: 'meters' };
}

/** Géométrie d’un tracé, en mètres. `x`/`y` est le centre. `span` est le petit côté visible. */
function shapeBody(kind: string, x: number, y: number, viewSpan = 0): Record<string, unknown> {
  const seen = viewSpan > 0 ? viewSpan : 10;
  const span = meters(seen * 0.12);
  const sw = meters(span / 30);
  const cx = meters(x);
  const cy = meters(y);
  const ink = { fill: '#f59e0b', stroke: '#b45309', 'stroke-width': sw };
  const line = { fill: 'none', stroke: '#ffffff', 'stroke-width': sw };
  if (kind === 'circle') return { x: cx, y: cy, r: meters(span / 2), ...ink };
  if (kind === 'ellipse') return { x: cx, y: cy, rx: meters(span / 2), ry: meters(span * 0.32), ...line, ...ink };
  if (kind === 'line') return { x1: meters(cx - span / 2), y1: cy, x2: meters(cx + span / 2), y2: cy, ...line };
  if (kind === 'polyline') return { points: `${meters(cx - span / 2)},${cy} ${meters(cx + span / 2)},${cy}`, ...line };
  if (kind === 'polygon') {
    const points = [[cx, meters(cy - span / 2)], [meters(cx + span / 2), meters(cy + span * 0.35)], [meters(cx - span / 2), meters(cy + span * 0.35)]]
      .map(pair => pair.join(','))
      .join(' ');
    return { points, ...ink };
  }
  if (kind === 'path') {
    return {
      d: curvePath([
        { x: meters(cx - span / 2), y: cy },
        { x: cx, y: meters(cy + span * 0.45) },
        { x: meters(cx + span / 2), y: cy }
      ]),
      curve: 'smooth',
      ...line
    };
  }
  return { x: cx, y: cy, width: span, height: meters(span * 0.7), ...ink };
}

function addEntry(seq: YAMLSeq, name: string, bare: boolean, body: Record<string, unknown> | null) {
  if (bare) {
    seq.add(body || {});
    return;
  }
  if (!name) return;
  if (!body || !Object.keys(body).length) {
    seq.add(name);
    return;
  }
  const call = new YAMLMap();
  call.set(name, body);
  seq.add(call);
}

function writeCall(doc: ReturnType<typeof parseDocument>, entryId: string, library: LibraryEntry[], body: Record<string, unknown> | null, unique = false) {
  const parts = callParts(entryId);
  const family = parts.family;
  const names = libraryMap(library);
  const block = ensureBlock(doc, family, key => blockRank(key, names));
  if (!block) return;
  if (unique) block.seq.items.splice(0, block.seq.items.length);
  addEntry(block.seq, parts.name, parts.bare, body);
}

/** Insère un tracé SVG dans `items`, au centre de la zone affichée. */
export function insertShape(
  source: string,
  kind: string,
  library: LibraryEntry[],
  view?: { x: number; y: number; span?: number } | null
): string {
  if (!isSvgTag(kind)) throw new Error('forme inconnue');
  const at = dropAt(source, library, view);
  const body = shapeBody(kind, at.x, at.y, view?.span || 0);
  return rewrite(source, doc => {
    const names = libraryMap(library);
    const block = ensureBlock(doc, BLOCK_DRAW, key => blockRank(key, names));
    if (!block) return;
    const call = new YAMLMap();
    call.set(kind, body);
    block.seq.add(call);
  });
}

/** Arguments de la vignette. `name` est le libellé, pas une valeur du schéma. */
function givenArgs(args?: Record<string, string | number>): Record<string, string | number> {
  const out: Record<string, string | number> = {};
  for (const [key, value] of Object.entries(args || {})) {
    if (key === 'name') continue;
    if (typeof value === 'string' || typeof value === 'number') out[key] = value;
  }
  return out;
}

export function isFormationCopy(entry: LibraryEntry, library: Map<string, LibraryEntry>): boolean {
  return genreOf(entry.id, library) === 'formation' && inheritedValue(entry, library, 'insert-by-value') === true;
}

function playerFallback(library: Map<string, LibraryEntry>): string {
  const player = library.get('player');
  return player ? declaredTeam(player) : 'blue';
}

function resolvedTeam(team: unknown, fallback: string): string {
  return typeof team === 'string' && team ? team : fallback;
}

/** Deux camps déjà colorés : l’insertion garde les équipes écrites. */
export function formationAsksTeam(entry: LibraryEntry, library: LibraryEntry[] | Map<string, LibraryEntry>): boolean {
  const names = library instanceof Map ? library : libraryMap([entry, ...library]);
  if (!isFormationCopy(entry, names)) return false;
  const fallback = playerFallback(names);
  const teams = new Set<string>();
  const walk = (items: unknown) => {
    if (!Array.isArray(items)) return;
    for (const item of items) {
      const call = callOf(item);
      if (!call) continue;
      if (genreOf(call.type, names) === 'player') teams.add(resolvedTeam(call.args.team, fallback));
      walk(call.args.items);
    }
  };
  walk(entry.doc.items);
  const field = [...teams].filter(team => team !== 'white');
  return field.length <= 1;
}

function paintFormationTeam<T extends { args: { team?: unknown } }>(
  players: T[],
  team: string,
  fallback: string
): T[] {
  if (!team) return players;
  const teams = new Set(players.map(player => resolvedTeam(player.args.team, fallback)));
  if ([...teams].filter(item => item !== 'white').length > 1) return players;
  return players.map(player => ({ ...player, args: { ...player.args, team } }));
}

/** Une écriture, avec les références des joueurs réellement ajoutés. */
export function insertFormation(source: string, entry: LibraryEntry, library: LibraryEntry[], side?: FormationSide, args?: Record<string, string | number>): { source: string; refs: string[] } {
  const names = libraryMap([entry, ...library]);
  if (entry.doc.hidden === true || !isFormationCopy(entry, names)) return { source, refs: [] };
  const host = readSchema(source);
  const given = givenArgs(args);
  const team = typeof given.team === 'string' ? given.team : '';
  const { team: _team, ...place } = given;
  const players = paintFormationTeam(formationPlayers(host, entry, names, side, place), team, playerFallback(names));
  if (!players.length) return { source, refs: [] };
  const refs = (doc: SchemaDoc) => genreHits(doc)
    .filter(hit => genreOf(callOf(hit.item)?.type || '', names) === 'player').map(hit => hit.ref);
  const count = refs(host).length;
  const next = rewrite(source, doc => {
    const block = ensureBlock(doc, 'player', key => blockRank(key, names));
    if (!block) return;
    for (const player of players) {
      const { name, bare } = callParts(player.id);
      addEntry(block.seq, name, bare, { ...player.args });
    }
  });
  return { source: next, refs: refs(readSchema(next)).slice(count) };
}

/** Insère l’élément choisi. Un objet se pose au centre de la zone affichée. */
export function insertElement(
  source: string,
  entry: LibraryEntry,
  library: LibraryEntry[],
  view?: { x: number; y: number; span?: number } | null,
  args?: Record<string, string | number>
): string {
  if (entry.doc.hidden === true) return source;
  const names = libraryMap([entry, ...library]);
  if (isFormationCopy(entry, names)) return insertFormation(source, entry, library, undefined, args).source;
  const behavior = behaviorOf(entry.doc, names);
  if (inheritedValue(entry, names, 'unique') === true) {
    return rewrite(source, doc => writeCall(doc, entry.id, library, null, true));
  }
  if (genreOf(entry.id, names) === 'zone') {
    const at = dropAt(source, library, view);
    const body = { ...zoneBody(at.x, at.y, view?.span || 0), ...givenArgs(args) };
    return rewrite(source, doc => writeCall(doc, entry.id, library, body));
  }
  if (behavior.insert === 'field') {
    const unique = Boolean(inheritedValue(entry, libraryMap(library), 'unique'));
    return rewrite(source, doc => writeCall(doc, entry.id, library, null, unique));
  }
  if (behavior.insert === 'group') {
    const at = dropAt(source, library, view);
    const body = behavior.fill && genreOf(entry.id, names) === 'shape'
      ? { ...outlineBody(at.x, at.y, view?.span || 0), ...givenArgs(args) }
      : null;
    return rewrite(source, doc => writeCall(doc, entry.id, library, body));
  }
  const at = dropAt(source, library, view);
  if (behavior.insert === 'number') {
    const extras = givenArgs(args);
    const fallback = declaredTeam(entry);
    const team = String(extras.team ?? fallback);
    const name = nextPlayer(source, team, fallback);
    const body: Record<string, unknown> = { name, x: at.x, y: at.y };
    Object.assign(body, extras);
    body.name = name;
    return rewrite(source, doc => writeCall(doc, entry.id, library, body));
  }
  if (behavior.insert === 'path') {
    const reach = insertReach(entry, source, library);
    return rewrite(source, doc => writeCall(doc, entry.id, library, {
      p: { x: at.x, y: at.y },
      to: { x: at.x + reach, y: at.y },
      ...givenArgs(args)
    }));
  }
  const placed: Record<string, unknown> = { x: at.x, y: at.y, ...givenArgs(args) };
  if (behavior.insert === 'point' && (entry.doc['stretch-x'] || entry.doc['stretch-y'])) {
    const part = parseShare(inheritedValue(entry, libraryMap(library), 'insert-length'));
    const span = hostSpan(source, library);
    const real = Number(entry.doc['real-w']) || 0;
    if (part !== undefined && span > 0 && real > 0) placed.w = Math.max(real, Math.round(part * span * 100) / 100);
  }
  return rewrite(source, doc => writeCall(doc, entry.id, library, placed));
}

export function libraryIcon(entry: LibraryEntry): string {
  return (entry.doc.preview || '').replace(/<\?xml[\s\S]*?\?>/g, '').trim();
}