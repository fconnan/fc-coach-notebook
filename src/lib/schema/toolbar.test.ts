import assert from 'node:assert/strict';
import path from 'node:path';
import { loadLibrary } from './library';
import { toolbarTiles } from './toolbar';
import type { LibraryEntry } from './types';

const player: LibraryEntry = {
  id: 'player',
  name: 'player',
  type: 'player',
  dir: 'elements/players',
  file: 'player.yaml',
  doc: {
    name: 'Joueur',
    parameters: [{ team: 'blue' }],
    defaults: [{ 'team=blue': { fill: '#2563eb', name: 'Joueur bleu' } }]
  },
  svgs: []
};
const cone: LibraryEntry = {
  id: 'object.cone',
  name: 'cone',
  type: 'object',
  dir: 'elements/objects',
  file: 'object.cone.yaml',
  doc: { name: 'Plot' },
  svgs: []
};

const tiles = toolbarTiles({
  name: 'Joueurs',
  items: [
    { player: { team: 'blue', name: 'Gardien' } },
    { player: { team: 'blue' } },
    { 'object.cone': {} },
    { 'object.absent': {} }
  ]
}, [player, cone]);

assert.equal(tiles[0].label, 'Gardien');
assert.equal(tiles[0].fallback, 'Joueur bleu');
assert.deepEqual(tiles[0].args, { team: 'blue' });
assert.equal(tiles[1].label, 'Joueur bleu');
assert.equal(tiles[1].name, '');
assert.equal(tiles[2].label, 'Plot');
assert.equal(tiles[2].args && Object.keys(tiles[2].args).length, 0);
assert.equal(tiles[3].entry, null);
assert.equal(tiles[3].label, 'object.absent');

const library = await loadLibrary(path.resolve('data'));
const blue = toolbarTiles({
  name: 'Joueurs',
  items: [{ player: { team: 'blue' } }, { player: { team: 'red', name: 'Attaquant' } }]
}, library);
assert.equal(blue[0].label, 'Joueur bleu');
assert.equal(blue[1].label, 'Attaquant');
assert.match(blue[0].preview, /#2563eb/);
assert.match(blue[0].preview, />8</);
assert.match(blue[1].preview, /#dc2626/);
assert.equal(blue[0].preview.includes('Joueur bleu'), false);
assert.equal(blue[1].preview.includes('Attaquant'), false);

const arrows = toolbarTiles({ name: 'Flèches', prefix: 'arrow', items: [] }, library);
assert.deepEqual(arrows.map(tile => tile.element), ['arrow.dribble', 'arrow.pass', 'arrow.run', 'arrow.zigzag']);
const onlyPass = toolbarTiles({
  name: 'Flèches',
  prefix: 'arrow',
  items: [{ 'arrow.pass': {} }]
}, library);
assert.deepEqual(onlyPass.map(tile => tile.element), ['arrow.pass']);

const players = toolbarTiles({ name: 'Joueurs', prefix: 'player', vary: ['team'], items: [] }, library);
assert.equal(players.length, 16);
assert.equal(players[0].label, 'Joueur bleu');
assert.equal(players[0].args.team, 'blue');
assert.equal(players[15].label, 'Joueur marron');
assert.equal(players[15].args.team, 'brown');
const fixed = toolbarTiles({ name: 'Joueurs', vary: ['team'], items: [{ player: { team: 'red' } }] }, library);
assert.equal(fixed.length, 1);
assert.equal(fixed[0].args.team, 'red');
const combos = toolbarTiles({ name: 'Joueurs', prefix: 'player', vary: ['team', 'shape'], items: [] }, library);
assert.equal(combos.length, 48);
assert.equal(combos[0].args.team, 'blue');
assert.equal(combos[0].args.shape, 'token');
assert.equal(combos[47].args.team, 'brown');
assert.equal(combos[47].args.shape, 'arms');

console.log('toolbar ok');
