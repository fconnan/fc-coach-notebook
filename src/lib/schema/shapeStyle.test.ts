import assert from 'node:assert/strict';
import { parse } from 'yaml';
import { writeStyle } from './edit';
import { dashArray, dashOf, readStyle, styleWrites, type LineDash, type ShapeStyle } from './shapeStyle';

const dashes: LineDash[] = ['plein', 'pointille', 'tirets', 'tiret-point'];
for (const dash of dashes) {
  assert.equal(dashOf(dashArray(dash, 0.2), 0.2), dash);
}

const faded = `version: fccn-schema:1
items:
  - $draw:
    - rect: { x: 0, y: 0, width: 4, height: 2, fill: "#ff000080", stroke: "#00ff00cc" }
`;
const fadedStyle = readStyle(faded, 'items/0/$draw/0/rect');
assert.equal(fadedStyle?.fill, '#ff000080');
assert.equal(fadedStyle?.stroke, '#00ff00cc');

const rect = `version: fccn-schema:1
items:
  - rect: { x: 0, y: 0, width: 4, height: 2, fill: "#ff0000", fill-opacity: 0.5, stroke: "#00ff00", stroke-width: 0.2, stroke-dasharray: "0.2 0.3" }
`;
const drawn = readStyle(rect, 'items/0/rect');
assert.ok(drawn);
assert.equal(drawn.fill, '#ff0000');
assert.equal(drawn.fillOpacity, 0.5);
assert.equal(drawn.stroke, '#00ff00');
assert.equal(drawn.strokeWidth, 0.2);
assert.equal(drawn.dash, 'pointille');

const cleared = writeStyle(rect, 'items/0/rect', styleWrites('svg', { ...drawn, fill: null, dash: 'plein' }));
const clearedDoc = parse(cleared) as { items: { rect: Record<string, unknown> }[] };
assert.equal(clearedDoc.items[0].rect.fill, 'none');
assert.equal(clearedDoc.items[0].rect['stroke-dasharray'], undefined);
assert.equal(clearedDoc.items[0].rect.stroke, '#00ff00');

const bare = writeStyle(rect, 'items/0/rect', styleWrites('svg', { ...drawn, stroke: null }));
const bareDoc = parse(bare) as { items: { rect: Record<string, unknown> }[] };
assert.equal(bareDoc.items[0].rect.stroke, 'none');
assert.equal(readStyle(bare, 'items/0/rect')?.stroke, null);

const markup = '<rect fill="{{fill|#ffffff}}" fill-opacity="{{alpha|0.28}}" stroke="{{line|#111111}}" stroke-width="{{line-width|0.16}}" stroke-dasharray="{{line-dash|}}"/>';
const zone = `version: fccn-schema:1
items:
  - zone.rect
`;
const band = readStyle(zone, 'items/0/zone.rect', markup);
assert.ok(band);
assert.equal(band.fill, '#ffffff');
assert.equal(band.fillOpacity, 0.28);
assert.equal(band.stroke, '#111111');
assert.equal(band.strokeWidth, 0.16);
assert.equal(band.dash, 'plein');

const next: ShapeStyle = { fill: '#2563eb', fillOpacity: 0.4, stroke: '#1e3a8a', strokeWidth: 0.2, dash: 'tirets' };
const written = writeStyle(zone, 'items/0/zone.rect', styleWrites('zone', next));
const zoneDoc = parse(written) as { items: { 'zone.rect': Record<string, unknown> }[] };
const args = zoneDoc.items[0]['zone.rect'];
assert.equal(args.fill, '#2563eb');
assert.equal(args.alpha, 0.4);
assert.equal(args.line, '#1e3a8a');
assert.equal(args['line-width'], 0.2);
assert.equal(args['line-dash'], dashArray('tirets', 0.2));
assert.equal(readStyle(written, 'items/0/zone.rect', markup)?.dash, 'tirets');
