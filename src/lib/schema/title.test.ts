import assert from 'node:assert/strict';
import { projectView } from '$lib/editor/board';
import { buildScene } from './scene';
import { readKnotTitle, readTitleAt } from './edit';
import { readTitle, titleOffset } from './title';
import type { LibraryEntry, SchemaDoc } from './types';

assert.deepEqual(readTitle('couloir gauche'), { text: 'couloir gauche', dx: 0, dy: 0 });
assert.deepEqual(readTitle({ text: 'Appel', dx: 1, dy: -0.5 }), { text: 'Appel', dx: 1, dy: -0.5 });
assert.equal(readTitle(''), null);

const zone = titleOffset('top', 0, 0, 10, { w: 8, h: 10, radius: 0 });
assert.ok(zone.y < 0, 'la zone place le texte vers le haut');
assert.ok(-zone.y / 10 < 5, 'le texte reste à l’intérieur');

const above = titleOffset('above', 0, 0, 8, { w: 0, h: 0, radius: 1.4 });
assert.ok(above.y < 0, 'le joueur place le texte au-dessus');
const pose = (turn: number) => ({ turn, tilt: 0, depth: 600 });
const flat = projectView(100, 80, 200, 160, pose(0));
const turned = projectView(100, 80, 200, 160, pose(90));
assert.ok(flat.y + above.y < flat.y);
assert.ok(turned.y + above.y < turned.y, 'la vue tournée laisse le texte au-dessus de l’écran');
assert.equal(Math.round(turned.x + above.x - turned.x), Math.round(flat.x + above.x - flat.x));

const player: LibraryEntry = {
  id: 'player',
  name: 'player',
  type: 'player',
  dir: 'elements/players',
  file: 'player.yaml',
  doc: { id: 'player', type: 'player', actor: 'player', insert: 'number' },
  svgs: [{ when: {}, markup: '<circle r="1"/>', viewBox: '0 0 2 2' }]
};
const zoneEntry: LibraryEntry = {
  id: 'zone.rect',
  name: 'rect',
  type: 'zone',
  dir: 'elements/zones',
  file: 'zone.rect.yaml',
  doc: { id: 'zone.rect', type: 'zone', wash: true, box: 'full', units: 'meters' },
  svgs: [{ when: {}, markup: '<rect width="100%" height="100%"/>', viewBox: '0 0 100 100' }]
};
const library = new Map([player, zoneEntry].map(entry => [entry.id, entry]));
const doc = {
  id: 'sample',
  type: 'sample',
  width: 40,
  length: 30,
  items: [
    { 'zone.rect': { x: 4, y: 6, w: 10, h: 8, title: 'couloir gauche' } },
    { player: { name: 7, team: 'blue', x: 12, y: 14, angle: 90, title: 'Appel' } }
  ]
} as SchemaDoc;
const scene = buildScene(doc, library, 0);
const zoneTitle = scene.titles?.find(item => item.text === 'couloir gauche');
const playerTitle = scene.titles?.find(item => item.text === 'Appel');
assert.ok(zoneTitle, 'la zone garde son titre');
assert.equal(zoneTitle?.seat, 'top');
assert.ok(playerTitle, 'le joueur a un texte en plus du numéro');
assert.equal(playerTitle?.seat, 'above');
assert.ok(Math.abs((playerTitle?.x ?? 0) - 12) < 0.01 && Math.abs((playerTitle?.y ?? 0) - 14) < 0.01, 'la rotation du joueur ne déplace pas le texte');

const source = `items:\n  - zone.rect: { x: 0, y: 0, w: 0.2, title: "couloir gauche" }\n  - arrow.line:\n      to: { x: 4, y: 0, title: { text: Appel, dx: 1, dy: 2 } }\n`;
assert.deepEqual(readTitleAt(source, 'items/0/zone.rect'), { text: 'couloir gauche', dx: 0, dy: 0 });
assert.deepEqual(readKnotTitle(source, 'items/1/arrow.line', 'end', 0), { text: 'Appel', dx: 1, dy: 2 });

console.log('title ok');
