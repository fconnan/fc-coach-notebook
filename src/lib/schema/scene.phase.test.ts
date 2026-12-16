import assert from 'node:assert/strict';
import { ACTION_SPEED } from './play';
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
const library = new Map([player, ball].map(entry => [entry.id, entry]));

const doc = {
  id: 'sample',
  type: 'sample',
  width: 40,
  length: 30,
  items: [
    {
      player: {
        name: 9,
        team: 'blue',
        ball: true,
        x: 10,
        y: 20,
        actions: [{ pass: { to: { team: 'blue', name: 6 } } }]
      }
    },
    {
      player: {
        name: 6,
        team: 'blue',
        x: 20,
        y: 24,
        actions: [{ dribble: { to: { x: 30, y: 24 } } }]
      }
    }
  ]
} as SchemaDoc;

const passTime = Math.max(0.2, Math.hypot(10, 4) / ACTION_SPEED.pass);
const dribbleTime = Math.max(0.2, 10 / ACTION_SPEED.dribble);

const start = buildScene(doc, library, 0);
assert.equal(start.balls.length, 1);
assert.ok(Math.abs(start.balls[0].x - 10) < 1.5, `ballon au passeur ${start.balls[0].x}`);
assert.equal(start.arrows.filter(arrow => arrow.ref?.includes('/actions/')).length, 2);
const passer = start.players.find(item => item.id === 'blue:9');
assert.equal(passer?.owns, false);

const sent = buildScene(doc, library, passTime);
const holder = sent.players.find(item => item.id === 'blue:6');
assert.ok(holder);
assert.ok(Math.abs(holder.x - 20) < 0.5, `le 6 n'a pas encore conduit ${holder.x}`);
assert.ok(Math.abs(sent.balls[0].x - holder.x) < 2, `ballon au receveur ${sent.balls[0].x}`);
assert.equal(holder.owns, true);

const ran = buildScene(doc, library, passTime + dribbleTime);
const runner = ran.players.find(item => item.id === 'blue:6');
assert.ok(runner);
assert.ok(Math.abs(runner.x - 30) < 0.5, `conduite ${runner.x}`);
assert.ok(Math.abs(ran.balls[0].x - runner.x) < 2, `ballon suivi ${ran.balls[0].x}`);
const pass = start.arrows.find(arrow => arrow.kind === 'pass');
const receiver = start.players.find(item => item.id === 'blue:6');
assert.ok(pass && receiver);
assert.equal(pass.start, 'player');
const gap = Math.hypot(pass.x2 - receiver.x, pass.y2 - receiver.y);
const reach = receiver.radius ?? 1.15;
assert.ok(gap + 0.05 >= reach, `pointe au contour ${gap}, rayon ${reach}`);
assert.ok(gap < reach + 3, `pointe trop loin ${gap}`);
assert.ok(pass.x2 < receiver.x, `la pointe s'arrête avant le centre ${pass.x2}`);
assert.equal(sent.arrows.filter(arrow => arrow.kind === 'pass').length, 0);
assert.equal(sent.arrows.filter(arrow => arrow.kind === 'dribble').length, 1);
assert.equal(ran.arrows.filter(arrow => arrow.ref?.includes('/actions/')).length, 0);

const ruledDoc = {
  id: 'sample',
  type: 'sample',
  width: 40,
  length: 40,
  speed: { shoot: 100 },
  items: [
    {
      player: {
        name: 9,
        team: 'blue',
        ball: true,
        x: 0,
        y: 0,
        actions: [{ pass: { to: { team: 'blue', name: 6 }, speed: 7 } }]
      }
    },
    {
      player: {
        name: 6,
        team: 'blue',
        x: 0,
        y: 14,
        actions: [{ shoot: { to: { x: 0, y: 34 }, duration: 1 } }]
      }
    }
  ]
} as SchemaDoc;
const appSpeed = { pass: 100, shoot: 100 };
const ruled = buildScene(ruledDoc, library, 0, {}, appSpeed);
assert.ok(Math.abs(ruled.duration - 3) < 0.05, `durée ${ruled.duration}`);
const midway = buildScene(ruledDoc, library, 1, {}, appSpeed);
assert.ok(Math.abs(midway.balls[0].y - 7) < 1, `passe à mi-course ${midway.balls[0].y}`);
const shot = ruled.arrows.find(arrow => arrow.kind === 'shoot');
assert.ok(shot);
assert.ok(Math.abs(shot.y2 - 34) < 0.05, `le tir va au point ${shot.y2}`);

const course = {
  id: 'course',
  type: 'sample',
  width: 40,
  length: 40,
  items: [
    {
      player: {
        name: 2,
        team: 'blue',
        ball: true,
        x: 0,
        y: 0,
        actions: [{ pass: { to: { team: 'blue', name: 3, at: 'course' } } }]
      }
    },
    {
      player: {
        name: 3,
        team: 'blue',
        x: 10,
        y: 0,
        actions: [{ run: { to: { x: 10, y: 14 }, id: 'course' } }]
      }
    }
  ]
} as SchemaDoc;
const joined = buildScene(course, library, 0);
const joinedPass = joined.arrows.find(arrow => arrow.kind === 'pass');
assert.ok(joinedPass);
assert.ok(Math.abs(joinedPass.x2 - 10) < 0.05 && Math.abs(joinedPass.y2 - 14) < 0.05, `fin de course ${joinedPass.x2},${joinedPass.y2}`);

const reply = {
  id: 'reply',
  type: 'sample',
  width: 40,
  length: 40,
  items: [
    {
      player: {
        name: 11,
        team: 'blue',
        ball: true,
        x: 0,
        y: 0,
        actions: [{ pass: { to: { team: 'blue', name: 10, at: 'start' } } }]
      }
    },
    { player: { name: 10, team: 'blue', x: 12, y: 0 } }
  ]
} as SchemaDoc;
const received = buildScene(reply, library, 0);
const giver = received.players.find(item => item.id === 'blue:11');
const bare = received.players.find(item => item.id === 'blue:10');
assert.equal(giver?.owns, false);
assert.equal(bare?.owns, true);
const answered = {
  ...reply,
  items: [
    reply.items[0],
    { player: { name: 10, team: 'blue', x: 12, y: 0, actions: [{ pass: { to: { x: 12, y: 8 } } }] } }
  ]
} as SchemaDoc;
const back = buildScene(answered, library, 0);
const returned = back.arrows.filter(arrow => arrow.kind === 'pass');
assert.equal(returned.length, 2);
assert.ok(returned.every(arrow => arrow.invalid !== "n'a pas le ballon"), returned.map(arrow => arrow.invalid).join(', '));

const idle = {
  id: 'idle',
  type: 'sample',
  width: 40,
  length: 40,
  items: [{ player: { name: 7, team: 'blue', ball: true, x: 9, y: 20 } }]
} as SchemaDoc;
const held = buildScene(idle, library, 0);
const seven = held.players.find(item => item.id === 'blue:7');
assert.ok(seven && held.balls.length === 1);
const carried = held.balls[0];
const cover = (seven.radius ?? 1) + (carried.radius ?? 0);
const ahead = carried.y - seven.y;
assert.ok(ahead > 0, `ballon devant ${ahead}`);
assert.ok(ahead < cover, `le ballon recouvre le joueur ${ahead}, portée ${cover}`);
assert.ok(Math.abs(carried.x - seven.x) < 0.05, `dans l'axe ${carried.x}`);
const faced = buildScene({
  ...idle,
  items: [{ player: { name: 7, team: 'blue', ball: true, x: 9, y: 20, angle: 90 } }]
} as SchemaDoc, library);
const turned = faced.players[0];
const turnedBall = faced.balls[0];
assert.ok(turned && turnedBall);
assert.ok(turned.x - turnedBall.x >= ahead * 0.9, `ballon à gauche ${turned.x - turnedBall.x}`);
assert.ok(Math.abs(turnedBall.y - turned.y) < 0.05, `même hauteur ${turnedBall.y}`);
const twins = buildScene({
  id: 'twins',
  type: 'sample',
  width: 40,
  length: 40,
  items: [
    { player: { team: 'blue', x: 4, y: 6 } },
    { player: { team: 'blue', x: 12, y: 8 } }
  ]
} as SchemaDoc, library);
assert.equal(twins.players.length, 2);
assert.ok(Math.hypot(twins.players[0].x - twins.players[1].x, twins.players[0].y - twins.players[1].y) > 2);
const copies = buildScene({
  id: 'copies',
  type: 'sample',
  width: 40,
  length: 40,
  items: [
    { player: { name: 4, team: 'blue', x: 5, y: 5 } },
    { player: { name: 4, team: 'blue', x: 18, y: 9 } }
  ]
} as SchemaDoc, library);
assert.equal(copies.players.length, 2);
assert.ok(Math.hypot(copies.players[0].x - copies.players[1].x, copies.players[0].y - copies.players[1].y) > 2);
const labeled = new Map([['player', {
  ...player,
  svgs: [{ when: {}, markup: '<text>{{name|8}}</text>', viewBox: '0 0 2 2' }]
}]]);
const worn = buildScene(idle, labeled, 0);
assert.match(worn.players[0]?.svg || '', />7</);
const blanked = buildScene({ ...idle, numbers: false } as SchemaDoc, labeled, 0);
assert.equal(blanked.players[0]?.id, 'blue:7');
assert.equal(blanked.players[0]?.name, '7');
assert.equal((blanked.players[0]?.svg || '').includes('>7<'), false);

const later = passTime + dribbleTime + 1;
const gone = buildScene(doc, library, later).arrows.filter(arrow => arrow.ref?.includes('/actions/'));
const kept = buildScene({ ...doc, past: true }, library, later).arrows.filter(arrow => arrow.ref?.includes('/actions/'));
assert.equal(gone.length, 0);
assert.equal(kept.length, 2);

const drive = {
  id: 'drive',
  type: 'sample',
  width: 40,
  length: 40,
  items: [{
    player: {
      name: 3,
      team: 'blue',
      ball: true,
      x: 0,
      y: 0,
      actions: [
        { dribble: { to: { x: 10, y: 0 } } },
        { shoot: { to: { x: 10, y: 12 } } }
      ]
    }
  }]
} as SchemaDoc;
const dribbleEnd = Math.max(0.2, 10 / ACTION_SPEED.dribble);
const closing = buildScene(drive, library, dribbleEnd - 0.4);
const nearer = closing.players.find(item => item.id === 'blue:3');
assert.ok(nearer && closing.balls.length === 1);
const closingBall = closing.balls[0];
const closingLead = Math.hypot(closingBall.x - nearer.x, closingBall.y - nearer.y);
assert.ok(closingLead > 1.1, `écart entier en approche ${closingLead}`);
assert.ok(closingBall.x > nearer.x + 0.6, `devant en approche ${closingBall.x}`);
const finishing = buildScene(drive, library, dribbleEnd - 0.05);
const three = finishing.players.find(item => item.id === 'blue:3');
assert.ok(three && finishing.balls.length === 1);
const led = finishing.balls[0];
const lead = Math.hypot(led.x - three.x, led.y - three.y);
assert.ok(lead > 0.8, `ballon devant ${lead}`);
assert.ok(led.x > three.x + 0.4, `dans l'axe ${led.x} contre ${three.x}`);
assert.ok(Math.abs(led.y - three.y) < 0.35, `pas vers le tir ${led.y}`);
const shooting = buildScene(drive, library, dribbleEnd + 0.15);
const striker = shooting.players.find(item => item.id === 'blue:3');
assert.ok(striker);
assert.ok(shooting.balls[0].y > striker.y + 0.3, `vers le but ${shooting.balls[0].y}`);

console.log('phase ok');
