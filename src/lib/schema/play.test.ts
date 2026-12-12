import assert from 'node:assert/strict';
import { ACTION_SPEED, receptionHosts, resolvePlay, type PlayAction, type PlayPlayer } from './play';

function act(partial: Partial<PlayAction> & Pick<PlayAction, 'kind' | 'to'>): PlayAction {
  return { via: [], ref: partial.ref || partial.kind, ...partial };
}

function player(partial: Partial<PlayPlayer> & Pick<PlayPlayer, 'id'>): PlayPlayer {
  return { x: 0, y: 0, ball: false, actions: [], ...partial };
}

const feet = resolvePlay([
  player({
    id: 'blue:8',
    x: 0,
    y: 0,
    ball: true,
    actions: [
      act({ kind: 'dribble', to: { x: 10, y: 0 }, ref: 'd', id: 'd1' }),
      act({ kind: 'pass', to: { team: 'blue', name: '10' }, ref: 'p', id: 'p1' })
    ]
  }),
  player({ id: 'blue:10', x: 10, y: 14, actions: [] })
], []);
const dribble = feet.actions.find(item => item.ref === 'd');
const pass = feet.actions.find(item => item.ref === 'p');
assert.ok(dribble && pass);
assert.equal(dribble.invalid, undefined);
assert.ok(Math.abs(dribble.end - 10 / ACTION_SPEED.dribble) < 1e-6);
assert.ok(Math.abs(pass.start - dribble.end) < 1e-6, 'la passe part après la conduite');
const onward = resolvePlay([
  player({
    id: 'blue:11',
    ball: true,
    x: 0,
    y: 0,
    actions: [
      act({ kind: 'pass', to: { team: 'blue', name: '10', at: 'start' }, ref: 'p' }),
      act({ kind: 'run', to: { x: 0, y: 14 }, ref: 'r' })
    ]
  }),
  player({ id: 'blue:10', x: 20, y: 0, actions: [] })
], []);
const kicked = onward.actions.find(item => item.ref === 'p');
const continued = onward.actions.find(item => item.ref === 'r');
assert.ok(kicked && continued);
assert.ok(Math.abs(continued.start - kicked.start) < 1e-6, `la course part avec la passe ${continued.start}`);
assert.ok(continued.start < kicked.end - 0.2, 'elle n\'attend pas la réception');
assert.equal(pass.aimed, 'blue:10');
assert.ok(Math.abs(pass.to.x - 10) < 1e-6 && Math.abs(pass.to.y - 14) < 1e-6, 'passe dans les pieds');
assert.equal(feet.possessionAt('blue:10', pass.end), true);
assert.equal(feet.possessionAt('blue:8', pass.end), false);

const depth = resolvePlay([
  player({
    id: 'blue:8',
    ball: true,
    x: 0,
    y: 0,
    actions: [act({ kind: 'pass', to: { team: 'blue', name: '9' }, ref: 'p' })]
  }),
  player({
    id: 'blue:9',
    x: 0,
    y: 0,
    actions: [
      act({ kind: 'run', to: { x: 14, y: 0 }, ref: 'r', wait: 0.5 }),
      act({ kind: 'shoot', to: { x: 14, y: 20 }, ref: 's', id: 'tir' })
    ]
  })
], []);
const run = depth.actions.find(item => item.ref === 'r');
const shot = depth.actions.find(item => item.ref === 's');
const through = depth.actions.find(item => item.ref === 'p');
assert.ok(run && shot && through);
assert.ok(Math.abs(run.start - 0.5) < 1e-6, `attente ${run.start}`);
assert.ok(Math.abs(through.to.x - 14) < 1e-6, 'la passe arrive au bout de la course');
assert.ok(Math.abs(through.end - run.end) < 1e-6, `calage ${through.end} vs ${run.end}`);
assert.ok(Math.abs(shot.start - through.end) < 1e-6, 'le tir attend le ballon');
const late = depth.sampleAt(run.end - 0.01);
const runner = late.players.find(item => item.id === 'blue:9');
assert.ok(runner && runner.x > 12, `course en cours ${runner?.x}`);

const waited = resolvePlay([
  player({
    id: 'blue:4',
    ball: true,
    x: 0,
    y: 0,
    actions: [act({ kind: 'pass', to: { team: 'blue', name: '9' }, ref: 'p', wait: 5 })]
  }),
  player({
    id: 'blue:9',
    x: 0,
    y: 0,
    actions: [
      act({ kind: 'run', to: { x: 7, y: 0 }, ref: 'r' }),
      act({ kind: 'shoot', to: { x: 7, y: 7 }, ref: 's' })
    ]
  })
], []);
const latePass = waited.actions.find(item => item.ref === 'p');
const lateShot = waited.actions.find(item => item.ref === 's');
const earlyRun = waited.actions.find(item => item.ref === 'r');
assert.ok(latePass && lateShot && earlyRun);
assert.ok(latePass.start > earlyRun.end, 'le passeur est en retard');
assert.ok(Math.abs(lateShot.start - latePass.end) < 1e-6, 'le receveur attend');
const parked = waited.sampleAt((earlyRun.end + lateShot.start) / 2).players.find(item => item.id === 'blue:9');
assert.ok(parked && Math.abs(parked.x - 7) < 1e-6, 'arrêté au point de réception');

const twice = resolvePlay([
  player({
    id: 'blue:6',
    ball: true,
    actions: [
      act({ kind: 'pass', to: { team: 'blue', name: '9' }, ref: 'a' }),
      act({ kind: 'pass', to: { team: 'blue', name: '9' }, ref: 'b', wait: 3 })
    ]
  }),
  player({
    id: 'blue:9',
    x: 14,
    y: 0,
    actions: [
      act({ kind: 'shoot', to: { x: 14, y: 10 }, ref: 's1' }),
      act({ kind: 'run', to: { x: 28, y: 0 }, ref: 'r2' }),
      act({ kind: 'shoot', to: { x: 28, y: 10 }, ref: 's2' })
    ]
  })
], []);
const first = twice.actions.find(item => item.ref === 'a');
const second = twice.actions.find(item => item.ref === 'b');
assert.ok(first && second);
assert.ok(Math.abs(first.to.x - 14) < 1e-6, 'première réception');
assert.ok(Math.abs(second.to.x - 28) < 1e-6, `deuxième réception ${second.to.x}`);

const cut = resolvePlay([
  player({
    id: 'blue:7',
    ball: true,
    x: 0,
    y: 0,
    actions: [act({ kind: 'pass', to: { team: 'red', name: '4' }, ref: 'p' })]
  }),
  player({
    id: 'red:4',
    x: 0,
    y: 10,
    actions: [
      act({ kind: 'run', to: { x: 14, y: 10 }, ref: 'r' }),
      act({ kind: 'dribble', to: { x: 14, y: 0 }, ref: 'd' })
    ]
  })
], []);
const steal = cut.actions.find(item => item.ref === 'p');
const stolen = cut.actions.find(item => item.ref === 'd');
assert.ok(steal && stolen);
assert.equal(steal.invalid, undefined);
assert.ok(Math.abs(steal.to.x - 14) < 1e-6);
assert.equal(cut.possessionAt('red:4', stolen.start), true);

const lost = resolvePlay([
  player({
    id: 'blue:3',
    ball: true,
    actions: [act({ kind: 'pass', to: { x: 20, y: 0 }, ref: 'p' })]
  })
], []);
const loose = lost.actions.find(item => item.ref === 'p');
assert.ok(loose);
assert.equal(lost.possessionAt('blue:3', loose.end), false);
const freed = lost.sampleAt(loose.end).balls[0];
assert.equal(freed.carrier, null);
assert.ok(Math.abs(freed.x - 20) < 1e-6);

const goal = resolvePlay([
  player({
    id: 'blue:9',
    ball: true,
    actions: [act({ kind: 'shoot', to: { x: 0, y: 20 }, ref: 's' })]
  })
], []);
const finish = goal.actions[0];
assert.equal(goal.sampleAt(finish.end).balls[0].carrier, null);
assert.ok(Math.abs(goal.sampleAt(finish.end).balls[0].y - 20) < 1e-6);

const both = resolvePlay([
  player({ id: 'blue:8', ball: true, x: 0, y: 0, actions: [] }),
  player({ id: 'blue:6', ball: true, x: 30, y: 0, actions: [] })
], []);
assert.equal(both.sampleAt(0).balls.length, 2);
assert.equal(both.possessionAt('blue:8', 0), true);
assert.equal(both.possessionAt('blue:6', 0), true);

const pickup = resolvePlay([
  player({
    id: 'blue:11',
    x: 0,
    y: 0,
    actions: [
      act({ kind: 'run', to: { x: 10, y: 0 }, ref: 'r' }),
      act({ kind: 'dribble', to: { x: 16, y: 0 }, ref: 'd' })
    ]
  })
], [{ x: 10, y: 0, ref: 'ball' }]);
const collect = pickup.actions.find(item => item.ref === 'd');
const approach = pickup.actions.find(item => item.ref === 'r');
assert.ok(collect && approach);
assert.equal(collect.invalid, undefined, collect.invalid);
assert.equal(pickup.possessionAt('blue:11', approach.end), true);
assert.equal(pickup.sampleAt(approach.end).balls[0].ref, 'ball');

const missed = resolvePlay([
  player({ id: 'blue:2', actions: [act({ kind: 'dribble', to: { x: 4, y: 0 }, ref: 'd' })] }),
  player({ id: 'blue:3', ball: true, actions: [act({ kind: 'run', to: { x: 4, y: 0 }, ref: 'r' })] })
], []);
assert.match(missed.actions.find(item => item.ref === 'd')?.invalid || '', /ballon/);
assert.match(missed.actions.find(item => item.ref === 'r')?.invalid || '', /ballon/);

const loop = resolvePlay([
  player({
    id: 'blue:8',
    ball: true,
    x: 0,
    y: 0,
    actions: [act({ kind: 'pass', to: { team: 'blue', name: '9' }, ref: 'p', id: 'p9' })]
  }),
  player({
    id: 'blue:9',
    x: 0,
    y: 10,
    actions: [act({ kind: 'run', to: { x: 10, y: 10 }, ref: 'r', with: 'p9' })]
  })
], []);
assert.ok(loop.errors.some(line => line.includes('boucle')));

const side = resolvePlay([
  player({
    id: 'blue:8',
    actions: [act({ kind: 'run', to: { x: 7, y: 0 }, ref: 'a', id: 'a' })]
  }),
  player({
    id: 'blue:9',
    x: 0,
    y: 5,
    actions: [act({ kind: 'run', to: { x: 0, y: 12 }, ref: 'b', with: 'a' })]
  })
], []);
const left = side.actions.find(item => item.ref === 'a');
const right = side.actions.find(item => item.ref === 'b');
assert.ok(left && right);
assert.ok(Math.abs(right.start - left.start) < 1e-6, 'with');

const after = resolvePlay([
  player({
    id: 'blue:8',
    actions: [act({ kind: 'run', to: { x: 7, y: 0 }, ref: 'a', id: 'a' })]
  }),
  player({
    id: 'blue:9',
    actions: [act({ kind: 'run', to: { x: 0, y: 7 }, ref: 'b', after: 'a' })]
  })
], []);
const head = after.actions.find(item => item.ref === 'a');
const tail = after.actions.find(item => item.ref === 'b');
assert.ok(head && tail);
assert.ok(Math.abs(tail.start - head.end) < 1e-6, 'after');

const paced = resolvePlay([
  player({
    id: 'blue:9',
    ball: true,
    actions: [act({ kind: 'dribble', to: { x: 10, y: 0 }, ref: 'd' })]
  })
], [], { ...ACTION_SPEED, dribble: 2 });
assert.ok(Math.abs(paced.actions[0].end - 5) < 1e-6, `conduite à 2 m/s ${paced.actions[0].end}`);

const ownPace = resolvePlay([
  player({
    id: 'blue:9',
    ball: true,
    actions: [act({ kind: 'dribble', to: { x: 10, y: 0 }, speed: 4, ref: 'd' })]
  })
], [], { ...ACTION_SPEED, dribble: 2 });
assert.ok(Math.abs(ownPace.actions[0].end - 2.5) < 1e-6, `vitesse de l'action ${ownPace.actions[0].end}`);

const held = resolvePlay([
  player({
    id: 'blue:9',
    ball: true,
    actions: [act({ kind: 'shoot', to: { x: 20, y: 0 }, duration: 1, speed: 100, ref: 's' })]
  })
], [], { ...ACTION_SPEED, shoot: 1 });
assert.ok(Math.abs(held.actions[0].end - 1) < 1e-6, `la durée l'emporte ${held.actions[0].end}`);

const receiver = player({
  id: 'blue:11',
  x: 10,
  y: 0,
  actions: [
    act({ kind: 'run', to: { x: 10, y: 14 }, ref: 'r', id: 'course' }),
    act({ kind: 'dribble', to: { x: 20, y: 14 }, ref: 'd' })
  ]
});
const passer = player({ id: 'blue:6', ball: true, x: 0, y: 0, actions: [] });
const atStart = resolvePlay([
  { ...passer, actions: [act({ kind: 'pass', to: { team: 'blue', name: '11', at: 'start' }, ref: 'p' })] },
  receiver
], []);
const early = atStart.actions.find(item => item.ref === 'p');
const opening = atStart.actions.find(item => item.ref === 'r');
assert.ok(early && opening);
assert.ok(Math.abs(early.to.x - 10) < 1e-6 && Math.abs(early.to.y - 0) < 1e-6, 'réception au placement');
assert.ok(early.start < 1e-6, 'il est déjà là');
assert.ok(early.end < opening.end, 'la passe ne suit pas la course');
const atRun = resolvePlay([
  { ...passer, actions: [act({ kind: 'pass', to: { team: 'blue', name: '11', at: 'course' }, ref: 'p' })] },
  receiver
], []);
const lateMeet = atRun.actions.find(item => item.ref === 'p');
const meetRun = atRun.actions.find(item => item.ref === 'r');
assert.ok(lateMeet && meetRun);
assert.ok(Math.abs(lateMeet.to.x - 10) < 1e-6 && Math.abs(lateMeet.to.y - 14) < 1e-6, 'réception en fin de course');
assert.ok(Math.abs(lateMeet.end - meetRun.end) < 1e-6, `arrivée calée ${lateMeet.end}`);
const heldRunPlay = resolvePlay([
  player({
    id: 'blue:6',
    ball: true,
    x: 0,
    y: 0,
    actions: [
      act({ kind: 'dribble', to: { x: 0, y: 20 }, ref: 'd' }),
      act({ kind: 'pass', to: { team: 'blue', name: '3', at: 'course' }, ref: 'p' })
    ]
  }),
  player({
    id: 'blue:3',
    x: 10,
    y: 0,
    actions: [act({ kind: 'run', to: { x: 10, y: 4 }, id: 'course', meet: 'hold', ref: 'r' })]
  })
], []);
const heldCourse = heldRunPlay.actions.find(item => item.ref === 'r');
const heldBall = heldRunPlay.actions.find(item => item.ref === 'p');
const heldLead = heldRunPlay.actions.find(item => item.ref === 'd');
assert.ok(heldCourse && heldBall && heldLead);
assert.ok(Math.abs(heldBall.start - heldLead.end) < 1e-6, `la passe n'attend pas la course ${heldBall.start}`);
assert.ok(Math.abs(heldCourse.end - heldBall.end) < 1e-6, `la course arrive avec le ballon ${heldCourse.end}`);
assert.ok(heldCourse.start > 0.2, 'la course part plus tard');
assert.ok(Math.abs((heldCourse.end - heldCourse.start) - 4 / ACTION_SPEED.run) < 1e-6, 'sa vitesse ne change pas');
const oneTwo = resolvePlay([
  player({
    id: 'blue:1',
    x: 0,
    y: 0,
    ball: true,
    actions: [act({ kind: 'pass', to: { team: 'blue', name: '2', at: 'start' }, ref: 'go' })]
  }),
  player({
    id: 'blue:2',
    x: 10,
    y: 0,
    actions: [
      act({ kind: 'dribble', to: { x: 10, y: 8 }, ref: 'carry' }),
      act({ kind: 'pass', to: { team: 'blue', name: '1', at: 'start' }, ref: 'back' })
    ]
  })
], []);
const go = oneTwo.actions.find(item => item.ref === 'go');
const carry = oneTwo.actions.find(item => item.ref === 'carry');
const back = oneTwo.actions.find(item => item.ref === 'back');
assert.ok(go && carry && back);
assert.equal(go.invalid, undefined);
assert.equal(carry.invalid, undefined);
assert.equal(back.invalid, undefined);
assert.ok(go.start < 1e-6, `la première passe part tout de suite ${go.start}`);
assert.ok(Math.abs(carry.start - go.end) < 1e-6, 'la conduite attend le ballon');
assert.ok(Math.abs(back.start - carry.end) < 1e-6, 'la remise part après la conduite');
assert.ok(Math.abs(back.to.x) < 1e-6 && Math.abs(back.to.y) < 1e-6, 'la remise revient au placement');
assert.equal(oneTwo.sampleAt(back.end).balls[0]?.carrier, 'blue:1');
assert.ok(oneTwo.duration < 8, `le un-deux ne se décale pas ${oneTwo.duration}`);
const missing = resolvePlay([
  { ...passer, actions: [act({ kind: 'pass', to: { team: 'blue', name: '11', at: 'absent' }, ref: 'p' })] },
  receiver
], []);
assert.match(missing.actions.find(item => item.ref === 'p')?.invalid || '', /moment/);

const heldMeet = resolvePlay([
  player({
    id: 'blue:8',
    ball: true,
    x: 0,
    y: 0,
    actions: [act({ kind: 'pass', to: { x: 0, y: 28 }, id: 'n40', ref: 'p' })]
  }),
  player({
    id: 'blue:9',
    x: 0,
    y: 14,
    actions: [act({ kind: 'run', to: { x: 0, y: 28 }, link: 'n40', wait: 0.5, ref: 'r' })]
  })
], []);
const heldPass = heldMeet.actions.find(item => item.ref === 'p');
const heldRun = heldMeet.actions.find(item => item.ref === 'r');
assert.ok(heldPass && heldRun);
assert.ok(Math.abs(heldPass.end - heldRun.end) < 1e-6, `hold ${heldPass.end} vs ${heldRun.end}`);
assert.ok(Math.abs((heldPass.end - heldPass.start) - 28 / ACTION_SPEED.pass) < 1e-6, 'la vitesse de la passe ne change pas');
assert.ok(heldPass.start > 0.2, 'le passeur garde le ballon');

const floated = resolvePlay([
  player({
    id: 'blue:8',
    ball: true,
    x: 0,
    y: 0,
    actions: [act({ kind: 'pass', to: { x: 0, y: 28 }, id: 'n40', meet: 'float', ref: 'p' })]
  }),
  player({
    id: 'blue:9',
    x: 0,
    y: 14,
    actions: [act({ kind: 'run', to: { x: 0, y: 28 }, link: 'n40', wait: 0.5, ref: 'r' })]
  })
], []);
const floatPass = floated.actions.find(item => item.ref === 'p');
const floatRun = floated.actions.find(item => item.ref === 'r');
assert.ok(floatPass && floatRun);
assert.ok(floatPass.start < 1e-6, 'le ballon part tout de suite');
assert.ok(Math.abs(floatPass.end - floatRun.end) < 1e-6, `float ${floatPass.end} vs ${floatRun.end}`);
assert.ok(floatPass.end - floatPass.start > 28 / ACTION_SPEED.pass + 0.2, 'le vol dure plus longtemps');

const chase = resolvePlay([
  player({
    id: 'blue:11',
    ball: true,
    x: 0,
    y: 0,
    actions: [act({ kind: 'pass', to: { x: 28, y: 0 }, link: 'n110', wait: 2, ref: 'p' })]
  }),
  player({
    id: 'blue:10',
    x: 20,
    y: 0,
    actions: [act({ kind: 'run', to: { x: 28, y: 0 }, id: 'n110', ref: 'r' })]
  })
], []);
const chasePass = chase.actions.find(item => item.ref === 'p');
const chaseRun = chase.actions.find(item => item.ref === 'r');
assert.ok(chasePass && chaseRun);
assert.ok(Math.abs(chaseRun.end - chasePass.end) < 1e-6, `le coureur arrive avec la passe ${chaseRun.end}`);
assert.ok(chaseRun.start > 0.2, 'il part plus tard');
assert.ok(Math.abs((chaseRun.end - chaseRun.start) - 8 / ACTION_SPEED.run) < 1e-6, 'sa vitesse ne change pas');

const freePass = resolvePlay([
  player({ id: 'blue:8', ball: true, actions: [act({ kind: 'pass', to: { x: 14, y: 0 }, ref: 'p' })] })
], []);
assert.ok(freePass.actions[0].start < 1e-6, 'une passe sans rencontre part tout de suite');

const meet = [
  player({
    id: 'blue:6',
    ball: true,
    actions: [act({ kind: 'pass', to: { team: 'blue', name: '11' }, ref: 'pass' })]
  }),
  player({
    id: 'blue:11',
    actions: [
      act({ kind: 'run', to: { x: 8, y: 0 }, ref: 'run' }),
      act({ kind: 'dribble', to: { x: 12, y: 0 }, ref: 'dribble' })
    ]
  })
];
const hosts = receptionHosts(meet);
assert.deepEqual(hosts, [{ ref: 'run', end: 'end', pass: 'pass' }]);
const played = resolvePlay(meet, []);
assert.equal(played.actions.find(item => item.ref === 'run')?.received, 'end');

console.log('play ok');
