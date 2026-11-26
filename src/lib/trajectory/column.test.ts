import assert from 'node:assert/strict';
import { generateTrajectory } from './build';

const line = generateTrajectory({
  start: { x: 0, y: 0 },
  end: { x: 6, y: 0 },
  via: [{ x: 3, y: 2 }],
  curve: 'line'
});
assert.equal(line.line.includes('C'), false);
assert.match(line.line, /L 3 2/);
const mid = line.pointAt(0.5);
assert.ok(Math.abs(mid.x - 3) < 0.05 && Math.abs(mid.y - 2) < 0.05, `sommet ${mid.x} ${mid.y}`);

const smooth = generateTrajectory({
  start: { x: 0, y: 0 },
  end: { x: 6, y: 0 },
  via: [{ x: 3, y: 2 }],
  curve: 'smooth'
});
assert.match(smooth.line, /C /);

const free = generateTrajectory({
  start: { x: 0, y: 0 },
  end: { x: 6, y: 0 },
  via: [{ x: 3, y: 0, in: { x: 2, y: 3 }, out: { x: 4, y: 3 } }],
  curve: 'free'
});
assert.match(free.line, /C /);
const bulge = free.pointAt(0.25);
assert.ok(bulge.y > 0.4, `bézier ${bulge.y}`);

console.log('column ok');
