import assert from 'node:assert/strict';
import { callOf, genreHits } from './items';

const text = callOf('pitch.half-attack');
assert.equal(text?.type, 'pitch.half-attack');
assert.deepEqual(text?.args, {});

const withParam = genreHits({
  items: [{ player: { name: 2, shape: 'token' } }]
});
assert.equal(withParam.length, 1);
assert.equal(withParam[0].ref, 'items/0/player');
assert.equal(withParam[0].genre, 'object');

const zone = genreHits({
  items: [{ 'zone.rect': { title: 'axe' } }]
});
assert.equal(zone[0].genre, 'zone');
assert.equal(zone[0].ref, 'items/0/zone.rect');

console.log('items genreHits ok');
