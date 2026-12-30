/** Passe un espace `fccn-workspace:0` en `fccn-workspace:1`.
 *  Bibliothèque, saisons à deux niveaux, composants. Les uuid des liens forts restent. */

import { randomUUID } from 'node:crypto';
import { cp, mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { folderSlug, isUuidFolder, markdownTitle } from './exerciseFile';
import { playerIndex, PLAYER_TYPE } from './idFolders';
import { PLAYERS_DIR, seasonPlayerNames } from './catalog';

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
  await migrateIdFolders(root);
  return true;
}

async function listDirs(dir: string): Promise<string[]> {
  try {
    return (await readdir(dir, { withFileTypes: true })).filter(entry => entry.isDirectory() && !entry.name.startsWith('.')).map(entry => entry.name);
  } catch {
    return [];
  }
}

async function moveDir(from: string, to: string): Promise<boolean> {
  try {
    await rename(from, to);
    return true;
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (code !== 'EPERM' && code !== 'EACCES' && code !== 'EBUSY') throw err;
  }
  await cp(from, to, { recursive: true });
  for (let attempt = 0; attempt < 5; attempt += 1) {
    try {
      await rm(from, { recursive: true, force: true });
      return true;
    } catch {
      await new Promise(resolve => setTimeout(resolve, 50 * (attempt + 1)));
    }
  }
  return !(await exists(from));
}

async function renameToId(dir: string, id: string): Promise<{ dir: string; changed: boolean }> {
  const current = path.basename(dir);
  if (!id || current === id) return { dir, changed: false };
  const target = path.join(path.dirname(dir), id);
  if (await exists(target)) return { dir, changed: false };
  if (!(await moveDir(dir, target))) return { dir, changed: false };
  return { dir: target, changed: true };
}

async function ensureEntityId(dir: string, data: Record<string, unknown>): Promise<{ id: string; changed: boolean }> {
  const current = typeof data.id === 'string' ? data.id.trim() : '';
  if (current) return { id: current, changed: false };
  const id = randomUUID();
  data.id = id;
  await writeJson(path.join(dir, 'index.json'), data);
  return { id, changed: true };
}

async function migrateLibraryIds(root: string): Promise<boolean> {
  const library = path.join(root, 'library');
  let changed = false;
  for (const phaseName of await listDirs(library)) {
    let phaseDir = path.join(library, phaseName);
    const phase = await readJson(path.join(phaseDir, 'index.json'));
    if (!phase || phase.type !== 'fccn-phase:0') continue;
    const phaseId = await ensureEntityId(phaseDir, phase);
    changed = phaseId.changed || changed;
    for (const principleName of await listDirs(phaseDir)) {
      let principleDir = path.join(phaseDir, principleName);
      const principle = await readJson(path.join(principleDir, 'index.json'));
      if (!principle || principle.type !== 'fccn-principle:0') continue;
      const principleId = await ensureEntityId(principleDir, principle);
      changed = principleId.changed || changed;
      for (const practiceName of await listDirs(principleDir)) {
        const practiceDir = path.join(principleDir, practiceName);
        const practice = await readJson(path.join(practiceDir, 'index.json'));
        if (!practice || practice.type !== 'fccn-practice:0') continue;
        const practiceId = await ensureEntityId(practiceDir, practice);
        changed = practiceId.changed || changed;
        const moved = await renameToId(practiceDir, practiceId.id);
        changed = moved.changed || changed;
      }
      const movedPrinciple = await renameToId(principleDir, principleId.id);
      principleDir = movedPrinciple.dir;
      changed = movedPrinciple.changed || changed;
    }
    const movedPhase = await renameToId(phaseDir, phaseId.id);
    changed = movedPhase.changed || changed;
  }
  return changed;
}

async function readPlayerFolders(playersDir: string): Promise<Array<{ folder: string; id: string; name: string }>> {
  const out: Array<{ folder: string; id: string; name: string }> = [];
  for (const folder of await listDirs(playersDir)) {
    const data = await readJson(path.join(playersDir, folder, 'index.json'));
    const id = typeof data?.id === 'string' && data.id ? data.id : (isUuidFolder(folder) ? folder : '');
    const name = typeof data?.name === 'string' ? data.name : '';
    out.push({ folder, id, name });
  }
  return out;
}

async function migratePlayers(categoryDir: string): Promise<boolean> {
  let markdown = '';
  try { markdown = await readFile(path.join(categoryDir, 'content.md'), 'utf8'); } catch { return false; }
  const playersDir = path.join(categoryDir, PLAYERS_DIR);
  let changed = false;
  const stored = await readPlayerFolders(playersDir);
  const used = new Set<string>();
  for (const name of seasonPlayerNames(markdown)) {
    const slug = folderSlug(name);
    const hit = stored.find(player => !used.has(player.folder) && (
      player.folder === slug
      || folderSlug(player.name) === slug
      || player.id === slug
    ));
    if (!hit) continue;
    used.add(hit.folder);
    let playerDir = path.join(playersDir, hit.folder);
    const id = hit.id && isUuidFolder(hit.id) ? hit.id : randomUUID();
    const index = await readJson(path.join(playerDir, 'index.json'));
    if (!index || index.type !== PLAYER_TYPE || index.id !== id || index.name !== name) {
      await writeJson(path.join(playerDir, 'index.json'), playerIndex(id, name));
      changed = true;
    }
    const moved = await renameToId(playerDir, id);
    changed = moved.changed || changed;
  }
  for (const player of stored) {
    if (used.has(player.folder)) continue;
    let playerDir = path.join(playersDir, player.folder);
    const id = player.id && isUuidFolder(player.id) ? player.id : (isUuidFolder(player.folder) ? player.folder : randomUUID());
    const name = player.name || player.folder;
    const index = await readJson(path.join(playerDir, 'index.json'));
    if (!index || index.type !== PLAYER_TYPE || index.id !== id) {
      await writeJson(path.join(playerDir, 'index.json'), playerIndex(id, name));
      changed = true;
    }
    const moved = await renameToId(playerDir, id);
    changed = moved.changed || changed;
  }
  return changed;
}

async function migrateSeasonIds(root: string): Promise<boolean> {
  const seasons = path.join(root, 'seasons');
  let changed = false;
  for (const seasonName of await listDirs(seasons)) {
    let seasonDir = path.join(seasons, seasonName);
    const season = await readJson(path.join(seasonDir, 'index.json'));
    if (!season || season.type !== 'fccn-season:0') continue;
    const seasonId = await ensureEntityId(seasonDir, season);
    changed = seasonId.changed || changed;
    for (const categoryName of await listDirs(seasonDir)) {
      if (categoryName === PLAYERS_DIR) continue;
      let categoryDir = path.join(seasonDir, categoryName);
      const category = await readJson(path.join(categoryDir, 'index.json'));
      if (!category || category.type !== 'fccn-category:0') continue;
      const categoryId = await ensureEntityId(categoryDir, category);
      changed = categoryId.changed || changed;
      changed = await migratePlayers(categoryDir) || changed;
      const movedCategory = await renameToId(categoryDir, categoryId.id);
      changed = movedCategory.changed || changed;
    }
    const movedSeason = await renameToId(seasonDir, seasonId.id);
    changed = movedSeason.changed || changed;
  }
  return changed;
}

/** Renomme les dossiers library/seasons/joueurs d’après leur id. Idempotent. */
export async function migrateIdFolders(root: string): Promise<boolean> {
  const library = await migrateLibraryIds(root);
  const seasons = await migrateSeasonIds(root);
  return library || seasons;
}

/** Copie de sauvegarde puis migration. La copie est ignorée si elle existe déjà. */
export async function migrateDataRoot(root: string, today = ''): Promise<boolean> {
  const index = await readJson(path.join(root, 'index.json'));
  const yamlIndex = await exists(path.join(root, 'index.yaml'));
  if (!index && !yamlIndex) return false;
  let changed = false;
  if (index?.type === 'fccn-workspace:0') {
    const stamp = today || new Date().toISOString().slice(0, 10);
    const backup = `${root}.bak-${stamp}`;
    if (!(await exists(backup))) await cp(root, backup, { recursive: true });
    changed = await migrateWorkspace(root);
  }
  return await migrateIdFolders(root) || changed;
}

/** Retire un dossier vide laissé par un essai. Utile aux tests. */
export async function removeTree(target: string) {
  await rm(target, { recursive: true, force: true });
}
