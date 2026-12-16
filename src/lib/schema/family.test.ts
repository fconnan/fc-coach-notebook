import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';
import { raiseFront } from './edit';
import { bandOf, baseChain, baseId, namedEntry } from './family';
import { genreOf } from './items';
import { readSchema } from './layout';
import { fileElementId } from './library';
import { dottedId } from './scene';
import type { LibraryEntry, SchemaDoc } from './types';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');

function entry(id: string, doc: Partial<SchemaDoc>): LibraryEntry {
  return { id, name: id, type: id.split('.')[0] || id, dir: '', file: '', doc: { ...doc, id } as SchemaDoc, svgs: [] };
}

async function files(dir: string, out: string[] = []): Promise<string[]> {
  for (const name of await readdir(dir)) {
    const file = path.join(dir, name);
    const stat = await readdir(file).then(() => true, () => false);
    if (stat && !name.endsWith('.yaml') && !name.endsWith('.yml')) {
      await files(file, out);
      continue;
    }
    if (name.endsWith('.yaml') && name !== 'palette.yaml') out.push(file);
  }
  return out;
}

const home = path.join(root, 'data', 'components');
const found = await files(home);
const library = new Map<string, LibraryEntry>();
const parsed: { file: string; short: string; doc: SchemaDoc }[] = [];
const counts = new Map<string, number>();
for (const file of found) {
  const short = dottedId(path.basename(file));
  assert.ok(short, path.basename(file));
  const doc = readSchema(await readFile(file, 'utf8'));
  parsed.push({ file, short, doc });
  counts.set(short, (counts.get(short) || 0) + 1);
}
for (const item of parsed) {
  const id = fileElementId(path.basename(item.file), item.doc.alias, (counts.get(item.short) || 0) > 1);
  assert.ok(id, path.basename(item.file));
  assert.equal(library.has(id), false, id);
  library.set(id, entry(id, item.doc));
}
assert.equal(library.has('rect'), false);
assert.equal(library.has('zone.rect'), true);
assert.equal(library.has('pitch.rect'), true);
for (const item of library.values()) {
  if (item.id === 'object') {
    assert.equal(baseId(item.doc), '');
    continue;
  }
  const base = baseId(item.doc);
  assert.ok(library.has(base), `${item.id} désigne ${base || 'rien'}`);
  const chain = baseChain(item, library);
  assert.equal(chain[0]?.id, item.id);
  assert.equal(chain.at(-1)?.id, 'object', item.id);
}
assert.equal(bandOf(library.get('zone.rect'), library), 1);
assert.equal(namedEntry(library, 'pitch.full')?.id, 'full');
assert.equal(bandOf(namedEntry(library, 'pitch.full'), library), 0);
assert.equal(bandOf(library.get('player'), library), 2);
assert.equal(namedEntry(library, 'object.goal-u9')?.id, 'goal-u9');
assert.equal(bandOf(namedEntry(library, 'object.goal-u9'), library), 2);
assert.equal(namedEntry(library, 'object.goal-u9')?.doc.items, undefined);
assert.equal(namedEntry(library, 'object.ball')?.id, 'ball');
assert.equal(genreOf('ball', library), 'object');
assert.equal(library.has('object.ball'), false);
assert.deepEqual(
  [...library.values()].filter(item => baseId(item.doc) === 'object').map(item => item.id).sort(),
  ['arrow', 'equipement', 'formation', 'pitch', 'player', 'sample', 'setup', 'zone']
);
assert.equal(library.has('line'), false);
assert.equal(library.get('arrow.line')?.id, 'arrow.line');
assert.equal(namedEntry(library, 'arrow.dribble')?.id, 'dribble');
assert.equal(genreOf('dribble', library), 'arrow');
assert.equal(genreOf('3-5-2', library), 'formation');
assert.equal(baseId(library.get('channels-2')?.doc), 'setup');
assert.equal(genreOf('channels-2', library), 'shape');
assert.equal(library.has('shape'), false);
assert.equal(genreOf('4-3-3-vs-3-5-2', library), 'sample');
assert.equal(namedEntry(library, 'formation.3-5-2')?.id, '3-5-2');
assert.equal(parse(await readFile(path.join(home, 'pitches', 'half-attack.yaml'), 'utf8')).items.length, 1);

const source = `version: fccn-schema:1
items:
  - player: { x: 1, y: 1, z-index: 6 }
  - zone.rect: { x: 1, y: 1, z-index: 1 }
`;
const raised = parse(raiseFront(source, 'items/1/zone.rect', [...library.values()])) as {
  items: Array<{ 'zone.rect': { 'z-index': number } }>;
};
assert.equal(raised.items[1]['zone.rect']['z-index'], 2);

console.log('family ok');
