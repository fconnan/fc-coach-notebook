import assert from 'node:assert/strict';
import { displayScale, parseShare, realExtent, resolveDisplay } from './size';

assert.equal(parseShare('3.5%'), 0.035);
assert.equal(parseShare(0), 0);
assert.equal(parseShare('0'), 0);
assert.equal(parseShare(4), 0.04);

const player = realExtent({ realW: 0.8 }, { w: 2.8, h: 2.8 });
assert.ok(Math.abs(player.w - 0.8) < 1e-9);
assert.ok(Math.abs(player.ux - 0.8 / 2.8) < 1e-9);
const meters = realExtent(undefined, { w: 4.3, h: 0.64 });
assert.equal(meters.ux, 1);
assert.equal(meters.w, 4.3);

const pixels = realExtent({ realW: 2, displayW: 18 }, { w: 2.8, h: 2.8 }, 10);
assert.ok(Math.abs(pixels.w - 1.8) < 1e-9);
assert.ok(Math.abs(pixels.h - 1.8) < 1e-9);
const tall = realExtent({ displayH: 20 }, { w: 4, h: 2 }, 10);
assert.ok(Math.abs(tall.h - 2) < 1e-9);
assert.ok(Math.abs(tall.w - 4) < 1e-9);
const realOnly = realExtent({ realW: 0.8 }, { w: 2.8, h: 2.8 }, 10);
assert.ok(Math.abs(realOnly.w - 0.8) < 1e-9);
const thumbPreview = realExtent({ realW: 0.8, displayW: 32, previewW: 0.42 }, { w: 2.8, h: 2.8 }, 10, true);
assert.ok(Math.abs(thumbPreview.w - 0.42) < 1e-9);
const thumbReal = realExtent({ realW: 0.8, displayW: 32 }, { w: 2.8, h: 2.8 }, 10, true);
assert.ok(Math.abs(thumbReal.w - 0.8) < 1e-9);

const page = resolveDisplay({ width: 1000, height: 700 }, { width: 800 }, { height: 500 });
assert.deepEqual(page, { width: 800, height: 500 });
const fit = displayScale(page, 40, 20);
assert.equal(fit.ppm, 20);

console.log('size ok');
