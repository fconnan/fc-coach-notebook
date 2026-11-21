import assert from 'node:assert/strict';
import { elementScene, renderSvg } from './scene';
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
  ball: { x: 29.5, y: 52.5, svg: '', radius: 0.2 },
  phases: []
};

const svg = renderSvg(scene);
const box = svg.match(/viewBox="0 0 ([0-9.]+) ([0-9.]+)"/);
assert.ok(box);
const width = Number(box[1]);
const height = Number(box[2]);
assert.ok(width > 29.5, `largeur ${width}`);
assert.ok(height > 52.5, `hauteur ${height}`);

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
  { id: 'sample.field', type: 'sample', items: [{ pitch: 'rect' }] } as SchemaDoc,
  new Map([[rect.id, rect]]),
  0,
  0,
  true
);
assert.match(drawn, /<svg[^>]*data-fixed="1"/);
assert.match(drawn, /data-field="items\/0\/pitch"/);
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
  { id: 'sample.temp', type: 'sample', 'inherit-origin': true, items: [{ ball: { x: 0.355, y: 0.436 } }, { pitch: 'full' }] } as SchemaDoc,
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
  doc: { fill: 'parent', box: 'full', wash: true, id: 'zone.rect', type: 'zone' },
  svgs: [{ when: {}, markup: '<rect width="100%" height="100%"/>', viewBox: '0 0 100 100' }]
};
const columns: LibraryEntry = {
  id: 'zone.columns',
  name: 'columns',
  type: 'zone',
  dir: 'elements/zones',
  file: 'zone.columns.yaml',
  doc: {
    fill: 'parent',
    box: 'full',
    wash: true,
    id: 'zone.columns',
    type: 'zone',
    items: [
      { zone: { rect: { x: 0, y: 0, w: 0.5, h: 1 } } },
      { zone: { rect: { x: 0.5, y: 0, w: 0.5, h: 1 } } }
    ]
  },
  svgs: []
};
const grid = elementScene(
  { id: 'sample.zones', type: 'sample', items: [{ zone: { columns: {} } }] } as SchemaDoc,
  new Map([[columns.id, columns], [cell.id, cell]]),
  0,
  0,
  true
);
assert.deepEqual(grid.match(/data-field="[^"]+"/g), [
  'data-field="items/0/zone/columns"',
  'data-field="items/0/zone/columns"'
]);

console.log('scene frame ok');
