import assert from 'node:assert/strict';
import { elementScene } from './scene';
import type { LibraryEntry, SchemaDoc } from './types';

const line = '<line x1="0" y1="0" x2="68" y2="0" stroke="#ffffff" stroke-width="0.18"/>';
const token = '<circle r="1.15" fill="#2563eb" stroke="#ffffff" stroke-width="0.12"/><text font-size="1.1">8</text>';

function entry(id: string, type: string, doc: SchemaDoc, markup: string, viewBox: string, size?: { realW: number; min: number }): LibraryEntry {
  return {
    id,
    name: id,
    type,
    dir: 'elements',
    file: `${id}.yaml`,
    doc: { ...doc, id, type },
    svgs: [{ when: {}, markup, viewBox, ...(size ? { size } : {}) }]
  };
}

const pitch = entry('pitch.half', 'pitch', {
  frame: true,
  box: 'full',
  insert: 'field',
  width: 68,
  length: 52.5
}, line, '0 0 68 52.5');

const player = entry('player', 'player', {
  insert: 'number',
  actor: 'player'
}, token, '-1.4 -1.4 2.8 2.8', { realW: 0.8, min: 0.05 });

const library = new Map([[pitch.id, pitch], [player.id, player]]);
const doc = {
  id: 'sample',
  type: 'sample',
  items: ['pitch.half', { player: { x: 20, y: 20 } }]
} as SchemaDoc;
const rules = { line: 1.5, text: 11, token: 18 };

function lineWidth(svg: string): number {
  const match = svg.match(/<line\b[^>]*stroke-width="([0-9.]+)"/);
  return match ? Number(match[1]) : 0;
}

function radius(svg: string): number {
  const match = svg.match(/data-radius="([0-9.]+)"/);
  return match ? Number(match[1]) : 0;
}

const far = elementScene(doc, library, 0, 0, false, {}, undefined, 'dark', false, { ppm: 0.2, rules });
const near = elementScene(doc, library, 0, 0, false, {}, undefined, 'dark', false, { ppm: 80, rules });
const plain = elementScene(doc, library);

assert.ok(lineWidth(far) > 0.18, `trait agrandi: ${lineWidth(far)}`);
assert.equal(lineWidth(near), 0.18);
assert.equal(lineWidth(plain), 0.18);
assert.ok(radius(far) > radius(near), `jeton ${radius(far)} contre ${radius(near)}`);
assert.ok(Math.abs(radius(near) - radius(plain)) < 0.05);

console.log('visibility scene ok');
