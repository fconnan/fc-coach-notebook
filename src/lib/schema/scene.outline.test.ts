import assert from 'node:assert/strict';
import { readSchema } from './layout';
import { buildScene, renderSvg } from './scene';
import type { LibraryEntry } from './types';

const pitch: LibraryEntry = {
  id: 'pitch.rect',
  name: 'rect',
  type: 'pitch',
  dir: 'elements/pitches',
  file: 'pitch.rect.yaml',
  doc: { frame: true, box: 'full', insert: 'field', width: 40, length: 30, id: 'pitch.rect', type: 'pitch' },
  svgs: [{ when: {}, markup: '<rect width="100%" height="100%"/>', viewBox: '0 0 100 100', fixed: true }]
};
const cone: LibraryEntry = {
  id: 'object.cone',
  name: 'cone',
  type: 'object',
  dir: 'elements/objects',
  file: 'object.cone.yaml',
  doc: { insert: 'point', id: 'object.cone', type: 'object', 'real-w': 0.4 },
  svgs: [{ when: {}, markup: '<circle r="1"/>', viewBox: '0 0 2 2', fixed: true }]
};
const plot: LibraryEntry = {
  id: 'shape.plot-rect',
  name: 'plot-rect',
  type: 'shape',
  dir: 'elements/setups',
  file: 'shape.plot-rect.yaml',
  doc: {
    fill: 'parent',
    units: 'relative',
    insert: 'group',
    id: 'shape.plot-rect',
    type: 'shape',
    items: [
      { rect: { x: 0.5, y: 0.5, width: 1, height: 1, fill: 'none', stroke: '#111827', 'stroke-width': 0.003 } },
      { 'object.cone': { x: 0, y: 0 } }
    ]
  },
  svgs: []
};
const library = new Map([pitch, cone, plot].map(entry => [entry.id, entry]));

const placed = readSchema(`version: fccn-schema:1
items:
  - pitch.rect
  - shape.plot-rect: { x: 20, y: 15, w: 8, h: 6, unit: meters }
`);
const scene = buildScene(placed, library);
const zone = scene.zones.find(item => item.ref?.endsWith('shape.plot-rect'));
assert.ok(zone, 'cadre sélectionnable');
assert.equal(zone.w, 8);
assert.equal(zone.h, 6);
assert.equal(zone.x, 16);
assert.equal(zone.y, 12);
assert.equal(scene.marks.some(mark => mark.element === 'object.cone' && mark.ref), false);

const svg = renderSvg(scene, true);
assert.match(svg, /data-kind="zone"[^>]*data-fit="free"/);
assert.match(svg, /data-kind="zone"[^>]*data-handle="1"/);
assert.match(svg, /style="pointer-events:none"/);
assert.equal(svg.includes('data-kind="mark"'), false);

const parked = readSchema(`version: fccn-schema:1
items:
  - pitch.rect
  - shape.plot-rect: { w: 10, h: 8, unit: meters }
`);
const stayed = buildScene(parked, library).zones.find(item => item.ref?.endsWith('shape.plot-rect'));
assert.ok(stayed);
assert.equal(stayed.x, 0);
assert.equal(stayed.y, 0);
assert.equal(stayed.w, 10);
assert.equal(stayed.h, 8);

console.log('outline ok');
