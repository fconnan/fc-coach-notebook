import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { parse } from 'yaml';
import { profilePassword } from './auth.ts';

const USERS = 'users';

async function exists(target: string) {
  try { await readdir(target); return true; }
  catch {
    try { await readFile(target); return true; }
    catch { return false; }
  }
}

async function movePath(from: string, to: string) {
  const { rename, cp, rm: remove } = await import('node:fs/promises');
  try { await rename(from, to); }
  catch {
    await cp(from, to, { recursive: true, force: true });
    await remove(from, { recursive: true, force: true });
  }
}

/** Miroir de la migration : legacy + data/ia → data/users/ia. */
async function migrateOnce(root: string) {
  const reserved = new Set(['components', 'templates', 'styles', 'avatars', 'users', 'profiles.json', 'profiles.yaml']);
  const slugOk = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
  const users = path.join(root, USERS);
  await mkdir(users, { recursive: true });

  let flat;
  try { flat = await readdir(root, { withFileTypes: true }); }
  catch { flat = []; }
  for (const entry of flat) {
    if (!entry.isDirectory() || entry.name.startsWith('.') || reserved.has(entry.name) || !slugOk.test(entry.name)) continue;
    const from = path.join(root, entry.name);
    const to = path.join(users, entry.name);
    if (await exists(to)) continue;
    const coachLike = (await exists(path.join(from, 'library')))
      || (await exists(path.join(from, 'seasons')))
      || (await exists(path.join(from, 'index.json')));
    if (coachLike) await movePath(from, to);
  }

  const home = path.join(users, 'ia');
  const hasLegacy = await exists(path.join(root, 'library')) || await exists(path.join(root, 'seasons'));
  if (hasLegacy && !(await exists(path.join(home, 'library'))) && !(await exists(path.join(home, 'seasons')))) {
    await mkdir(home, { recursive: true });
    for (const name of ['library', 'seasons', 'index.json', 'coach.jpg', 'settings.yaml']) {
      const from = path.join(root, name);
      const to = path.join(home, name);
      if (await exists(from) && !(await exists(to))) await movePath(from, to);
    }
  }
  const cardsFile = path.join(root, 'profiles.yaml');
  if (!(await exists(cardsFile))) {
    await writeFile(cardsFile, 'ia:\n  admin: true\n');
  }
}

assert.equal(profilePassword('ia'), 'ii');
assert.equal(profilePassword('marie'), 'mm');

const root = await mkdtemp(path.join(tmpdir(), 'fccn-migrate-'));
try {
  await mkdir(path.join(root, 'library', 'phase'), { recursive: true });
  await mkdir(path.join(root, 'seasons'), { recursive: true });
  await mkdir(path.join(root, 'components'), { recursive: true });
  await writeFile(path.join(root, 'index.json'), '{"type":"fccn-workspace:1","coach":"X"}\n');
  await writeFile(path.join(root, 'library', 'phase', 'index.json'), '{"type":"fccn-phase:0"}\n');
  await migrateOnce(root);
  assert.ok(await exists(path.join(root, USERS, 'ia', 'library', 'phase')));
  assert.ok(await exists(path.join(root, USERS, 'ia', 'seasons')));
  assert.ok(await exists(path.join(root, 'components')));
  assert.equal(await exists(path.join(root, 'library')), false);
  assert.equal(await exists(path.join(root, 'ia')), false);
  const cards = parse(await readFile(path.join(root, 'profiles.yaml'), 'utf8')) as { ia?: { admin?: boolean } };
  assert.equal(cards.ia?.admin, true);

  const root2 = await mkdtemp(path.join(tmpdir(), 'fccn-migrate-flat-'));
  try {
    await mkdir(path.join(root2, 'ia', 'library'), { recursive: true });
    await writeFile(path.join(root2, 'ia', 'index.json'), '{"type":"fccn-workspace:1","coach":"Y"}\n');
    await mkdir(path.join(root2, 'components'), { recursive: true });
    await migrateOnce(root2);
    assert.ok(await exists(path.join(root2, USERS, 'ia', 'library')));
    assert.equal(await exists(path.join(root2, 'ia')), false);
  } finally {
    await rm(root2, { recursive: true, force: true });
  }

  console.log('profiles migrate ok');
} finally {
  await rm(root, { recursive: true, force: true });
}
