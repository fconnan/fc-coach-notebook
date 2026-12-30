import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { setAngle } from './edit';
import { readSchema, SchemaLayoutError } from './layout';
import { loadLibrary } from './library';
import { buildScene, renderSvg } from './scene';
import type { Scene } from './types';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const library = new Map((await loadLibrary(path.join(root, 'data'))).map(entry => [entry.id, entry]));

function sourceOf(angle?: number): string {
  const pitch = angle === undefined ? 'full' : `full: { angle: ${angle} }`;
  return `version: fccn-schema:1
items:
  - pitch:
      - ${pitch}
  - player:
      - { name: 1, x: 17, y: 20, team: blue }
  - equipement:
      - ball: { x: 15, y: 22 }
  - zone:
      - rect: { x: 0.1, y: 0.2, w: 0.3, h: 0.2, unit: relative }
  - arrow:
      - line: { p: { x: 17, y: 20 }, to: { x: 30, y: 40 } }
`;
}

function sceneOf(angle?: number): Scene {
  return buildScene(readSchema(sourceOf(angle)), library);
}

const straight = sceneOf();
const turned = sceneOf(90);
assert.equal(straight.width, 68);
assert.equal(straight.length, 105);
assert.equal(turned.width, 68);
assert.equal(turned.length, 105);
assert.equal(turned.turn, 90);
const points = (scene: Scene) => ({
  players: scene.players.map(({ x, y }) => [x, y]),
  balls: scene.balls.map(({ x, y }) => [x, y]),
  zones: scene.zones.map(({ x, y, w, h }) => [x, y, w, h]),
  goals: scene.marks.filter(mark => mark.element === 'goal' || mark.element?.endsWith('.goal')).map(({ x, y, angle }) => [x, y, angle]),
  arrows: scene.arrows.map(({ x1, y1, x2, y2 }) => [x1, y1, x2, y2])
});
assert.deepEqual(points(turned), points(straight));
assert.deepEqual(points(sceneOf(0)), points(straight));
const pitchRef = 'items/0/pitch/0/full';
const turnedYaml = setAngle(sourceOf(0), pitchRef, 90);
assert.deepEqual(readSchema(turnedYaml), readSchema(sourceOf(90)));
assert.deepEqual(readSchema(setAngle(turnedYaml, pitchRef, 0)), readSchema(sourceOf(0)));
for (const group of Object.values(points(turned))) assert.ok(group.length);
const flat = renderSvg(straight, true);
const svg = renderSvg(turned, true);
const view = (markup: string) => markup.match(/viewBox="0 0 ([^"]+)"/)![1].split(' ');
assert.deepEqual(view(svg), view(flat).reverse());
assert.match(svg, /data-width="105" data-length="68" data-field-turn="90"/);
assert.match(svg, new RegExp(`<g transform="matrix\\(0 1 -1 0 ${view(svg)[0]} 0\\)">`));
assert.match(svg, /data-x="17" data-y="20"/);

assert.throws(() => sceneOf(45), SchemaLayoutError);
assert.throws(() => sceneOf(180), SchemaLayoutError);

console.log('scene turn ok');
