import assert from 'node:assert/strict';
import { parse } from 'yaml';
import { folderEntries, insertElement, nextPlayer } from './assist';
import { blankCopiedPlayer } from './edit';
import type { LibraryEntry } from './types';

const source = 'version: fccn-schema:1\n';
const ball: LibraryEntry = {
  id: 'equipement.ball',
  name: 'ball',
  type: 'equipement',
  dir: 'elements/objects',
  file: 'ball.yaml',
  doc: {},
  svgs: []
};

type BallDoc = { items: Array<{ equipement: Array<{ ball: { x: number; y: number } }> }> };

const next = insertElement(source, ball, []);
const doc = parse(next) as BallDoc;
assert.equal(doc.items.length, 1);
assert.equal(typeof doc.items[0].equipement[0].ball.x, 'number');
assert.equal(typeof doc.items[0].equipement[0].ball.y, 'number');
assert.match(next, /ball:/);

const again = insertElement(next, ball, []);
const both = parse(again) as BallDoc;
assert.equal(both.items[0].equipement.length, 2);

const placed = parse(next) as BallDoc & { pitch?: string };
assert.equal(placed.pitch, undefined);
assert.equal(placed.items[0].equipement[0].ball.y, 0);

const seen = parse(insertElement(source, ball, [], { x: -2, y: 2 })) as BallDoc;
assert.equal(seen.items[0].equipement[0].ball.x, -2);
assert.equal(seen.items[0].equipement[0].ball.y, 2);

const pitch: LibraryEntry = {
  id: 'pitch.rect',
  name: 'rect',
  type: 'pitch',
  dir: 'elements/pitches',
  file: 'pitch.rect.yaml',
  doc: { frame: true, box: 'full', insert: 'field', width: 20, length: 20 },
  svgs: []
};
const onRect = parse(insertElement('version: fccn-schema:1\nitems:\n  - pitch:\n      - rect\n', ball, [pitch])) as {
  items: Array<{ pitch?: string[]; equipement?: Array<{ ball: { x: number; y: number } }> }>;
};
assert.deepEqual(onRect.items[0].pitch, ['rect']);
assert.equal(onRect.items[1].equipement?.[0].ball.x, 8.5);
assert.equal(onRect.items[1].equipement?.[0].ball.y, 10);

const field = parse(insertElement(source, pitch, [])) as { pitch?: string; items: Array<{ pitch: string[] }> };
assert.equal(field.pitch, undefined);
assert.deepEqual(field.items[0].pitch, ['rect']);

const sole: LibraryEntry = { ...pitch, name: 'full', doc: { unique: true, insert: 'field' } };
const swapped = parse(insertElement('version: fccn-schema:1\nitems:\n  - pitch:\n      - rect\n      - half\n  - equipement:\n      - ball: { x: 1, y: 2 }\n', sole, [])) as {
  items: Array<{ pitch?: string[]; equipement?: Array<{ ball: { x: number } }> }>;
};
assert.deepEqual(swapped.items.find(item => item.pitch)?.pitch, ['rect']);
assert.equal(swapped.items.find(item => item.equipement)?.equipement?.[0].ball.x, 1);

const offered = folderEntries([
  { id: 'player', name: 'player', type: 'player', dir: 'elements/players', file: 'player.yaml', doc: {}, svgs: [] },
  { id: 'equipement.ball', name: 'ball', type: 'equipement', dir: 'elements/objects', file: 'ball.yaml', doc: {}, svgs: [] }
], 'elements/players');
assert.deepEqual(offered.map(entry => entry.name), ['player']);

const player: LibraryEntry = {
  id: 'player',
  name: 'player',
  type: 'player',
  dir: 'elements/players',
  file: 'player.yaml',
  doc: { insert: 'number', actor: 'player' },
  svgs: []
};
type PlayerDoc = { items: Array<{ player: Array<{ name?: unknown; team?: string; x?: number; ball?: boolean }> }> };

const worn = parse(insertElement(source, player, [], null, { team: 'red', name: 'Gardien' })) as PlayerDoc;
assert.equal(worn.items[0].player[0].team, 'red');
assert.equal(worn.items[0].player[0].name, 1);

const numbered = `version: fccn-schema:1
items:
  - player:
      - { name: 1, team: blue, x: 0, y: 0 }
      - { name: 2, team: red, x: 4, y: 0 }
`;
const nextBlue = parse(insertElement(numbered, player, [], { x: 8, y: 0 }, { team: 'blue' })) as PlayerDoc;
const nextRed = parse(insertElement(numbered, player, [], { x: 8, y: 0 }, { team: 'red' })) as PlayerDoc;
assert.equal(nextBlue.items[0].player[2].team, 'blue');
assert.equal(nextBlue.items[0].player[2].name, 2);
assert.equal(nextPlayer(numbered, 'blue', 'blue', 2), 2);
const bare = `version: fccn-schema:1
items:
  - player:
      - { team: blue, x: 1, y: 1 }
`;
const stampedBare = parse(blankCopiedPlayer(bare, 'items/0/player/0', insertElement(bare, player, [], { x: 3, y: 1 }, { team: 'blue' }), 'items/0/player/1')) as PlayerDoc;
assert.equal(stampedBare.items[0].player[1].name, '');
const stampedNumbered = parse(blankCopiedPlayer(numbered, 'items/0/player/0', insertElement(numbered, player, [], { x: 8, y: 0 }, { team: 'blue' }), 'items/0/player/2')) as PlayerDoc;
assert.equal(stampedNumbered.items[0].player[2].name, 2);
const holding = `version: fccn-schema:1
items:
  - player:
      - { name: 4, team: blue, ball: true, x: 1, y: 1 }
`;
const stampedBall = parse(blankCopiedPlayer(holding, 'items/0/player/0', insertElement(holding, player, [], { x: 3, y: 1 }, { team: 'blue' }), 'items/0/player/1')) as PlayerDoc;
assert.equal(stampedBall.items[0].player[1].ball, true);
assert.equal(stampedBall.items[0].player[1].name, 1);
const stampedPlain = parse(blankCopiedPlayer(numbered, 'items/0/player/1', insertElement(numbered, player, [], { x: 8, y: 0 }, { team: 'red' }), 'items/0/player/2')) as PlayerDoc;
assert.equal(stampedPlain.items[0].player[2].ball, undefined);
assert.equal(nextRed.items[0].player[2].team, 'red');
assert.equal(nextRed.items[0].player[2].name, 1);
assert.equal(nextBlue.items[0].player[2].x, 8);

const wash: LibraryEntry = {
  id: 'zone.rect',
  name: 'rect',
  type: 'zone',
  dir: 'elements/zones',
  file: 'zone.rect.yaml',
  doc: { units: 'fill', box: 'full', wash: true, insert: 'group', id: 'zone.rect', type: 'zone' },
  svgs: []
};
const dropped = parse(insertElement(source, wash, [], { x: -2, y: 2, span: 10 })) as {
  items: Array<{ zone: Array<{ rect: { x: number; y: number; w: number; h: number; unit: string } }> }>;
};
assert.equal(dropped.items[0].zone[0].rect.x, -2);
assert.equal(dropped.items[0].zone[0].rect.y, 2);
assert.equal(dropped.items[0].zone[0].rect.w, 1.2);
assert.equal(dropped.items[0].zone[0].rect.h, 0.84);
assert.equal(dropped.items[0].zone[0].rect.unit, 'meters');

const plot: LibraryEntry = {
  id: 'setup.plot-rect',
  name: 'plot-rect',
  type: 'setup',
  dir: 'elements/setups',
  file: 'plot-rect.yaml',
  doc: { fill: 'parent', units: 'relative', insert: 'group', id: 'setup.plot-rect', type: 'setup' },
  svgs: []
};
const outlined = parse(insertElement(source, plot, [], { x: 10, y: 20, span: 10 })) as {
  items: Array<{ setup: Array<{ 'plot-rect': { x: number; y: number; w: number; h: number; unit: string } }> }>;
};
assert.equal(outlined.items[0].setup[0]['plot-rect'].w, 1.2);
assert.equal(outlined.items[0].setup[0]['plot-rect'].h, 0.84);
assert.equal(outlined.items[0].setup[0]['plot-rect'].x, 10);
assert.equal(outlined.items[0].setup[0]['plot-rect'].y, 20);
assert.equal(outlined.items[0].setup[0]['plot-rect'].unit, 'meters');

const gate: LibraryEntry = {
  id: 'setup.gate',
  name: 'gate',
  type: 'setup',
  dir: 'elements/setups',
  file: 'gate.yaml',
  doc: { insert: 'path', 'preview-p': { x: 1, y: 1.5 }, 'preview-to': { x: 5, y: 1.5 } },
  svgs: []
};
const placedGate = parse(insertElement(source, gate, [], { x: 4, y: 6, span: 10 })) as {
  items: Array<{ setup: Array<{ gate: { p: { x: number; y: number }; to: { x: number; y: number } } }> }>;
};
assert.equal(placedGate.items[0].setup[0].gate.p.x, 4);
assert.equal(placedGate.items[0].setup[0].gate.p.y, 6);
assert.equal(placedGate.items[0].setup[0].gate.to.x, 8);
assert.equal(placedGate.items[0].setup[0].gate.to.y, 6);

const loose: LibraryEntry = { ...gate, id: 'setup.note', doc: { insert: 'group' } };
const plain = parse(insertElement(source, loose, [])) as { items: Array<{ setup: string[] }> };
assert.equal(plain.items[0].setup[0], 'note');

const run: LibraryEntry = {
  id: 'arrow.run',
  name: 'Course',
  type: 'arrow',
  dir: 'elements/arrows',
  file: 'arrow.run.yaml',
  doc: { actor: 'player_run', insert: 'path', trace: { motif: 'none' } },
  svgs: []
};
const drawn = parse(insertElement(source, run, [])) as {
  items?: Array<{ arrow: Array<{ run: { p: { x: number }; to: { x: number } } }> }>;
  phases?: unknown;
};
assert.equal(drawn.phases, undefined);
assert.equal(drawn.items?.length, 1);
assert.equal(typeof drawn.items?.[0].arrow[0].run.p.x, 'number');
assert.equal(drawn.items?.[0].arrow[0].run.to.x, drawn.items?.[0].arrow[0].run.p.x + 3);

const pass: LibraryEntry = {
  id: 'arrow.pass',
  name: 'Passe',
  type: 'arrow',
  dir: 'elements/arrows',
  file: 'arrow.pass.yaml',
  doc: { insert: 'path', 'preview-p': { x: 1, y: 1 }, 'preview-to': { x: 7, y: 1 } },
  svgs: []
};
const wide = 'version: fccn-schema:1\nparams:\n  - $size: { width: 105, length: 68 }\nitems: []\n';
const shot = parse(insertElement(wide, pass, [])) as {
  items: Array<{ arrow: Array<{ pass: { p: { x: number }; to: { x: number } } }> }>;
};
assert.equal(Math.round((shot.items[0].arrow[0].pass.to.x - shot.items[0].arrow[0].pass.p.x) * 10) / 10, 6);

const ladder: LibraryEntry = {
  id: 'equipement.ladder',
  name: 'ladder',
  type: 'equipement',
  dir: 'elements/objects',
  file: 'ladder.yaml',
  doc: { insert: 'point', 'stretch-x': 'fixed', 'real-w': 4, 'insert-length': '12%' },
  svgs: []
};
const small = 'version: fccn-schema:1\nparams:\n  - $size: { width: 20, length: 15 }\nitems: []\n';
const rung = parse(insertElement(small, ladder, [])) as { items: Array<{ equipement: Array<{ ladder: { w: number } }> }> };
assert.equal(rung.items[0].equipement[0].ladder.w, 4);

const painted = insertElement(source, ball, [], { x: 4, y: 5 }, { fill: '#da5d5d', angle: 48.2, post: '#ff0000', net: '#d04343' });
const paint = parse(painted) as { items: Array<{ equipement: Array<{ ball: Record<string, unknown> }> }> };
assert.equal(paint.items[0].equipement[0].ball.fill, '#da5d5d');
assert.equal(paint.items[0].equipement[0].ball.angle, 48.2);
assert.equal(paint.items[0].equipement[0].ball.post, '#ff0000');
assert.equal(paint.items[0].equipement[0].ball.net, '#d04343');
assert.match(painted, /fill: "#da5d5d"/);
assert.match(painted, /post: "#ff0000"/);

const bande: LibraryEntry = {
  id: 'bande.large',
  name: 'large',
  type: 'bande',
  dir: 'components/bandes',
  file: 'large.yaml',
  doc: { unique: true },
  svgs: []
};
const fine: LibraryEntry = { ...bande, id: 'bande.fine', name: 'fine', file: 'fine.yaml' };
const banded = parse(insertElement(insertElement(source, bande, [bande, fine]), fine, [bande, fine])) as {
  items: Array<{ bande?: string[]; pitch?: string[] }>;
};
assert.deepEqual(banded.items.find(item => item.bande)?.bande, ['fine']);

console.log('assist insert ok');
