import assert from 'node:assert/strict';
import { parse } from 'yaml';
import { ACTION_SPEED } from './play';
import { readFileSync } from 'node:fs';
import { DEFAULT_DISPLAY } from './size';
import { DEFAULT_PITCH, DEFAULT_PITCHES, DEFAULT_PROPERTIES, DEFAULT_SHORTCUTS, DEFAULT_TOOLBAR, formatPalette, formatSettings, readPalette, readSettings } from './viewStyles';

const display = { ...DEFAULT_DISPLAY };

const speed = { ...ACTION_SPEED };
const look = { pitch: DEFAULT_PITCH, pitches: DEFAULT_PITCHES, colors: [], hiddenColors: [] };

assert.equal(readSettings(null), null);
assert.equal(readSettings({ params: {}, extra: true }), null);
assert.equal(readSettings({ toolbar: [{ name: '', items: [] }] }), null);
assert.equal(readSettings({ toolbar: [{ name: 'A', items: [{ 'mauvais id': {} }] }] }), null);
assert.deepEqual(readSettings({}), { params: {}, toolbar: [], styles: [], speed, display, ...look, properties: DEFAULT_PROPERTIES, shortcuts: DEFAULT_SHORTCUTS, logo: '', columns: 3 });
assert.deepEqual(readSettings({ hidden: ['ok', 1] }), { params: {}, toolbar: [], styles: [], speed, display, ...look, properties: DEFAULT_PROPERTIES, shortcuts: DEFAULT_SHORTCUTS, logo: '', columns: 3 });
assert.deepEqual(readSettings({
  params: { player: { shape: 'arms' } },
  hidden: ['player.orange'],
  toolbar: [{ name: 'Joueurs', items: ['player', { player: { team: 'red', name: '  Gardien  ' } }] }]
}), {
  params: { player: { shape: 'arms' } },
  toolbar: [{
    name: 'Joueurs',
    items: [{ player: {} }, { player: { team: 'red', name: 'Gardien' } }]
  }],
  styles: [],
  speed,
  display,
  ...look,
  properties: DEFAULT_PROPERTIES, shortcuts: DEFAULT_SHORTCUTS, logo: '', columns: 3
});

const settings = readSettings({
  params: {},
  toolbar: [
    { name: 'Joueurs', items: [{ player: { team: 'blue', name: 'Gardien' } }, { player: { team: 'red' } }] },
    { name: 'Objets', items: [{ 'object.cone': {} }] }
  ]
});
assert.ok(settings);
const text = formatSettings(settings);
assert.match(text, /\{ player: \{ team: blue, name: Gardien \} \}/);
assert.match(text, /\{ player: \{ team: red \} \}/);
assert.match(text, /items: \[ object\.cone \]/);
assert.deepEqual(readSettings(parse(text)), settings);

const prefixed = readSettings({ toolbar: [{ name: 'Flèches', prefix: 'arrow' }] });
assert.deepEqual(prefixed, { params: {}, toolbar: [{ name: 'Flèches', prefix: 'arrow', items: [] }], styles: [], speed, display, ...look, properties: DEFAULT_PROPERTIES, shortcuts: DEFAULT_SHORTCUTS, logo: '', columns: 3 });
assert.equal(readSettings({ toolbar: [{ name: 'Flèches', prefix: 'arrow bad' }] }), null);
const prefixedText = formatSettings(prefixed!);
assert.match(prefixedText, /prefix: arrow \}/);
assert.equal(prefixedText.includes('items:'), false);
assert.deepEqual(readSettings(parse(prefixedText)), prefixed);

const varied = readSettings({ toolbar: [{ name: 'Joueurs', prefix: 'player', vary: 'team' }] });
assert.deepEqual(varied, { params: {}, toolbar: [{ name: 'Joueurs', prefix: 'player', vary: ['team'], items: [] }], styles: [], speed, display, ...look, properties: DEFAULT_PROPERTIES, shortcuts: DEFAULT_SHORTCUTS, logo: '', columns: 3 });
const many = readSettings({ toolbar: [{ name: 'Joueurs', vary: ['team', 'shape'] }] });
assert.deepEqual(many?.toolbar[0].vary, ['team', 'shape']);
assert.equal(readSettings({ toolbar: [{ name: 'Joueurs', vary: 'team bad' }] }), null);
assert.equal(readSettings({ toolbar: [{ name: 'Joueurs', vary: ['team', 'team'] }] }), null);
const variedText = formatSettings(varied!);
assert.match(variedText, /vary: team \}/);
assert.deepEqual(readSettings(parse(variedText)), varied);
const manyText = formatSettings(many!);
assert.match(manyText, /vary: \[ team, shape \]/);
assert.deepEqual(readSettings(parse(manyText)), many);

assert.equal(readSettings({ styles: [{ name: 'A', fill: 'red', fillOpacity: 1, stroke: '#111111', strokeWidth: 1, dash: 'plein' }] }), null);
const named = readSettings({
  styles: [{ name: 'Zone', fill: '#ffffff', fillOpacity: 0.3, stroke: '#111111', strokeWidth: 0.16, dash: 'tirets' }]
});
assert.equal(named?.styles[0].fill, '#ffffff');
assert.equal(named?.styles[0].dash, 'tirets');
const namedText = formatSettings(named!);
assert.equal(namedText.includes('name: Zone'), false);
assert.deepEqual(readSettings(parse(namedText))?.styles, named?.styles);
const blank = readSettings({
  styles: [{ name: 'Vide', fill: null, fillOpacity: 0, stroke: '#000000', strokeWidth: 1, dash: 'pointille' }]
});
assert.equal(blank?.styles[0].fill, null);
assert.equal(readSettings(parse(formatSettings(blank!)))?.styles[0].fill, null);

assert.equal(readSettings({ speed: { run: 0 } }), null);
assert.equal(readSettings({ speed: { run: -2 } }), null);
assert.equal(readSettings({ speed: { hop: 8 } }), null);
assert.equal(readSettings({ speed: { 'arrow.run': 7, 'arrow.dribble': 5, 'arrow.pass': 14, 'arrow.shoot': 20 } })?.speed.run, 7);
assert.equal(readSettings({ speed: { 'arrow.run': 7 } })?.speed.pass, ACTION_SPEED.pass);
assert.equal(readSettings({ speed: 8 }), null);
const paced = readSettings({ speed: { run: 8 } });
assert.equal(paced?.speed.run, 8);
assert.equal(paced?.speed.dribble, ACTION_SPEED.dribble);
assert.equal(paced?.speed.pass, ACTION_SPEED.pass);
assert.equal(paced?.speed.shoot, ACTION_SPEED.shoot);
assert.match(formatSettings(paced!), /run: 8/);
assert.deepEqual(readSettings(parse(formatSettings(paced!)))?.speed, paced?.speed);
assert.deepEqual(readSettings(parse(formatSettings(paced!)))?.display, display);

assert.equal(readSettings({ display: { width: 0, height: 700 } }), null);
assert.equal(readSettings({ display: { hop: 1 } }), null);
const wide = readSettings({ display: { width: 800 } });
assert.equal(wide?.display.width, 800);
assert.equal(wide?.display.height, DEFAULT_DISPLAY.height);
assert.equal(readSettings({ visibility: { schema: { line: 1 } } }), null);
assert.deepEqual(readSettings(parse(formatSettings(wide!)))?.display, { width: 800, height: DEFAULT_DISPLAY.height });

assert.equal(readSettings({ pitch: 'tacti.app' })?.pitch, 'tacti.app');
assert.equal(readSettings({ pitches: [{ name: 'pelouse', around: '#112233', stripe: '#223344', shade: '#334455', lines: 0, ink: '#ffffff' }] })?.pitches[0].lines, 0);
assert.equal(readSettings({ pitches: [{ name: 'pelouse', around: '#112233', stripe: '#223344', shade: '#334455', lines: 0, ink: '#ffffff' }] })?.pitches[0].foot8, false);
assert.equal(readSettings({ pitches: [{ name: 'pelouse', around: '#112233', stripe: '#223344', shade: '#334455', lines: 0, ink: '#ffffff' }] })?.pitches[0].trace, '#1e3a8a');
assert.equal(readSettings({ pitches: [{ name: 'pelouse', around: '#112233', stripe: '#223344', shade: '#334455', lines: 0, ink: '#ffffff' }] })?.pitches[0].goal, '#ffffff');
assert.equal(readSettings({ pitches: [{ name: 'pelouse', around: '#112233', stripe: '#223344', shade: '#334455', lines: 0, ink: '#ffffff' }] })?.pitches[0].buts, true);
assert.equal(readSettings({ pitches: [{ name: 'pelouse', around: '#112233', stripe: '#223344', shade: '#334455', lines: 0, ink: '#ffffff', buts: false }] })?.pitches[0].buts, false);
assert.match(formatSettings(readSettings({ pitches: [{ name: 'pelouse', around: '#112233', stripe: '#223344', shade: '#334455', lines: 0, ink: '#ffffff', buts: false }] })!), /buts: false/);
assert.equal(readSettings({ pitches: [{ name: 'pelouse', around: '#112233', stripe: '#223344', shade: '#334455', lines: 0, ink: '#243128', goal: '#ff0000' }] })?.pitches[0].goal, '#ff0000');
assert.equal(readSettings({ pitches: [{ name: 'pelouse', around: '#112233', stripe: '#223344', shade: '#334455', lines: 0, ink: '#ffffff', foot8: true, trace: '#1e3a8a' }] })?.pitches[0].foot8, true);
assert.match(formatSettings(readSettings({ pitches: [{ name: 'pelouse', around: '#112233', stripe: '#223344', shade: '#334455', lines: 0, ink: '#ffffff', foot8: true, trace: '#1e3a8a' }] })!), /foot8: true/);
assert.match(formatSettings(readSettings({ pitches: [{ name: 'pelouse', around: '#112233', stripe: '#223344', shade: '#334455', lines: 0, ink: '#243128', goal: '#ff0000' }] })!), /goal: ["']?#ff0000/);
assert.match(formatSettings(readSettings({ pitches: [{ name: 'pelouse', around: '#11223388', stripe: '#223344', shade: '#334455', lines: 0, ink: '#ffffff' }] })!), /around: ["']?#11223388/);
assert.equal(readSettings({ pitches: [{ name: 'bad', around: 'green', stripe: '#223344', shade: '#334455', lines: 1, ink: '#ffffff' }] }), null);
assert.match(formatSettings(readSettings({})!), /^version: fccn-settings:1$/m);
assert.equal(readSettings({ version: 'fccn-settings:1' })?.pitch, DEFAULT_PITCH);
assert.equal(readSettings({ version: 'fccn-settings:0' }), null);
assert.match(formatSettings(readSettings({})!), /pitch: tactical-board/);
assert.equal(readSettings({ logo: 'https://vernfoot.fr/logo.jpg' })?.logo, 'https://vernfoot.fr/logo.jpg');
assert.equal(readSettings({ logo: 'javascript:alert(1)' }), null);
assert.match(formatSettings(readSettings({ logo: 'https://vernfoot.fr/logo.jpg' })!), /logo: https:\/\/vernfoot.fr\/logo.jpg/);
assert.equal(readSettings({})?.columns, 3);
assert.equal(readSettings({ columns: 2 })?.columns, 2);
assert.equal(readSettings({ columns: 5 }), null);
assert.doesNotMatch(formatSettings(readSettings({ columns: 3 })!), /^columns:/m);
assert.match(formatSettings(readSettings({ columns: 2 })!), /^columns: 2$/m);

const round = readSettings({
  toolbar: [{ name: 'Joueurs', prefix: 'player', vary: ['team'] }],
  properties: [{ name: 'Défauts', blocks: ['pitch', { player: 'Joueur' }] }]
});
assert.ok(round);
assert.deepEqual(readSettings(round), round);

assert.deepEqual(readSettings({})?.shortcuts, DEFAULT_SHORTCUTS);
const chosen = readSettings({
  shortcuts: [
    { id: 'place:angle', on: 'pitch', title: ' Sens ' },
    'param:color',
    { id: 'style', title: 'Trait' }
  ]
});
assert.deepEqual(chosen?.shortcuts, [
  { id: 'place:angle', on: 'pitch', title: 'Sens' },
  { id: 'param:color' },
  { id: 'style', title: 'Trait' }
]);
assert.equal(readSettings({ shortcuts: [{ id: 'place:angle', extra: true }] }), null);
assert.equal(readSettings({ shortcuts: 'param:color' }), null);
const written = formatSettings(chosen!);
assert.match(written, /id: ["']?place:angle["']?/);
assert.match(written, /on: pitch/);
assert.match(written, /title: Sens/);
assert.match(written, /param:color/);
assert.match(written, /id: style/);
assert.match(written, /title: Trait/);
assert.deepEqual(readSettings(parse(written))?.shortcuts, chosen?.shortcuts);

const shared = readPalette(parse(readFileSync(new URL('../../../data/components/palette.yaml', import.meta.url), 'utf8')));
assert.deepEqual(shared, DEFAULT_TOOLBAR);
assert.deepEqual(readPalette(parse(formatPalette(shared!))), shared);

console.log('view settings ok');
