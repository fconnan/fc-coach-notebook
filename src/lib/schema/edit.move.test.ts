import assert from 'node:assert/strict';
import { parse } from 'yaml';
import { appendBody, clearArg, cloneItem, itemAnchor, itemBody, movePoint, raiseFront, recenter, relocate, seatBeside, seatFree, seatShift, setArg, shiftItem, writeSetting } from './edit';

const source = `version: fccn-schema:1
items:
  - ball: { x: 1, y: 2 }
  - cone: { x: 4, y: 5 }
  - run: { p: { x: 0, y: 0 }, to: { x: 3, y: 0 }, via: [{ x: 1, y: 1 }] }
`;

const moved = movePoint(source, 'items/0/ball', 1.5, 2.5);
assert.match(moved, /ball: \{ x: 1\.5, y: 2\.5 \}/);
assert.match(moved, /cone: \{ x: 4, y: 5 \}/);

const next = relocate(source, [
  { ref: 'items/0/ball', x: 2, y: 4 },
  { ref: 'items/1/cone', x: 5, y: 7 }
], [
  { ref: 'items/2/run', dx: 1, dy: 2 }
]);
const doc = parse(next) as {
  items: [
    { ball: { x: number; y: number } },
    { cone: { x: number; y: number } },
    { run: { p: { x: number; y: number }; to: { x: number; y: number }; via: { x: number; y: number }[] } }
  ];
};
assert.equal(doc.items[0].ball.x, 2);
assert.equal(doc.items[0].ball.y, 4);
assert.equal(doc.items[1].cone.x, 5);
assert.equal(doc.items[1].cone.y, 7);
const arrow = doc.items[2].run;
assert.deepEqual(arrow.p, { x: 1, y: 2 });
assert.deepEqual(arrow.to, { x: 4, y: 2 });
assert.deepEqual(arrow.via[0], { x: 2, y: 3 });

const bare = `version: fccn-schema:1
items:
  - player: { name: 1, team: blue, angle: -40.7 }
`;
const placed = movePoint(bare, 'items/0/player', 3.5, -1.25);
assert.match(placed, /player: \{ name: 1, team: blue, angle: -40\.7, x: 3\.5, y: -1\.25 \}/);
const player = (parse(placed) as { items: [{ player: { name: number; angle: number; x: number; y: number } }] }).items[0].player;
assert.equal(player.name, 1);
assert.equal(player.angle, -40.7);
assert.equal(player.x, 3.5);
assert.equal(player.y, -1.25);

const styled = setArg(placed, 'items/0/player', 'shape', 'arms');
assert.match(styled, /shape: arms/);
assert.equal((parse(styled) as { items: [{ player: { shape: string; angle: number } }] }).items[0].player.shape, 'arms');
assert.equal((parse(styled) as { items: [{ player: { angle: number } }] }).items[0].player.angle, -40.7);
const swapped = setArg(styled, 'items/0/player', 'shape', 'token');
assert.match(swapped, /shape: token/);
assert.equal(swapped.includes('shape: arms'), false);
const cleared = clearArg(swapped, 'items/0/player', 'shape');
assert.equal(cleared.includes('shape:'), false);
assert.match(cleared, /team: blue/);

const board = `version: fccn-schema:1
items:
  - ball: { x: 1, y: 2 }
  - path: { d: "M 0 0 L 4 0", curve: line, fill: none }
`;
const copied = cloneItem(board, 'items/0/ball');
assert.ok(copied);
assert.equal(copied.ref, 'items/1/ball');
assert.equal((parse(copied.source) as { items: [{ ball: { x: number; y: number } }, { ball: { x: number; y: number } }] }).items[0].ball.x, 1);
assert.equal((parse(copied.source) as { items: [{ ball: { x: number; y: number } }, { ball: { x: number; y: number } }] }).items[1].ball.y, 4);
const copiedPath = cloneItem(board, 'items/1/path');
assert.ok(copiedPath);
assert.equal(copiedPath.ref, 'items/2/path');
assert.match(copiedPath.source, /M 2 2 L 6 2/);

const stamped = cloneItem(board, 'items/0/ball', { atEnd: true, to: { x: 9, y: 8 } });
assert.ok(stamped);
assert.equal(stamped.ref, 'items/2/ball');
assert.deepEqual(itemAnchor(stamped.source, stamped.ref), { x: 9, y: 8 });
assert.equal(itemAnchor(stamped.source, 'items/0/ball')?.x, 1);
const body = itemBody(board, 'items/0/ball');
assert.ok(body);
const pasted = appendBody(board, body);
assert.ok(pasted);
assert.equal(pasted.ref, 'items/2/ball');
const raised = raiseFront(pasted.source, pasted.ref, [{ id: 'ball', doc: { 'z-index': 6 } }]);
assert.match(raised, /z-index: 7/);
assert.deepEqual(itemAnchor(shiftItem(board, 'items/0/ball', 3, 4), 'items/0/ball'), { x: 4, y: 6 });

const field = `version: fccn-schema:1
items:
  - pitch.half-attack
`;
const opened = setArg(field, 'items/0/pitch.half-attack', 'locked', 'false');
assert.match(opened, /pitch\.half-attack: \{ locked: false \}/);
const shut = clearArg(opened, 'items/0/pitch.half-attack', 'locked');
assert.equal(shut.trimEnd(), 'version: fccn-schema:1\nitems:\n  - pitch.half-attack');

const parked = `version: fccn-schema:1
items:
  - player: { name: 1, x: -14, y: -18 }
  - rect: { x: -10, y: -16, width: 4, height: 2 }
  - arrow.dribble:
      p: { link: "blue:1", at: c, x: -14, y: -18 }
      to: { link: n1, at: c, x: -8, y: -15 }
      via: [{ x: -12, y: -17 }]
  - zone.rect: { x: 0.2, y: 0.3, w: 0.4, h: 0.2, unit: relative }
`;
const centered = parse(recenter(parked)) as {
  items: [
    { player: { x: number; y: number } },
    { rect: { x: number; y: number; width: number } },
    { 'arrow.dribble': { p: { x: number; link: string }; to: { x: number }; via: { y: number }[] } },
    { 'zone.rect': { x: number; unit: string } }
  ];
};
assert.equal(centered.items[0].player.x, -3);
assert.equal(centered.items[0].player.y, -1.5);
assert.equal(centered.items[1].rect.x, 1);
assert.equal(centered.items[1].rect.width, 4);
assert.equal(centered.items[2]['arrow.dribble'].p.x, -3);
assert.equal(centered.items[2]['arrow.dribble'].p.link, 'blue:1');
assert.equal(centered.items[2]['arrow.dribble'].to.x, 3);
assert.equal(centered.items[2]['arrow.dribble'].via[0].y, -0.5);
assert.equal(centered.items[3]['zone.rect'].x, 0.2);

const drifted = `version: fccn-schema:1
items:
  - player: { name: 1, x: -21, y: -1 }
  - rect: { x: -16, y: -2, width: 4, height: 2 }
  - arrow.dribble:
      p: { link: "blue:1", at: c, x: 40, y: 40 }
      to: { link: n1, at: c, x: 80, y: -40 }
`;
const brought = parse(recenter(drifted)) as {
  items: [
    { player: { x: number; y: number } },
    { rect: { x: number; y: number } },
    { 'arrow.dribble': { p: { x: number; link: string }; to: { x: number } } }
  ];
};
assert.equal(brought.items[0].player.x, -3.5);
assert.equal(brought.items[0].player.y, 1);
assert.equal(brought.items[1].rect.x, 1.5);
assert.equal(brought.items[1].rect.y, 0);
assert.equal(brought.items[2]['arrow.dribble'].p.link, 'blue:1');
assert.equal(brought.items[2]['arrow.dribble'].p.x, 57.5);
assert.equal(brought.items[2]['arrow.dribble'].to.x, 97.5);

const followed = `version: fccn-schema:1
params:
  - $field.inherit-origin: true
items:
  - pitch.half: { x: 10, y: 4 }
  - player: { name: 1, x: 12, y: 6 }
`;
const withPitch = parse(recenter(followed, { x: 10, y: 30.25 })) as {
  items: [{ 'pitch.half': { x: number; y: number } }, { player: { x: number; y: number } }];
};
assert.equal(withPitch.items[0]['pitch.half'].x, 0);
assert.equal(withPitch.items[0]['pitch.half'].y, -26.25);
assert.equal(withPitch.items[1].player.x, 2);
assert.equal(withPitch.items[1].player.y, -24.25);

const framed = `version: fccn-schema:1
params:
  - $field.inherit-origin: true
items:
  - pitch.full
  - player: { name: 8, x: 10, y: 4 }
`;
const movedFrame = recenter(framed, { x: 0, y: 26.25 }, { x: 34, y: 26.25 });
const framedDoc = parse(movedFrame) as {
  params: Array<Record<string, unknown>>;
  items: [string, { player: { x: number; y: number } }];
};
assert.equal(framedDoc.items[0], 'pitch.full');
assert.equal(framedDoc.items[1].player.x, 10);
assert.equal(framedDoc.items[1].player.y, -22.25);
assert.deepEqual(framedDoc.params.find(entry => '$field' in entry), {
  $field: { 'inherit-origin': true, origin: { x: 34, y: 26.25 } }
});
assert.equal(recenter(framed, { x: 0, y: 0 }, { x: 34, y: 52.5 }), framed);
const again = parse(recenter(recenter(parked))) as { items: [{ player: { x: number; y: number } }] };
assert.equal(again.items[0].player.x, -3);
assert.equal(again.items[0].player.y, -1.5);

const grouped = `version: fccn-schema:1
items:
  - group: { x: 10, y: 4, items: [{ player: { name: 2, x: 1, y: 1 } }] }
`;
const movedGroup = parse(recenter(grouped)) as { items: [{ group: { x: number; y: number; items: [{ player: { x: number } }] } }] };
assert.equal(movedGroup.items[0].group.x, -1);
assert.equal(movedGroup.items[0].group.y, -1);
assert.equal(movedGroup.items[0].group.items[0].player.x, 1);

const page = `version: fccn-schema:1
params:
  - $field.inherit-origin: true
items:
  - pitch.full
`;
const turned = writeSetting(page, 'pivot', 90);
const both = writeSetting(turned, 'perspective', 40);
const posed = parse(both) as { params: Array<Record<string, unknown>> };
assert.deepEqual(posed.params.find(entry => '$view' in entry), { $view: { pivot: 90, perspective: 40 } });
const stepped = writeSetting(both, 'pivot', 180);
assert.match(stepped, /pivot: 180/);
assert.equal(stepped.includes('pivot: 90'), false);
const flat = writeSetting(writeSetting(both, 'pivot', null), 'perspective', null);
assert.equal(flat.includes('pivot'), false);
assert.equal(flat.includes('perspective'), false);
assert.match(flat, /inherit-origin: true/);
const plain = `version: fccn-schema:1
items:
  - player: { name: 1, x: 0, y: 0 }
`;
assert.match(writeSetting(plain, 'perspective', 20), /params:\n  - \$view\.perspective: 20\n/);

const occupied = [{ x: 0, y: 0 }, { x: 5, y: 0 }];
assert.deepEqual(seatBeside({ x: 0, y: 0 }, occupied, 5), { x: 0, y: -5 });
assert.deepEqual(seatFree({ x: 9, y: 1 }, occupied, 5), { x: 9, y: 1 });
assert.deepEqual(seatFree({ x: 0, y: 0 }, occupied, 5), { x: 0, y: -5 });
const pair = seatShift([{ x: 0, y: 0 }, { x: 10, y: 0 }], [{ x: 0, y: 0 }, { x: 10, y: 0 }], 5);
assert.deepEqual(pair, { dx: 15, dy: 0 });
assert.equal(seatShift([{ x: 0, y: 0 }, { x: 1, y: 0 }], [{ x: 0, y: 0 }, { x: 1, y: 0 }], 5), null);

console.log('edit move ok');
