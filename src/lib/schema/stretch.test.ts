import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readSchema } from './layout';
import { layoutAxis, parseStretch, stretchSvg } from './stretch';
import { readSvg } from './svg';

const ladder = readSvg(readFileSync(new URL('../../../data/components/equipment/ladder.svg', import.meta.url), 'utf8'));
const doc = readSchema(readFileSync(new URL('../../../data/components/equipment/object.ladder.yaml', import.meta.url), 'utf8'));
const asset = { markup: ladder.markup, viewBox: ladder.viewBox, stretch: { x: doc['stretch-x'], y: doc['stretch-y'] } };

function lines(markup: string): number[] {
  return [...markup.matchAll(/<line\b[^>]*\bx1="([^"]+)"/g)].map(match => Number(match[1]));
}

const bands = parseStretch('fixed -1.75 repeat(0.5) 1.75 fixed', -2.15, 2.15);
assert.equal(bands?.length, 3);
assert.equal(bands?.[1].mode, 'repeat');
assert.equal(bands?.[1].step, 0.5);

const native = stretchSvg(asset, 4.3, 0.64);
assert.deepEqual(lines(native.markup), [-1.5, -1, -0.5, 0, 0.5, 1, 1.5]);
assert.match(native.markup, /stroke-width="0.05"/);
assert.match(native.markup, /stroke-width="0.035"/);
assert.doesNotMatch(native.markup, /transform="scale/);

const long = stretchSvg(asset, 8.6, 0.64);
assert.equal(lines(long.markup).length, 16);
assert.match(long.markup, /stroke-width="0.05"/);
const rect = /<rect\b([^>]*?)\/>/.exec(long.markup);
assert.ok(rect);
const x = Number(/x="([^"]+)"/.exec(rect[1])?.[1]);
const width = Number(/width="([^"]+)"/.exec(rect[1])?.[1]);
assert.ok(Math.abs(x - -4.15) < 0.001, `x ${x}`);
assert.ok(Math.abs(width - 8.3) < 0.001, `width ${width}`);

const wide = stretchSvg(asset, 4.3, 1.2);
assert.match(wide.markup, /stroke-width="0.05"/);
assert.match(wide.markup, /y1="-0.4125"/);

const tiny = stretchSvg(asset, 1.2, 0.64);
assert.match(tiny.markup, /transform="scale\(/);
assert.equal(lines(tiny.markup).length, 1);

const plain = stretchSvg({ markup: '<circle r="1"/>', viewBox: '-1 -1 2 2' }, 4, 4);
assert.match(plain.markup, /scale\(2\)/);

const yFixed = layoutAxis('fixed', -0.55, 0.55, 1.1);
assert.equal(yFixed.uniform, false);
assert.ok(Math.abs(yFixed.map(0.36) - 0.36) < 0.001);

const yTall = layoutAxis('fixed', -0.55, 0.55, 2.2);
assert.equal(yTall.uniform, false);
assert.ok(Math.abs(yTall.map(0)) < 0.001);
assert.ok(Math.abs(yTall.map(0.32) - 0.64) < 0.001);
assert.ok(Math.abs(yTall.map(-0.32) + 0.64) < 0.001);

const doubled = stretchSvg({
  markup: '<polygon data-lock="y" points="3,-0.32 4,0 3,0.32"/><g data-repeat="x" data-span="1"><path d="M 0 0 Q 0.25 0.36 0.5 0 T 1 0"/></g>',
  viewBox: '0 -0.55 4 1.1',
  stretch: { x: 'repeat(2) 3 fixed', y: 'fixed' }
}, 4, 1.1);
assert.equal(doubled.markup.match(/<path\b/g)?.length, 2);
assert.match(doubled.markup, /T 3 0/);
assert.match(doubled.markup, /points="3,-0.32 4,0 3,0.32"/);

const wave = stretchSvg({
  markup: '<polygon points="3,-0.32 4,0 3,0.32"/><g data-repeat="x"><path d="M 0 0 Q 0.25 0.36 0.5 0 T 1 0"/></g>',
  viewBox: '0 -0.55 4 1.1',
  stretch: { x: 'repeat(1) 3 fixed', y: 'fixed' }
}, 10, 1.1);
assert.equal(wave.markup.match(/<path\b/g)?.length, 9);
assert.match(wave.markup, /points="9,-0.32 10,0 9,0.32"/);

const goalFile = readSvg(readFileSync(new URL('../../../data/components/equipment/goal.svg', import.meta.url), 'utf8'));
const goalDoc = readSchema(readFileSync(new URL('../../../data/components/equipment/object.goal.yaml', import.meta.url), 'utf8'));
const goal = stretchSvg(
  { markup: goalFile.markup, viewBox: goalFile.viewBox, stretch: { x: goalDoc['stretch-x'], y: goalDoc['stretch-y'] } },
  7.32,
  2
);
const depths = [...goal.markup.matchAll(/<line\b[^>]*\by1="([^"]+)"[^>]*\by2="\1"/g)].map(match => Number(match[1]));
assert.ok(depths.length >= 3, `filets ${depths.join(',')}`);
assert.ok(depths.every(y => y >= 0.12 && y < 1.88), `filets hors du but ${depths.join(',')}`);

console.log('stretch ok');
