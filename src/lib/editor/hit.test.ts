import assert from 'node:assert/strict';
import { nearerStroke } from './hit';

const hits = [
  { ref: 'long', gap: 1.45 },
  { ref: 'small', gap: 0.02 },
  { ref: 'pitch', gap: null }
];

const aimed = nearerStroke(hits, 'long', hit => hit.gap);
assert.equal(aimed[0].ref, 'small');
assert.deepEqual(aimed.map(hit => hit.ref), ['small', 'long', 'pitch']);

const onLong = nearerStroke(
  [
    { ref: 'long', gap: 0.01 },
    { ref: 'small', gap: 1.45 }
  ],
  'long',
  hit => hit.gap
);
assert.equal(onLong[0].ref, 'long');

const alone = nearerStroke([{ ref: 'long', gap: 0.2 }], 'long', hit => hit.gap);
assert.equal(alone[0].ref, 'long');

const playerOnTop = nearerStroke(hits, 'player', hit => hit.gap);
assert.equal(playerOnTop[0].ref, 'long');

console.log('hit ok');
