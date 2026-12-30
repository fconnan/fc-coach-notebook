import assert from 'node:assert/strict';
import { formationAsksTeam, insertElement, insertFormation } from './assist';
import { movePoint } from './edit';
import { readSchema } from './layout';
import { loadLibrary } from './library';
import { buildScene, formationSides } from './scene';
import type { LibraryEntry } from './types';

const entries = await loadLibrary('data');
const names = new Map(entries.map(entry => [entry.id, entry]));
const defense = names.get('formation.3-5-2')!;
const attack = names.get('formation.back-four')!;
const pitch = (id: string, angle = 0, inherit = false) => [
  'version: fccn-schema:1',
  ...(inherit ? ['params:', '  - $field.inherit-origin: true'] : []),
  'items:', '  - pitch:', `      - ${id}: { angle: ${angle} }`, ''
].join('\n');

const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-6, `${a} ≠ ${b}`);
const readPlayers = (source: string, library = names) => buildScene(readSchema(source), library).players;
const point = (source: string, name: string) => {
  const found = readPlayers(source).find(player => player.name === name);
  assert.ok(found);
  return found;
};

for (const angle of [0, 90]) {
  const full = pitch('full', angle);
  assert.deepEqual(formationSides(readSchema(full), defense, names), { preferred: 'defense', choices: ['attack', 'defense'] });
  assert.equal(formationSides(readSchema(full), attack, names).preferred, 'attack');
  for (const [entry, number, width, length] of [
    [defense, '5', 0.28 * 68, 0.2 * 52.5],
    [attack, '2', 0.84 * 68, 0.78 * 52.5]
  ] as const) {
    for (const side of ['attack', 'defense'] as const) {
      const half = pitch(`half-${side}`, angle);
      assert.deepEqual(formationSides(readSchema(half), entry, names), { preferred: side, choices: [] });
      const record = insertFormation(full, entry, entries, side);
      const placed = point(record.source, number);
      const single = point(insertElement(half, entry, entries), number);
      const x = side === 'defense' ? width : 68 - width;
      const y = side === 'defense' ? length : 52.5 - length;
      near(single.x, x);
      near(single.y, y);
      near(placed.x, x);
      near(placed.y, y + (side === 'attack' ? 52.5 : 0));
      assert.equal(record.refs.length, entry === defense ? 11 : 4);
      assert.match(record.source, /- player:/);
      assert.doesNotMatch(record.source, /formation:|\$group:/);
    }
  }
}

const first = insertFormation(pitch('half-defense'), defense, entries);
const second = insertFormation(first.source, attack, entries);
assert.equal(second.refs.length, 4);
assert.equal(new Set([...first.refs, ...second.refs]).size, 15);
assert.equal(point(first.source, '1').team, 'white');
assert.equal(readPlayers(first.source, new Map([...names].filter(([id]) => !id.startsWith('formation')))).length, 11);

const inherited: LibraryEntry = { ...defense, id: 'formation.derived', doc: { base: defense.id } };
const derived = insertFormation(pitch('full', 90, true), inherited, [...entries, inherited]);
near(point(derived.source, '1').y, -52.5 + 2.625);
const moved = movePoint(derived.source, derived.refs[0], 4, -45);
near(point(moved, '1').x, 4);
near(point(moved, '1').y, -45);
assert.equal(readSchema('version: fccn-schema:1\nparams:\n  - $insert: { by-value: false }\n')['insert-by-value'], false);
assert.throws(() => readSchema('version: fccn-schema:1\nparams:\n  - $insert.by-value: "true"\n'), /true ou false/);
const optOut: LibraryEntry = { ...defense, doc: { ...defense.doc, 'insert-by-value': false } };
assert.match(insertElement(pitch('half-defense'), optOut, entries), /- formation:/);
assert.throws(() => insertFormation(pitch('half-defense'), defense, entries, 'attack'), /pas disponible/);

assert.equal(formationAsksTeam(defense, entries), true);
assert.equal(formationAsksTeam(names.get('formation.five-v-three')!, entries), false);
const painted = insertFormation(pitch('half-defense'), defense, entries, undefined, { team: 'red' });
assert.equal(readPlayers(painted.source).every(player => player.team === 'red'), true);
const kept = insertFormation(pitch('half-defense'), names.get('formation.five-v-three')!, entries, undefined, { team: 'yellow' });
assert.deepEqual([...new Set(readPlayers(kept.source).map(player => player.team))].sort(), ['blue', 'red']);

console.log('formation insert ok');
