import assert from 'node:assert/strict';
import { parse } from 'yaml';
import { addAction, addVia, bondOf, itemAt, moveKnot, rekind, relocate, removeAction, removeVia, retargetPass, setTravel, shiftEnd, unbindEnd, writeShape } from './edit';

const placed = `items:
  - run: { p: { x: 1, y: 2 }, to: { x: 9, y: 2 } }
`;

let next = addVia(placed, 'items/0/run', 0, 4, 3);
assert.match(next, /via: \[\{ x: 4, y: 3 \}\]/);
next = addVia(next, 'items/0/run', 1, 6, 1);
assert.match(next, /via: \[\{ x: 4, y: 3 \}, \{ x: 6, y: 1 \}\]/);
next = moveKnot(next, 'items/0/run', 'via', 0, 4.5, 3.25);
assert.match(next, /x: 4\.5, y: 3\.25/);
next = moveKnot(next, 'items/0/run', 'start', 0, 1.5, 2.5);
assert.match(next, /p: \{ x: 1\.5, y: 2\.5 \}/);
next = moveKnot(next, 'items/0/run', 'end', 0, 8, 1);
assert.match(next, /to: \{ x: 8, y: 1 \}/);
next = removeVia(next, 'items/0/run', 0);
assert.doesNotMatch(next, /4\.5/);
assert.match(next, /x: 6, y: 1/);
next = removeVia(next, 'items/0/run', 0);
assert.doesNotMatch(next, /via:/);
assert.equal((parse(next) as { items: { run: { to: { x: number } } }[] }).items[0].run.to.x, 8);

const move = `items:
  - player:
      name: 8
      team: blue
      x: 0
      y: 0
      actions:
        - dribble: { to: { x: 18, y: 13 }, wave: 0.55 }
        - pass: { to: { x: 21, y: 4 } }
`;
const dribble = addVia(move, 'items/0/player/actions/0/dribble', 0, 10, 15);
assert.match(dribble, /dribble: \{ to: \{ x: 18, y: 13 \}, wave: 0\.55, via: \[\{ x: 10, y: 15 \}\] \}/);
const pass = addVia(move, 'items/0/player/actions/1/pass', 0, 21, 7);
assert.match(pass, /pass: \{ to: \{ x: 21, y: 4 \}, via: \[\{ x: 21, y: 7 \}\] \}/);
const block = `items:
  - arrow.dribble:
      - 8
      - 30
  - player: { name: 11, team: blue, x: 1, y: 2 }
`;
const rewritten = addVia(block, 'items/0/arrow.dribble', 0, 12, 27);
assert.match(rewritten, /arrow\.dribble:\n\s+\{ x: 8, y: 30, via: \[\{ x: 12, y: 27 \}\] \}\n\s+- player:/);
assert.equal((parse(rewritten) as { items: { 'arrow.dribble': { via: { x: number }[] } }[] }).items[0]['arrow.dribble'].via[0].x, 12);
assert.equal((parse(rewritten) as { items: ({ player?: { name: number } })[] }).items[1].player?.name, 11);

const at = dribble.indexOf('wave');
assert.equal(itemAt(dribble, at), 'items/0/player/actions/0/dribble');
const onPlayer = dribble.indexOf('name');
assert.equal(itemAt(dribble, onPlayer), 'items/0/player');

const tuned = setTravel(dribble, 'items/0/player/actions/0/dribble', 'wave', 0.9);
assert.match(tuned, /wave: 0\.9/);
const listed = setTravel(block, 'items/0/arrow.dribble', 'amp', 0.4);
assert.match(listed, /arrow\.dribble:\n\s+\{ x: 8, y: 30, amp: 0\.4 \}\n\s+- player:/);
assert.equal((parse(listed) as { items: ({ player?: { name: number } })[] }).items[1].player?.name, 11);

const added = addAction(move, 'items/0/player', 'shoot', { x: 34, y: 52.5 });
assert.match(added.source, /shoot: \{ to: \{ x: 34, y: 52\.5 \} \}/);
assert.equal(added.ref, 'items/0/player/actions/2/shoot');
const waved = `items:
  - player:
      name: 11
      team: blue
      actions:
        - dribble: { to: { x: 53.691, y: 50.5 }, via: [{ x: 60.462, y: 49.239 }] }
  - player: { name: 3, team: blue, x: 26, y: 32 }
`;
const reply = addAction(waved, 'items/0/player', 'pass', { team: 'blue', name: 3 });
const parsed = parse(reply.source) as { items: { player: { name: number; actions: { pass?: { to: { name: number } } }[] } }[] };
assert.equal(reply.ref, 'items/0/player/actions/1/pass');
assert.equal(parsed.items[0].player.actions[1].pass?.to.name, 3);
assert.equal(parsed.items[1].player.name, 3);
const flow = `items:
  - player: { name: 11, actions: [{ dribble: { to: { x: 1, y: 2 } } }] }
`;
const extra = addAction(flow, 'items/0/player', 'pass', { x: 4, y: 5 });
assert.match(extra.source, /\{ pass: \{ to: \{ x: 4, y: 5 \} \} \}/);
assert.equal((parse(extra.source) as { items: { player: { actions: unknown[] } }[] }).items[0].player.actions.length, 2);
const aimed = retargetPass(added.source, 'items/0/player/actions/1/pass', { team: 'blue', name: 9 });
assert.match(aimed, /pass: \{ to: \{ team: blue, name: 9 \} \}/);
const standing = retargetPass(aimed, 'items/0/player/actions/1/pass', { team: 'blue', name: 11, at: 'start' });
assert.match(standing, /pass: \{ to: \{ team: blue, name: 11, at: start \} \}/);
const met = retargetPass(standing, 'items/0/player/actions/1/pass', { team: 'blue', name: 11, at: 'course' });
assert.match(met, /at: course/);
const lost = retargetPass(aimed, 'items/0/player/actions/1/pass', { x: 12, y: 30 });
assert.match(lost, /pass: \{ to: \{ x: 12, y: 30 \} \}/);
const renamed = rekind(added.source, 'items/0/player/actions/2/shoot', 'pass');
assert.equal(renamed.ref, 'items/0/player/actions/2/pass');
assert.match(renamed.source, /pass: \{ to: \{ x: 34, y: 52\.5 \} \}/);
assert.doesNotMatch(renamed.source, /shoot:/);
const kept = rekind(`items:
  - player:
      actions:
        - shoot: { to: { x: 1, y: 2 }, id: n1 }
`, 'items/0/player/actions/0/shoot', 'pass');
assert.match(kept.source, /pass: \{ to: \{ x: 1, y: 2 \}, id: n1 \}/);
assert.equal(rekind(aimed, 'items/0/player/actions/1/pass', 'run').ref, '');
const cleared = removeAction(lost, 'items/0/player/actions/2/shoot');
assert.doesNotMatch(cleared, /shoot:/);
const gone = removeAction(removeAction(cleared, 'items/0/player/actions/1/pass'), 'items/0/player/actions/0/dribble');
assert.doesNotMatch(gone, /actions:/);

const preset = `version: fccn-schema:1
params:
  - $action.trace:
      motif: sine
      wave: 0.7
      amp: 0.2
`;
const bent = addVia(preset, 'trajectory', 0, 8, 4);
assert.match(bent, /via: \[\{ x: 8, y: 4 \}\]/);
assert.equal(itemAt(bent, bent.indexOf('wave')), 'trajectory');
const longer = setTravel(bent, 'trajectory', 'wave', 1.2);
assert.match(longer, /wave: 1\.2/);
assert.match(longer, /motif: sine/);

const blockVia = `items:
  - arrow.line:
      p: { x: -0.976, y: -24.51 }
      to: { x: 3.216, y: -23.271 }
      via:
        - { x: 1.565, y: -23.198 }
  - rect: { x: 1, y: 2 }
`;
const slid = relocate(blockVia, [], [{ ref: 'items/0/arrow.line', dx: 1, dy: 2 }]);
const shifted = moveKnot(slid, 'items/0/arrow.line', 'via', 0, 9, 8, null);
const doc = parse(shifted) as { items: [{ 'arrow.line': { via: { x: number }[] } }, { rect: { x: number } }] };
assert.equal(doc.items[0]['arrow.line'].via[0].x, 9);
assert.equal(doc.items[1].rect.x, 1);
assert.match(shifted, /\}\n {2}- rect:/);

const framed = `items:
  - rect: { id: z1, x: 0, y: 0, width: 4, height: 2 }
  - arrow.line:
      p: { x: 1, y: 1 }
      to: { link: z1, at: c, x: 2, y: 1 }
`;
const held = shiftEnd(framed, 'items/1/arrow.line', 'end', 2, 1, undefined);
assert.match(held, /link: z1/);
const freed = unbindEnd(held, 'items/1/arrow.line', 'end');
assert.doesNotMatch(freed, /link: z1/);
assert.match(freed, /x: 2/);
assert.match(freed, /y: 1/);

const joined = `items:
  - arrow.line:
      id: a1
      p: { x: 0, y: 0 }
      to: { x: 4, y: 0 }
  - arrow.line:
      id: b1
      p: { x: 8, y: 0 }
      to: { link: a1, at: end, x: 4, y: 0 }
`;
const led = shiftEnd(joined, 'items/1/arrow.line', 'end', 5, 1, undefined);
const both = parse(led) as { items: [{ 'arrow.line': { to: { x: number; y: number } } }, { 'arrow.line': { to: { link: string; x: number; y: number } } }] };
assert.equal(both.items[0]['arrow.line'].to.x, 5);
assert.equal(both.items[0]['arrow.line'].to.y, 1);
assert.equal(both.items[1]['arrow.line'].to.x, 5);
assert.equal(both.items[1]['arrow.line'].to.link, 'a1');
const followed = shiftEnd(led, 'items/0/arrow.line', 'end', 6, 2, undefined);
const still = parse(followed) as typeof both;
assert.equal(still.items[0]['arrow.line'].to.x, 6);
assert.equal(still.items[1]['arrow.line'].to.x, 6);
assert.equal(still.items[1]['arrow.line'].to.link, 'a1');
const cut = unbindEnd(followed, 'items/0/arrow.line', 'end');
assert.doesNotMatch(cut, /link: a1/);

const aimedPass = `players:
  - team: A
    name: 9
    x: 3
    y: 4
    actions:
      - pass: { to: { team: B, name: 7, at: start } }
`;
const dropped = unbindEnd(aimedPass, 'players/0/actions/0/pass', 'end', { x: 3, y: 4 });
assert.match(dropped, /to: \{ x: 3, y: 4 \}/);

const line = `items:
  - line: { x1: 0, y1: 0, x2: 2, y2: 0, to: { link: z1, at: c } }
`;
const moved = writeShape(line, 'items/0/line', { x1: '0', y1: '0', x2: '3', y2: '1' });
assert.match(moved, /link: z1/);
assert.match(moved, /x2: 3/);

const depth = `items:
  - player:
      name: 6
      team: blue
      ball: true
      p: { x: 48, y: 18 }
      actions:
        - pass: { to: { team: blue, name: 11 } }
  - player:
      name: 11
      team: blue
      p: { x: 64, y: 25 }
      actions:
        - run: { to: { x: 64, y: 43 } }
        - dribble: { to: { x: 56, y: 50 } }
`;
const arrival = bondOf(depth, 'items/1/player/actions/0/run', 'end');
assert.equal(arrival?.link, 'blue:11');
assert.equal(arrival?.holder, 'items/0/player/actions/0/pass');
assert.equal(bondOf(depth, 'items/1/player/actions/0/run', 'start'), null);

const meet = `items:
  - player:
      name: 8
      team: blue
      ball: true
      p: { x: 24, y: 20 }
      actions:
        - pass: { to: { x: 19.491, y: 45.977 }, id: n40, meet: hold }
  - player:
      name: 9
      team: blue
      p: { x: 10, y: 33 }
      actions:
        - run: { to: { link: n40, at: sw, x: 19.491, y: 45.977 } }
  - player:
      name: 11
      team: blue
      actions:
        - pass: { to: { link: n110, at: sw, x: 41, y: 47 } }
  - player:
      name: 10
      team: blue
      actions:
        - run: { to: { x: 41, y: 47 }, id: n110, meet: hold }
        - shoot: { to: { link: "white:1", at: se, x: 35, y: 52 } }
`;
const pass8 = bondOf(meet, 'items/0/player/actions/0/pass', 'end');
const run9 = bondOf(meet, 'items/1/player/actions/0/run', 'end');
assert.equal(pass8?.holder, 'items/1/player/actions/0/run');
assert.equal(pass8?.paired, true);
assert.equal(run9?.link, 'n40');
assert.equal(run9?.partner, 'items/0/player/actions/0/pass');
const run10 = bondOf(meet, 'items/3/player/actions/0/run', 'end');
const pass11 = bondOf(meet, 'items/2/player/actions/0/pass', 'end');
assert.equal(run10?.holder, 'items/2/player/actions/0/pass');
assert.equal(pass11?.partner, 'items/3/player/actions/0/run');
const shot = bondOf(meet, 'items/3/player/actions/1/shoot', 'end');
assert.equal(shot?.link, 'white:1');
assert.equal(shot?.paired, false);

const missing = `items:
  - player:
      name: 11
      team: blue
      actions:
        - pass: { to: { link: n110, at: sw, x: 55, y: 34 } }
  - player: { name: 10, team: blue, x: 52, y: 38 }
`;
assert.equal(bondOf(missing, 'items/0/player/actions/0/pass', 'end'), null);

const titled = `items:
  - rect: { id: box, x: 0, y: 0, width: 2, height: 2 }
  - arrow.line:
      p: { x: 0, y: 0 }
      to: { x: 4, y: 0, title: Appel }
`;
const tiedTitle = shiftEnd(titled, 'items/1/arrow.line', 'end', 1, 1, { link: 'box', at: 'c' });
assert.match(tiedTitle, /title: Appel/);
const freedTitle = unbindEnd(tiedTitle, 'items/1/arrow.line', 'end');
assert.match(freedTitle, /title: Appel/);
assert.doesNotMatch(freedTitle, /link: box/);

const blocked = `items:
  - arrow:
      - line: { p: { x: 10, y: 10 }, to: { x: 12.4, y: 10 }, curve: line, head: end }
`;
const movedEnd = shiftEnd(blocked, 'items/0/arrow/0/line', 'end', 15.9, 7.2, null);
const movedDoc = parse(movedEnd) as { items: [{ arrow: [{ line: { to?: { x: number; y: number }; x2?: number; y2?: number } }] }] };
assert.equal(movedDoc.items[0].arrow[0].line.to?.x, 15.9);
assert.equal(movedDoc.items[0].arrow[0].line.to?.y, 7.2);
assert.equal(movedDoc.items[0].arrow[0].line.x2, undefined);
assert.equal(movedDoc.items[0].arrow[0].line.y2, undefined);
assert.match(movedEnd, /to: \{ x: 15\.9, y: 7\.2 \}/);

console.log('edit arrow ok');
