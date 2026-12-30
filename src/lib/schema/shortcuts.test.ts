import assert from 'node:assert/strict';
import { ACTION_SPEED } from './play';
import { buildInspector, pickShortcuts, toolbarPicks, type InspectorInput } from './inspectorBuild';
import { toolbarOf } from './family';
import type { LibraryEntry } from './types';
import { DEFAULT_SHORTCUTS } from './viewStyles';
import type { ShapeStyle } from './shapeStyle';

const stroke: ShapeStyle = { fill: '#ffffff', fillOpacity: 1, stroke: '#111111', strokeWidth: 0.16, dash: 'plein' };

function input(patch: Partial<InspectorInput>): InspectorInput {
  return {
    page: false,
    knot: false,
    label: 'Élément',
    editable: true,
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
    args: { x: 1, y: 2 },
    style: null,
    styles: [],
    arrow: null,
    actionKind: '',
    aimsPlayer: false,
    meet: null,
    canAdd: false,
    canRemove: false,
    canDelete: true,
    ...patch
  };
}

function ids(kind: string, patch: Partial<InspectorInput>): string[] {
  return pickShortcuts(buildInspector(input(patch)).tabs, DEFAULT_SHORTCUTS, kind).map(item => item.id);
}

assert.deepEqual(ids('page', { page: true, label: 'Fond' }), ['engine:display.numbers']);
assert.deepEqual(ids('pitch', { label: 'Terrain', fieldPitch: true, locked: true, args: { angle: 90 } }), ['place:angle']);
const pitchLayout = buildInspector(input({ label: 'Terrain', fieldPitch: true, locked: true, args: { angle: 90, x: 1, y: 2 } })).tabs.find(tab => tab.label === 'Disposition');
assert.deepEqual(pitchLayout?.groups[0]?.fields.map(field => field.id), ['place:angle', 'place:lock']);
assert.deepEqual(pitchLayout?.groups[0]?.actions || [], []);
const actorLayout = buildInspector(input({ label: 'Joueur', args: { x: 1, y: 2 } })).tabs.find(tab => tab.label === 'Disposition');
assert.equal(actorLayout?.groups[0]?.actions?.some(action => action.id === 'remove'), false);
assert.equal(actorLayout?.groups[0]?.actions?.some(action => action.id === 'edit'), false);
assert.equal(actorLayout?.groups[0]?.fields.some(field => field.id === 'place:x'), true);
assert.equal(actorLayout?.groups[0]?.fields.some(field => field.id === 'place:mirror'), false);
assert.equal(actorLayout?.groups[0]?.fields.some(field => field.id === 'place:hidden'), false);
assert.deepEqual(actorLayout?.groups[0]?.fields.filter(field => field.id === 'place:title' || field.id === 'place:dx' || field.id === 'place:dy').map(field => field.label), ['Titre', 'Titre · décalage x', 'Titre · décalage y']);
assert.deepEqual(ids('actor', {
  label: 'Joueur',
  params: [{ key: 'team', names: ['blue', 'red'], current: 'blue' }]
}), ['param:team']);
assert.deepEqual(ids('element', {
  label: 'Plot',
  params: [
    { key: 'color', names: [], current: '#111827', label: 'Couleur' },
    { key: 'ink', names: [], current: '#f59e0b', label: 'Couleur' },
    { key: 'fill', names: [], current: '#ffffff', label: 'Couleur' }
  ]
}), ['param:color', 'param:ink', 'param:fill']);
assert.deepEqual(ids('drawing', { label: 'Dessin', style: stroke, styles: [stroke] }), ['style']);

const pitch = pickShortcuts(
  buildInspector(input({ label: 'Terrain', fieldPitch: true, args: { angle: 90 } })).tabs,
  [{ id: 'place:angle', on: 'pitch', title: 'Sens' }, { id: 'style', on: 'drawing' }],
  'pitch'
);
assert.equal(pitch.length, 1);
assert.equal(pitch[0].title, 'Sens');
assert.equal(pitch[0].field?.kind, 'choice');
assert.deepEqual(pitch[0].field?.options?.map(item => item.label), ['0°', '90°']);

const drawn = pickShortcuts(
  buildInspector(input({ label: 'Dessin', style: stroke, styles: [stroke] })).tabs,
  DEFAULT_SHORTCUTS,
  'drawing'
);
assert.equal(drawn[0].group?.id, 'style');
assert.equal(drawn[0].field, undefined);

function entry(id: string, doc: LibraryEntry['doc']): LibraryEntry {
  return { id, name: id, type: id.split('.')[0] || id, dir: '', file: '', doc, svgs: [] };
}
const catalog = new Map<string, LibraryEntry>([
  entry('object', { toolbar: { points: 'bottom.points', lock: 'bottom.page', color: 'right', style: 'right' } }),
  entry('player', { base: 'object', toolbar: { ball: 'bottom.gesture', team: 'right' } })
].map(item => [item.id, item]));
const bar = toolbarOf(catalog.get('player'), catalog);
assert.deepEqual(bar.map(item => `${item.id}:${item.place}${item.group ? `.${item.group}` : ''}`), [
  'ball:bottom.gesture',
  'team:right',
  'points:bottom.points',
  'lock:bottom.page',
  'color:right',
  'style:right'
]);
const right = toolbarPicks(
  buildInspector(input({
    label: 'Joueur',
    params: [
      { key: 'team', names: ['blue'], current: 'blue' },
      { key: 'color', names: [], current: '#111827', label: 'Couleur' }
    ]
  })).tabs,
  bar,
  '0'
);
assert.deepEqual(right.map(item => item.id), ['param:team', 'param:color']);
const turned = toolbarPicks(buildInspector(input({ label: 'Terrain', fieldPitch: true, args: { angle: 90 } })).tabs, [
  { id: '$orientation-0-90', place: 'right', group: '' }
], '90');
assert.equal(turned[0]?.flip, true);
assert.equal(turned[0]?.field?.value, '90');
assert.equal(turned[0]?.title, 'Terrain couché');

console.log('shortcuts ok');
