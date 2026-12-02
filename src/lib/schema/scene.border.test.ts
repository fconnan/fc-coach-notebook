import assert from 'node:assert/strict';
import { readSchema } from './layout';
import { elementScene, unifyBorders } from './scene';
import type { LibraryEntry } from './types';

const rect = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
  <rect data-border="1" width="100%" height="100%" fill="{{fill|#ffffff}}" fill-opacity="{{alpha|0.28}}" stroke="{{line|#ffffff}}" stroke-width="{{line-width|0.16}}" stroke-dasharray="{{line-dash|0.8 0.5}}"/>
</svg>`;

const columns = `version: fccn-schema:1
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
  doc: { units: 'fill', box: 'full', wash: true, id: 'zone.rect', type: 'zone' },
  svgs: [{ when: {}, markup: rect, viewBox: '0 0 100 100' }]
};
const mosaic: LibraryEntry = {
  id: 'zone.columns-3',
  name: 'columns-3',
  type: 'zone',
  dir: 'elements/zones',
  file: 'elements/zones/zone.columns-3.yaml',
  doc: readSchema(columns),
  svgs: []
};
mosaic.doc.id = 'zone.columns-3';
mosaic.doc.type = 'zone';
const library = new Map([pitch, zone, mosaic].map(item => [item.id, item]));

function attr(raw: string, name: string): string {
  return raw.match(new RegExp(`\\b${name}="([^"]*)"`))?.[1] ?? '';
}

function linesOf(svg: string) {
  return [...svg.matchAll(/<line\b([^>]*)\/>/g)].map(match => {
    const raw = match[1];
    return {
      x1: Number(attr(raw, 'x1')),
      y1: Number(attr(raw, 'y1')),
      x2: Number(attr(raw, 'x2')),
      y2: Number(attr(raw, 'y2')),
      dash: attr(raw, 'stroke-dasharray'),
      offset: Number(attr(raw, 'stroke-dashoffset')),
      cap: attr(raw, 'stroke-linecap')
    };
  });
}

const alone = elementScene(readSchema(`version: fccn-schema:1
items:
  - pitch.rect
  - zone.rect
`), library);
const aloneLines = linesOf(alone);
assert.equal(aloneLines.length, 4);
assert.ok(aloneLines.every(line => line.cap === 'butt'));
assert.equal(aloneLines.filter(line => line.x1 === line.x2 && line.y2 > line.y1).length, 2);
assert.equal(aloneLines.filter(line => line.y1 === line.y2 && line.x2 > line.x1).length, 2);
assert.equal([...alone.matchAll(/<rect\b[^>]*stroke="none"/g)].length, 1);
assert.equal([...alone.matchAll(/<rect\b[^>]*stroke-dasharray=/g)].length, 0);

const drawn = elementScene(readSchema(`version: fccn-schema:1
items:
  - pitch.rect
  - zone.columns-3
`), library);
const verticals = linesOf(drawn).filter(line => line.x1 === line.x2 && line.y2 - line.y1 > 1);
assert.equal(verticals.length, 4);
assert.ok(verticals.every(line => line.dash === '0.8 0.5' && line.cap === 'butt'));
const places = verticals.map(line => Math.round(line.x1 * 20) / 20);
assert.equal(new Set(places).size, 4);

const mixed = unifyBorders(`<svg>
  <line data-border="1" data-edge="e" x1="1" y1="0" x2="1" y2="10" stroke="#fff" stroke-width="0.16" stroke-dasharray="0.8 0.5" stroke-dashoffset="0.2" stroke-linecap="butt"/>
  <line data-border="1" data-edge="w" x1="1.01" y1="0" x2="1.01" y2="10" stroke="#fff" stroke-width="0.16" stroke-dasharray="0.16 0.24" stroke-dashoffset="0" stroke-linecap="butt"/>
</svg>`);
const mixedLines = linesOf(mixed);
assert.equal(mixedLines.length, 1);
assert.equal(mixedLines[0].dash, '0.16 0.24');

const customUnder = unifyBorders(`<svg>
  <line data-border="1" data-edge="e" x1="1" y1="0" x2="1" y2="10" stroke="#fff" stroke-width="0.16" stroke-dasharray="0.16 0.24" stroke-dashoffset="0" stroke-linecap="butt"/>
  <line data-border="1" data-edge="w" x1="1.01" y1="0" x2="1.01" y2="10" stroke="#fff" stroke-width="0.16" stroke-dasharray="0.8 0.5" stroke-dashoffset="0.2" stroke-linecap="butt"/>
</svg>`);
assert.equal(linesOf(customUnder).length, 1);
assert.equal(linesOf(customUnder)[0].dash, '0.16 0.24');

const partial = unifyBorders(`<svg>
  <line data-border="1" data-edge="e" x1="1" y1="0" x2="1" y2="10" stroke="#fff" stroke-width="0.16" stroke-dasharray="0.8 0.5" stroke-dashoffset="0.2" stroke-linecap="butt"/>
  <line data-border="1" data-edge="w" x1="1" y1="4" x2="1" y2="10" stroke="#fff" stroke-width="0.16" stroke-dasharray="0.8 0.5" stroke-dashoffset="0.4" stroke-linecap="butt"/>
</svg>`);
const kept = linesOf(partial);
assert.equal(kept.length, 2);
const stub = kept.find(line => line.y2 === 4);
assert.ok(stub);
assert.equal(stub.y1, 0);
assert.equal(stub.offset, 0.2);
assert.equal(kept.filter(line => line.y1 === 4 && line.y2 === 10).length, 1);

const contour = unifyBorders(`<svg>
  <line data-border="1" data-edge="n" x1="0" y1="0" x2="4" y2="0" stroke="#fff" stroke-width="0.16" stroke-dasharray="0.8 0.5" stroke-dashoffset="0" stroke-linecap="butt"/>
  <line data-border="1" data-edge="n" x1="4" y1="0" x2="6" y2="0" stroke="#fff" stroke-width="0.16" stroke-dasharray="0.16 0.24" stroke-dashoffset="0" stroke-linecap="butt"/>
  <line data-border="1" data-edge="n" x1="6" y1="0" x2="10" y2="0" stroke="#fff" stroke-width="0.16" stroke-dasharray="0.8 0.5" stroke-dashoffset="0.8" stroke-linecap="butt"/>
  <line data-border="1" data-edge="e" x1="4" y1="0" x2="4" y2="5" stroke="#fff" stroke-width="0.16" stroke-dasharray="0.16 0.24" stroke-dashoffset="0" stroke-linecap="butt"/>
</svg>`);
const tops = linesOf(contour).filter(line => line.y1 === line.y2);
assert.equal(tops.length, 3);
assert.ok(tops.every(line => line.dash === '0.8 0.5'));
const joined = tops.find(line => line.x1 === 4);
assert.ok(joined);
assert.ok(Math.abs(joined.offset - 0.1) < 0.001);
assert.equal(linesOf(contour).find(line => line.x1 === line.x2)?.dash, '0.16 0.24');

const separation = unifyBorders(`<svg>
  <line data-border="1" data-edge="n" x1="0" y1="0" x2="4" y2="0" stroke="#fff" stroke-width="0.16" stroke-dasharray="0.64 0.32" stroke-dashoffset="0" stroke-linecap="butt"/>
  <line data-border="1" data-edge="n" x1="4" y1="0" x2="8" y2="0" stroke="#fff" stroke-width="0.16" stroke-dasharray="0.16 0.24" stroke-dashoffset="0" stroke-linecap="butt"/>
  <line data-border="1" data-edge="n" x1="8" y1="0" x2="12" y2="0" stroke="#fff" stroke-width="0.16" stroke-dasharray="0.64 0.32" stroke-dashoffset="0" stroke-linecap="butt"/>
  <line data-border="1" data-edge="e" x1="4" y1="0" x2="4" y2="10" stroke="#fff" stroke-width="0.16" stroke-dasharray="0.64 0.32" stroke-dashoffset="0" stroke-linecap="butt"/>
  <line data-border="1" data-edge="w" x1="4.01" y1="0" x2="4.01" y2="10" stroke="#fff" stroke-width="0.16" stroke-dasharray="0.16 0.24" stroke-dashoffset="0" stroke-linecap="butt"/>
  <line data-border="1" data-edge="e" x1="8" y1="0" x2="8" y2="10" stroke="#fff" stroke-width="0.16" stroke-dasharray="0.16 0.24" stroke-dashoffset="0" stroke-linecap="butt"/>
  <line data-border="1" data-edge="w" x1="8.01" y1="0" x2="8.01" y2="10" stroke="#fff" stroke-width="0.16" stroke-dasharray="0.64 0.32" stroke-dashoffset="0" stroke-linecap="butt"/>
</svg>`);
const seams = linesOf(separation).filter(line => line.x1 === line.x2);
assert.equal(seams.length, 2);
assert.ok(seams.every(line => line.dash === '0.16 0.24'));
assert.ok(linesOf(separation).filter(line => line.y1 === line.y2).every(line => line.dash === '0.64 0.32'));

const seam = unifyBorders(`<svg>
  <line data-border="1" data-edge="s" x1="0" y1="5" x2="4" y2="5" stroke="#fff" stroke-width="0.16" stroke-dasharray="0.8 0.5" stroke-dashoffset="0" stroke-linecap="butt"/>
  <line data-border="1" data-edge="n" x1="0" y1="5" x2="4" y2="5" stroke="#fff" stroke-width="0.16" stroke-dasharray="0.16 0.24" stroke-dashoffset="0" stroke-linecap="butt"/>
</svg>`);
assert.equal(linesOf(seam).length, 1);
assert.equal(linesOf(seam)[0].dash, '0.16 0.24');

console.log('scene.border ok');
