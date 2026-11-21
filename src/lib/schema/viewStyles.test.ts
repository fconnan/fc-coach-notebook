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

console.log('view settings ok');
