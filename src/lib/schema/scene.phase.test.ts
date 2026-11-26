import assert from 'node:assert/strict';
import { buildScene } from './scene';
import type { LibraryEntry, SchemaDoc } from './types';

const player: LibraryEntry = {
  id: 'player',
  name: 'player',
  type: 'player',
  dir: 'elements/players',
  file: 'player.yaml',
  doc: { id: 'player', type: 'player', actor: 'player', insert: 'number', parameters: [{ team: 'blue' }] },
  svgs: [{ when: {}, markup: '<circle r="1"/>', viewBox: '0 0 2 2' }]
};
const ball: LibraryEntry = {
  id: 'object.ball',
  name: 'ball',
  type: 'object',
  dir: 'elements/objects',
  file: 'object.ball.yaml',
  doc: { id: 'object.ball', type: 'object', actor: 'ball', insert: 'point' },
  svgs: [{ when: {}, markup: '<circle r="0.2"/>', viewBox: '0 0 1 1' }]
};
const pass: LibraryEntry = {
  id: 'arrow.pass',
  name: 'pass',
  type: 'arrow',
  dir: 'elements/arrows',
  file: 'arrow.pass.yaml',
  doc: { id: 'arrow.pass', type: 'arrow', actor: 'ball_move', insert: 'path', trace: { motif: 'none', head: 'end' } },
  svgs: []
};
const run: LibraryEntry = {
  id: 'arrow.run',
  name: 'run',
  type: 'arrow',
  dir: 'elements/arrows',
  file: 'arrow.run.yaml',
  doc: { id: 'arrow.run', type: 'arrow', actor: 'player_run', insert: 'path', trace: { motif: 'none', head: 'end' } },
  svgs: []
};
const library = new Map([player, ball, pass, run].map(entry => [entry.id, entry]));

const doc = {
  id: 'sample',
  type: 'sample',
  width: 40,
  length: 30,
  items: [
    { player: { name: 9, team: 'blue', x: 10, y: 20 } },
    { player: { name: 6, team: 'blue', x: 20, y: 24 } },
    { 'object.ball': { player: 9 } }
  ],
  phases: [
    {
      name: 'Passe',
      duration: 4,
      items: [
        { 'arrow.pass': { p: { link: 'blue:9' }, to: { link: 'blue:6' } } }
      ]
    },
    {
      name: 'Course',
      duration: 4,
      items: [
        { 'arrow.run': { p: { link: 'blue:6' }, to: { x: 30, y: 24 } } }
      ]
    }
  ]
} as SchemaDoc;

const start = buildScene(doc, library, 0, 0);
assert.ok(start.ball);
assert.ok(Math.abs(start.ball.x - 10) < 1.5, `ballon au passeur ${start.ball.x}`);
const sent = buildScene(doc, library, 0, 1);
assert.ok(sent.ball);
assert.ok(Math.abs(sent.ball.x - 20) < 2, `ballon au receveur ${sent.ball.x}`);

const next = buildScene(doc, library, 1, 0);
const holder = next.players.find(item => item.id === 'blue:6');
assert.ok(holder);
assert.ok(next.ball);
assert.ok(Math.abs(next.ball.x - holder.x) < 1.5, `porteur transmis ${next.ball.x} vs ${holder.x}`);
assert.ok(Math.abs(holder.x - 20) < 0.5, `le 6 n'a pas encore couru ${holder.x}`);

const ran = buildScene(doc, library, 1, 1);
const runner = ran.players.find(item => item.id === 'blue:6');
assert.ok(runner);
assert.ok(Math.abs(runner.x - 30) < 0.5, `course ${runner.x}`);

const legacy = {
  ...doc,
  phases: [{ name: 'Ancien', duration: 4, moves: [{ player: 9, run: { x: 4, y: 8 } }] }]
} as SchemaDoc;
const moved = buildScene(legacy, library, 0, 1);
const nine = moved.players.find(item => item.id === 'blue:9');
assert.ok(nine);
assert.ok(Math.abs(nine.x - 4) < 0.5, `ancien move ${nine.x}`);

console.log('phase ok');
