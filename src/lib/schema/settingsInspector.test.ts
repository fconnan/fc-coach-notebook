import assert from 'node:assert/strict';
import { readSchema } from './layout';
import { ACTION_SPEED } from './play';
import { buildInspector } from './inspectorBuild';
import { settingsGroups } from './settingsInspector';
import { DEFAULT_VISIBILITY, formatSettings, readSettings, seenFloor } from './viewStyles';
import { parse } from 'yaml';

const app = settingsGroups({
  defaults: [{ element: 'player', key: 'team', names: ['blue', 'red'], current: '', declared: 'blue', options: [
    { value: 'blue', label: 'blue' },
    { value: 'red', label: 'red' }
  ] }],
  speed: { ...ACTION_SPEED },
  visibility: DEFAULT_VISIBILITY,
  inherited: null
});
const team = app.params[0]?.fields[0];
assert.ok(team);
assert.equal(team.options?.some(item => item.value === ''), false);
assert.equal(team.value, 'blue');

const schema = settingsGroups({
  defaults: [{ element: 'player', key: 'team', names: ['blue', 'red'], current: '', declared: 'blue' }],
  speed: {},
  visibility: {},
  inherited: {
    speed: { ...ACTION_SPEED },
    visibility: DEFAULT_VISIBILITY,
    params: { player: { team: 'red' } }
  }
});
const inherited = schema.params[0]?.fields[0];
assert.equal(inherited?.options?.[0]?.value, '');
assert.equal(inherited?.options?.[0]?.label, 'Défaut (red)');
assert.equal(inherited?.inherited, true);
assert.equal(schema.speed[0]?.fields[0]?.placeholder, '7');
assert.equal(schema.speed[0]?.fields[0]?.value, '');
assert.equal(seenFloor({ line: 1, token: 4 }, { line: 2 }).line, 2);
assert.equal(seenFloor({ line: 1, token: 4 }, { line: 2 }).token, 4);

const doc = readSchema('version: fccn-schema:1\nparams:\n  - $visibility.thumb.line: 2\n  - $visibility.print.text: 12\n');
assert.equal(doc.visibility?.thumb?.line, 2);
assert.equal(doc.visibility?.print?.text, 12);
assert.equal(seenFloor(DEFAULT_VISIBILITY.thumb, doc.visibility?.thumb).line, 2);
assert.equal(seenFloor(DEFAULT_VISIBILITY.thumb, doc.visibility?.thumb).token, 4);

const stored = readSettings(parse(formatSettings({
  params: {},
  toolbar: [],
  styles: [],
  speed: { ...ACTION_SPEED },
  visibility: DEFAULT_VISIBILITY
})));
assert.equal(stored?.visibility.thumb.line, 1);

const blank = {
  page: true,
  knot: false,
  label: 'Fond',
  editable: false,
  locked: false,
  canGroup: false,
  canUngroup: false,
  ungroupTitle: '',
  title: '',
  dx: 0,
  dy: 0,
  placeHint: '',
  doc: null,
  author: [],
  defaults: [],
  appSpeed: { ...ACTION_SPEED },
  appVisibility: DEFAULT_VISIBILITY,
  appParams: {},
  params: [],
  name: '',
  args: null,
  style: null,
  styles: [],
  arrow: null,
  actionKind: '' as const,
  aimsPlayer: false,
  meet: null,
  canAdd: false,
  canRemove: false,
  canDelete: false
};
const page = buildInspector(blank);
assert.equal(page.tabs.some(tab => tab.id === 'params'), false);
assert.ok(page.tabs.some(tab => tab.id === 'speed'));
assert.ok(page.tabs.some(tab => tab.id === 'visibility'));
const engine = page.tabs.find(tab => tab.id === 'engine');
assert.equal(engine?.groups.some(group => group.id === 'engine-visibility' || group.fields.some(field => field.id === 'engine:action.speed')), false);

const drawn = buildInspector({
  ...blank,
  page: false,
  label: 'Rectangle',
  style: { fill: '#ffffff', fillOpacity: 1, stroke: '#111827', strokeWidth: 0.2, dash: 'plein' }
});
assert.equal(drawn.tabs[0]?.id, 'style');
assert.equal(drawn.tabs.some(tab => tab.id === 'params'), false);

console.log('settings inspector ok');
