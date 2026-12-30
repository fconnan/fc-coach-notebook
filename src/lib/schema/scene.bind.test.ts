import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadLibrary } from './library';
import { readSchema } from './layout';
import { buildScene, callPreview, libraryFor, renderSvg } from './scene';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const library = libraryFor('', await loadLibrary(path.join(root, 'data')));

const gateThumb = callPreview('setup.gate', { x: 0, y: 0 }, library);
assert.equal(gateThumb.includes('viewBox="0 0 1 1"'), false);
assert.match(gateThumb, /<svg/);

const jalonThumb = callPreview('setup.gate-jalon', {}, library);
assert.equal(jalonThumb.includes('viewBox="0 0 1 1"'), false);

const plotThumb = callPreview('equipement.plot', { x: 0, y: 0 }, library);
assert.match(plotThumb, /<svg/);

const source = `version: fccn-schema:1
items:
  - pitch:
      - half-attack
  - setup:
      - gate: { p: { x: 34, y: 27.32 }, to: { x: 37, y: 27.32 } }
      - channels-2: { x: 23.7, y: 26.2, w: 6.3, h: 4.4, unit: meters }
`;
const scene = buildScene(readSchema(source), library, 0, {}, undefined, 'dark', false, undefined, false, true);
assert.equal(scene.marks.filter(mark => mark.element === 'equipement.plot').length, 5);
assert.equal(scene.marks.filter(mark => mark.fixed).length >= 5, true);
assert.equal(scene.arrows.some(arrow => arrow.ref?.includes('gate')), true);
const svg = renderSvg(scene, true);
assert.match(svg, /data-kind="arrow"/);
assert.match(svg, /data-fixed="1"/);

const moved = buildScene(readSchema(source.replace('x: 37', 'x: 40')), library);
const ends = moved.marks.filter(mark => mark.element === 'equipement.plot').map(mark => mark.x).sort((a, b) => a - b);
assert.equal(ends.includes(34), true);
assert.equal(ends.includes(40), true);

const { styledSession, readSettings, DEFAULT_PITCHES } = await import('./viewStyles');
const settings = readSettings({ pitch: 'chatgpt', pitches: DEFAULT_PITCHES });
assert.ok(settings);
const painted = renderSvg(buildScene(readSchema(`version: fccn-schema:1
items:
  - pitch:
      - half-attack: { goal: "#ff0000" }
`), library, 0, styledSession(settings), undefined, 'light', false, settings.display, false, true), true);
assert.equal((painted.match(/#ff0000/gi) || []).length > 0, true);
const hidden = renderSvg(buildScene(readSchema(`version: fccn-schema:1
items:
  - pitch:
      - half-attack: { buts: false, goal: "#ff0000" }
`), library, 0, styledSession(settings), undefined, 'light', false, settings.display, false, true), true);
assert.equal((hidden.match(/#ff0000/gi) || []).length, 0);
const around = renderSvg(buildScene(readSchema(`version: fccn-schema:1
params:
  - $field.around: "#112233"
items:
  - pitch:
      - half-attack
`), library, 0, styledSession(settings), undefined, 'light', false, settings.display, false, true), true);
assert.equal(around.includes('#112233'), true);

console.log('scene bind ok');
