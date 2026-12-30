import assert from 'node:assert/strict';
import { boxPoints, snapOctant, snapShift } from './snap';

const box = boxPoints(0, 0, 10, 4);
assert.equal(box.length, 9);
assert.deepEqual(box[0], { x: 0, y: 0 });
assert.deepEqual(box[1], { x: 5, y: 0 });
assert.deepEqual(box[4], { x: 5, y: 2 });
assert.deepEqual(box[5], { x: 10, y: 2 });
assert.deepEqual(box[8], { x: 10, y: 4 });

const zone = boxPoints(104, 0, 30, 10);
const rect = boxPoints(80, 0, 28, 10);
const beside = snapShift(zone, rect, 8);
assert.equal(beside.dx, 4);
assert.equal(beside.dy, 0);
assert.ok(beside.guides.some(guide => guide.axis === 'x' && guide.at === 108));

const inside = snapShift([{ x: 10, y: 10 }], [{ x: 14, y: 12 }], 8);
assert.equal(inside.dx, 4);
assert.equal(inside.dy, 2);
assert.ok(inside.guides.some(guide => guide.axis === 'x' && guide.at === 14));
assert.ok(inside.guides.some(guide => guide.axis === 'y' && guide.at === 12));

const split = snapShift([{ x: 0, y: 0 }], [{ x: 5, y: 100 }, { x: 100, y: 3 }], 8);
assert.equal(split.dx, 5);
assert.equal(split.dy, 3);
assert.equal(split.guides.length, 2);

const far = snapShift([{ x: 0, y: 0 }], [{ x: 9, y: 9 }], 8);
assert.equal(far.dx, 0);
assert.equal(far.dy, 0);
assert.equal(far.guides.length, 0);

const nearest = snapShift([{ x: 0, y: 0 }], [{ x: 6, y: 0 }, { x: 3, y: 0 }], 8);
assert.equal(nearest.dx, 3);
assert.equal(nearest.dy, 0);

const across = snapShift([{ x: 0, y: 0 }], [{ x: 4, y: 4 }], 8, { x: true, y: false });
assert.equal(across.dx, 4);
assert.equal(across.dy, 0);
assert.equal(across.guides.length, 1);
assert.equal(across.guides[0].axis, 'x');

const flat = snapOctant({ x: 0, y: 0 }, { x: 10, y: 1 });
assert.ok(Math.abs(flat.y) < 1e-9);
assert.ok(Math.abs(Math.hypot(flat.x, flat.y) - Math.hypot(10, 1)) < 1e-9);

const diagonal = snapOctant({ x: 2, y: 3 }, { x: 12, y: 12 });
assert.ok(Math.abs((diagonal.x - 2) - (diagonal.y - 3)) < 1e-9);
assert.ok(Math.abs(Math.hypot(diagonal.x - 2, diagonal.y - 3) - Math.hypot(10, 9)) < 1e-9);

const upright = snapOctant({ x: 4, y: 4 }, { x: 4.4, y: 14 });
assert.ok(Math.abs(upright.x - 4) < 1e-9);
assert.ok(upright.y > 4);

console.log('snap ok');
