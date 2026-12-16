import assert from 'node:assert/strict';
import path from 'node:path';
import { loadLibrary } from './library';
import { previewBox } from './scene';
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
assert.deepEqual(arrows.map(tile => tile.element), ['arrow.dribble', 'arrow.line', 'arrow.pass', 'arrow.run', 'arrow.shoot', 'arrow.zigzag']);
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
assert.equal(combos.length, 112);
assert.equal(combos[0].args.team, 'blue');
assert.equal(combos[0].args.shape, 'token');
assert.equal(combos[111].args.team, 'brown');
assert.equal(combos[111].args.shape, 'chatgpt');

const zones = toolbarTiles({ name: 'Zones', prefix: 'zone', items: [] }, library, 'light');
const columns = zones.find(tile => tile.element === 'zone.columns-2');
assert.equal(columns?.preview.includes('viewBox="0 0 22 22"'), true);
assert.equal(columns?.preview.includes('stroke-width="0.16"'), true);
const grid = zones.find(tile => tile.element === 'zone.grid-3');
assert.equal(grid?.preview.includes('viewBox="0 0 22 22"'), true);

const square = previewBox('<svg viewBox="0 0 20 20"></svg>');
assert.equal(square.width, square.height);
assert.ok(square.width >= 8 && square.width <= 10);
const busy = previewBox(`<svg viewBox="0 0 106 58.515">${'<g data-radius="1.396"></g>'.repeat(11)}</svg>`);
assert.ok(busy.width > busy.height);
assert.ok(busy.width >= 28);
assert.ok(busy.height > 14);
const tall = previewBox('<svg viewBox="0 0 106 163.5"></svg>');
assert.ok(tall.height > tall.width);
assert.ok(tall.height > 12);
const line = previewBox('<svg viewBox="0 0 10 1"></svg>');
assert.ok(line.width / line.height <= 3.05);
assert.ok(line.height >= 8);

console.log('toolbar ok');
