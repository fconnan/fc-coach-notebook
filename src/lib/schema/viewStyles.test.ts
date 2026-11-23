import assert from 'node:assert/strict';
import { parse } from 'yaml';
import { formatSettings, readSettings } from './viewStyles';

assert.equal(readSettings(null), null);
assert.equal(readSettings({ params: {}, extra: true }), null);
assert.equal(readSettings({ toolbar: [{ name: '', items: [] }] }), null);
assert.equal(readSettings({ toolbar: [{ name: 'A', items: [{ 'mauvais id': {} }] }] }), null);
assert.deepEqual(readSettings({}), { params: {}, toolbar: [] });
assert.deepEqual(readSettings({ hidden: ['ok', 1] }), { params: {}, toolbar: [] });
assert.deepEqual(readSettings({
  params: { player: { shape: 'arms' } },
  hidden: ['player.orange'],
  toolbar: [{ name: 'Joueurs', items: ['player', { player: { team: 'red', name: '  Gardien  ' } }] }]
}), {
  params: { player: { shape: 'arms' } },
  toolbar: [{
    name: 'Joueurs',
    items: [{ player: {} }, { player: { team: 'red', name: 'Gardien' } }]
  }]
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
assert.match(text, /- player: \{ team: blue, name: Gardien \}/);
assert.match(text, /- player: \{ team: red \}/);
assert.match(text, /- object\.cone\n/);
assert.deepEqual(readSettings(parse(text)), settings);

const prefixed = readSettings({ toolbar: [{ name: 'Flèches', prefix: 'arrow' }] });
assert.deepEqual(prefixed, { params: {}, toolbar: [{ name: 'Flèches', prefix: 'arrow', items: [] }] });
assert.equal(readSettings({ toolbar: [{ name: 'Flèches', prefix: 'arrow bad' }] }), null);
const prefixedText = formatSettings(prefixed!);
assert.match(prefixedText, /prefix: arrow\n/);
assert.equal(prefixedText.includes('items:'), false);
assert.deepEqual(readSettings(parse(prefixedText)), prefixed);

const varied = readSettings({ toolbar: [{ name: 'Joueurs', prefix: 'player', vary: 'team' }] });
assert.deepEqual(varied, { params: {}, toolbar: [{ name: 'Joueurs', prefix: 'player', vary: ['team'], items: [] }] });
const many = readSettings({ toolbar: [{ name: 'Joueurs', vary: ['team', 'shape'] }] });
assert.deepEqual(many?.toolbar[0].vary, ['team', 'shape']);
assert.equal(readSettings({ toolbar: [{ name: 'Joueurs', vary: 'team bad' }] }), null);
assert.equal(readSettings({ toolbar: [{ name: 'Joueurs', vary: ['team', 'team'] }] }), null);
const variedText = formatSettings(varied!);
assert.match(variedText, /vary: team\n/);
assert.deepEqual(readSettings(parse(variedText)), varied);
const manyText = formatSettings(many!);
assert.match(manyText, /vary: \[ team, shape \]\n/);
assert.deepEqual(readSettings(parse(manyText)), many);

console.log('view settings ok');
