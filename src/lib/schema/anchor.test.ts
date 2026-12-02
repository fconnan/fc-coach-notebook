import assert from 'node:assert/strict';
import { anchorOf, type Anchor } from './anchor';

const anchors = new Map<string, Anchor>([
  ['blue:9', { id: 'blue:9', x: 10, y: 20, w: 0, h: 0 }],
  ['z1', { id: 'z1', x: 0, y: 0, w: 10, h: 6 }],
  ['chemin', { id: 'chemin', x: 0, y: 0, w: 4, h: 2, knots: [{ x: 1, y: 2 }, { x: 3, y: 4 }] }]
]);

assert.deepEqual(anchorOf(anchors, 'blue:9', 'c'), { x: 10, y: 20 });
assert.deepEqual(anchorOf(anchors, 'blue:9'), { x: 10, y: 20 });
assert.deepEqual(anchorOf(anchors, 'z1', 'nw'), { x: 0, y: 6 });
assert.deepEqual(anchorOf(anchors, 'z1', 'se'), { x: 10, y: 0 });
assert.deepEqual(anchorOf(anchors, 'z1', 'c'), { x: 5, y: 3 });
assert.deepEqual(anchorOf(anchors, 'chemin', 'k1'), { x: 3, y: 4 });
assert.deepEqual(anchorOf(anchors, 'chemin', 'start'), { x: 1, y: 2 });
assert.deepEqual(anchorOf(anchors, 'chemin', 'end'), { x: 3, y: 4 });
assert.equal(anchorOf(anchors, 'absent', 'c'), null);

console.log('anchor ok');
