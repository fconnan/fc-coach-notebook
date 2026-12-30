import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readSchema } from './layout';
import { loadLibrary } from './library';
import { callDefaults, displayCategories, displayFactor, schemaFactor, writeDisplayFactor, writeSchemaFactor } from './parameters';
import { buildScene, libraryFor } from './scene';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');

const source = `version: fccn-schema:1
items:
  - pitch:
      - full
  - player:
      - { name: 1, x: 10, y: 20 }
      - { name: 3, x: 15, y: 20, $display.width: 18 }
  - $group:
      - x: 0
        y: 0
        items:
          - player:
              - { name: 6, x: 30, y: 20, shape: arms }
`;

const library = libraryFor('', await loadLibrary(path.join(root, 'data')));
const doc = readSchema(source);
const categories = displayCategories(doc, library);

assert.equal(library.get('object')?.doc.toolbar?.['$display.factor'], 'left');
assert.deepEqual(categories.map(item => item.id), ['player', 'player.arms']);
assert.equal(categories.some(item => item.id.startsWith('pitch')), false);

const written = writeDisplayFactor(source, 'player', '1.5');
assert.match(written, /player\.\$display\.factor: 1\.5/);
const saved = readSchema(written);
assert.equal(displayFactor(saved, 'player'), 1.5);
assert.equal(displayFactor(saved, 'player.arms'), undefined);
assert.equal(callDefaults(saved).player?.factor, undefined);
assert.equal(writeDisplayFactor(written, 'player', '1'), source);
assert.equal(writeDisplayFactor(written, 'player', ''), source);

const before = buildScene(doc, library).players;
const after = buildScene(saved, library).players;
const width = (players: typeof before, name: string) => players.find(item => item.name === name)?.realW || 0;

assert.ok(Math.abs(width(after, '1') / width(before, '1') - 1.5) < 0.02);
assert.equal(width(before, '6'), width(after, '6'));
assert.equal(width(before, '3'), width(after, '3'));

const scaled = writeSchemaFactor(source, '1.5');
assert.match(scaled, /\$display\.factor: 1\.5/);
const scaledDoc = readSchema(scaled);
assert.equal(schemaFactor(scaledDoc), 1.5);
const scaledPlayers = buildScene(scaledDoc, library).players;
assert.ok(Math.abs(width(scaledPlayers, '1') / width(before, '1') - 1.5) < 0.02);
assert.ok(Math.abs(width(scaledPlayers, '6') / width(before, '6') - 1.5) < 0.02);
assert.equal(writeSchemaFactor(scaled, '1'), source);

console.log('display size ok');
