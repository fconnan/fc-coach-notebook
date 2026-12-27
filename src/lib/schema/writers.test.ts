import assert from 'node:assert/strict';
import { writeArg, writeArgToken } from './edit';
import { readSchema } from './layout';
import { writeDefaults, writeParam } from './parameters';

const source = 'version: fccn-schema:1\nitems:\n  - player: { name: 4 }\n';
const colored = writeArg(source, 'items/0/player', 'color', '#112233');
assert.match(colored, /color: ["']#112233["']/);
const spaced = writeArg(colored, 'items/0/player', 'title', 'hors jeu');
assert.match(spaced, /title: ["']hors jeu["']/);
const ordered = writeArg(spaced, 'items/0/player', '$layer.order', '6');
assert.match(ordered, /\$layer\.order: 6/);

const defaults = writeDefaults('version: fccn-schema:1\nitems: []\n', 'player', 'color', '#abcdef');
assert.match(defaults, /#abcdef/);
const named = writeParam('version: fccn-schema:1\nparams:\n  - shape: token\n', 'shape', 'arms');
assert.match(named, /shape: arms/);
const ink = writeParam(named, 'ink', '#ffffff');
assert.match(ink, /#ffffff/);
const listed = writeArgToken(
  'version: fccn-schema:1\nitems:\n  - zone:\n      - grid-3x6: { x: 1, y: 2, w: 3, h: 4 }\n',
  'items/0/zone/0/grid-3x6',
  'cells',
  '[5, 8, 11]'
);
assert.match(listed, /cells: \[5, 8, 11\]/);
assert.equal(readSchema(listed).items?.[0] != null, true);
const relisted = writeArgToken(listed, 'items/0/zone/0/grid-3x6', 'cells', '[5, 8]');
assert.match(relisted, /cells: \[5, 8\]/);
assert.equal((relisted.match(/cells:/g) || []).length, 1);
assert.equal(readSchema(relisted).items?.[0] != null, true);

console.log('writers ok');
