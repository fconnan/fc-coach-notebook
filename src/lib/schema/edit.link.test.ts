import assert from 'node:assert/strict';
import { parse } from 'yaml';
import { ensureId, moveKnot, relocate } from './edit';

const source = `version: fccn-schema:1
items:
  - zone.rect: { x: 1, y: 2, w: 4, h: 3 }
  - arrow.line: { p: { x: 0, y: 0 }, to: { x: 5, y: 1 } }
`;

const made = ensureId(source, 'items/0/zone.rect');
assert.equal(made.id, 'n0');
assert.match(made.source, /id: n0/);
assert.equal(ensureId(made.source, 'items/0/zone.rect').id, 'n0');

const linked = moveKnot(made.source, 'items/1/arrow.line', 'end', 0, 4, 5, { link: 'n0', at: 'nw' });
const end = (parse(linked) as { items: { 'arrow.line': { to: { link: string; at: string; x: number } } }[] }).items[1]['arrow.line'].to;
assert.equal(end.link, 'n0');
assert.equal(end.at, 'nw');
assert.equal(end.x, 4);

const freed = moveKnot(linked, 'items/1/arrow.line', 'end', 0, 6, 7, null);
const free = (parse(freed) as { items: { 'arrow.line': { to: { link?: string; x: number; y: number } } }[] }).items[1]['arrow.line'].to;
assert.equal(free.link, undefined);
assert.equal(free.x, 6);
assert.equal(free.y, 7);

const stayed = relocate(linked, [], [{ ref: 'items/1/arrow.line', dx: 2, dy: 3 }]);
const still = (parse(stayed) as { items: { 'arrow.line': { p: { x: number }; to: { link?: string; x: number } } }[] }).items[1]['arrow.line'];
assert.equal(still.p.x, 2);
assert.equal(still.to.link, 'n0');
assert.equal(still.to.x, 4);

console.log('link edit ok');
