import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readSchema } from './layout';
import { callOf, genreHits, styleArgs, svgFiles } from './items';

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

const player = readSchema(`
version: fccn-schema:1
params:
  - shape: token
items:
  - shape=token:
      - $draw:
          - svg: { path: token.svg }
  - shape=arms:
      - $draw:
          - svg: { path: arms.svg }
          - svg: { path: token.svg }
  - shape=mark:
      - $draw:
          - svg: { path: marks/star.svg }
  - shape=out:
      - $draw:
          - svg: { path: ../secret.svg }
  - $draw:
      - svg: { path: /abs.svg }
      - svg: { path: note.txt }
`);
assert.deepEqual(svgFiles(player.items, 'components/players/player.yaml'), [
  'components/players/token.svg',
  'components/players/arms.svg',
  'components/players/marks/star.svg',
  'components/secret.svg'
]);
assert.deepEqual(svgFiles([{ svg: { path: '../../secret.svg' } }], 'components/players/player.yaml'), []);

const joueur = readSchema(readFileSync(new URL('../../../data/components/players/player.yaml', import.meta.url), 'utf8'));
assert.deepEqual(svgFiles([{ svg: { path: '../players/token.svg' } }], 'components/equipment/ball.yaml'), [
  'components/players/token.svg'
]);
assert.deepEqual(svgFiles(joueur.items, 'components/players/player.yaml'), [
  'components/players/token.svg',
  'components/players/token-arrow.svg',
  'components/players/arms.svg',
  'components/players/tactical-board.svg',
  'components/players/tacti-app.svg',
  'components/players/touchtight.svg',
  'components/players/chatgpt.svg'
]);

console.log('items genreHits ok');
