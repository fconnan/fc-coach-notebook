import assert from 'node:assert/strict';
import { callOf, genreHits, styleArgs } from './items';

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

const styled = styleArgs(
  { x: 33.9, y: 25.7, 'z-index': 18, post: '#ff0000', net: '#d04343', angle: 44.1, ball: true, actions: [] },
  ['post', 'net', 'angle', 'fill']
);
assert.deepEqual(styled, { post: '#ff0000', net: '#d04343', angle: 44.1 });

const sized = styleArgs({ x: 1, w: 4, h: 1.2, name: 3 }, ['fill']);
assert.deepEqual(sized, { w: 4, h: 1.2 });

console.log('items genreHits ok');
