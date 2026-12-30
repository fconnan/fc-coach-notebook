import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadLibrary } from './library';
import { liveElementPreview } from './preview';
import { callPreview, elementScene, libraryFor, previewDraw, previewTheme } from './scene';
import { DEFAULT_PITCHES, readSettings, styledSession } from './viewStyles';
import type { SchemaDoc } from './types';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const entries = await loadLibrary(path.join(root, 'data'));
const library = libraryFor('', entries);
const settings = readSettings({ pitch: 'tactical-board', pitches: DEFAULT_PITCHES });
assert.ok(settings);
const session = styledSession(settings);
const fill = session.pitch?.stripe || '#72a653';

const ladder = [...library.values()].find(entry => entry.file.endsWith('/equipment/ladder.yaml') || entry.file.endsWith('equipment/ladder.yaml'));
assert.ok(ladder);
const zone = [...library.values()].find(entry => entry.file.endsWith('/zones/rect.yaml') || entry.file.endsWith('zones/rect.yaml'));
assert.ok(zone);

assert.equal(previewTheme(undefined, library), 'dark');
assert.equal(previewTheme(ladder.doc, library), 'dark');
assert.deepEqual(previewDraw(session, 'dark'), { fill, ink: session.pitch?.ink || '#ffffff' });
assert.deepEqual(previewDraw(session, 'light'), { fill, ink: '#111827' });

const ladderLightUi = callPreview(ladder.id, { x: 0, y: 0 }, library, 'light', undefined, true, session);
const ladderDarkUi = callPreview(ladder.id, { x: 0, y: 0 }, library, 'dark', undefined, true, session);
assert.equal(ladderLightUi, ladderDarkUi);
assert.match(ladderLightUi, /#ffffff/i);
assert.doesNotMatch(ladderLightUi, /#111827/i);
assert.match(ladderLightUi, new RegExp(`fill="${fill}"`));

const zoneLightUi = callPreview(zone.id, { x: 0, y: 0 }, library, 'light', undefined, true, session);
const zoneDarkUi = callPreview(zone.id, { x: 0, y: 0 }, library, 'dark', undefined, true, session);
assert.equal(zoneLightUi, zoneDarkUi);
assert.match(zoneLightUi, /#ffffff/i);
assert.doesNotMatch(zoneLightUi, /#374151/i);

const hostLight: SchemaDoc = { mode: 'light', items: [] };
assert.equal(previewTheme(ladder.doc, library, hostLight), 'light');
const ladderHostLight = callPreview(ladder.id, { x: 0, y: 0 }, library, 'dark', undefined, true, session, hostLight);
assert.match(ladderHostLight, /#111827/i);

const docLight: SchemaDoc = { ...ladder.doc, mode: 'light' };
assert.equal(previewTheme(docLight, library), 'light');
const ladderDocLight = elementScene(docLight, library, 0, 0, false, session, undefined, 'dark', true);
assert.match(ladderDocLight, /#111827/i);

const source = readFileSync(path.join(root, 'data/components/equipment/ladder.yaml'), 'utf8');
const liveLight = await liveElementPreview(source, ladder.id, 'light', true, entries);
const liveDark = await liveElementPreview(source, ladder.id, 'dark', true, entries);
const liveLightSvg = liveLight.render(0, false, undefined, session);
const liveDarkSvg = liveDark.render(0, false, undefined, session);
assert.equal(liveLightSvg, liveDarkSvg);
assert.match(liveLightSvg, /#ffffff/i);
assert.doesNotMatch(liveLightSvg, /#111827/i);

const liveHost = await liveElementPreview(source, ladder.id, 'dark', true, entries, hostLight);
assert.match(liveHost.render(0, false, undefined, session), /#111827/i);

const liveDoc = await liveElementPreview(source.replace('params:\n', 'params:\n  - $render.theme: light\n'), ladder.id, 'dark', true, entries);
assert.match(liveDoc.render(0, false, undefined, session), /#111827/i);

console.log('scene thumb theme ok');
