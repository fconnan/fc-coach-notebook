import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readSchema, SchemaLayoutError } from './layout';
import { loadLibrary } from './library';
import { buildScene } from './scene';
import type { Scene } from './types';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const library = new Map((await loadLibrary(path.join(root, 'data'))).map(entry => [entry.id, entry]));

function sceneOf(angle?: number): Scene {
  const pitch = angle === undefined ? 'pitch.full' : `pitch.full: { angle: ${angle} }`;
  return buildScene(readSchema(`version: fccn-schema:1
items:
  - ${pitch}
  - player: { name: 1, x: 17, y: 20, team: blue }
`), library);
}

const straight = sceneOf();
const turned = sceneOf(90);
assert.equal(straight.width, 68);
assert.equal(straight.length, 105);
assert.equal(turned.width, 105);
assert.equal(turned.length, 68);
assert.equal(turned.players[0]?.x, 17);
assert.equal(turned.players[0]?.y, 20);
assert.equal(straight.players[0]?.x, 17);
assert.equal(straight.players[0]?.y, 20);

const goals = (scene: Scene) => scene.marks.filter(mark => mark.element === 'goal');
const lowest = (scene: Scene) => goals(scene).reduce((best, mark) => mark.y < best.y ? mark : best);
const leftmost = (scene: Scene) => goals(scene).reduce((best, mark) => mark.x < best.x ? mark : best);
const bottom = lowest(straight);
const left = leftmost(turned);
assert.ok(goals(straight).length >= 1);
assert.ok(left.x < turned.width / 2, 'le but du bas passe à gauche');
assert.ok(Math.abs(left.x) < 1, 'le but est sur la ligne de but de gauche');
assert.ok(Math.abs(left.y - turned.length / 2) < 1);
assert.ok(Math.abs((left.angle ?? 0) - ((bottom.angle ?? 0) - 90)) < 0.01);

assert.throws(() => sceneOf(45), SchemaLayoutError);
assert.throws(() => sceneOf(180), SchemaLayoutError);

console.log('scene turn ok');
