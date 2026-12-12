import assert from 'node:assert/strict';
import { parse } from 'yaml';
import { folderEntries, insertElement } from './assist';
import type { LibraryEntry } from './types';

const source = 'version: fccn-schema:1\n';
const ball: LibraryEntry = {
  id: 'object.ball',
  name: 'ball',
  type: 'object',
  dir: 'elements/objects',
  file: 'object.ball.yaml',
  doc: {},
  svgs: []
};

const next = insertElement(source, ball, []);
const doc = parse(next) as { items: Array<{ 'object.ball': { x: number; y: number } }> };
assert.equal(doc.items.length, 1);
assert.equal(typeof doc.items[0]['object.ball'].x, 'number');
assert.equal(typeof doc.items[0]['object.ball'].y, 'number');
assert.match(next, /^items:\n  - object\.ball: /m);

const again = insertElement(next, ball, []);
const both = parse(again) as { items: unknown[] };
assert.equal(both.items.length, 2);

const placed = parse(next) as { pitch?: string; items: Array<{ 'object.ball': { x: number; y: number } }> };
assert.equal(placed.pitch, undefined);
assert.equal(placed.items[0]['object.ball'].y, 0);

const seen = parse(insertElement(source, ball, [], { x: -2, y: 2 })) as {
  items: Array<{ 'object.ball': { x: number; y: number } }>;
};
assert.equal(seen.items[0]['object.ball'].x, -2);
assert.equal(seen.items[0]['object.ball'].y, 2);

const pitch: LibraryEntry = {
  id: 'pitch.rect',
  name: 'rect',
  type: 'pitch',
  dir: 'elements/pitches',
  file: 'pitch.rect.yaml',
  doc: { frame: true, box: 'full', insert: 'field', width: 20, length: 20 },
  svgs: []
};
const onRect = parse(insertElement('version: fccn-schema:1\nitems:\n  - pitch.rect\n', ball, [pitch])) as {
  items: Array<string | { 'object.ball'?: { x: number; y: number } }>;
};
assert.equal(onRect.items[0], 'pitch.rect');
assert.equal((onRect.items[1] as { 'object.ball': { x: number; y: number } })['object.ball'].x, 8.5);
assert.equal((onRect.items[1] as { 'object.ball': { x: number; y: number } })['object.ball'].y, 10);

const field = parse(insertElement(source, pitch, [])) as { pitch?: string; items: string[] };
assert.equal(field.pitch, undefined);
assert.equal(field.items[0], 'pitch.rect');

const sole: LibraryEntry = { ...pitch, name: 'full', doc: { unique: true, insert: 'field' } };
const swapped = parse(insertElement('version: fccn-schema:1\nitems:\n  - pitch.rect\n  - pitch.half\n  - object.ball: { x: 1, y: 2 }\n', sole, [])) as {
  items: Array<string | { 'object.ball'?: { x: number } }>;
};
assert.deepEqual(swapped.items.filter(item => item === 'pitch.rect' || item === 'pitch.half'), ['pitch.rect']);
assert.equal(swapped.items.find(item => typeof item === 'object' && item['object.ball'])?.['object.ball']?.x, 1);

const offered = folderEntries([
  { id: 'player', name: 'player', type: 'player', dir: 'elements/players', file: 'player.yaml', doc: {}, svgs: [] },
  { id: 'object.ball', name: 'ball', type: 'object', dir: 'elements/objects', file: 'object.ball.yaml', doc: {}, svgs: [] }
], 'elements/players');
assert.deepEqual(offered.map(entry => entry.name), ['player']);

const player: LibraryEntry = {
  id: 'player',
  name: 'player',
  type: 'player',
  dir: 'elements/players',
  file: 'player.yaml',
  doc: { insert: 'number', actor: 'player' },
  svgs: []
};
const worn = parse(insertElement(source, player, [], null, { team: 'red', name: 'Gardien' })) as {
  items: Array<{ player: { name: number; team: string } }>;
};
assert.equal(worn.items[0].player.team, 'red');
assert.equal(worn.items[0].player.name, 1);

const numbered = `version: fccn-schema:1
items:
  - player: { name: 1, team: blue, x: 0, y: 0 }
  - player: { name: 2, team: red, x: 4, y: 0 }
`;
const nextBlue = parse(insertElement(numbered, player, [], { x: 8, y: 0 }, { team: 'blue' })) as {
  items: Array<{ player: { name: number; team: string } }>;
};
const nextRed = parse(insertElement(numbered, player, [], { x: 8, y: 0 }, { team: 'red' })) as {
  items: Array<{ player: { name: number; team: string } }>;
};
assert.equal(nextBlue.items[2].player.team, 'blue');
assert.equal(nextBlue.items[2].player.name, 2);
assert.equal(nextRed.items[2].player.team, 'red');
assert.equal(nextRed.items[2].player.name, 1);
assert.equal(nextBlue.items[2].player.x, 8);

const wash: LibraryEntry = {
  id: 'zone.rect',
  name: 'rect',
  type: 'zone',
  dir: 'elements/zones',
  file: 'zone.rect.yaml',
  doc: { units: 'fill', box: 'full', wash: true, insert: 'group', id: 'zone.rect', type: 'zone' },
  svgs: []
};
const dropped = parse(insertElement(source, wash, [], { x: -2, y: 2, span: 10 })) as {
  items: Array<{ 'zone.rect': { x: number; y: number; w: number; h: number; unit: string } }>;
};
assert.equal(dropped.items[0]['zone.rect'].x, -2);
assert.equal(dropped.items[0]['zone.rect'].y, 2);
assert.equal(dropped.items[0]['zone.rect'].w, 1.2);
assert.equal(dropped.items[0]['zone.rect'].h, 0.84);
assert.equal(dropped.items[0]['zone.rect'].unit, 'meters');

const plot: LibraryEntry = {
  id: 'shape.plot-rect',
  name: 'plot-rect',
  type: 'shape',
  dir: 'elements/setups',
  file: 'shape.plot-rect.yaml',
  doc: { fill: 'parent', units: 'relative', insert: 'group', id: 'shape.plot-rect', type: 'shape' },
  svgs: []
};
const outlined = parse(insertElement(source, plot, [], { x: 10, y: 20, span: 10 })) as {
  items: Array<{ 'shape.plot-rect': { x: number; y: number; w: number; h: number; unit: string } }>;
};
assert.equal(outlined.items[0]['shape.plot-rect'].w, 1.2);
assert.equal(outlined.items[0]['shape.plot-rect'].h, 0.84);
assert.equal(outlined.items[0]['shape.plot-rect'].x, 10);
assert.equal(outlined.items[0]['shape.plot-rect'].y, 20);
assert.equal(outlined.items[0]['shape.plot-rect'].unit, 'meters');

const gate: LibraryEntry = {
  id: 'shape.gate',
  name: 'gate',
  type: 'shape',
  dir: 'elements/setups',
  file: 'shape.gate.yaml',
  doc: { fill: 'parent', units: 'relative', insert: 'group' },
  svgs: []
};
const placedGate = parse(insertElement(source, gate, [], { x: 4, y: 6, span: 10 })) as {
  items: Array<{ 'shape.gate': { x: number; y: number; w: number; h: number; unit: string } }>;
};
assert.equal(placedGate.items[0]['shape.gate'].x, 4);
assert.equal(placedGate.items[0]['shape.gate'].y, 6);
assert.equal(placedGate.items[0]['shape.gate'].w, 1.2);
assert.equal(placedGate.items[0]['shape.gate'].h, 0.84);
assert.equal(placedGate.items[0]['shape.gate'].unit, 'meters');

const loose: LibraryEntry = { ...gate, id: 'shape.note', doc: { insert: 'group' } };
const plain = parse(insertElement(source, loose, [])) as { items: string[] };
assert.equal(plain.items[0], 'shape.note');

const run: LibraryEntry = {
  id: 'arrow.run',
  name: 'Course',
  type: 'arrow',
  dir: 'elements/arrows',
  file: 'arrow.run.yaml',
  doc: { actor: 'player_run', insert: 'path', trace: { motif: 'none' } },
  svgs: []
};
const drawn = parse(insertElement(source, run, [])) as {
  items?: Array<{ 'arrow.run': { p: { x: number }; to: { x: number } } }>;
  phases?: unknown;
};
assert.equal(drawn.phases, undefined);
assert.equal(drawn.items?.length, 1);
assert.equal(typeof drawn.items?.[0]['arrow.run'].p.x, 'number');
assert.equal(drawn.items?.[0]['arrow.run'].to.x, drawn.items?.[0]['arrow.run'].p.x + 3);

const pass: LibraryEntry = {
  id: 'arrow.pass',
  name: 'Passe',
  type: 'arrow',
  dir: 'elements/arrows',
  file: 'arrow.pass.yaml',
  doc: { insert: 'path', 'insert-length': '12%' },
  svgs: []
};
const wide = 'version: fccn-schema:1\nparams:\n  - $size: { width: 105, length: 68 }\nitems: []\n';
const shot = parse(insertElement(wide, pass, [])) as {
  items: Array<{ 'arrow.pass': { p: { x: number }; to: { x: number } } }>;
};
assert.equal(Math.round((shot.items[0]['arrow.pass'].to.x - shot.items[0]['arrow.pass'].p.x) * 10) / 10, 12.6);

const ladder: LibraryEntry = {
  id: 'object.ladder',
  name: 'ladder',
  type: 'object',
  dir: 'elements/objects',
  file: 'object.ladder.yaml',
  doc: { insert: 'point', 'stretch-x': 'fixed', 'real-w': 4, 'insert-length': '12%' },
  svgs: []
};
const small = 'version: fccn-schema:1\nparams:\n  - $size: { width: 20, length: 15 }\nitems: []\n';
const rung = parse(insertElement(small, ladder, [])) as { items: Array<{ 'object.ladder': { w: number } }> };
assert.equal(rung.items[0]['object.ladder'].w, 4);

console.log('assist insert ok');
