import assert from 'node:assert/strict';
import { inlineGroup } from './edit';
import { readSchema } from './layout';
import { elementScene } from './scene';
import type { LibraryEntry } from './types';

const definition = `version: fccn-schema:1
params:
  - $layout.units: fill
  - $field.box: full
  - $render.wash: true
  - $insert.kind: group
items:
  - zone.rect: { x: 0.1667, w: 0.3333, alpha: 0.06 }
  - zone.rect: { x: 0.5, w: 0.3334, alpha: 0.06 }
  - zone.rect: { x: 0.8334, w: 0.3333, alpha: 0.06 }
`;

const pitch: LibraryEntry = {
  id: 'pitch.rect',
  name: 'rect',
  type: 'pitch',
  dir: 'elements/pitches',
  file: 'elements/pitches/pitch.rect.yaml',
  doc: { frame: true, box: 'full', insert: 'field', width: 40, length: 20, id: 'pitch.rect', type: 'pitch' },
  svgs: [{ when: {}, markup: '<rect width="100%" height="100%"/>', viewBox: '0 0 100 100', fixed: true }]
};
const zone: LibraryEntry = {
  id: 'zone.rect',
  name: 'rect',
  type: 'zone',
  dir: 'elements/zones',
  file: 'elements/zones/zone.rect.yaml',
  doc: { units: 'fill', box: 'full', wash: true, insert: 'group', id: 'zone.rect', type: 'zone' },
  svgs: [{ when: {}, markup: '<rect width="100%" height="100%" fill="{{fill|#94a3b8}}" fill-opacity="{{alpha|0.28}}"/>', viewBox: '0 0 100 100' }]
};
const columns: LibraryEntry = {
  id: 'zone.columns-3',
  name: 'columns-3',
  type: 'zone',
  dir: 'elements/zones',
  file: 'elements/zones/zone.columns-3.yaml',
  doc: readSchema(definition),
  svgs: []
};
columns.doc.id = 'zone.columns-3';
columns.doc.type = 'zone';
const library = new Map([pitch, zone, columns].map(item => [item.id, item]));

const source = `version: fccn-schema:1
items:
  - pitch.rect
  - zone.columns-3: { x: 10, y: 5, w: 12, h: 8, unit: meters, fill: "#336699", alpha: 0.4 }
`;

function bands(svg: string): string[] {
  return [...svg.matchAll(/<svg\b([^>]*)>([\s\S]*?)<\/svg>/g)].flatMap(match => {
    const attrs = match[1];
    const body = match[2];
    if (!/fill-opacity=/.test(body)) return [];
    const box = ['x', 'y', 'width', 'height'].map(key => attrs.match(new RegExp(`\\b${key}="([^"]+)"`))?.[1] || '');
    const paint = [...body.matchAll(/fill(?:-opacity)?="([^"]+)"/g)].map(item => item[1]);
    return [`${box.join(' ')} ${paint.join(' ')}`];
  });
}

const before = bands(elementScene(readSchema(source), library));
const after = bands(elementScene(readSchema(inlineGroup(source, 'items/1/zone.columns-3', definition)), library));
assert.deepEqual(after, before);
assert.ok(before.length >= 3);

console.log('scene.group-box ok');
