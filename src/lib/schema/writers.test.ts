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

console.log('writers ok');
