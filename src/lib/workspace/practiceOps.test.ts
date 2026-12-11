import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createPracticeDir, dropPracticeSlots, movePracticeDir } from './practiceOps';

const schema = await readFile(path.resolve('data/templates/inputs/practice.yaml'), 'utf8');

const root = await mkdtemp(path.join(tmpdir(), 'fccn-practice-'));
try {
  const from = path.join(root, 'conserver');
  const to = path.join(root, 'imposer');
  await mkdir(from);
  await mkdir(to);
  await writeFile(path.join(from, 'index.json'), JSON.stringify({ type: 'fccn-principle:0', id: 'p1', exercises: ['keep'] }));
  await writeFile(path.join(to, 'index.json'), JSON.stringify({ type: 'fccn-principle:0', id: 'p2', exercises: [] }));

  const created = await createPracticeDir(from, '# Sortie rapide\n\nNote de terrain\n', schema);
  assert.equal(created.folder, 'sortie-rapide');
  const page = JSON.parse(await readFile(path.join(from, created.folder, 'index.json'), 'utf8')) as { id: string; type: string };
  assert.equal(page.type, 'fccn-practice:0');
  assert.equal(page.id, created.id);
  assert.match(await readFile(path.join(from, created.folder, 'content.md'), 'utf8'), /Note de terrain/);
  assert.equal(await readFile(path.join(from, created.folder, 'schema.yaml'), 'utf8'), schema);
  const fromIndex = JSON.parse(await readFile(path.join(from, 'index.json'), 'utf8')) as { exercises: string[] };
  assert.deepEqual(fromIndex.exercises, ['keep', created.id]);

  const slots = [
    { date: '2026-09-01', session: 'p1', exercises: [created.id, 'other'] },
    { date: '2026-09-08', session: 'p2', exercises: [created.id] }
  ];
  const dropped = dropPracticeSlots(slots, 'p1', created.id);
  assert.equal(dropped.removed, 1);
  assert.deepEqual(dropped.slots[0].exercises, ['other']);
  assert.deepEqual(dropped.slots[1].exercises, [created.id]);

  const moved = await movePracticeDir(from, to, created.id);
  assert.equal(moved.folder, 'sortie-rapide');
  const movedPage = JSON.parse(await readFile(path.join(to, moved.folder, 'index.json'), 'utf8')) as { id: string };
  assert.equal(movedPage.id, created.id);
  assert.equal(await readFile(path.join(to, moved.folder, 'schema.yaml'), 'utf8'), schema);
  const fromAfter = JSON.parse(await readFile(path.join(from, 'index.json'), 'utf8')) as { exercises: string[] };
  const toAfter = JSON.parse(await readFile(path.join(to, 'index.json'), 'utf8')) as { exercises: string[] };
  assert.deepEqual(fromAfter.exercises, ['keep']);
  assert.deepEqual(toAfter.exercises, [created.id]);
  await assert.rejects(() => movePracticeDir(from, to, created.id));
} finally {
  await rm(root, { recursive: true, force: true });
}

console.log('practice ops ok');
