import assert from 'node:assert/strict';
import { readSchema } from './layout';
import { ACTION_SPEED } from './play';
import { buildInspector } from './inspectorBuild';
import { settingsGroups } from './settingsInspector';
import { DEFAULT_DISPLAY } from './size';
import { DEFAULT_PITCH, DEFAULT_PITCHES, DEFAULT_PROPERTIES, formatSettings, readSettings } from './viewStyles';
import { parse } from 'yaml';

const app = settingsGroups({
  defaults: [{ element: 'player', key: 'team', names: ['blue', 'red'], current: '', declared: 'blue', options: [
    { value: 'blue', label: 'blue' },
    { value: 'red', label: 'red' }
  ] }],
  speed: { ...ACTION_SPEED },
  display: { ...DEFAULT_DISPLAY },
  inherited: null
});
const team = app.params[0]?.fields[0];
assert.ok(team);
assert.equal(team.options?.some(item => item.value === ''), false);
assert.equal(team.value, 'blue');

const schema = settingsGroups({
  defaults: [{ element: 'player', key: 'team', names: ['blue', 'red'], current: '', declared: 'blue' }],
  speed: {},
  display: { width: 800, height: 600 },
  inherited: {
    speed: { ...ACTION_SPEED },
    display: { ...DEFAULT_DISPLAY },
    params: { player: { team: 'red' } }
  }
});
const inherited = schema.params[0]?.fields[0];
assert.equal(inherited?.options?.[0]?.value, '');
assert.equal(inherited?.options?.[0]?.label, 'Défaut (red)');
assert.equal(inherited?.inherited, true);
const paint = settingsGroups({
  defaults: [{ element: 'equipement.ball', key: 'color', names: [], current: '', declared: '#ffffff' }],
  speed: {},
  display: { ...DEFAULT_DISPLAY },
  inherited: {
    speed: { ...ACTION_SPEED },
    display: { ...DEFAULT_DISPLAY },
    params: {}
  }
});
assert.equal(paint.params[0]?.fields[0]?.kind, 'color');
assert.equal(paint.params[0]?.fields[0]?.value, '#ffffff');
assert.equal(paint.params[0]?.fields[0]?.label, 'Couleur');
assert.equal(schema.speed[0]?.fields[0]?.placeholder, '7');
assert.equal(schema.speed[0]?.fields[0]?.value, '');
assert.equal(schema.display[0]?.fields[0]?.id, 'display:width');
assert.equal(schema.display[0]?.fields[0]?.value, '800');
assert.equal(schema.display[0]?.fields[0]?.placeholder, '1000');
assert.equal(schema.display[0]?.fields[1]?.id, 'display:height');

const doc = readSchema('version: fccn-schema:1\nparams:\n  - $display.width: 800\n  - $display.height: 500\n');
assert.equal(doc['display-w'], 800);
assert.equal(doc['display-h'], 500);

const stored = readSettings(parse(formatSettings({
  params: {},
  toolbar: [],
  styles: [],
  pitch: DEFAULT_PITCH,
  pitches: DEFAULT_PITCHES,
  speed: { ...ACTION_SPEED },
  display: { ...DEFAULT_DISPLAY },
  properties: DEFAULT_PROPERTIES,
  shortcuts: [],
  logo: '',
  columns: 3,
  colors: [],
  hiddenColors: []
})));
assert.equal(stored?.display.width, DEFAULT_DISPLAY.width);
assert.equal(stored?.display.height, DEFAULT_DISPLAY.height);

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
assert.deepEqual(params?.groups.map(group => group.id), ['actions', 'numbers']);
assert.equal(params?.groups[0]?.fields[0]?.id, 'engine:action.past');
assert.equal(params?.groups[0]?.fields[0]?.value, 'false');
assert.equal(params?.groups[1]?.fields[0]?.id, 'engine:display.numbers');
assert.equal(params?.groups[1]?.fields[0]?.value, 'true');
assert.equal(params?.groups[1]?.title, 'Joueurs');
assert.equal(page.tabs.some(tab => tab.label === 'Défauts'), true);
assert.equal(page.tabs.find(tab => tab.label === 'Défauts')?.groups.some(group => group.id === 'factors'), true);
assert.ok(page.tabs.some(tab => tab.label === 'Vitesses'));
assert.equal(page.tabs.some(tab => tab.label === 'Moteur'), false);

const named = buildInspector({
  ...blank,
  defaults: [
    { element: 'player', key: 'shape', names: ['token'], current: '', declared: 'token' },
    { element: 'equipement.ball', key: 'shape', names: ['panels'], current: '', declared: 'panels' }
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
assert.deepEqual(defaults?.groups.map(group => group.title), ['Terrains', 'Joueur', 'Ballon', 'Facteurs']);
assert.deepEqual(defaults?.groups.map(group => group.id), ['pitches', 'defaults-player', 'defaults-equipement.ball', 'factors']);

const drawn = buildInspector({
  ...blank,
  page: false,
  label: 'Rectangle',
  style: { fill: '#ffffff', fillOpacity: 1, stroke: '#111827', strokeWidth: 0.2, dash: 'plein' }
});
assert.equal(drawn.tabs[0]?.id, 'style');
assert.equal(drawn.tabs.some(tab => tab.id === 'params'), false);

const player = buildInspector({
  ...blank,
  page: false,
  label: 'Joueur',
  params: [
    { key: 'lines', names: [], current: '2', number: true },
    { key: 'team', names: ['blue'], current: 'blue' }
  ]
});
const playerParams = player.tabs.find(tab => tab.id === 'params')?.groups;
assert.deepEqual(playerParams?.map(group => group.id), ['object-params', 'bands']);
assert.deepEqual(playerParams?.[0]?.fields.map(field => field.id), ['name', 'ball', 'param:team']);

console.log('settings inspector ok');
