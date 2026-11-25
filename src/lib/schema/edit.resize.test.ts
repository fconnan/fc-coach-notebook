import assert from 'node:assert/strict';
import { parse } from 'yaml';
import { resizeJoined, setSize } from './edit';

function drag(source: string, ref: string, w: number | null, h: number | null, x?: number | null, y?: number | null): string {
  return resizeJoined(source, ref, setSize(source, ref, w, h, x, y));
}

function field(source: string, index: number, key: string): number | undefined {
  const doc = parse(source) as { items: { 'zone.rect': Record<string, number> }[] };
  return doc.items[index]['zone.rect'][key];
}

function near(value: number | undefined, expected: number) {
  assert.ok(value != null && Math.abs(value - expected) < 0.001, `${value} ≈ ${expected}`);
}

const columns = `version: fccn-schema:1
items:
  - zone.rect: { x: 0.1667, w: 0.3333, alpha: 0.06 }
  - zone.rect: { x: 0.5, w: 0.3334, alpha: 0.06 }
  - zone.rect: { x: 0.8334, w: 0.3333, alpha: 0.06 }
`;

const shared = drag(columns, 'items/0/zone.rect', 0.25, null, 0.125);
near(field(shared, 0, 'x'), 0.125);
near(field(shared, 0, 'w'), 0.25);
near(field(shared, 1, 'x'), 0.4583);
near(field(shared, 1, 'w'), 0.4167);
near(field(shared, 2, 'x'), 0.8334);
near(field(shared, 2, 'w'), 0.3333);
assert.match(shared, /alpha: 0\.06/);

const outer = drag(columns, 'items/0/zone.rect', 0.433, null, 0.117);
near(field(outer, 1, 'x'), 0.5);
near(field(outer, 1, 'w'), 0.3334);
near(field(outer, 2, 'x'), 0.8334);
near(field(outer, 2, 'w'), 0.3333);

const rows = `version: fccn-schema:1
items:
  - zone.rect: { y: 0.1667, h: 0.3333, alpha: 0.06 }
  - zone.rect: { y: 0.5, h: 0.3334, alpha: 0.06 }
  - zone.rect: { y: 0.8334, h: 0.3333, alpha: 0.06 }
`;
const lifted = drag(rows, 'items/0/zone.rect', null, 0.25, null, 0.125);
near(field(lifted, 0, 'y'), 0.125);
near(field(lifted, 0, 'h'), 0.25);
near(field(lifted, 1, 'y'), 0.4583);
near(field(lifted, 1, 'h'), 0.4167);
near(field(lifted, 2, 'y'), 0.8334);
near(field(lifted, 2, 'h'), 0.3333);

const grid = `version: fccn-schema:1
items:
  - zone.rect: { x: 0.1667, y: 0.1667, w: 0.3333, h: 0.3333, alpha: 0.06 }
  - zone.rect: { x: 0.5, y: 0.1667, w: 0.3334, h: 0.3333, alpha: 0.06 }
  - zone.rect: { x: 0.8334, y: 0.1667, w: 0.3333, h: 0.3333, alpha: 0.06 }
  - zone.rect: { x: 0.1667, y: 0.5, w: 0.3333, h: 0.3334, alpha: 0.06 }
  - zone.rect: { x: 0.5, y: 0.5, w: 0.3334, h: 0.3334, alpha: 0.06 }
  - zone.rect: { x: 0.8334, y: 0.5, w: 0.3333, h: 0.3334, alpha: 0.06 }
  - zone.rect: { x: 0.1667, y: 0.8334, w: 0.3333, h: 0.3333, alpha: 0.06 }
  - zone.rect: { x: 0.5, y: 0.8334, w: 0.3334, h: 0.3333, alpha: 0.06 }
  - zone.rect: { x: 0.8334, y: 0.8334, w: 0.3333, h: 0.3333, alpha: 0.06 }
`;
const cell = drag(grid, 'items/0/zone.rect', 0.25, null, 0.125);
near(field(cell, 1, 'x'), 0.4583);
near(field(cell, 1, 'w'), 0.4167);
near(field(cell, 4, 'x'), 0.5);
near(field(cell, 4, 'w'), 0.3334);
near(field(cell, 7, 'x'), 0.5);
near(field(cell, 7, 'w'), 0.3334);

const solo = `version: fccn-schema:1
items:
  - zone.rect: { x: 0.5, y: 0.5, w: 0.4, h: 0.4 }
`;
const sized = setSize(solo, 'items/0/zone.rect', 0.3, null, 0.45);
assert.equal(drag(solo, 'items/0/zone.rect', 0.3, null, 0.45), sized);

console.log('edit.resize ok');
