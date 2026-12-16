import assert from 'node:assert/strict';
import path from 'node:path';
import { loadLibrary } from './library';
import { expandRecord, readSchema } from './layout';
import { paramValues, resolveParams } from './parameters';
import { applyStyle, partValues } from './partStyle';
import type { LibraryEntry } from './types';

const declared = new Set(['color', 'ink']);
const painted = partValues(
  { body: { fill: 'color', stroke: '#111827' }, label: { fill: 'none' } },
  { color: '#2563eb' },
  declared
);
assert.equal(painted['body.fill'], '#2563eb');
assert.equal(painted['body.stroke'], '#111827');
assert.equal(painted['label.fill'], 'none');
const band = partValues(
  { band: { fill: 'band', display: 'captain' } },
  { band: '#facc15', captain: 'false' },
  new Set(['band', 'captain'])
);
assert.equal(band['band.fill'], '#facc15');
assert.equal(band['band.display'], 'none');
assert.equal(partValues({ band: { display: 'captain' } }, { captain: 'true' }, new Set(['captain']))['band.display'], 'inline');

const kept = applyStyle('<circle r="1" fill="#111827"/>', { 'body.fill': '#ffffff' });
assert.equal(kept, '<circle r="1" fill="#111827"/>');
const body = applyStyle('<circle id="body" r="1" fill="#111827" stroke="#ffffff"/>', { 'body.fill': '#2563eb', 'body.stroke': '#111827' });
assert.match(body, /fill="#2563eb"/);
assert.match(body, /stroke="#111827"/);
assert.equal(body.endsWith('/>'), true);
assert.equal(body.includes('//>'), false);

const arrow: LibraryEntry = {
  id: 'arrow.line',
  name: 'line',
  type: 'arrow',
  dir: '',
  file: '',
  doc: readSchema(`version: fccn-schema:1
params:
  - ink: "#111827"
  - team=blue: { ink: red }
  - $render.theme=light: { ink: "#ffffff" }
  - team=white:
      ink: "#111827"
      $render.theme=light: { line: "#374151" }
`),
  svgs: [{ when: {}, markup: '<path id="track"/>', viewBox: '0 0 1 1', parts: { track: { stroke: 'ink' } } }]
};
assert.equal(paramValues(arrow, {}, [arrow]).ink, undefined);
assert.equal(resolveParams({ entry: arrow, library: [arrow], callType: 'arrow.line', args: {} }).ink, '#111827');
assert.equal(paramValues(arrow, { team: 'blue' }, [arrow]).ink, 'red');
assert.equal(resolveParams({ entry: arrow, library: [arrow], callType: 'arrow.line', args: { ink: 'blue' } }).ink, 'blue');
assert.equal(paramValues(arrow, { '$render.theme': 'light' }, [arrow]).ink, '#ffffff');
assert.equal(paramValues(arrow, { team: 'white', '$render.theme': 'light' }, [arrow]).line, '#374151');
assert.equal(paramValues(arrow, { team: 'white', '$render.theme': 'dark' }, [arrow]).line, undefined);

const library = await loadLibrary(path.resolve('data'));
const goal = library.find(entry => entry.id === 'goal');
const mini = library.find(entry => entry.id === 'mini-goal-2');
assert.equal(goal?.svgs[0]?.parts?.frame.fill, 'post');
assert.equal(mini?.svgs[0]?.parts?.frame.fill, 'post');
assert.equal(mini?.svgs[0]?.parts?.net.stroke, 'net');
assert.deepEqual(
  expandRecord({ path: 'goal.svg', 'frame.fill': 'post', 'net.stroke': 'net' }),
  expandRecord({ path: 'goal.svg', frame: { fill: 'post' }, net: { stroke: 'net' } })
);

console.log('partStyle ok');
