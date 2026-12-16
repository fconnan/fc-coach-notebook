import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { movePoint, itemAt } from './edit';
import { formatSchema } from './format';
import { callDefaults } from './parameters';
import { callOf } from './items';
import { instanceSetting, readSchema, SchemaLayoutError } from './layout';
import { loadLibrary } from './library';
import { behaviorOf } from './behavior';
import { buildScene } from './scene';
import type { LibraryEntry, SchemaDoc } from './types';

const flat = readSchema(`version: fccn-schema:1
params:
  - $layer.fixed: true
  - $drawing.width: 0.8
  - $size.min: 3.5%
  - surface: { x: -20.16, w: 40.32, h: 16.5 }
  - penalty: { y: 11 }
items:
  - svg: { path: half-defense.svg }
`);
assert.equal(flat.fixed, true);
assert.equal(readSchema('version: fccn-schema:1\nparams:\n  - $insert.unique: true\n').unique, true);
const posed = readSchema('version: fccn-schema:1\nparams:\n  - $view.perspective: 40\n');
assert.equal(posed.perspective, 40);
assert.throws(() => readSchema('version: fccn-schema:1\nparams:\n  - $view.pivot: 90\n'), SchemaLayoutError);
assert.equal(readSchema('version: fccn-schema:1\nparams:\n  - $field.frame: true\n  - $layout.fill: parent\n  - $insert.kind: field\n').frame, true);
const bareZone = behaviorOf({ type: 'zone', id: 'zone.box' }, new Map());
assert.equal(bareZone.fill, false);
assert.equal(bareZone.wash, false);
const barePitch = behaviorOf({ type: 'pitch', id: 'pitch.rect' }, new Map());
assert.equal(barePitch.frame, false);
assert.equal(flat['real-w'], 0.8);
assert.equal(flat['min-size'], '3.5%');
assert.equal(flat.parameters?.find(item => 'surface.x' in item)?.['surface.x'], -20.16);
assert.equal(flat.parameters?.find(item => 'penalty.y' in item)?.['penalty.y'], 11);
assert.equal(flat.parameters?.find(item => 'surface.h' in item)?.['surface.h'], 16.5);
const headed = readSchema('version: fccn-schema:1\nname: Dribble\nparams:\n  - $action.role: player_move\n  - $drawing.height: 1\n  - $action.trace: { motif: sine }\n');
assert.equal(headed.name, 'Dribble');
assert.equal(headed['real-h'], 1);
assert.equal(headed.actor, 'player_move');
assert.equal(headed.trace?.motif, 'sine');
const titled = readSchema('version: fccn-schema:1\nname: Dribble\nparams:\n  - name: Course\n');
assert.equal(titled.name, 'Dribble');
assert.equal(titled.parameters?.[0]?.name, 'Course');

assert.throws(
  () => readSchema('version: fccn-schema:1\nhello: 1\n'),
  (err: unknown) => err instanceof SchemaLayoutError && /hors catégorie/.test(err.message)
);
assert.throws(
  () => readSchema('version: fccn-schema:1\nparams:\n  - $nope: 1\n'),
  (err: unknown) => err instanceof SchemaLayoutError && /Clé \$nope inconnue/.test(err.message)
);
assert.throws(
  () => readSchema('version: fccn-schema:1\nsettings:\n  - fixed: true\n'),
  (err: unknown) => err instanceof SchemaLayoutError && /regroupés dans params/.test(err.message)
);

const shaped = readSchema(`version: fccn-schema:1
params:
  - $drawing.width: 0.8
  - $size.min: 5%
  - $drawing.upright: [ label ]
  - shape=arms: { $drawing.width: 1.2, $size.min: 7% }
  - shape=token-arrow: { $size.min: 4% }
`);
assert.equal(shaped['real-w'], 0.8);
assert.equal(shaped['min-size'], '5%');
assert.deepEqual(shaped.upright, ['label']);
assert.deepEqual(shaped.whenSettings, [
  { param: 'shape', value: 'arms', doc: { 'real-w': 1.2, 'min-size': '7%' } },
  { param: 'shape', value: 'token-arrow', doc: { 'min-size': '4%' } }
]);
assert.throws(
  () => readSchema('version: fccn-schema:1\nparams:\n  - shape=arms: { $insert.kind: path }\n'),
  (err: unknown) => err instanceof SchemaLayoutError && /non recouvrable dans shape=arms/.test(err.message)
);
assert.throws(
  () => readSchema('version: fccn-schema:1\nparams:\n  - surface.x: 1\n  - surface: { x: 2 }\n'),
  (err: unknown) => err instanceof SchemaLayoutError && /Clé surface\.x en double/.test(err.message)
);

const worn = readSchema(`version: fccn-schema:1
items:
  - player: { name: 4, $layer.order: 7, $size.min: 3% }
  - player: { name: 5, z-index: 1 }
`);
const wornCall = callOf(worn.items?.[0]);
assert.equal(wornCall?.args['z-index'], 7);
assert.equal(wornCall?.args['min-size'], '3%');
assert.equal(wornCall?.args.name, 4);
const legacyCall = callOf(worn.items?.[1]);
assert.equal(legacyCall?.args['z-index'], 1);
assert.throws(
  () => readSchema('version: fccn-schema:1\nitems:\n  - player: { $insert.kind: number }\n'),
  (err: unknown) => err instanceof SchemaLayoutError && /non recouvrable dans appel/.test(err.message)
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
    parameters: [
      { 'surface.x': -20.16 },
      { 'surface.w': 40.32 },
      { 'surface.h': 16.5 },
      { 'penalty.y': 11 },
      { 'cercle.y': 52.5 },
      { 'cercle.radius': 9.15 }
    ],
    items: [{ 'object.goal': { x: 0, y: 0 } }]
  }, [{ when: {}, markup: '<rect/>', viewBox: '-36 -54.5 72 56.5' }]),
  entry('pitch.half-attack', { base: 'pitch.half-defense', items: [{ 'pitch.half-defense': { mirror: true } }] }),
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
  parameters: [{ 'player.min-size': '8%' }],
  items: [
    { player: { name: 1, x: 4, y: 4 } },
    { player: { name: 2, x: 8, y: 8, 'min-size': '2%' } }
  ]
} as SchemaDoc, library, 0, 0);
const fromDefaults = placed.players.find(player => player.id.endsWith(':1'));
const fromArg = placed.players.find(player => player.id.endsWith(':2'));
assert.ok(Math.abs((fromDefaults?.min ?? 0) - 0.08) < 1e-6, `defaults ${fromDefaults?.min}`);
assert.ok(Math.abs((fromArg?.min ?? 0) - 0.02) < 1e-6, `argument ${fromArg?.min}`);

const raised = new Map<string, LibraryEntry>([
  entry('player', {
    actor: 'player',
    insert: 'number',
    parameters: [{ shape: 'token' }],
    whenSettings: [{ param: 'shape', value: 'arms', doc: { 'z-index': 8 } }]
  }, [{ when: {}, markup: '<g/>', viewBox: '-1 -1 2 2' }])
].map(item => [item.id, item]));
const armed = buildScene({
  width: 20,
  length: 20,
  items: [{ player: { name: 1, x: 4, y: 4, shape: 'arms' } }]
} as SchemaDoc, raised, 0, 0);
assert.equal(armed.players[0]?.z, 8);
const plain = buildScene({
  width: 20,
  length: 20,
  items: [{ player: { name: 1, x: 4, y: 4 } }]
} as SchemaDoc, raised, 0, 0);
assert.equal(plain.players[0]?.z, 0);

console.log('layout ok');

const paced = readSchema('version: fccn-schema:1\nparams:\n  - $action.speed: { run: 8 }\nitems: []\n');
assert.equal(paced.speed?.run, 8);
assert.equal(paced.speed?.dribble, undefined);
const kept = readSchema('version: fccn-schema:1\nparams:\n  - $action.past: true\nitems: []\n');
assert.equal(kept.past, true);
assert.throws(() => readSchema('version: fccn-schema:1\nparams:\n  - $action.past: yes\n'), SchemaLayoutError);
const hiddenNumbers = readSchema('version: fccn-schema:1\nparams:\n  - $display.numbers: false\nitems: []\n');
assert.equal(hiddenNumbers.numbers, false);
assert.throws(() => readSchema('version: fccn-schema:1\nparams:\n  - $display.numbers: yes\n'), SchemaLayoutError);
assert.equal(readSchema('version: fccn-schema:1\nparams:\n  - $view.pivot: 270\n').pivot, 270);
assert.equal(readSchema('version: fccn-schema:1\nparams:\n  - $view.pivot: 0\n').pivot, 0);
assert.throws(() => readSchema('version: fccn-schema:1\nparams:\n  - $view.pivot: 45\n'), SchemaLayoutError);
const keptSteps = readSchema('version: fccn-schema:1\nitems: []\nsteps:\n  - { name: Tir, at: 1.5 }\n');
assert.equal('steps' in keptSteps, false);
assert.throws(() => readSchema('version: fccn-schema:1\nparams:\n  - $action.speed: { run: 0 }\n'), SchemaLayoutError);

const root = await mkdtemp(path.join(os.tmpdir(), 'fccn-when-'));
try {
  const dir = path.join(root, 'elements', 'marks');
  await mkdir(dir, { recursive: true });
  const svg = '<svg viewBox="0 0 10 10" xmlns="http://www.w3.org/2000/svg"><circle cx="5" cy="5" r="4"/></svg>';
  await writeFile(path.join(dir, 'token.svg'), svg);
  await writeFile(path.join(dir, 'arms.svg'), svg);
  await writeFile(path.join(dir, 'mark.yaml'), `version: fccn-schema:1
params:
  - $drawing.width: 0.8
  - $size.min: 5%
  - $drawing.upright: [ label ]
  - shape=arms: { $drawing.width: 1.2, $size.min: 7% }
  - shape: token
items:
  - shape=token:
      - svg: { path: token.svg }
  - shape=arms:
      - svg: { path: arms.svg }
`);
  await writeFile(path.join(dir, 'mark.child.yaml'), `version: fccn-schema:1
params:
  - $drawing.width: 2
  - shape=token: { $drawing.width: 0.5 }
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

const dotted = readSchema('version: fccn-schema:1\nparams:\n  - $insert.kind: path\n');
const grouped = readSchema('version: fccn-schema:1\nparams:\n  - $insert: { kind: path }\n');
assert.equal(dotted.insert, 'path');
assert.equal(grouped.insert, 'path');
assert.throws(
  () => readSchema('version: fccn-schema:1\nparams:\n  - $insert.kind: path\n  - $insert: { kind: point }\n'),
  (err: unknown) => err instanceof SchemaLayoutError && /Clé \$insert\.kind en double/.test(err.message)
);
assert.throws(
  () => readSchema('version: fccn-schema:1\nparams:\n  - $render.theme: blue\n'),
  (err: unknown) => err instanceof SchemaLayoutError && /\$render\.theme vaut dark ou light/.test(err.message)
);
assert.throws(
  () => readSchema('version: fccn-schema:1\nparams:\n  - $insert.nope: 1\n'),
  (err: unknown) => err instanceof SchemaLayoutError && /Clé \$insert\.nope inconnue/.test(err.message)
);

const keptName = readSchema('version: fccn-schema:1\nparams:\n  - name=pitch.full: { ink: red }\n');
assert.equal(Object.keys(keptName.defaults?.[0] || {})[0], 'name=pitch.full');
assert.equal((keptName.defaults?.[0]?.['name=pitch.full'] as { ink?: string }).ink, 'red');

const byGroup = readSchema('version: fccn-schema:1\nparams:\n  - pitch: { shape: cross }\n');
const byDot = readSchema('version: fccn-schema:1\nparams:\n  - pitch.shape: cross\n');
for (const doc of [byGroup, byDot]) {
  const maps = [callDefaults(doc)];
  assert.equal(instanceSetting('shape', {}, maps, ['pitch']), 'cross');
  assert.equal(instanceSetting('shape', {}, maps, ['pitch.full', 'full', 'pitch']), 'cross');
}
const coneColor = readSchema('version: fccn-schema:1\nparams:\n  - object.cone.color: red\n');
assert.equal(callDefaults(coneColor)['object.cone'].color, 'red');

const odd = new Map<string, LibraryEntry>([
  entry('pitch.demo', {
    insert: 'field',
    parameters: [{ 'surface.x': 1 }, { 'surface.color': 'red' }]
  }),
  entry('zone.box', { wash: true, units: 'fill', box: 'full', insert: 'group' })
].map(item => [item.id, item]));
assert.throws(
  () => buildScene({ items: [{ 'zone.box': { r: 'pitch.demo.surface' } }] } as SchemaDoc, odd, 0, 0),
  (err: unknown) => err instanceof SchemaLayoutError && /color inconnue dans surface/.test(err.message)
);

const oneField = formatSchema('version: fccn-schema:1\nparams:\n  - $insert: { kind: path }\n');
assert.match(oneField, /\$insert\.kind: path/);
const twoFields = formatSchema('version: fccn-schema:1\nparams:\n  - $view.pivot: 90\n  - $view.perspective: 40\n');
assert.match(twoFields, /\$view:\n\s+pivot: 90\n\s+perspective: 40/);
console.log('params forms ok');
