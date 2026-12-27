import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { movePrincipleDir } from './principleOps';

const root = await mkdtemp(path.join(tmpdir(), 'fccn-principle-'));
try {
  const from = path.join(root, 'conserver');
  const to = path.join(root, 'finir');
  const principle = 'p1';
  await mkdir(from);
  await mkdir(to);
  await writeFile(path.join(from, 'index.json'), JSON.stringify({ type: 'fccn-phase:0', id: 'phase-a', sessions: ['keep', principle] }));
  await writeFile(path.join(to, 'index.json'), JSON.stringify({ type: 'fccn-phase:0', id: 'phase-b', sessions: [] }));
  const dir = path.join(from, principle);
  await mkdir(dir);
  await writeFile(path.join(dir, 'index.json'), JSON.stringify({ type: 'fccn-principle:0', id: principle, exercises: ['e1'] }));
  await writeFile(path.join(dir, 'content.md'), '# Conserver puis sortir\n\n## Évaluation de l\'entraînement\n');
  await mkdir(path.join(dir, 'e1'));
  await writeFile(path.join(dir, 'e1', 'index.json'), JSON.stringify({ type: 'fccn-practice:0', id: 'e1' }));

  const moved = await movePrincipleDir(from, to, principle);
  assert.equal(moved.folder, principle);
  const movedPage = JSON.parse(await readFile(path.join(to, principle, 'index.json'), 'utf8')) as { id: string; exercises: string[] };
  assert.equal(movedPage.id, principle);
  assert.deepEqual(movedPage.exercises, ['e1']);
  assert.equal(await readFile(path.join(to, principle, 'content.md'), 'utf8'), '# Conserver puis sortir\n\n## Évaluation de l\'entraînement\n');
  assert.equal(JSON.parse(await readFile(path.join(to, principle, 'e1', 'index.json'), 'utf8')).id, 'e1');
  const fromAfter = JSON.parse(await readFile(path.join(from, 'index.json'), 'utf8')) as { sessions: string[] };
  const toAfter = JSON.parse(await readFile(path.join(to, 'index.json'), 'utf8')) as { sessions: string[] };
  assert.deepEqual(fromAfter.sessions, ['keep']);
  assert.deepEqual(toAfter.sessions, [principle]);
  await assert.rejects(() => movePrincipleDir(from, to, principle));
} finally {
  await rm(root, { recursive: true, force: true });
}

console.log('principle ops ok');
