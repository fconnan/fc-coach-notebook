import assert from 'node:assert/strict';
import path from 'node:path';
import { loadLibrary } from './library';
import { readSchema } from './layout';
import { activeItems, callDefaults, paramValues, pickAsset, resolveParams, writeDefaults } from './parameters';
import { buildScene, elementScene, paramChoicePreview } from './scene';
import type { ItemSpec, LibraryEntry, SchemaDoc, SvgAsset } from './types';

const assets: SvgAsset[] = [
  { when: { shape: 'token' }, markup: 'DEF', viewBox: '0 0 1 1' },
  { when: { shape: 'arms' }, markup: 'ORI', viewBox: '0 0 1 1' },
  { when: {}, markup: 'ANY', viewBox: '0 0 1 1' }
];
assert.equal(pickAsset(assets, { shape: 'token' })?.markup, 'DEF');
assert.equal(pickAsset(assets, { shape: 'arms' })?.markup, 'ORI');
assert.equal(pickAsset([{ when: {}, markup: 'ANY', viewBox: '0 0 1 1' }], {})?.markup, 'ANY');

const player: LibraryEntry = {
  id: 'player',
  name: 'player',
  type: 'player',
  dir: 'elements/players',
  file: 'elements/players/player.yaml',
  doc: {
    id: 'player',
    type: 'player',
    actor: 'player',
    insert: 'number',
    parameters: [{ shape: 'token' }, { team: 'blue' }],
    items: [
      { 'shape=token': [{ 'team=red': [{ svg: { path: 'red.svg' } }] }, { svg: { path: 'token.svg' } }] }
    ] as unknown as ItemSpec[],
    defaults: [
      { 'team=blue': { fill: '#2563eb', ink: '#ffffff' } },
      { 'team=red': { fill: '#dc2626', ink: '#ffffff' } }
    ]
  },
  svgs: [
    { when: { shape: 'token' }, markup: '<g id="token" fill="{{fill|black}}"/>', viewBox: '0 0 1 1' },
    { when: { shape: 'arms' }, markup: '<g id="arms"/>', viewBox: '0 0 1 1' }
  ]
};
const red: LibraryEntry = {
  id: 'player.red',
  name: 'red',
  type: 'player',
  dir: 'elements/players',
  file: 'elements/players/player.red.yaml',
  doc: { id: 'player.red', type: 'player', items: [{ player: { team: 'red' } }] },
  svgs: player.svgs
};
const block: LibraryEntry = {
  id: 'formation.block',
  name: 'block',
  type: 'formation',
  dir: 'elements/formations',
  file: 'elements/formations/formation.block.yaml',
  doc: {
    id: 'formation.block',
    type: 'formation',
    fill: 'parent',
    insert: 'group',
    items: [
      { player: { name: 1, x: 0, y: 0 } },
      { player: { name: 2, team: 'white', x: 1, y: 0 } }
    ]
  },
  svgs: []
};
const names = new Map<string, LibraryEntry>([[player.id, player], [red.id, red], [block.id, block]]);

const bare = resolveParams({ entry: player, library: names, callType: 'player', args: {} });
assert.equal(bare.shape, 'token');
assert.equal(bare.team, 'blue');
const fromDoc = resolveParams({
  entry: player,
  library: names,
  callType: 'player',
  args: {},
  docs: [{ player: { shape: 'arms' } }],
  session: { player: { shape: 'token' } }
});
assert.equal(fromDoc.shape, 'arms', 'les defaults du document passent devant la session');
const fromCall = resolveParams({
  entry: player,
  library: names,
  callType: 'player',
  args: { shape: 'token' },
  docs: [{ player: { shape: 'arms' } }]
});
assert.equal(fromCall.shape, 'token', 'l’argument de l’appel passe devant les defaults');
const fromSession = resolveParams({
  entry: player,
  library: names,
  callType: 'player',
  args: {},
  session: { player: { shape: 'arms' } }
});
assert.equal(fromSession.shape, 'arms');
assert.equal(paramValues(player, { team: 'red', shape: 'token' }, names).fill, '#dc2626');
assert.deepEqual(activeItems(player.doc.items, { shape: 'token', team: 'red' }).map(item => JSON.stringify(item)).length, 2);

const formed = buildScene({
  id: 'sample.temp',
  type: 'sample',
  width: 20,
  length: 20,
  items: [{ 'formation.block': { team: 'red', x: 0, y: 0 } }]
} as SchemaDoc, names, 0, 0);
const one = formed.players.find(item => item.id.endsWith(':1'));
const two = formed.players.find(item => item.id.endsWith(':2'));
assert.equal(one?.team, 'red');
assert.match(one?.svg || '', /#dc2626/);
assert.equal(two?.team, 'white');

const alias = buildScene({
  id: 'sample.temp',
  type: 'sample',
  width: 10,
  length: 10,
  items: [{ 'player.red': { name: 3, x: 1, y: 1 } }]
} as SchemaDoc, names, 0, 0);
assert.equal(alias.players[0]?.team, 'red');
assert.equal(alias.players[0]?.id, 'red:3');

const pinned = elementScene({
  id: 'sample.temp',
  type: 'sample',
  width: 10,
  length: 10,
  parameters: [{ 'player.shape': 'arms' }],
  items: [{ player: { team: 'blue', name: 1, x: 1, y: 1, shape: 'token' } }]
} as unknown as SchemaDoc, names, 0, 0, true, { player: { shape: 'arms' } });
assert.match(pinned, /data-part="token"/);
assert.match(pinned, /data-element="player"/);
assert.match(pinned, /shape&quot;:&quot;token/);

const source = 'version: fccn-schema:1\nparams:\n  - team=red: { color: "#dc2626" }\nitems:\n  - player: { name: 1 }\n';
const written = writeDefaults(source, 'player', 'shape', 'arms');
assert.match(written, /player\.shape: arms/);
assert.match(written, /team=red:/);
const cleared = writeDefaults(written, 'player', 'shape', '');
assert.equal(cleared.includes('shape:'), false);
assert.match(cleared, /team=red:/);
assert.equal(callDefaults({ parameters: [{ 'player.shape': 'arms' }] }).player.shape, 'arms');

const library = await loadLibrary(path.resolve('data'));
const base = library.find(entry => entry.id === 'player');
const ball = library.find(entry => entry.id === 'object.ball');
const rect = library.find(entry => entry.id === 'pitch.rect');
assert.ok(base && ball && rect);
assert.equal(library.some(entry => entry.id === 'player.blue'), false);
const loaded = new Map(library.map(entry => [entry.id, entry]));
assert.equal(paramValues(base, { team: 'blue' }, loaded).color, '#2563eb');
assert.equal(paramValues(base, { team: 'blue' }, loaded).name, 'Joueur bleu');
assert.equal(paramValues(base, { team: 'white', shape: 'token', '$render.theme': 'light' }, loaded).line, '#111827');
assert.equal(paramValues(base, { team: 'white', shape: 'token', '$render.theme': 'dark' }, loaded).line, '#ffffff');
assert.equal(base.svgs.find(item => item.when.shape === 'token')?.when.shape, 'token');
assert.equal(base.svgs.find(item => item.when.shape === 'arms')?.viewBox, '-37 -34 74 54');
assert.equal(ball.svgs.find(item => item.when.shape === 'panels')?.when.shape, 'panels');
assert.equal(ball.svgs.find(item => item.when.shape === 'tactical-board')?.when.shape, 'tactical-board');
assert.equal(ball.svgs.find(item => item.when.shape === 'touchtight')?.when.shape, 'touchtight');
assert.equal(ball.svgs.find(item => item.when.shape === 'chatgpt')?.when.shape, 'chatgpt');
assert.equal(ball.svgs.find(item => item.when.shape === 'pentagon')?.when.shape, 'pentagon');
assert.equal(rect.svgs.length, 1);
assert.equal(rect.svgs[0]?.fixed, true);
assert.equal(Object.keys(rect.svgs[0]?.when || {}).length, 0);
const painted = elementScene({
  id: 'sample.temp',
  type: 'sample',
  width: 20,
  length: 20,
  items: [{ player: { name: 4, team: 'blue', x: 2, y: 3 } }]
} as SchemaDoc, loaded);
assert.match(painted, /fill="#2563eb"/);
assert.match(painted, />4</);
assert.equal(painted.includes('Joueur bleu'), false);
const face = elementScene(base.doc, loaded);
assert.match(face, />8</);
assert.equal(face.includes('Joueur bleu'), false);
const marked = elementScene({
  id: 'sample.temp',
  type: 'sample',
  items: ['pitch.rect']
} as SchemaDoc, loaded);
assert.match(marked, /<line x1="10"/);
assert.match(marked, /<line [^>]*y1="10"/);

const carried = `version: fccn-schema:1
items:
  - player:
      name: 6
      team: blue
      ball: true
      x: 48
      y: 18
      actions:
        - run: { to: { x: 28.874, y: 40.968 }, id: n80 }
`;
const token = paramChoicePreview(carried, loaded, 'items/0/player', 'team', 'red');
assert.match(token, />6</);
assert.equal(token.includes('data-ball="1"'), false);
assert.equal(token.includes('data-kind="arrow"'), false);

const formation = library.find(entry => entry.id === 'formation.3-5-2');
assert.ok(formation);
assert.equal(formation.doc.guide, 'pitch.half-defense');
const edited = elementScene(formation.doc, loaded, 0, 0, false, {}, undefined, 'dark', false);
const thumb = elementScene(formation.doc, loaded, 0, 0, false, {}, undefined, 'dark', true);
assert.match(edited, /id="lines"/);
assert.match(edited, />1</);
assert.equal(thumb.includes('id="lines"'), false);
assert.match(thumb, />1</);

const carriedBall = elementScene({
  id: 'sample.temp',
  type: 'sample',
  items: ['pitch.half-attack', { player: { name: 6, x: 20, y: 20, ball: true } }]
} as SchemaDoc, loaded, 0, 0, false, { 'object.ball': { shape: 'tactical-board' } }, undefined, 'light', false, {
  ppm: 8,
  rules: { line: 1.5, text: 11, token: 18 }
});
assert.match(carriedBall, /#ffbe19/);
const ballRadiusShown = Number(carriedBall.slice(0, carriedBall.indexOf('#ffbe19')).match(/scale\(([0-9.]+) -/g)?.pop()?.match(/[0-9.]+/)?.[0]) * 100;
const playerRadiusShown = Number(carriedBall.match(/data-radius="([0-9.]+)"/)?.[1]);
assert.ok(ballRadiusShown > 0 && playerRadiusShown > 0);
assert.ok(ballRadiusShown < playerRadiusShown * 0.5, `ballon ${ballRadiusShown} joueur ${playerRadiusShown}`);
const panelsBall = elementScene({
  id: 'sample.temp',
  type: 'sample',
  items: ['pitch.half-attack', { player: { name: 6, x: 20, y: 20, ball: true } }]
} as SchemaDoc, loaded, 0, 0, false, {}, undefined, 'light', false, {
  ppm: 8,
  rules: { line: 1.5, text: 11, token: 18 }
});
assert.equal(panelsBall.includes('#ffbe19'), false);
const panelsScale = Number(panelsBall.slice(0, panelsBall.indexOf('r="100"')).match(/scale\(([0-9.]+) -/g)?.pop()?.match(/[0-9.]+/)?.[0]);
const panelsDiameter = panelsScale * 200;
assert.ok(panelsDiameter > 0.5 && panelsDiameter < 18 / 8, `diamètre ${panelsDiameter}`);
const onPage = readSchema(writeDefaults(
  'version: fccn-schema:1\nitems:\n  - pitch.half-attack\n  - player: { name: 6, x: 20, y: 20, ball: true }\n',
  'object.ball',
  'shape',
  'tactical-board'
));
const pageBall = elementScene(onPage, loaded, 0, 0, false, { 'object.ball': { shape: 'panels' } });
assert.match(pageBall, /#ffbe19/);

console.log('parameters ok');
