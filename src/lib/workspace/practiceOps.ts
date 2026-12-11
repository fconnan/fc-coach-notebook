import { mkdir, readdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { freeSlug, markdownTitle, orderSessionIndex } from './exerciseFile';

export interface PracticeSlot {
  session?: string;
  exercises?: string[];
}

/** Crée un procédé à la fin du principe et renvoie son uuid. */
export async function createPracticeDir(sessionDir: string, markdown: string, schema: string): Promise<{ id: string; folder: string }> {
  const title = markdownTitle(markdown);
  if (!title) throw new Error('titre');
  const names = (await readdir(sessionDir, { withFileTypes: true })).filter(entry => entry.isDirectory()).map(entry => entry.name);
  const folder = freeSlug(title, names);
  const id = crypto.randomUUID();
  const dir = path.join(sessionDir, folder);
  await mkdir(dir);
  const text = markdown.replace(/\r\n/g, '\n').replace(/\n+$/, '') + '\n';
  await writeFile(path.join(dir, 'index.json'), JSON.stringify({ type: 'fccn-practice:0', id }, null, 2) + '\n');
  await writeFile(path.join(dir, 'content.md'), text);
  if (schema) await writeFile(path.join(dir, 'schema.yaml'), schema);
  await rewriteExercises(sessionDir, ids => [...ids, id]);
  return { id, folder };
}

/** Déplace le dossier du procédé. L'uuid ne change pas. */
export async function movePracticeDir(fromDir: string, toDir: string, id: string): Promise<{ folder: string }> {
  const source = await practiceFolder(fromDir, id);
  if (!source) throw new Error('absent');
  let title = source;
  try { title = markdownTitle(await readFile(path.join(fromDir, source, 'content.md'), 'utf8')) || source; } catch { /* le titre reste le dossier */ }
  const taken = (await readdir(toDir, { withFileTypes: true })).filter(entry => entry.isDirectory()).map(entry => entry.name);
  const folder = freeSlug(title, taken);
  await rename(path.join(fromDir, source), path.join(toDir, folder));
  await rewriteExercises(fromDir, ids => ids.filter(item => item !== id));
  await rewriteExercises(toDir, ids => [...ids, id]);
  return { folder };
}

/** Retire le procédé des créneaux du principe quitté. Les autres principes ne changent pas. */
export function dropPracticeSlots<T extends PracticeSlot>(slots: T[], principleId: string, practiceId: string): { slots: T[]; removed: number } {
  let removed = 0;
  const next = slots.map(slot => {
    if (String(slot.session || '') !== principleId) return slot;
    if (!Array.isArray(slot.exercises) || !slot.exercises.includes(practiceId)) return slot;
    removed += 1;
    return { ...slot, exercises: slot.exercises.filter(item => item !== practiceId) };
  });
  return { slots: next, removed };
}

async function practiceFolder(dir: string, id: string): Promise<string | null> {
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

async function rewriteExercises(dir: string, change: (ids: string[]) => string[]) {
  const file = path.join(dir, 'index.json');
  const index = JSON.parse(await readFile(file, 'utf8')) as Record<string, unknown>;
  const current = Array.isArray(index.exercises) ? index.exercises.filter((item): item is string => typeof item === 'string') : [];
  await writeFile(file, JSON.stringify(orderSessionIndex({ ...index, exercises: change(current) }), null, 2) + '\n');
}
