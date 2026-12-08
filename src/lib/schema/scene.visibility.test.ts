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

const shape = elementScene({
  id: 'box',
  type: 'shape.box',
  units: 'relative',
  width: 40,
  length: 30,
  items: [
    { rect: { x: 0.5, y: 0.5, width: 0.5, height: 0.5, fill: 'none', stroke: '#ffffff', 'stroke-width': 0.02, 'stroke-dasharray': '0.08 0.04' } }
  ]
} as SchemaDoc, new Map(), 0, 0, false, {}, undefined, 'dark', false, { ppm: 8, rules: { line: 1.5 } });
const scale = Number(shape.match(/matrix\(([-\d.]+)/)?.[1]);
const width = Number(shape.match(/stroke-width="([0-9.]+)"/)?.[1]);
assert.ok(scale > 1, `échelle ${scale}`);
assert.ok(Math.abs(width * scale * 8 - 1.5) < 0.05, `trait ${width} × ${scale}`);
assert.match(shape, /stroke-dasharray="0\.25 0\.125"/);

const numbered = { ppm: 2, rules: { text: 40, token: 4, label: 4 } };
const enlarged = { ppm: 2, rules: { text: 40, token: 4 } };
const withLabel = radius(elementScene(doc, library, 0, 0, false, {}, undefined, 'dark', false, numbered));
const withText = radius(elementScene(doc, library, 0, 0, false, {}, undefined, 'dark', false, enlarged));
assert.ok(withLabel < withText * 0.5, `numéro ${withLabel} contre texte ${withText}`);

const pair = {
  ...doc,
  items: ['pitch.half', { player: { x: 20, y: 20 } }, { player: { x: 25, y: 20 } }]
} as SchemaDoc;
const print = { ppm: 1, rules: { line: 1.5, text: 10, token: 16, label: 7 } };
const crowded = radius(elementScene(pair, library, 0, 0, false, {}, undefined, 'dark', false, print));
const alone = radius(elementScene(doc, library, 0, 0, false, {}, undefined, 'dark', false, print));
assert.ok(crowded <= 2.27, `rond trop large: ${crowded}`);
assert.ok(crowded > 2, `plafond non atteint: ${crowded}`);
assert.ok(alone > crowded, `joueur seul ${alone} devrait dépasser ${crowded}`);

console.log('visibility scene ok');
