import assert from 'node:assert/strict';
import { readSchema } from './layout';
import { ACTION_SPEED } from './play';
import { buildInspector } from './inspectorBuild';
import { settingsGroups } from './settingsInspector';
import { DEFAULT_PITCH, DEFAULT_PITCHES, DEFAULT_PROPERTIES, DEFAULT_VISIBILITY, formatSettings, readSettings, seenFloor } from './viewStyles';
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
const paint = settingsGroups({
  defaults: [{ element: 'object.ball', key: 'color', names: [], current: '', declared: '#ffffff' }],
  speed: {},
  visibility: {},
  inherited: {
    speed: { ...ACTION_SPEED },
    visibility: DEFAULT_VISIBILITY,
    params: {}
  }
});
assert.equal(paint.params[0]?.fields[0]?.kind, 'color');
assert.equal(paint.params[0]?.fields[0]?.value, '#ffffff');
assert.equal(paint.params[0]?.fields[0]?.label, 'Couleur');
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
  pitch: DEFAULT_PITCH,
  pitches: DEFAULT_PITCHES,
  speed: { ...ACTION_SPEED },
  visibility: DEFAULT_VISIBILITY,
  properties: DEFAULT_PROPERTIES,
  shortcuts: [],
  logo: '',
  columns: 3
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
const params = page.tabs.find(tab => tab.label === 'Paramètres');
assert.deepEqual(params?.groups.map(group => group.id), ['actions', 'numbers', 'engine-view']);
assert.equal(params?.groups[0]?.fields[0]?.id, 'engine:action.past');
assert.equal(params?.groups[0]?.fields[0]?.value, 'false');
assert.equal(params?.groups[1]?.fields[0]?.id, 'engine:display.numbers');
assert.equal(params?.groups[1]?.fields[0]?.value, 'true');
assert.equal(params?.groups[1]?.title, 'Joueurs');
assert.equal(params?.groups[2]?.title, 'Vue');
assert.equal(page.tabs.some(tab => tab.label === 'Défauts'), false);
assert.ok(page.tabs.some(tab => tab.label === 'Vitesses'));
assert.ok(page.tabs.some(tab => tab.label === 'Lisibilité'));
const engine = page.tabs.find(tab => tab.label === 'Moteur');
assert.equal(engine?.groups.some(group => group.id === 'engine-view' || group.id === 'engine-visibility' || group.fields.some(field => field.id === 'engine:action.speed' || field.id === 'engine:action.past')), false);

const named = buildInspector({
  ...blank,
  defaults: [
    { element: 'player', key: 'shape', names: ['token'], current: '', declared: 'token' },
    { element: 'object.ball', key: 'shape', names: ['panels'], current: '', declared: 'panels' }
  ],
  pitch: {
    styles: DEFAULT_PITCHES,
    current: '',
    edit: false,
    fallback: DEFAULT_PITCH,
    options: []
  }
});
const defaults = named.tabs.find(tab => tab.label === 'Défauts');
assert.deepEqual(defaults?.groups.map(group => group.title), ['Terrains', 'Joueur', 'Ballon']);
assert.deepEqual(defaults?.groups.map(group => group.id), ['pitches', 'defaults-player', 'defaults-object.ball']);

const drawn = buildInspector({
  ...blank,
  page: false,
  label: 'Rectangle',
  style: { fill: '#ffffff', fillOpacity: 1, stroke: '#111827', strokeWidth: 0.2, dash: 'plein' }
});
assert.equal(drawn.tabs[0]?.id, 'style');
assert.equal(drawn.tabs.some(tab => tab.id === 'params'), false);

console.log('settings inspector ok');
