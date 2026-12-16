import assert from 'node:assert/strict';
import { parse } from 'yaml';
import { setArg, setSize } from './edit';
import { chooseTarget } from './order';
import { buildScene, elementScene } from './scene';
import type { LibraryEntry, SchemaDoc } from './types';

assert.equal(chooseTarget([
  { ref: 'items/0/zone.rect', z: 0 },
  { ref: 'items/1/player', z: 5 }
], ''), 'items/1/player');
assert.equal(chooseTarget([
  { ref: 'items/0/zone.rect', z: 0 },
  { ref: 'items/1/player', z: 5 }
], 'items/0/zone.rect'), 'items/0/zone.rect');
assert.equal(chooseTarget([
  { ref: 'items/0/a', z: 0 },
  { ref: 'items/2/b', z: 0 },
  { ref: 'items/1/c', z: 0 }
], ''), 'items/2/b');
assert.equal(chooseTarget([
  { ref: 'items/1/group/items/0/zone.rect', z: 0 },
  { ref: 'items/1/group/items/3/player', z: 0 }
], ''), 'items/1/group/items/3/player');

const pitch: LibraryEntry = {
  id: 'pitch.rect',
  name: 'rect',
  type: 'pitch',
  dir: 'elements/pitches',
  file: 'pitch.rect.yaml',
  doc: { frame: true, box: 'full', insert: 'field', width: 20, length: 20, band: 0, id: 'pitch.rect', type: 'pitch' },
  svgs: [{ when: {}, markup: '<rect width="100%" height="100%"/>', viewBox: '0 0 100 100', fixed: true }]
};
const zone: LibraryEntry = {
  id: 'zone.rect',
  name: 'rect',
  type: 'zone',
  dir: 'elements/zones',
  file: 'zone.rect.yaml',
  doc: { units: 'fill', box: 'full', wash: true, insert: 'group', id: 'zone.rect', type: 'zone' },
  svgs: [{ when: {}, markup: '<rect width="100%" height="100%"/>', viewBox: '0 0 100 100' }]
};
const player: LibraryEntry = {
  id: 'player',
  name: 'player',
  type: 'player',
  dir: 'elements/players',
  file: 'player.yaml',
  doc: { actor: 'player', insert: 'number', 'z-index': 5, id: 'player', type: 'player' },
  svgs: [{ when: {}, markup: '<circle r="1"/>', viewBox: '-1 -1 2 2' }]
};
const ball: LibraryEntry = {
  id: 'object.ball',
  name: 'ball',
  type: 'object',
  dir: 'elements/objects',
  file: 'object.ball.yaml',
  doc: { actor: 'ball', insert: 'point', 'z-index': 6, id: 'object.ball', type: 'object' },
  svgs: [{ when: {}, markup: '<circle r="1"/>', viewBox: '-1 -1 2 2' }]
};
const library = new Map<string, LibraryEntry>([pitch, zone, player, ball].map(item => [item.id, item]));

const locked = elementScene(
  { id: 'sample.field', type: 'sample', items: ['pitch.rect'] } as SchemaDoc,
  library,
  0,
  0,
  true
);
assert.match(locked, /data-field="items\/0\/pitch\.rect"[^>]*data-locked="1"|data-locked="1"[^>]*data-field="items\/0\/pitch\.rect"/);

const open = elementScene(
  { id: 'sample.field', type: 'sample', items: [{ 'pitch.rect': { locked: false } }] } as SchemaDoc,
  library,
  0,
  0,
  true
);
assert.equal(open.includes('data-locked'), false);

const scene = buildScene({
  id: 'sample.zones',
  type: 'sample',
  items: ['pitch.rect', 'zone.rect', { player: { name: 4, x: 2, y: 2 } }, { 'object.ball': { x: 3, y: 3 } }]
} as SchemaDoc, library, 0, 0);
const placed = scene.zones.find(item => item.ref === 'items/1/zone.rect');
assert.ok(placed, 'zone posée');
assert.ok(Math.abs((placed?.w ?? 0) - 20) < 1e-6, `largeur ${placed?.w}`);
assert.ok(Math.abs((placed?.h ?? 0) - 20) < 1e-6, `hauteur ${placed?.h}`);
assert.ok(Math.abs((placed?.x ?? NaN)) < 1e-6, `origine x ${placed?.x}`);
assert.ok(Math.abs((placed?.y ?? NaN)) < 1e-6, `origine y ${placed?.y}`);
assert.equal(placed?.relative, true);
assert.equal(placed?.sx, 20);
assert.equal(placed?.sy, 20);

const svg = elementScene({
  id: 'sample.zones',
  type: 'sample',
  items: ['pitch.rect', 'zone.rect', { player: { name: 4, x: 2, y: 2 } }, { 'object.ball': { x: 3, y: 3 } }]
} as SchemaDoc, library, 0, 0, true);
const zoneAt = svg.indexOf('data-kind="zone"');
const playerAt = svg.indexOf('data-kind="player"');
const ballAt = svg.lastIndexOf('data-ball="1"');
assert.ok(zoneAt >= 0 && playerAt > zoneAt, 'le joueur passe au-dessus de la zone');
assert.ok(ballAt > playerAt, 'le ballon passe au-dessus du joueur');
assert.match(svg, /data-kind="zone"[^>]*data-fit="free"/);
assert.match(svg, /data-kind="zone"[^>]*data-rel="1"/);
assert.match(svg, /data-kind="player"[^>]*data-z="5"/);
assert.match(svg, /data-ball="1"[^>]*data-z="6"|data-z="6"[^>]*data-ball="1"/);

const covered = elementScene({
  id: 'sample.zones',
  type: 'sample',
  items: [
    'pitch.rect',
    { 'zone.rect': { x: 2, y: 2, w: 6, h: 6, unit: 'meters', 'z-index': 40 } },
    { player: { name: 4, x: 2, y: 2, 'z-index': 1 } }
  ]
} as SchemaDoc, library, 0, 0, true);
assert.ok(covered.indexOf('data-kind="zone"') < covered.indexOf('data-kind="player"'), 'une zone reste sous le joueur');

const held = elementScene({
  id: 'sample.zones',
  type: 'sample',
  items: ['pitch.rect', { player: { name: 4, x: 2, y: 2, locked: true } }]
} as SchemaDoc, library, 0, 0, true);
assert.match(held, /data-kind="player"[^>]*data-locked="1"/);

const centered = buildScene({
  id: 'sample.zones',
  type: 'sample',
  items: ['pitch.rect', { 'zone.rect': { x: 4, y: 6, w: 2, h: 4, unit: 'meters' } }]
} as SchemaDoc, library, 0, 0);
const box = centered.zones.find(item => item.ref === 'items/1/zone.rect');
assert.ok(Math.abs((box?.x ?? NaN) - 3) < 1e-6, `coin x ${box?.x}`);
assert.ok(Math.abs((box?.y ?? NaN) - 4) < 1e-6, `coin y ${box?.y}`);
assert.ok(Math.abs((box?.w ?? NaN) - 2) < 1e-6);
assert.ok(Math.abs((box?.h ?? NaN) - 4) < 1e-6);
assert.equal(box?.relative, false);

const bare = `id: sample.zones
type: sample
items:
  - pitch.rect
  - zone.rect
`;
const resized = setArg(setSize(bare, 'items/1/zone.rect', 1.2, null, 0.6, 0.5), 'items/1/zone.rect', 'unit', 'relative');
const wide = buildScene(parse(resized) as SchemaDoc, library, 0, 0).zones.find(item => item.ref === 'items/1/zone.rect');
assert.equal(wide?.relative, true);
assert.ok(Math.abs((wide?.w ?? 0) - 24) < 1e-6, `largeur relative ${wide?.w}`);
assert.ok(Math.abs((wide?.x ?? NaN)) < 1e-6, `coin relatif ${wide?.x}`);

console.log('scene order ok');
