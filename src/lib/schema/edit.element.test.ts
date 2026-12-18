import assert from 'node:assert/strict';
import { parse } from 'yaml';
import { groupSchema, inlineGroup, renameCall, replaceGroup } from './edit';

const bare = 'version: fccn-schema:1\nitems:\n  - zone:\n      - columns-3\n';
assert.match(renameCall(bare, 'items/0/zone/0/columns-3', 'columns-3-large'), /columns-3-large/);
assert.equal(renameCall(bare, 'items/0/zone/0/columns-3', 'columns-3-large').includes('columns-3\n'), false);

const flow = 'version: fccn-schema:1\nitems:\n  - zone:\n      - columns-3: { x: 1, y: 2, w: 3, h: 4, unit: meters }\n';
const renamed = renameCall(flow, 'items/0/zone/0/columns-3', 'columns-3-large');
assert.match(renamed, /columns-3-large: \{ x: 1, y: 2, w: 3, h: 4, unit: meters \}/);
assert.equal(renamed.includes('columns-3:'), false);

const definition = `version: fccn-schema:1
params:
  - $layout.units: fill
  - $field.box: full
  - $render.wash: true
  - $insert.kind: group
items:
  - zone:
      - rect: { x: 0.1667, w: 0.3333, alpha: 0.06 }
      - rect: { x: 0.5, w: 0.3334, alpha: 0.06 }
      - rect: { x: 0.8334, w: 0.3333, alpha: 0.06 }
`;
const call = `version: fccn-schema:1
items:
  - zone:
      - columns-3: { x: 2, y: -27, w: 24, h: 26, unit: meters, fill: "#336699", alpha: 0.4, colonne-1: { alpha: 0.3 } }
`;
const grouped = inlineGroup(call, 'items/0/zone/0/columns-3', definition);
const doc = parse(grouped) as {
  items: Array<{
    $group: Array<{
      x: number;
      y: number;
      w: number;
      h: number;
      unit: string;
      fill: string;
      alpha: number;
      params: Array<Record<string, unknown>>;
      items: Array<{ zone: Array<{ rect: { x: number } }> }>;
      'colonne-1'?: unknown;
    }>;
  }>;
};
const body = doc.items[0].$group[0];
const columns = body.items[0].zone;
assert.equal(body.x, 2);
assert.equal(body.y, -27);
assert.equal(body.w, 24);
assert.equal(body.h, 26);
assert.equal(body.unit, 'meters');
assert.equal(body.fill, '#336699');
assert.equal(body.alpha, 0.4);
assert.equal(body['colonne-1'], undefined);
assert.equal(body.params.length, 4);
assert.equal(columns.length, 3);
assert.equal(columns[1].rect.x, 0.5);

const opened = groupSchema(grouped, 'items/0/$group/0');
assert.ok(opened);
assert.match(opened, /version: fccn-schema:1/);
assert.equal(opened.includes('unit:'), false);
assert.equal(opened.includes('#336699'), false);
assert.match(opened, /rect:/);
assert.equal(groupSchema(grouped, 'items/0/zone/0/columns-3'), null);

const rewritten = replaceGroup(grouped, 'items/0/$group/0', opened.replace('x: 0.5', 'x: 0.55'));
const kept = (parse(rewritten) as typeof doc).items[0].$group[0];
assert.equal(kept.x, 2);
assert.equal(kept.y, -27);
assert.equal(kept.w, 24);
assert.equal(kept.h, 26);
assert.equal(kept.unit, 'meters');
assert.equal(kept.fill, '#336699');
assert.equal(kept.alpha, 0.4);
assert.equal(kept.items[0].zone[1].rect.x, 0.55);

const stripped = replaceGroup(grouped, 'items/0/$group/0', 'version: fccn-schema:1\nitems:\n  - pitch:\n      - half-attack\n');
const lean = (parse(stripped) as { items: Array<{ $group: Array<Record<string, unknown>> }> }).items[0].$group[0];
assert.equal(lean.x, 2);
assert.equal(lean.fill, '#336699');
assert.equal(lean.params, undefined);
assert.deepEqual((lean.items as Array<{ pitch: string[] }>)[0].pitch, ['half-attack']);
assert.equal(replaceGroup(grouped, 'items/0/$group/0', 'items: [\n'), grouped);

console.log('edit.element ok');
