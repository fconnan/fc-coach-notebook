import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadLibrary } from './library';
import { callPreview, elementScene, libraryFor, thumbSvg } from './scene';
import { DEFAULT_PITCHES, readSettings, styledSession } from './viewStyles';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const library = libraryFor('', await loadLibrary(path.join(root, 'data')));
const gate = library.get('setup.gate');
assert.ok(gate);
assert.equal(gate.doc['preview-scale'], 2.5);

const settings = readSettings({ pitch: 'tactical-board', pitches: DEFAULT_PITCHES });
assert.ok(settings);
const session = styledSession(settings);
const fill = session.pitch?.stripe || '#72a653';
const around = session.pitch?.around || '#6d7e50';

const thumb = thumbSvg(elementScene(gate.doc, library, 0, 0, false, session, undefined, 'light', true));
assert.match(thumb, /data-preview="1"/);
assert.match(thumb, /class="fc-preview"/);
assert.match(thumb, new RegExp(`fill="${fill}"`));
assert.doesNotMatch(thumb, /fc-preview-edge/);
assert.doesNotMatch(thumb, /fc-stripe/);
assert.equal(thumb.includes(`data-ground="${around}"`), false);
assert.match(thumb, /x1="1"/);
assert.match(thumb, /x2="4"/);
assert.equal((thumb.match(/data-ux=/g) || []).length, 2);
const thumbBox = thumb.match(/viewBox="0 0 ([^ ]+) ([^"]+)"/);
assert.ok(thumbBox);
assert.ok(Number(thumbBox[1]) > 3 && Number(thumbBox[1]) < 5);
assert.ok(Number(thumbBox[2]) > 0.3 && Number(thumbBox[2]) < 2);

const edit = elementScene(gate.doc, library, 0, 0, false, session, undefined, 'light', false);
assert.match(edit, /data-preview="1"/);
assert.match(edit, /class="fc-preview"/);
assert.match(edit, new RegExp(`fill="${fill}"`));
assert.equal(edit.includes(`data-ground="${around}"`), false);
assert.doesNotMatch(edit, /fc-preview-edge/);
assert.doesNotMatch(edit, /fc-stripe/);
const editBox = edit.match(/viewBox="0 0 ([^ ]+) ([^"]+)"/);
assert.ok(editBox);
assert.ok(Number(editBox[1]) > 3 && Number(editBox[1]) < 4.5);

const placed = callPreview('setup.gate', { x: 0, y: 0 }, library, 'light', undefined, true, session);
assert.match(placed, /data-preview="1"/);
assert.doesNotMatch(placed, /viewBox="0 0 1 1"/);
assert.equal((placed.match(/data-ux=/g) || []).length, 2);

const formation = library.get('formation.4-4-2');
assert.ok(formation);
assert.equal(formation.doc.guide, 'pitch.half-defense');
const formationEdit = elementScene(formation.doc, library, 0, 0, false, session, undefined, 'light', false);
const formationThumb = thumbSvg(elementScene(formation.doc, library, 0, 0, false, session, undefined, 'light', true));
assert.match(formationEdit, /id="lines"/);
assert.match(formationEdit, /data-element="pitch.half-defense"/);
assert.match(formationThumb, /id="lines"/);
assert.match(formationThumb, /data-element="pitch.half-defense"/);
assert.match(formationThumb, />1</);

console.log('scene preview ok');
