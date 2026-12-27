import { cp, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { orderThemeIndex } from './exerciseFile';

/** Déplace le dossier du principe. L'uuid ne change pas. */
export async function movePrincipleDir(fromDir: string, toDir: string, id: string): Promise<{ folder: string }> {
  const source = await principleFolder(fromDir, id);
  if (!source) throw new Error('absent');
  const folder = id;
  const dest = path.join(toDir, folder);
  await moveDir(path.join(fromDir, source), dest);
  await rewriteSessions(fromDir, ids => ids.filter(item => item !== id));
  await rewriteSessions(toDir, ids => ids.includes(id) ? ids : [...ids, id]);
  return { folder };
}

async function principleFolder(dir: string, id: string): Promise<string | null> {
  const entries = await readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    try {
      const page = JSON.parse(await readFile(path.join(dir, entry.name, 'index.json'), 'utf8')) as { id?: string };
      if (page.id === id) return entry.name;
    } catch { /* dossier sans index */ }
  }
  return null;
}

async function rewriteSessions(dir: string, change: (ids: string[]) => string[]) {
  const file = path.join(dir, 'index.json');
  const index = JSON.parse(await readFile(file, 'utf8')) as Record<string, unknown>;
  const current = Array.isArray(index.sessions) ? index.sessions.filter((item): item is string => typeof item === 'string') : [];
  await writeFile(file, JSON.stringify(orderThemeIndex({ ...index, sessions: change(current) }), null, 2) + '\n');
}

async function moveDir(from: string, to: string) {
  try {
    await rename(from, to);
    return;
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (code !== 'EPERM' && code !== 'EACCES' && code !== 'EBUSY') throw err;
  }
  await cp(from, to, { recursive: true });
  await rm(from, { recursive: true, force: true });
}
