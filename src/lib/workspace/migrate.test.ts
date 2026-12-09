import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { categoryMarkdown, migrateWorkspace, removeTree, seasonSplit } from './migrate';

const split = seasonSplit('# 2026/2027 U14G\n\n- Catégorie : U14G\n\n- Ilan\n', '2026-2027-u14g');
assert.equal(split.seasonSlug, '2026-2027');
assert.equal(split.categorySlug, 'u14g');
assert.equal(split.seasonTitle, '2026/2027');
assert.match(categoryMarkdown('# 2026/2027 U14G\n\n- Catégorie : U14G\n\n- Ilan\n', 'U14G'), /^# U14G\n/);
assert.doesNotMatch(categoryMarkdown('# 2026/2027 U14G\n- Catégorie : U14G\n- Ilan\n', 'U14G'), /Catégorie/);

const loose = seasonSplit('# toto titi\n', 'toto-titi');
assert.equal(loose.seasonSlug, 'toto-titi');
assert.notEqual(loose.categorySlug, loose.seasonSlug);

const root = await mkdtemp(path.join(tmpdir(), 'fccn-mig-'));
try {
  await mkdir(path.join(root, 'themes', 'opposer', 'cadrer', 'mise-en-train'), { recursive: true });
  await writeFile(path.join(root, 'index.json'), JSON.stringify({ type: 'fccn-workspace:0', coach: 'Ada' }));
  await writeFile(path.join(root, 'themes', 'index.json'), JSON.stringify({ type: 'fccn-repertoire:0', themes: ['p1'] }));
  await writeFile(path.join(root, 'themes', 'opposer', 'index.json'), JSON.stringify({ type: 'fccn-theme:0', id: 'p1', sessions: ['s1'] }));
  await writeFile(path.join(root, 'themes', 'opposer', 'content.md'), '# Opposer\n');
  await writeFile(path.join(root, 'themes', 'opposer', 'cadrer', 'index.json'), JSON.stringify({ type: 'fccn-session:0', id: 's1', exercises: ['e1'] }));
  await writeFile(path.join(root, 'themes', 'opposer', 'cadrer', 'mise-en-train', 'index.json'), JSON.stringify({ type: 'fccn-exercise:0', id: 'e1' }));
  await mkdir(path.join(root, 'seasons', '2026-2027-u14g', 'players'), { recursive: true });
  await writeFile(path.join(root, 'seasons', '2026-2027-u14g', 'content.md'), '# 2026/2027 U14G\n\n- Catégorie : U14G\n\n- Ilan\n');
  await writeFile(path.join(root, 'seasons', '2026-2027-u14g', 'index.json'), JSON.stringify({
    type: 'fccn-season:0',
    id: 'season-old',
    slots: [{ date: '2026-09-03', session: 's1', exercises: ['e1'] }]
  }));
  await mkdir(path.join(root, 'elements', 'objects'), { recursive: true });
  await mkdir(path.join(root, 'elements', 'shapes'), { recursive: true });
  await writeFile(path.join(root, 'elements', 'objects', 'ball.yaml'), 'id: ball\n');

  assert.equal(await migrateWorkspace(root), true);
  assert.equal(await migrateWorkspace(root), false);

  const workspace = JSON.parse(await readFile(path.join(root, 'index.json'), 'utf8')) as { type: string; coach: string };
  assert.equal(workspace.type, 'fccn-workspace:1');
  assert.equal(workspace.coach, 'Ada');
  const library = JSON.parse(await readFile(path.join(root, 'library', 'index.json'), 'utf8')) as { type: string; phases: string[] };
  assert.equal(library.type, 'fccn-library:0');
  assert.deepEqual(library.phases, ['p1']);
  const phase = JSON.parse(await readFile(path.join(root, 'library', 'opposer', 'index.json'), 'utf8')) as { type: string };
  assert.equal(phase.type, 'fccn-phase:0');
  const principle = JSON.parse(await readFile(path.join(root, 'library', 'opposer', 'cadrer', 'index.json'), 'utf8')) as { type: string; id: string };
  assert.equal(principle.type, 'fccn-principle:0');
  assert.equal(principle.id, 's1');
  const practice = JSON.parse(await readFile(path.join(root, 'library', 'opposer', 'cadrer', 'mise-en-train', 'index.json'), 'utf8')) as { type: string; id: string };
  assert.equal(practice.type, 'fccn-practice:0');
  assert.equal(practice.id, 'e1');

  const season = JSON.parse(await readFile(path.join(root, 'seasons', '2026-2027', 'index.json'), 'utf8')) as { type: string; categories: string[] };
  assert.equal(season.type, 'fccn-season:0');
  assert.deepEqual(season.categories, ['season-old']);
  assert.match(await readFile(path.join(root, 'seasons', '2026-2027', 'content.md'), 'utf8'), /^# 2026\/2027/);
  const category = JSON.parse(await readFile(path.join(root, 'seasons', '2026-2027', 'u14g', 'index.json'), 'utf8')) as { type: string; id: string; slots: Array<{ session: string }> };
  assert.equal(category.type, 'fccn-category:0');
  assert.equal(category.id, 'season-old');
  assert.equal(category.slots[0].session, 's1');
  assert.match(await readFile(path.join(root, 'seasons', '2026-2027', 'u14g', 'content.md'), 'utf8'), /Ilan/);
  assert.equal(await readFile(path.join(root, 'components', 'equipment', 'ball.yaml'), 'utf8'), 'id: ball\n');
} finally {
  await removeTree(root);
}

console.log('migrate ok');
