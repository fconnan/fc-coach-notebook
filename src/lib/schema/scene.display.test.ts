import assert from 'node:assert/strict';
import { buildScene, renderSvg } from './scene';
import type { LibraryEntry, SchemaDoc } from './types';

const token = '<circle r="1.15" fill="#2563eb"/>';
const square = '<rect width="4" height="4"/>';

function entry(id: string, type: string, doc: SchemaDoc, markup: string, viewBox: string, size?: { realW?: number; realH?: number; displayW?: number; displayH?: number }): LibraryEntry {
  return {
    id,
    name: id,
    type,
    dir: 'elements',
    file: `${id}.yaml`,
    doc: { ...doc, id, type },
    svgs: [{ when: {}, markup, viewBox, ...(size ? { size } : {}) }]
  };
}

const pitch = entry('pitch', 'pitch', {
  frame: true,
  width: 40,
  length: 20,
  'display-w': 800,
  'display-h': 600
}, '<line x1="0" y1="0" x2="40" y2="0"/>', '0 0 40 20');

const player = entry('player', 'player', { insert: 'number', actor: 'player' }, token, '-1.4 -1.4 2.8 2.8', { realW: 0.8, displayW: 18 });
const cone = entry('cone', 'object', {}, square, '0 0 4 4', { realW: 1 });
const chip = entry('chip', 'object', {}, square, '0 0 4 4', { realW: 2, displayW: 18 });

const library = new Map([
  [pitch.id, pitch],
  [player.id, player],
  [cone.id, cone],
  [chip.id, chip]
]);

const base = { width: 1000, height: 700 };

function page(extra: Partial<SchemaDoc> = {}): SchemaDoc {
  return {
    items: [
      'pitch',
      { player: { x: 10, y: 10, name: 8 } },
      { cone: { x: 4, y: 4, id: 'cone' } },
      { chip: { x: 6, y: 6, id: 'chip' } }
    ],
    ...extra
  };
}

function built(extra: Partial<SchemaDoc> = {}, display = base) {
  return buildScene(page(extra), library, 0, {}, undefined, 'dark', false, display);
}

const fromPitch = built();
assert.equal(fromPitch.display?.width, 800);
assert.equal(fromPitch.display?.height, 600);
assert.equal(fromPitch.display?.ppm, 20);

const fromPage = built({ 'display-w': 400 });
assert.equal(fromPage.display?.width, 400);
assert.equal(fromPage.display?.height, 600);
assert.equal(fromPage.display?.ppm, 10);

const fromHeight = built({ 'display-h': 200 });
assert.equal(fromHeight.display?.width, 800);
assert.equal(fromHeight.display?.height, 200);
assert.equal(fromHeight.display?.ppm, 10);

const fromSettings = buildScene({
  items: [
    { player: { x: 10, y: 10, name: 8 } },
    { cone: { x: 4, y: 4, id: 'cone' } }
  ]
}, library, 0, {}, undefined, 'dark', false, base);
assert.equal(fromSettings.display?.width, 1000);
assert.equal(fromSettings.display?.height, 700);
assert.equal(fromSettings.display?.ppm, 35);

const playerWidth = (scene: ReturnType<typeof built>) => (scene.players[0]?.ux || 0) * 2.8;
assert.ok(Math.abs(playerWidth(fromPitch) - 18 / 20) < 1e-6, `joueur ${playerWidth(fromPitch)}`);
assert.ok(Math.abs(playerWidth(fromPage) - 18 / 10) < 1e-6);

const coneWidth = (scene: ReturnType<typeof built>) => {
  const mark = scene.marks.find(item => item.element === 'cone' || item.link === 'cone');
  return (mark?.ux || 0) * 4;
};
assert.ok(Math.abs(coneWidth(fromPitch) - 1) < 1e-6, `cône ${coneWidth(fromPitch)}`);
assert.ok(Math.abs(coneWidth(fromPage) - 1) < 1e-6);

const chipWidth = (scene: ReturnType<typeof built>) => {
  const mark = scene.marks.find(item => item.element === 'chip' || item.link === 'chip');
  return (mark?.ux || 0) * 4;
};
assert.ok(Math.abs(chipWidth(fromPitch) - 18 / 20) < 1e-6, `jeton ${chipWidth(fromPitch)}`);

const once = renderSvg(fromPitch);
const twice = renderSvg(built());
assert.equal(once, twice);
assert.match(once, /data-ppm="20"/);

console.log('display scene ok');
