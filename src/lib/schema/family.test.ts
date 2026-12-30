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
for (const file of found) {
  const short = dottedId(path.basename(file));
  assert.ok(short, path.basename(file));
  const doc = readSchema(await readFile(file, 'utf8'));
  parsed.push({ file, short, doc });
}
for (const item of parsed) {
  const id = fileElementId(path.basename(item.file), item.doc.base);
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
assert.equal(namedEntry(library, 'pitch.full')?.id, 'pitch.full');
assert.equal(bandOf(namedEntry(library, 'pitch.full'), library), 0);
assert.equal(bandOf(library.get('player'), library), 2);
assert.equal(namedEntry(library, 'equipement.goal-u9')?.id, 'equipement.goal-u9');
assert.equal(bandOf(namedEntry(library, 'equipement.goal-u9'), library), 2);
assert.equal(namedEntry(library, 'equipement.goal-u9')?.doc.items, undefined);
assert.equal(namedEntry(library, 'equipement.ball')?.id, 'equipement.ball');
assert.equal(genreOf('equipement.ball', library), 'object');
assert.equal(library.has('object.ball'), false);
assert.equal(library.has('equipement.ball'), true);
assert.deepEqual(
  [...library.values()].filter(item => baseId(item.doc) === 'object').map(item => item.id).sort(),
  ['arrow', 'bande', 'equipement', 'formation', 'pitch', 'player', 'sample', 'setup', 'zone']
);
assert.equal(library.has('line'), false);
assert.equal(library.get('arrow.line')?.id, 'arrow.line');
assert.equal(namedEntry(library, 'arrow.dribble')?.id, 'arrow.dribble');
assert.equal(genreOf('arrow.dribble', library), 'arrow');
assert.equal(genreOf('formation.3-5-2', library), 'formation');
assert.equal(baseId(library.get('setup.channels-2')?.doc), 'setup');
assert.equal(genreOf('setup.channels-2', library), 'shape');
assert.equal(library.has('shape'), false);
assert.equal(genreOf('sample.4-3-3-vs-3-5-2', library), 'sample');
assert.equal(namedEntry(library, 'formation.3-5-2')?.id, 'formation.3-5-2');
const playerDoc = library.get('player')?.doc;
assert.equal(playerDoc?.['display-w'], 32);
assert.equal(playerDoc?.whenSettings?.find(item => item.value === 'arms')?.doc['display-w'], 64);
assert.equal(parse(await readFile(path.join(home, 'pitches', 'half-attack.yaml'), 'utf8')).items.length, 2);
assert.equal(JSON.stringify(parse(await readFile(path.join(home, 'pitches', 'half-attack.yaml'), 'utf8'))).includes('mirror'), false);

const source = `version: fccn-schema:1
items:
  - player:
      - { x: 1, y: 1, z-index: 6 }
  - zone:
      - rect: { x: 1, y: 1, z-index: 1 }
`;
const raised = parse(raiseFront(source, 'items/1/zone/0/rect', [...library.values()])) as {
  items: Array<{ zone?: Array<{ rect: { 'z-index': number } }> }>;
};
assert.equal(raised.items[1].zone?.[0].rect['z-index'], 2);

console.log('family ok');
