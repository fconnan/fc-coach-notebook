import assert from 'node:assert/strict';
import { renderSvg } from '$lib/schema/scene';
import type { Scene } from '$lib/schema/types';
import { figureTitlePoint, readFigureBox } from './schemaFigure';

const scene: Scene = {
  width: 70, length: 40, margin: 1, duration: 0,
  drawing: '<svg viewBox="0 0 1 1" data-ppm="1"></svg>',
  ink: '',
  inkBounds: [{ minX: -1, minY: -4, maxX: 76, maxY: 42 }],
  zones: [], players: [], marks: [], arrows: [], balls: [],
  display: { width: 790, height: 480, ppm: 10 }
};
const plain = readFigureBox(renderSvg(scene));
const turned = readFigureBox(renderSvg({ ...scene, turn: 90 }));
const anchor = { x: 14, y: 31, dx: 2, dy: 3 };
assert.deepEqual(figureTitlePoint({ ...anchor, dx: 0, dy: 0 }, plain), { x: 16, y: 12 });
assert.deepEqual(figureTitlePoint({ ...anchor, dx: 0, dy: 0 }, turned), { x: 48 - 12, y: 16 });
assert.deepEqual(figureTitlePoint(anchor, plain), { x: 18, y: 9 });
assert.deepEqual(figureTitlePoint(anchor, turned), { x: 38, y: 13 });
assert.ok(plain.w > plain.h);
assert.ok(turned.h > turned.w);
assert.equal(turned.ppm, 10);

console.log('schemaFigure ok');
