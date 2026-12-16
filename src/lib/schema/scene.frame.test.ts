import assert from 'node:assert/strict';
import { SchemaLayoutError } from './layout';
import { buildScene, elementScene, renderSvg } from './scene';
import type { LibraryEntry, Scene, SchemaDoc } from './types';

const scene: Scene = {
  width: 20,
  length: 20,
  margin: 1.5,
  drawing: '',
  ink: '',
  inkBounds: [],
  zones: [],
  players: [],
  marks: [],
  arrows: [],
  balls: [{ x: 29.5, y: 52.5, svg: '', radius: 0.2 }],
  duration: 0
};

const svg = renderSvg(scene);
const box = svg.match(/viewBox="0 0 ([0-9.]+) ([0-9.]+)"/);
assert.ok(box);
const width = Number(box[1]);
const height = Number(box[2]);
assert.ok(width > 29.5, `largeur ${width}`);
assert.ok(height > 52.5, `hauteur ${height}`);

const artboard: Scene = {
  width: 40,
  length: 20,
  margin: 0,
  drawing: '',
  ink: '',
  inkBounds: [],
  zones: [],
  players: [],
  marks: [{
    x: 12,
    y: 8,
    ux: 0.01,
    uy: 0.01,
    svg: '<g transform="translate(-400 -700)"><polygon points="400 700, 500 700, 500 800, 400 800"/></g>'
  }],
  arrows: [],
  balls: [],
  duration: 0
};
const fitted = renderSvg(artboard);
const fittedBox = fitted.match(/viewBox="0 0 ([0-9.]+) ([0-9.]+)"/);
assert.ok(fittedBox);
assert.ok(Number(fittedBox[1]) < 50, `largeur ${fittedBox[1]}`);
assert.ok(Number(fittedBox[2]) < 30, `hauteur ${fittedBox[2]}`);

const rect: LibraryEntry = {
  id: 'pitch.rect',
  name: 'rect',
  type: 'pitch',
  dir: 'elements/pitches',
  file: 'pitch.rect.yaml',
  doc: { frame: true, box: 'full', insert: 'field', width: 20, length: 20, id: 'pitch.rect', type: 'pitch' },
  svgs: [{ when: {}, markup: '<rect width="100%" height="100%"/>', viewBox: '0 0 100 100', fixed: true }]
};
const drawn = elementScene(
  { id: 'sample.field', type: 'sample', items: ['pitch.rect'] } as SchemaDoc,
  new Map([[rect.id, rect]]),
  0,
  0,
  true
);
assert.match(drawn, /<svg[^>]*data-fixed="1"/);
assert.match(drawn, /data-field="items\/0\/pitch\.rect"/);
assert.equal(drawn.includes('data-pick="items/0/pitch"'), false);

const full: LibraryEntry = {
  id: 'pitch.full',
  name: 'full',
  type: 'pitch',
  dir: 'elements/pitches',
  file: 'pitch.full.yaml',
  doc: { frame: true, box: 'full', 'inherit-origin': true, insert: 'field', width: 68, length: 105, margin: 2, origin: { x: 34, y: 52.5 }, id: 'pitch.full', type: 'pitch' },
  svgs: []
};
const ball: LibraryEntry = {
  id: 'object.ball',
  name: 'ball',
  type: 'object',
  dir: 'elements/objects',
  file: 'object.ball.yaml',
  doc: { id: 'object.ball', type: 'object', actor: 'ball', insert: 'point' },
  svgs: []
};
const centered = elementScene(
  { id: 'sample.temp', type: 'sample', 'inherit-origin': true, items: [{ 'object.ball': { x: 0.355, y: 0.436 } }, 'pitch.full'] } as SchemaDoc,
  new Map([[full.id, full], [ball.id, ball]]),
  0,
  0,
  true
);
assert.match(centered, /viewBox="0 0 106 161\.5"/);
assert.match(centered, /data-ball="1"[^>]*data-x="0\.355"/);
assert.match(centered, /translate\(0\.355 /);

const cell: LibraryEntry = {
  id: 'zone.rect',
  name: 'rect',
  type: 'zone',
  dir: 'elements/zones',
  file: 'zone.rect.yaml',
  doc: { units: 'fill', box: 'full', wash: true, id: 'zone.rect', type: 'zone' },
  svgs: [{ when: {}, markup: '<rect width="100%" height="100%"/>', viewBox: '0 0 100 100' }]
};
const columns: LibraryEntry = {
  id: 'zone.columns',
  name: 'columns',
  type: 'zone',
  dir: 'elements/zones',
  file: 'zone.columns.yaml',
  doc: {
    units: 'fill',
    box: 'full',
    wash: true,
    id: 'zone.columns',
    type: 'zone',
    items: [
      { 'zone.rect': { x: 0.25, w: 0.5, h: 1 } },
      { 'zone.rect': { x: 0.75, w: 0.5, h: 1 } }
    ]
  },
  svgs: []
};
const grid = elementScene(
  { id: 'sample.zones', type: 'sample', items: ['zone.columns'] } as SchemaDoc,
  new Map([[columns.id, columns], [cell.id, cell]]),
  0,
  0,
  true
);
assert.deepEqual(grid.match(/data-field="[^"]+"/g), [
  'data-field="items/0/zone.columns"',
  'data-field="items/0/zone.columns"'
]);

const player: LibraryEntry = {
  id: 'player',
  name: 'player',
  type: 'player',
  dir: 'elements/players',
  file: 'player.yaml',
  doc: { actor: 'player', insert: 'number', id: 'player', type: 'player' },
  svgs: [{ when: {}, markup: '<g/>', viewBox: '-1 -1 2 2' }]
};
const wash: LibraryEntry = {
  id: 'zone.rect',
  name: 'rect',
  type: 'zone',
  dir: 'elements/zones',
  file: 'zone.rect.yaml',
  doc: { units: 'fill', box: 'full', wash: true, id: 'zone.rect', type: 'zone' },
  svgs: [{ when: {}, markup: '<rect width="100%" height="100%"/>', viewBox: '0 0 100 100' }]
};
const groupLibrary = new Map<string, LibraryEntry>([[player.id, player], [wash.id, wash], [rect.id, rect], [full.id, full]]);
const shifted = buildScene({
  items: [{
    group: {
      x: 20,
      y: 10,
      items: [
        { player: { name: 2, x: 0, y: 0 } },
        { player: { name: 3, x: 6, y: 0 } }
      ]
    }
  }]
} as SchemaDoc, groupLibrary, 0, 0);
const byName = (name: string) => shifted.players.find(item => item.id.endsWith(`:${name}`));
assert.ok(Math.abs((byName('2')?.x ?? NaN) - 20) < 1e-6, `joueur 2 x ${byName('2')?.x}`);
assert.ok(Math.abs((byName('2')?.y ?? NaN) - 10) < 1e-6, `joueur 2 y ${byName('2')?.y}`);
assert.ok(Math.abs((byName('3')?.x ?? NaN) - 26) < 1e-6, `joueur 3 x ${byName('3')?.x}`);

const wrapped = buildScene({
  items: [{
    group: {
      items: [
        { player: { name: 2, x: 0, y: 0 } },
        { player: { name: 3, x: 6, y: 0 } },
        { 'zone.rect': { title: 'duo' } }
      ]
    }
  }]
} as SchemaDoc, groupLibrary, 0, 0);
const duo = wrapped.zones[0];
assert.ok(duo, 'zone du groupe');
for (const mate of wrapped.players) {
  assert.ok(mate.x >= duo.x - 1e-6 && mate.x <= duo.x + duo.w + 1e-6, `x ${mate.x} hors zone`);
  assert.ok(mate.y >= duo.y - 1e-6 && mate.y <= duo.y + duo.h + 1e-6, `y ${mate.y} hors zone`);
}

const hosted = buildScene({
  items: [{ group: { x: 4, y: 2, items: ['pitch.rect'] } }]
} as SchemaDoc, groupLibrary, 0, 0);
assert.match(hosted.drawing, /data-field="items\/0\/group"/);
assert.match(hosted.drawing, /x="4" y="-2" width="20" height="20"/);

assert.throws(
  () => buildScene({
    items: [{ group: { items: ['pitch.rect', 'pitch.full'] } }]
  } as SchemaDoc, groupLibrary, 0, 0),
  (err: unknown) => err instanceof SchemaLayoutError && /un seul terrain/.test(err.message)
);
assert.throws(
  () => buildScene({
    items: [{ 'zone.rect': { items: [{ player: { name: 1, x: 0, y: 0 } }] } }]
  } as SchemaDoc, groupLibrary, 0, 0),
  (err: unknown) => err instanceof SchemaLayoutError && /ne porte pas/.test(err.message)
);

console.log('scene frame ok');
