import assert from 'node:assert/strict';
import { genreHits } from './items';

const withParam = genreHits({
  items: [{ player: { name: 2, shape: 'token' } }]
});
assert.equal(withParam.length, 1);
assert.equal(withParam[0].ref, 'items/0/player');

const nested = genreHits({
  shape: [{ gate: {} }]
} as { shape: Array<Record<string, unknown>> });
assert.equal(nested.length, 1);
assert.equal(nested[0].genre, 'shape');
assert.equal(nested[0].ref, 'shape/0/gate');

console.log('items genreHits ok');
