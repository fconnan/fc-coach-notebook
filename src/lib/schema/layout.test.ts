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
  - $real.width: 0.8
  - surface: { x: -20.16, w: 40.32, h: 16.5 }
  - penalty: { y: 11 }
items:
  - $draw:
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
assert.equal(readSchema('version: fccn-schema:1\nparams:\n  - $display.width: 18\n')['display-w'], 18);
assert.equal(readSchema('version: fccn-schema:1\nparams:\n  - $preview.width: 0.42\n')['preview-w'], 0.42);
assert.equal(readSchema('version: fccn-schema:1\nparams:\n  - $preview: { width: 12, height: 16 }\n')['preview-h'], 16);
assert.deepEqual(readSchema('version: fccn-schema:1\nparams:\n  - $preview: { width: 6, height: 3, p: { x: 1, y: 1.5 }, to: { x: 5, y: 1.5 } }\n')['preview-p'], { x: 1, y: 1.5 });
assert.equal(readSchema('version: fccn-schema:1\nparams:\n  - $preview: { scale: 2.5 }\n')['preview-scale'], 2.5);
assert.throws(() => readSchema('version: fccn-schema:1\nparams:\n  - $preview: { width: 12, length: 16 }\n'), SchemaLayoutError);
assert.equal(
  (readSchema('version: fccn-schema:1\nitems:\n  - equipement:\n      - plot: { $at: p, fixed: true }\n').items?.[0] as { 'equipement.plot': { $at: string } })['equipement.plot'].$at,
  'p'
);
assert.throws(() => readSchema('version: fccn-schema:1\nparams:\n  - $display.height: 0\n'), SchemaLayoutError);
assert.equal(flat.parameters?.find(item => 'surface.x' in item)?.['surface.x'], -20.16);
assert.equal(flat.parameters?.find(item => 'penalty.y' in item)?.['penalty.y'], 11);
assert.equal(flat.parameters?.find(item => 'surface.h' in item)?.['surface.h'], 16.5);
const listed = readSchema('version: fccn-schema:1\nparams:\n  - cells: []\n  - on: false\n');
assert.deepEqual(listed.parameters?.find(item => 'cells' in item)?.cells, []);
assert.equal(listed.parameters?.find(item => 'on' in item)?.on, false);
const headed = readSchema('version: fccn-schema:1\nname: Dribble\nparams:\n  - $action.role: player_move\n  - $real.height: 1\n  - $action.trace: { motif: sine }\n');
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
  - $real.width: 0.8
  - $display.width: 18
  - $drawing.upright: [ label ]
  - shape=arms: { $real.width: 1.2 }
  - shape=token-arrow: { $display.width: 12 }
`);
assert.equal(shaped['real-w'], 0.8);
assert.equal(shaped['display-w'], 18);
assert.deepEqual(shaped.upright, ['label']);
assert.deepEqual(shaped.whenSettings, [
  { param: 'shape', value: 'arms', doc: { 'real-w': 1.2 } },
  { param: 'shape', value: 'token-arrow', doc: { 'display-w': 12 } }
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
  - player:
      - { name: 4, $layer.order: 7, $real.width: 0.3 }
      - { name: 5, z-index: 1 }
`);
const wornCall = callOf(worn.items?.[0]);
assert.equal(wornCall?.args['z-index'], 7);
assert.equal(wornCall?.args['real-w'], 0.3);
assert.equal(wornCall?.args.name, 4);
const legacyCall = callOf(worn.items?.[1]);
assert.equal(legacyCall?.args['z-index'], 1);
assert.throws(
  () => readSchema('version: fccn-schema:1\nitems:\n  - player:\n      - { name: 1, $insert.kind: number }\n'),
  (err: unknown) => err instanceof SchemaLayoutError && /non recouvrable dans appel/.test(err.message)
);

const zone = `version: fccn-schema:1
items:
  - zone:
      - rect: { x: 4, y: 5, w: 6, h: 7 }
`;
assert.equal(itemAt(zone, zone.indexOf('rect:')), 'items/0/zone/0/rect');
const moved = movePoint(zone, 'items/0/zone/0/rect', 8, 9);
assert.match(moved, /x: 8/);
assert.match(moved, /y: 9/);
assert.match(moved, /rect:/);

assert.equal(instanceSetting('real-w', { 'real-w': 0.5 }, [{ player: { 'real-w': 0.8 } }], ['player']), 0.5);
assert.equal(instanceSetting('real-w', {}, [{ player: { 'real-w': 0.8 } }, { player: { 'real-w': 0.3 } }], ['player']), 0.3);
assert.equal(instanceSetting('real-w', {}, [{ player: { 'real-w': 0.8 } }], ['player']), 0.8);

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
  entry('pitch.half-attack', {
    frame: true,
    box: 'full',
    'inherit-origin': true,
    insert: 'field',
    width: 68,
    length: 52.5,
    origin: { x: 34, y: 52.5 },
    parameters: [
      { 'surface.x': -20.16 },
      { 'surface.y': -16.5 },
      { 'surface.w': 40.32 },
      { 'surface.h': 16.5 }
    ],
    items: [{ 'object.goal': { x: 0, y: 0, angle: 180 } }]
  }, [{ when: {}, markup: '<rect/>', viewBox: '-36 -54.5 72 56.5' }]),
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
    size: { realW: 0.8 },
    upright: ['label']
  }])
].map(item => [item.id, item]));

const attack = buildScene({
  items: ['pitch.half-attack', { 'zone.box': { r: 'pitch.half-attack.surface' } }]
} as SchemaDoc, library, 0, 0);
const surface = attack.zones[0];
assert.ok(surface, 'surface reprise du terrain d’attaque');
assert.ok(Math.abs(surface.w - 40.32) < 1e-6, `largeur ${surface?.w}`);
assert.ok(Math.abs(surface.h - 16.5) < 1e-6, `hauteur ${surface?.h}`);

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
  const dir = path.join(root, 'components', 'marks');
  await mkdir(dir, { recursive: true });
  const svg = '<svg viewBox="0 0 10 10" xmlns="http://www.w3.org/2000/svg"><circle cx="5" cy="5" r="4"/></svg>';
  await writeFile(path.join(dir, 'token.svg'), svg);
  await writeFile(path.join(dir, 'arms.svg'), svg);
  await writeFile(path.join(dir, 'mark.yaml'), `version: fccn-schema:1
params:
  - $real.width: 0.8
  - $drawing.upright: [ label ]
  - shape=arms: { $real.width: 1.2 }
  - shape: token
items:
  - shape=token:
      - svg: { path: token.svg }
  - shape=arms:
      - svg: { path: arms.svg }
`);
  await writeFile(path.join(dir, 'mark.child.yaml'), `version: fccn-schema:1
params:
  - $real.width: 2
  - shape=token: { $real.width: 0.5 }
items:
  - mark: {}
`);
  const loaded = await loadLibrary(root);
  const mark = loaded.find(entry => entry.id === 'mark');
  const token = mark?.svgs.find(asset => asset.when.shape === 'token');
  const arms = mark?.svgs.find(asset => asset.when.shape === 'arms');
  assert.equal(token?.size?.realW, 0.8);
  assert.deepEqual(token?.upright, ['label']);
  assert.equal(arms?.size?.realW, 1.2);
  assert.deepEqual(arms?.upright, ['label']);
  const child = loaded.find(entry => entry.id === 'mark.child');
  const childToken = child?.svgs.find(asset => asset.when.shape === 'token');
  const childArms = child?.svgs.find(asset => asset.when.shape === 'arms');
  assert.equal(childToken?.size?.realW, 0.5);
  assert.equal(childArms?.size?.realW, 1.2);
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
