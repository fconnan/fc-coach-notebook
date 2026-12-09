/** Passe un espace `fccn-workspace:0` en `fccn-workspace:1`.
 *  Bibliothèque, saisons à deux niveaux, composants. Les uuid des liens forts restent. */

import { randomUUID } from 'node:crypto';
import { cp, mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { folderSlug, markdownTitle } from './exerciseFile';

export const WORKSPACE_V1 = 'fccn-workspace:1';

const TYPE_MAP: Record<string, string> = {
  'fccn-repertoire:0': 'fccn-library:0',
  'fccn-theme:0': 'fccn-phase:0',
  'fccn-session:0': 'fccn-principle:0',
  'fccn-exercise:0': 'fccn-practice:0'
};

export interface SeasonSplit {
  seasonTitle: string;
  seasonSlug: string;
  categoryTitle: string;
  categorySlug: string;
}

/** Année et catégorie lues dans le titre et la ligne « Catégorie ». */
export function seasonSplit(markdown: string, folder: string): SeasonSplit {
  const title = markdownTitle(markdown) || folder;
  const year = /(\d{4})\s*\/\s*(\d{4})/.exec(title);
  const categoryLine = markdown.split(/\r?\n/)
    .map(line => /^-\s*Cat[eé]gorie\s*:\s*(.+?)\s*$/i.exec(line.trim()))
    .find((match): match is RegExpExecArray => Boolean(match));
  const seasonTitle = year ? `${year[1]}/${year[2]}` : title;
  let categoryTitle = categoryLine?.[1]?.trim() || '';
  if (!categoryTitle && year) categoryTitle = title.replace(year[0], '').trim();
  if (!categoryTitle) categoryTitle = title;
  const seasonSlug = folderSlug(seasonTitle) || folder;
  let categorySlug = folderSlug(categoryTitle) || 'categorie';
  if (categorySlug === seasonSlug) categorySlug = `${categorySlug}-categorie`;
  return { seasonTitle, seasonSlug, categoryTitle, categorySlug };
}

/** Remplace le premier titre et retire la ligne de catégorie. */
export function categoryMarkdown(markdown: string, categoryTitle: string): string {
  const lines = markdown.replace(/^\uFEFF/, '').split(/\r?\n/);
  let titled = false;
  const kept = lines.flatMap(line => {
    if (!titled && /^#\s+/.test(line)) {
      titled = true;
      return [`# ${categoryTitle}`];
    }
    if (/^-\s*Cat[eé]gorie\s*:/i.test(line.trim())) return [];
    return [line];
  });
  if (!titled) kept.unshift(`# ${categoryTitle}`, '');
  return `${kept.join('\n').replace(/\s+$/, '')}\n`;
}

async function exists(target: string): Promise<boolean> {
  try {
    await readFile(target);
    return true;
  } catch {
    try {
      await readdir(target);
      return true;
    } catch {
      return false;
    }
  }
}

async function readJson(file: string): Promise<Record<string, unknown> | null> {
  try {
    return JSON.parse(await readFile(file, 'utf8')) as Record<string, unknown>;
  } catch {
    return null;
  }
}

async function writeJson(file: string, data: Record<string, unknown>) {
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, `${JSON.stringify(data, null, 2)}\n`);
}

async function retypeTree(dir: string) {
  let names: string[] = [];
  try { names = await readdir(dir); } catch { return; }
  const index = path.join(dir, 'index.json');
  const data = await readJson(index);
  if (data && typeof data.type === 'string' && TYPE_MAP[data.type]) {
    data.type = TYPE_MAP[data.type];
    if (data.type === 'fccn-library:0' && Array.isArray(data.themes) && !Array.isArray(data.phases)) {
      data.phases = data.themes;
      delete data.themes;
    }
    await writeJson(index, data);
  }
  for (const name of names) {
    if (name.startsWith('.')) continue;
    const child = path.join(dir, name);
    try {
      if ((await readdir(child)).length >= 0) await retypeTree(child);
    } catch { /* fichier */ }
  }
}

async function uniqueDir(parent: string, slug: string): Promise<string> {
  let name = slug || 'dossier';
  let n = 2;
  while (await exists(path.join(parent, name))) {
    name = `${slug}-${n}`;
    n += 1;
  }
  return name;
}

async function splitSeasons(root: string) {
  const seasons = path.join(root, 'seasons');
  let names: string[] = [];
  try { names = await readdir(seasons); } catch { return; }
  const pending: Array<{ from: string; split: SeasonSplit; data: Record<string, unknown>; markdown: string }> = [];
  for (const name of names) {
    if (name.startsWith('__mig')) continue;
    const dir = path.join(seasons, name);
    const data = await readJson(path.join(dir, 'index.json'));
    if (!data || data.type !== 'fccn-season:0' || !Array.isArray(data.slots)) continue;
    let markdown = '';
    try { markdown = await readFile(path.join(dir, 'content.md'), 'utf8'); } catch { /* sans texte */ }
    const staged = path.join(seasons, `__mig-${name}`);
    await rename(dir, staged);
    pending.push({ from: staged, split: seasonSplit(markdown, name), data, markdown });
  }
  const grouped = new Map<string, typeof pending>();
  for (const item of pending) {
    const list = grouped.get(item.split.seasonSlug) || [];
    list.push(item);
    grouped.set(item.split.seasonSlug, list);
  }
  for (const [slug, items] of grouped) {
    const seasonDir = path.join(seasons, slug);
    await mkdir(seasonDir, { recursive: true });
    const categoryIds: string[] = [];
    for (const item of items) {
      const categoryName = await uniqueDir(seasonDir, item.split.categorySlug);
      const categoryDir = path.join(seasonDir, categoryName);
      await rename(item.from, categoryDir);
      const id = typeof item.data.id === 'string' && item.data.id ? item.data.id : randomUUID();
      categoryIds.push(id);
      const { slots } = item.data;
      await writeJson(path.join(categoryDir, 'index.json'), { type: 'fccn-category:0', id, slots });
      await writeFile(path.join(categoryDir, 'content.md'), categoryMarkdown(item.markdown, item.split.categoryTitle));
    }
    await writeFile(path.join(seasonDir, 'content.md'), `# ${items[0].split.seasonTitle}\n`);
    await writeJson(path.join(seasonDir, 'index.json'), {
      type: 'fccn-season:0',
      id: randomUUID(),
      categories: categoryIds
    });
  }
}

async function moveComponents(root: string) {
  const from = path.join(root, 'elements');
  const to = path.join(root, 'components');
  if (await exists(from) && !(await exists(to))) await rename(from, to);
  const home = await exists(to) ? to : '';
  if (!home) return;
  const pairs: Array<[string, string]> = [['objects', 'equipment'], ['shapes', 'setups']];
  for (const [oldName, nextName] of pairs) {
    const source = path.join(home, oldName);
    const target = path.join(home, nextName);
    if (await exists(source) && !(await exists(target))) await rename(source, target);
  }
}

/** Migre `root` si son index est encore en version 0. Renvoie true quand quelque chose a changé. */
export async function migrateWorkspace(root: string): Promise<boolean> {
  const indexPath = path.join(root, 'index.json');
  const index = await readJson(indexPath);
  if (!index || index.type === WORKSPACE_V1) return false;
  if (index.type !== 'fccn-workspace:0') return false;
  const themes = path.join(root, 'themes');
  const library = path.join(root, 'library');
  if (await exists(themes) && !(await exists(library))) await rename(themes, library);
  if (await exists(library)) await retypeTree(library);
  await splitSeasons(root);
  await moveComponents(root);
  index.type = WORKSPACE_V1;
  await writeJson(indexPath, index);
  return true;
}

/** Copie de sauvegarde puis migration. La copie est ignorée si elle existe déjà. */
export async function migrateDataRoot(root: string, today = ''): Promise<boolean> {
  const index = await readJson(path.join(root, 'index.json'));
  if (!index || index.type !== 'fccn-workspace:0') return false;
  const stamp = today || new Date().toISOString().slice(0, 10);
  const backup = `${root}.bak-${stamp}`;
  if (!(await exists(backup))) await cp(root, backup, { recursive: true });
  return migrateWorkspace(root);
}

/** Retire un dossier vide laissé par un essai. Utile aux tests. */
export async function removeTree(target: string) {
  await rm(target, { recursive: true, force: true });
}
