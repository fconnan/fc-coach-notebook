import assert from 'node:assert/strict';
import { cascadeFrame, clampFrame, dialogKey } from './dialogFrame.ts';

assert.equal(dialogKey('Modifier · zone.columns-3'), 'Modifier');
assert.equal(dialogKey('  Réglages  '), 'Réglages');
assert.equal(dialogKey(''), '');

const wide = clampFrame({ x: -40, y: 20, w: 5000, h: 100, max: false }, 800, 600);
assert.equal(wide.x, 8);
assert.equal(wide.y, 20);
assert.equal(wide.w, 784);
assert.equal(wide.h, 160);
assert.equal(wide.max, false);

const corner = clampFrame({ x: 700, y: 500, w: 400, h: 300, max: false }, 800, 600);
assert.equal(corner.w, 400);
assert.equal(corner.h, 300);
assert.equal(corner.x, 392);
assert.equal(corner.y, 292);

const piled = cascadeFrame({ x: 40, y: 40, w: 640, h: 480, max: false }, 2);
assert.equal(piled.x, 120);
assert.equal(piled.y, 120);
assert.equal(piled.w, 560);
assert.equal(piled.h, 400);
assert.equal(cascadeFrame({ x: 40, y: 80, w: 100, h: 100, max: false }, 0).y, 80);
assert.equal(cascadeFrame({ x: 10, y: 10, w: 20, h: 20, max: true }, 3).x, 10);

const maxed = clampFrame({ x: 12, y: 18, w: 640, h: 480, max: true }, 800, 600);
assert.equal(maxed.max, true);
assert.equal(maxed.w, 640);
assert.equal(maxed.h, 480);

console.log('ok');
