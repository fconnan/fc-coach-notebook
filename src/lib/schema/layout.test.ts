import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { movePoint, itemAt } from './edit';
import { instanceSetting, readSchema, SchemaLayoutError } from './layout';
import { loadLibrary } from './library';
import { behaviorOf } from './behavior';
import { buildScene } from './scene';
import type { LibraryEntry, SchemaDoc } from './types';

const flat = readSchema(`version: fccn-schema:1
settings:
  - fixed: true
  - real-w: 0.8
  - min-size: 3.5%
define:
  surface: { x: -20.16, w: 40.32, h: 16.5 }
  penalty: { y: 11 }
items:
  - svg: { path: half-defense.svg }
`);
assert.equal(flat.fixed, true);
assert.equal(readSchema('version: fccn-schema:1\nsettings:\n  - unique: true\n').unique, true);
const posed = readSchema('version: fccn-schema:1\nsettings:\n  - pivot: 90\n  - perspective: 40\n');
assert.equal(posed.pivot, 90);
assert.equal(posed.perspective, 40);
assert.equal(readSchema('version: fccn-schema:1\nsettings:\n  - frame: true\n  - fill: parent\n  - insert: field\n').frame, true);
const bareZone = behaviorOf({ type: 'zone', id: 'zone.box' }, new Map());
assert.equal(bareZone.fill, false);
assert.equal(bareZone.wash, false);
const barePitch = behaviorOf({ type: 'pitch', id: 'pitch.rect' }, new Map());
assert.equal(barePitch.frame, false);
assert.equal(flat['real-w'], 0.8);
assert.equal(flat['min-size'], '3.5%');
assert.equal(flat.define?.surface.x, -20.16);
assert.equal(flat.define?.penalty.y, 11);
assert.equal(flat.define?.surface.h, 16.5);
const headed = readSchema('version: fccn-schema:1\nname: Dribble\nsettings:\n  - actor: player_move\n  - real-h: 1\n  - trajectory: { motif: sine }\n');
assert.equal(headed.name, 'Dribble');
assert.equal(headed['real-h'], 1);
assert.equal(headed.actor, 'player_move');
assert.equal(headed.trace?.motif, 'sine');
assert.throws(
  () => readSchema('version: fccn-schema:1\nname: Dribble\nsettings:\n  - name: Course\n'),
  (err: unknown) => err instanceof SchemaLayoutError && /écrite deux fois/.test(err.message)
);

assert.throws(
  () => readSchema('version: fccn-schema:1\nhello: 1\n'),
  (err: unknown) => err instanceof SchemaLayoutError && /hors catégorie/.test(err.message)
);
assert.throws(
  () => readSchema('version: fccn-schema:1\nsettings:\n  - nope: 1\n'),
  (err: unknown) => err instanceof SchemaLayoutError && /inconnue dans settings/.test(err.message)
);

const shaped = readSchema(`version: fccn-schema:1
settings:
  - real-w: 0.8
  - min-size: 5%
  - upright: [ label ]
  - shape=arms: { real-w: 1.2, min-size: 7% }
  - shape=token-arrow: { min-size: 4% }
`);
assert.equal(shaped['real-w'], 0.8);
assert.equal(shaped['min-size'], '5%');
assert.deepEqual(shaped.upright, ['label']);
assert.deepEqual(shaped.whenSettings, [
  { param: 'shape', value: 'arms', doc: { 'real-w': 1.2, 'min-size': '7%' } },
  { param: 'shape', value: 'token-arrow', doc: { 'min-size': '4%' } }
]);
assert.throws(
  () => readSchema('version: fccn-schema:1\nsettings:\n  - shape=arms: { name: x }\n'),
  (err: unknown) => err instanceof SchemaLayoutError && /inconnue dans shape=arms/.test(err.message)
);
assert.throws(
  () => readSchema('version: fccn-schema:1\ndefine:\n  - surface: { x: 1 }\n  - surface: { y: 2 }\n'),
  (err: unknown) => err instanceof SchemaLayoutError && /en double dans define/.test(err.message)
);

const zone = `version: fccn-schema:1
items:
  - zone.rect: { x: 4, y: 5, w: 6, h: 7 }
`;
assert.equal(itemAt(zone, zone.indexOf('zone.rect')), 'items/0/zone.rect');
const moved = movePoint(zone, 'items/0/zone.rect', 8, 9);
assert.match(moved, /x: 8/);
assert.match(moved, /y: 9/);
assert.match(moved, /zone\.rect:/);

assert.equal(instanceSetting('min-size', { 'min-size': '5%' }, [{ player: { 'min-size': '8%' } }], ['player']), '5%');
assert.equal(instanceSetting('min-size', {}, [{ player: { 'min-size': '8%' } }, { player: { 'min-size': '3%' } }], ['player']), '3%');
assert.equal(instanceSetting('min-size', {}, [{ player: { 'min-size': '8%' } }], ['player']), '8%');

function entry(id: string, doc: Partial<SchemaDoc>, svgs: LibraryEntry['svgs'] = []): LibraryEntry {
  const [type, ...rest] = id.split('.');
  return { id, name: rest.join('.'), type, dir: 'elements', file: `${id}.yaml`, doc: { ...doc, id, type } as SchemaDoc, svgs };
}

const library = new Map<string, LibraryEntry>([
  entry('pitch.half-defense', {
    frame: true,
    box: 'full',
    'inherit-origin': true,
    insert: 'field',
    width: 68,
    length: 52.5,
    origin: { x: 34, y: 0 },
    define: {
      surface: { x: -20.16, w: 40.32, h: 16.5 },
      penalty: { y: 11 },
      cercle: { y: 52.5, radius: 9.15 }
    },
    items: [{ 'object.goal': { x: 0, y: 0 } }]
  }, [{ when: {}, markup: '<rect/>', viewBox: '-36 -54.5 72 56.5' }]),
  entry('pitch.half-attack', { items: [{ 'pitch.half-defense': { mirror: true } }] }),
  entry('pitch.full', {
    frame: true,
    box: 'full',
    'inherit-origin': true,
    insert: 'field',
    width: 68,
    length: 105,
    origin: { x: 34, y: 52.5 },
    items: [
      { 'pitch.half-defense': { x: 0, y: -52.5 } },
      { 'pitch.half-attack': { x: 0, y: 52.5 } }
    ]
  }),
  entry('object.goal', {}, [{ when: {}, markup: '<rect/>', viewBox: '-3.66 0 7.32 2' }]),
  entry('zone.box', { wash: true, units: 'fill', box: 'full', insert: 'group' }),
  entry('player', { actor: 'player', insert: 'number' }, [{
    when: {},
    markup: '<g id="label"/>',
    viewBox: '-1 -1 2 2',
    size: { realW: 0.8, min: 0.02 },
    upright: ['label']
  }])
].map(item => [item.id, item]));

const attack = buildScene({
  items: ['pitch.half-attack', { 'zone.box': { r: 'pitch.half-attack.surface' } }]
} as SchemaDoc, library, 0, 0);
const surface = attack.zones[0];
assert.ok(surface, 'surface reprise du terrain miroir');
assert.ok(Math.abs(surface.w - 40.32) < 1e-6, `largeur ${surface?.w}`);
assert.ok(Math.abs(surface.h - 16.5) < 1e-6, `hauteur ${surface?.h}`);

const placed = buildScene({
  width: 40,
  length: 40,
  defaults: [{ player: { 'min-size': '8%' } }],
  items: [
    { player: { name: 1, x: 4, y: 4 } },
    { player: { name: 2, x: 8, y: 8, 'min-size': '2%' } }
  ]
} as SchemaDoc, library, 0, 0);
const fromDefaults = placed.players.find(player => player.id.endsWith(':1'));
const fromArg = placed.players.find(player => player.id.endsWith(':2'));
assert.ok(Math.abs((fromDefaults?.min ?? 0) - 0.08) < 1e-6, `defaults ${fromDefaults?.min}`);
assert.ok(Math.abs((fromArg?.min ?? 0) - 0.02) < 1e-6, `argument ${fromArg?.min}`);

console.log('layout ok');

const root = await mkdtemp(path.join(os.tmpdir(), 'fccn-when-'));
try {
  const dir = path.join(root, 'elements', 'marks');
  await mkdir(dir, { recursive: true });
  const svg = '<svg viewBox="0 0 10 10" xmlns="http://www.w3.org/2000/svg"><circle cx="5" cy="5" r="4"/></svg>';
  await writeFile(path.join(dir, 'token.svg'), svg);
  await writeFile(path.join(dir, 'arms.svg'), svg);
  await writeFile(path.join(dir, 'mark.yaml'), `version: fccn-schema:1
settings:
  - real-w: 0.8
  - min-size: 5%
  - upright: [ label ]
  - shape=arms: { real-w: 1.2, min-size: 7% }
parameters:
  - shape: token
items:
  - shape=token:
      - svg: { path: token.svg }
  - shape=arms:
      - svg: { path: arms.svg }
`);
  await writeFile(path.join(dir, 'mark.child.yaml'), `version: fccn-schema:1
settings:
  - real-w: 2
  - shape=token: { real-w: 0.5 }
items:
  - mark: {}
`);
  const loaded = await loadLibrary(root);
  const mark = loaded.find(entry => entry.id === 'mark');
  const token = mark?.svgs.find(asset => asset.when.shape === 'token');
  const arms = mark?.svgs.find(asset => asset.when.shape === 'arms');
  assert.equal(token?.size?.realW, 0.8);
  assert.equal(token?.size?.min, 0.05);
  assert.deepEqual(token?.upright, ['label']);
  assert.equal(arms?.size?.realW, 1.2);
  assert.equal(arms?.size?.min, 0.07);
  assert.deepEqual(arms?.upright, ['label']);
  const child = loaded.find(entry => entry.id === 'mark.child');
  const childToken = child?.svgs.find(asset => asset.when.shape === 'token');
  const childArms = child?.svgs.find(asset => asset.when.shape === 'arms');
  assert.equal(childToken?.size?.realW, 0.5);
  assert.equal(childToken?.size?.min, 0.05);
  assert.equal(childArms?.size?.realW, 1.2);
  assert.equal(childArms?.size?.min, 0.07);
} finally {
  await rm(root, { recursive: true, force: true });
}
console.log('when settings ok');
