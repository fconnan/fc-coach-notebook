import assert from 'node:assert/strict';
import path from 'node:path';
import { namedEntry } from './family';
import { loadLibrary } from './library';
import { elementScene } from './scene';
import type { SchemaDoc } from './types';

const library = await loadLibrary(path.resolve('data'));
const map = new Map(library.map(entry => [entry.id, entry]));

function draw(doc: SchemaDoc, mode: 'dark' | 'light' = 'dark'): string {
  return elementScene({ version: 'fccn-schema:1', ...doc }, map, 0, 0, false, {}, undefined, mode);
}

const darkGoal = draw({ items: [{ 'object.goal': { x: 1, y: 1 } }] }, 'dark');
const lightGoal = draw({ items: [{ 'object.goal': { x: 1, y: 1 } }] }, 'light');
assert.match(darkGoal, /data-part="frame"[^>]*fill="#ffffff"/);
assert.match(lightGoal, /data-part="frame"[^>]*fill="#111827"/);
assert.equal(darkGoal.includes('//>'), false);

const onPitch = draw({ items: ['pitch.penalty', { 'object.goal': { x: 10, y: 10 } }] }, 'light');
assert.match(onPitch, /data-stripes="1"/);
assert.match(onPitch, /data-part="frame"[^>]*fill="#ffffff"/);

const schemaLight = draw({ mode: 'light', items: [{ 'object.goal': { x: 1, y: 1 } }] }, 'dark');
assert.match(schemaLight, /data-part="frame"[^>]*fill="#111827"/);

const penalty = namedEntry(map, 'pitch.penalty');
assert.ok(penalty);
assert.match(elementScene(penalty.doc, map), /data-stripes="1"/);

const whiteDark = draw({ items: [{ player: { team: 'white', name: 1, x: 0, y: 0 } }] }, 'dark');
const whiteLight = draw({ items: [{ player: { team: 'white', name: 1, x: 0, y: 0 } }] }, 'light');
assert.match(whiteDark, /data-part="body"[^>]*stroke="#ffffff"/);
assert.match(whiteLight, /data-part="body"[^>]*stroke="#111827"/);

console.log('scene style ok');
