import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { namedEntry } from './family';
import { loadLibrary } from './library';
import { readSchema } from './layout';
import { activeItems, callDefaults, paramChoices, paramValues, pickAsset, resolveParams, snapAngle, writeDefaults } from './parameters';
import { buildScene, elementScene, paramChoicePreview, renderSvg } from './scene';
import { readSvg, readViews } from './svg';
import type { ItemSpec, LibraryEntry, SchemaDoc, SvgAsset } from './types';

const assets: SvgAsset[] = [
  { when: { shape: 'token' }, markup: 'DEF', viewBox: '0 0 1 1' },
  { when: { shape: 'arms' }, markup: 'ORI', viewBox: '0 0 1 1' },
  { when: {}, markup: 'ANY', viewBox: '0 0 1 1' }
];
const turnedViews = readViews(readSvg(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10">
  <g data-angle="0"><g id="net"></g></g>
  <g data-angle="30" display="none"><g id="net-30"><polygon points="1 2,3 4"/></g></g>
</svg>`).markup);
assert.equal(turnedViews.length, 2);
assert.equal(turnedViews[0].angle, 0);
assert.match(turnedViews[0].markup, /id="net"/);
assert.equal(turnedViews[0].markup.includes('display'), false);
assert.equal(turnedViews[1].angle, 30);
assert.match(turnedViews[1].markup, /id="net"/);
assert.equal(turnedViews[1].markup.includes('net-30'), false);
assert.equal(turnedViews[1].markup.includes('display'), false);
assert.match(turnedViews[1].markup, /points="1 2,3 4"/);
assert.equal(readViews('<g id="body"></g>').length, 0);
assert.equal(snapAngle('37', [0, 15, 30, 45]), '30');
assert.equal(snapAngle('353', [0, 15, 345]), '0');
assert.equal(snapAngle('7', [0, 15]), '0');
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
  doc: { id: 'player.red', type: 'player', base: 'player', parameters: [{ team: 'red' }] },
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

const source = 'version: fccn-schema:1\nparams:\n  - team=red: { color: "#dc2626" }\nitems:\n  - player:\n      - { name: 1 }\n';
const written = writeDefaults(source, 'player', 'shape', 'arms');
assert.match(written, /player\.shape: arms/);
assert.match(written, /team=red:/);
const cleared = writeDefaults(written, 'player', 'shape', '');
assert.equal(cleared.includes('shape:'), false);
assert.match(cleared, /team=red:/);
assert.equal(callDefaults({ parameters: [{ 'player.shape': 'arms' }] }).player.shape, 'arms');

const library = await loadLibrary(path.resolve('data'));
const base = library.find(entry => entry.id === 'player');
const ball = library.find(entry => entry.id === 'equipement.ball');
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
assert.equal(base.svgs.every(item => item.markup.includes('id="band"') && item.parts?.band?.fill === 'band' && item.parts?.band?.display === 'captain'), true);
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
assert.match(painted, /data-part="band"[^>]*display="none"/);
assert.match(painted, />4</);
const captain = elementScene({
  id: 'sample.temp',
  type: 'sample',
  width: 20,
  length: 20,
  items: [{ player: { name: 4, team: 'blue', x: 2, y: 3, captain: true, band: '#ff00aa' } }]
} as SchemaDoc, loaded);
assert.match(captain, /data-part="band"[^>]*fill="#ff00aa"/);
assert.match(captain, /data-part="band"[^>]*display="inline"/);
const banded = elementScene(readSchema('version: fccn-schema:1\nitems:\n  - player:\n      - { name: 9, team: red, x: 1, y: 1, captain: true }\n'), loaded);
assert.match(banded, /data-part="band"[^>]*display="inline"/);
assert.match(banded, /data-part="band"[^>]*fill="#facc15"/);
assert.equal(painted.includes('Joueur bleu'), false);
const unnamed = elementScene({
  id: 'sample.temp',
  type: 'sample',
  width: 20,
  length: 20,
  items: [{ player: { name: '', team: 'blue', x: 2, y: 3 } }]
} as SchemaDoc, loaded);
assert.equal(unnamed.includes('>8<'), false);
assert.match(unnamed, /<text\b[^>]*data-part="label"[^>]*><\/text>/);
const omitted = elementScene({
  id: 'sample.temp',
  type: 'sample',
  width: 20,
  length: 20,
  items: [{ player: { team: 'blue', x: 2, y: 3 } }]
} as SchemaDoc, loaded);
assert.equal(omitted.includes('>8<'), false);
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
const layered = elementScene({
  id: 'sample.temp',
  type: 'sample',
  items: ['pitch.rect', 'zone.rect']
} as SchemaDoc, loaded);
assert.match(layered, /<line x1="10"/);
assert.match(layered, /stroke-dasharray="0\.8 0\.5"/);

const carried = `version: fccn-schema:1
items:
  - player:
      - name: 6
        team: blue
        ball: true
        x: 48
        y: 18
        actions:
          - run: { to: { x: 28.874, y: 40.968 }, id: n80 }
`;
const token = paramChoicePreview(carried, loaded, 'items/0/player/0', 'team', 'red');
assert.match(token, />6</);
assert.equal(token.includes('data-ball="1"'), false);
assert.equal(token.includes('data-kind="arrow"'), false);

const formation = namedEntry(new Map(library.map(entry => [entry.id, entry])), 'formation.3-5-2');
assert.ok(formation);
assert.equal(formation.doc.guide, 'pitch.half-defense');
const edited = elementScene(formation.doc, loaded, 0, 0, false, {}, undefined, 'dark', false);
const thumb = elementScene(formation.doc, loaded, 0, 0, false, {}, undefined, 'dark', true);
assert.match(edited, /id="lines"/);
assert.match(edited, />1</);
const traced = buildScene(readSchema(`version: fccn-schema:1
items:
  - arrow.dribble: { p: { x: 1, y: 1 }, to: { x: 4, y: 2 } }
  - formation.3-5-2: { x: 10, y: 10 }
`), loaded);
assert.ok(traced.arrows.length >= 1);
assert.equal(thumb.includes('id="lines"'), false);
assert.match(thumb, />1</);

const carriedBall = elementScene({
  id: 'sample.temp',
  type: 'sample',
  items: ['pitch.half-attack', { player: { name: 6, x: 20, y: 20, ball: true } }]
} as SchemaDoc, loaded, 0, 0, false, { 'equipement.ball': { shape: 'tactical-board' } }, undefined, 'light', false);
assert.equal(carriedBall.includes('#ffbe19'), false);
assert.match(carriedBall, /id="shell"[^>]*fill="#ffffff"/);
const tintedBall = elementScene({
  id: 'sample.temp',
  type: 'sample',
  items: ['pitch.half-attack', { player: { name: 6, x: 20, y: 20, ball: true } }]
} as SchemaDoc, loaded, 0, 0, false, { 'equipement.ball': { shape: 'tactical-board', color: '#ffbe19' } }, undefined, 'light', false);
assert.match(tintedBall, /id="shell"[^>]*fill="#ffbe19"/);
const ballRadiusShown = Number(tintedBall.slice(0, tintedBall.indexOf('#ffbe19')).match(/scale\(([0-9.]+) -/g)?.pop()?.match(/[0-9.]+/)?.[0]) * 100;
const playerRadiusShown = Number(carriedBall.match(/data-radius="([0-9.]+)"/)?.[1]);
assert.ok(ballRadiusShown > 0 && playerRadiusShown > 0);
assert.ok(ballRadiusShown < playerRadiusShown, `ballon ${ballRadiusShown} joueur ${playerRadiusShown}`);
const panelsBall = elementScene({
  id: 'sample.temp',
  type: 'sample',
  items: ['pitch.half-attack', { player: { name: 6, x: 20, y: 20, ball: true } }]
} as SchemaDoc, loaded, 0, 0, false, {}, undefined, 'light', false);
assert.equal(panelsBall.includes('#ffbe19'), false);
const panelsScale = Number(panelsBall.slice(0, panelsBall.indexOf('r="100"')).match(/scale\(([0-9.]+) -/g)?.pop()?.match(/[0-9.]+/)?.[0]);
const panelsDiameter = panelsScale * 200;
const panelsPpm = Number(panelsBall.match(/data-ppm="([^"]+)"/)?.[1]);
assert.ok(panelsPpm > 0 && Math.abs(panelsDiameter - 8 / panelsPpm) < 0.05, `diamètre ${panelsDiameter}`);
const onPage = readSchema(writeDefaults(
  'version: fccn-schema:1\nitems:\n  - pitch:\n      - half-attack\n  - player:\n      - { name: 6, x: 20, y: 20, ball: true }\n',
  'equipement.ball',
  'shape',
  'tactical-board'
));
const pageBall = elementScene(onPage, loaded, 0, 0, false, { 'equipement.ball': { shape: 'panels' } });
assert.match(pageBall, /cx="500"/);
assert.match(pageBall, /id="shell"[^>]*fill="#ffffff"/);

const goal = library.find(entry => entry.id === 'equipement.but-a');
assert.equal(goal?.svgs.length, 24);
assert.equal(paramChoices(goal, loaded).some(choice => choice.key === 'angle'), false);
assert.equal(library.find(entry => entry.id === 'equipement.barriere')?.svgs.length, 24);
for (const id of ['but-b', 'but-c', 'but-d', 'echelle', 'cerceau', 'anneau', 'palet', 'plot', 'jalon', 'silhouette']) {
  const entry = library.find(item => item.id === id);
  assert.ok(entry && entry.svgs.length > 0, id);
}
const turned = buildScene(readSchema(`version: fccn-schema:1
items:
  - object.but-a: { x: 10, y: 10, angle: 37 }
  - object.plot: { x: 5, y: 5, angle: 20 }
`), loaded);
const placed = turned.marks.find(mark => mark.element === 'but-a');
const plot = turned.marks.find(mark => mark.element === 'plot');
const frame330 = readViews(readSvg(readFileSync('data/components/equipment/but-a.svg', 'utf8')).markup)
  .find(view => view.angle === 330)?.markup || '';
const points330 = /points="([^"]+)"/.exec(frame330)?.[1] || '';
assert.equal(placed?.posed, true);
assert.equal(placed?.angle, 0);
assert.equal(placed?.heading, 37);
assert.equal(placed?.pose, 330);
assert.ok(points330 && placed?.svg.includes(points330), 'vue à 330°');
assert.equal(plot?.posed, undefined);
assert.equal(plot?.angle, 20);
const drawn = renderSvg(turned, true);
assert.match(drawn, /data-baked="1"/);
assert.match(drawn, /data-angle="37"/);
assert.match(drawn, /<g data-pose="330">/);
assert.match(drawn, /<g data-pose="30" display="none">/);
assert.equal(drawn.includes('data-mesh'), false);
const skewed = /<g data-pose="330">([\s\S]*?)<g data-pose="345"/.exec(drawn)?.[1] || '';
const meshLines = [...skewed.matchAll(/<line [^>]*x1="([^"]+)" y1="([^"]+)" x2="([^"]+)" y2="([^"]+)"/g)];
assert.ok(meshLines.length > 0, 'grille sur la vue tournée');
assert.ok(meshLines.some(line => line[1] !== line[3] && line[2] !== line[4]), 'la grille suit la face');
assert.match(readFileSync('data/components/equipment/but-a.svg', 'utf8'), /<polygon [^>]*fill="none"/);
const meshCount = (display: { width: number; height: number }) => {
  const scene = buildScene(readSchema(`version: fccn-schema:1
items:
  - object.but-a: { x: 10, y: 10, angle: 37 }
`), loaded, 0, {}, undefined, 'dark', false, display);
  const pose = /<g data-pose="330">([\s\S]*?)<g data-pose="345"/.exec(renderSvg(scene, true))?.[1] || '';
  return (pose.match(/<line /g) || []).length;
};
const far = meshCount({ width: 400, height: 300 });
const near = meshCount({ width: 1600, height: 1200 });
assert.ok(far > 0, 'grille au dézoom');
assert.equal(far, near);
const pink = renderSvg(buildScene(readSchema(`version: fccn-schema:1
items:
  - object.plot: { x: 1, y: 1, ink: "#ec4899" }
  - object.cone: { x: 2, y: 1, color: "#ec4899" }
`), loaded), true);
assert.match(pink, /data-part="body"[^>]*fill="#ec4899"/);
const frame = /data-baked="1"[\s\S]*?<rect data-frame="1"[^>]*\bx="([-0-9.]+)"[^>]*\bwidth="([0-9.]+)"[^>]*\bheight="([0-9.]+)"/.exec(drawn);
assert.ok(frame, 'cadre du but');
assert.ok(Number(frame?.[1]) < 0, `cadre centré, x=${frame?.[1]}`);
assert.ok(Number(frame?.[2]) < 7.5, `largeur ${frame?.[2]}`);
assert.ok(Number(frame?.[3]) < 6, `hauteur ${frame?.[3]}`);

console.log('parameters ok');
