import { json } from '@sveltejs/kit';
import { copyFile, mkdir, readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { RequestHandler } from './$types';
import { canonicalIso, frenchDateOrder, longFrenchDate } from '$lib/workspace/calendar';
import { ACCOUNT_COOKIE, PROFILE_COOKIE, profileCookie } from '$lib/server/auth';
import {
  accountIsAdmin,
  activeProfile,
  contentRoot,
  createProfile,
  deleteProfile,
  directoryEntries,
  updateProfile,
  readAccount,
  renameProfile,
  reorderProfiles,
  requireAccount,
  requireAdmin,
  requireEdit,
  profileNames,
  readUserIndex,
  sharedRoot,
  userRoot,
  withProfile,
  writeUserIndex
} from '$lib/server/profiles';
import { migrateDataRoot } from '$lib/workspace/migrate';
import { applyExerciseDocument, folderSlug, isUuidFolder, markdownTitle, orderByIds, orderSessionIndex, orderThemeIndex, splitExerciseRecord } from '$lib/workspace/exerciseFile';
import { createPracticeDir, dropPracticeSlots, movePracticeDir } from '$lib/workspace/practiceOps';
import { movePrincipleDir } from '$lib/workspace/principleOps';
import { fillTemplate, TEMPLATE_NAMES, type TemplateName } from '$lib/workspace/templates';
import { coachName, EVALUATIONS_DIR, PLAYERS_DIR, pruneSlots, renameSeasonPlayer, REPERTOIRE_TYPE, seasonPlayerNames, SEASONS_DIR, sharedElementPrefix, THEMES_DIR, themeKey, type SeasonPlayer } from '$lib/workspace/catalog';
import { matchNamed, matchStoredPlayer, playerIndex, type StoredPlayer } from '$lib/workspace/idFolders';
import { createComponentCategory, createComponentObject, deleteComponentCategory, duplicateComponentObject, moveComponentObject } from '$lib/server/componentFiles';

function root() { return contentRoot(); }
function shared() { return sharedRoot(); }
function themesRoot() { return path.join(root(), THEMES_DIR); }
function categoriesRoot() { return path.join(themesRoot(), 'categories'); }
function seasonRoot() { return path.join(root(), SEASONS_DIR); }
function libraryRoot() { return path.join(shared(), 'components'); }

async function readIndex(): Promise<Record<string, unknown>> {
  const current = await readUserIndex(root());
  return { version: 'fccn-user:1', ...(current.coach ? { coach: current.coach } : {}) };
}

const FORBIDDEN_DIR = /[<>:"/\\|?*\u0000-\u001f]/;
const RESERVED_DIR = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i;

function directoryIssue(raw: string, kind: 'répertoire' | 'fichier'): string | null {
  const name = raw.trim();
  if (!name) return kind === 'fichier' ? 'Indique un nom de fichier.' : 'Indique un nom de répertoire.';
  if (name === '.' || name === '..' || FORBIDDEN_DIR.test(name) || /[. ]$/.test(name) || RESERVED_DIR.test(name)) {
    return `Ce nom ne peut pas être un ${kind}. Évite \\ / : * ? " < > | et les espaces ou points en fin de nom.`;
  }
  return null;
}

async function exists(target: string): Promise<boolean> {
  try {
    await stat(target);
    return true;
  } catch {
    return false;
  }
}

async function readCategories(): Promise<Array<{ id: string; name: string; audience: string; uuid: string }>> {
  try {
    const entries = await readdir(categoriesRoot(), { withFileTypes: true });
    const categories = [];
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      try {
        const info = JSON.parse(await readFile(path.join(categoriesRoot(), entry.name, 'index.json'), 'utf8')) as { type?: string; name?: string; audience?: string; id?: string };
        if (info.type && info.type !== 'fccn-category:0') continue;
        const name = info.name?.trim() ? info.name : entry.name;
        categories.push({ id: entry.name, name, audience: info.audience || '', uuid: info.id || '' });
      } catch { /* sans index.json, ce n'est pas une catégorie */ }
    }
    categories.sort((a, b) => a.name.localeCompare(b.name, 'fr'));
    return categories;
  } catch {
    return [];
  }
}

type CatalogEntry = {
  dir: string;
  absDir: string;
  data: Record<string, unknown>;
  title?: string;
};

type Slot = { date?: string; session?: string; exercises?: string[]; bilan?: string };

let catalogCache: { profile: string; data: Promise<CatalogEntry[]> } | null = null;

function invalidateCatalog() {
  catalogCache = null;
}

function isExerciseDir(rel: string): boolean {
  const parts = rel.split('/');
  return parts.length === 4 && parts[0] === THEMES_DIR;
}

async function loadCatalog(): Promise<CatalogEntry[]> {
  const out: CatalogEntry[] = [];
  async function walk(abs: string, rel: string) {
    let entries;
    try { entries = await readdir(abs, { withFileTypes: true }); }
    catch { return; }
    await Promise.all(entries.map(async entry => {
      const nextAbs = path.join(abs, entry.name);
      const nextRel = rel ? `${rel}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        if (!isExerciseDir(nextRel)) await walk(nextAbs, nextRel);
        return;
      }
      if (entry.name !== 'index.json') return;
      try {
        const data = JSON.parse(await readFile(nextAbs, 'utf8')) as Record<string, unknown>;
        let title = '';
        try { title = markdownTitle(await readFile(path.join(abs, 'content.md'), 'utf8')); } catch { /* pas de descriptif */ }
        out.push({ dir: rel, absDir: abs, data, title });
      } catch { /* index illisible */ }
    }));
  }
  await walk(root(), '');
  return out;
}

function catalog(): Promise<CatalogEntry[]> {
  const profile = activeProfile();
  if (!catalogCache || catalogCache.profile !== profile) catalogCache = { profile, data: loadCatalog() };
  return catalogCache.data;
}

function themeSession(entries: CatalogEntry[], id: string): CatalogEntry | undefined {
  return entries.find(entry => {
    if (entry.data.type !== 'fccn-principle:0' || entry.data.id !== id) return false;
    const parts = entry.dir.split('/');
    return parts.length === 3 && parts[0] === THEMES_DIR;
  });
}

function seasonsFor(_entries: CatalogEntry[], _categoryId: string): CatalogEntry[] {
  return [];
}

function slotsOf(seasons: CatalogEntry[]): Slot[] {
  return seasons.flatMap(season => Array.isArray(season.data.slots) ? season.data.slots as Slot[] : []);
}

async function readLegacySeances(id: string): Promise<Array<{ file: string; name: string; sheet: string }>> {
  if (directoryIssue(id, 'répertoire')) return [];
  try {
    const dir = path.join(categoriesRoot(), id, 'seances');
    const entries = await readdir(dir, { withFileTypes: true });
    const seances = [];
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      try {
        const data = JSON.parse(await readFile(path.join(dir, entry.name, 'index.json'), 'utf8')) as { type?: string; name?: string; sheet?: string };
        if (data.type !== 'fccn-principle:0') continue;
        seances.push({ file: entry.name, name: data.name?.trim() || entry.name, sheet: data.sheet || 'S1' });
      } catch { /* sans index.json typé, ce n'est pas une séance */ }
    }
    seances.sort((a, b) => a.sheet.localeCompare(b.sheet, 'fr', { numeric: true }) || a.name.localeCompare(b.name, 'fr'));
    return seances;
  } catch {
    return [];
  }
}

async function readSeances(id: string): Promise<Array<{ file: string; name: string; sheet: string }>> {
  if (directoryIssue(id, 'répertoire')) return [];
  const entries = await catalog();
  const slots = slotsOf(seasonsFor(entries, id));
  if (!slots.length) return readLegacySeances(id);
  const seances = slots.map(slot => {
    const sessionId = String(slot.session || '');
    const session = entries.find(entry => entry.data.type === 'fccn-principle:0' && entry.data.id === sessionId);
    const name = session?.title || (typeof session?.data.name === 'string' ? session.data.name.trim() : '');
    return { file: sessionId, name: name || sessionId, sheet: '', date: String(slot.date || '') };
  });
  seances.sort((a, b) => frenchDateOrder(a.date) - frenchDateOrder(b.date) || a.sheet.localeCompare(b.sheet, 'fr', { numeric: true }));
  return seances;
}

async function readExercisePage(dir: string): Promise<Record<string, unknown> | null> {
  try {
    const page = JSON.parse(await readFile(path.join(dir, 'index.json'), 'utf8')) as Record<string, unknown>;
    if (page.type !== 'fccn-practice:0') return null;
    let source: string | null = null;
    try { source = await readFile(path.join(dir, 'content.md'), 'utf8'); } catch { /* fiche encore dans index.json */ }
    return applyExerciseDocument(page, source);
  } catch {
    return null;
  }
}

async function readPracticesByIds(ids: string[]) {
  const wanted = new Set(ids);
  const exercises: Record<string, unknown>[] = [];
  const paths: Record<string, string> = {};
  if (!wanted.size) return { exercises, paths };
  async function walk(abs: string, rel: string) {
    let entries;
    try { entries = await readdir(abs, { withFileTypes: true }); }
    catch { return; }
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      const nextAbs = path.join(abs, entry.name);
      const nextRel = rel ? `${rel}/${entry.name}` : entry.name;
      if (isExerciseDir(nextRel)) {
        const page = await readExercisePage(nextAbs);
        const id = typeof page?.id === 'string' && page.id ? page.id : entry.name;
        if (page && wanted.has(id) && !paths[id]) {
          exercises.push({ ...page, id });
          paths[id] = nextRel;
        }
        continue;
      }
      await walk(nextAbs, nextRel);
    }
  }
  await walk(themesRoot(), THEMES_DIR);
  return { exercises, paths };
}

async function readExerciseList(absDir: string, relDir: string) {
  const found: Array<{ folder: string; page: Record<string, unknown> }> = [];
  const entries = await readdir(absDir, { withFileTypes: true });
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const page = await readExercisePage(path.join(absDir, entry.name));
    if (page) found.push({ folder: entry.name, page });
  }
  found.sort((a, b) => a.folder.localeCompare(b.folder, 'fr', { numeric: true }));
  const paths: Record<string, string> = {};
  const seen = new Set<string>();
  const exercises = found.flatMap(({ folder, page }) => {
    const id = typeof page.id === 'string' && page.id ? page.id : folder;
    if (seen.has(id)) return [];
    seen.add(id);
    paths[id] = `${relDir}/${folder}`;
    return [{ ...page, id }];
  });
  return { exercises, paths };
}

async function readTheme(entries: CatalogEntry[], sessionDir: string) {
  const themeDir = sessionDir.split('/').slice(0, 2).join('/');
  const theme = entries.find(entry => entry.dir === themeDir && entry.data.type === 'fccn-phase:0');
  let markdown = '';
  if (theme) {
    try { markdown = await readFile(path.join(theme.absDir, 'content.md'), 'utf8'); } catch { /* pas encore de descriptif */ }
  }
  return { name: theme?.title || text(theme?.data.name), markdown };
}

async function readSeance(categoryId: string, seanceId: string) {
  if (directoryIssue(categoryId, 'répertoire') || directoryIssue(seanceId, 'répertoire')) return null;
  const entries = await catalog();
  const session = themeSession(entries, seanceId);
  if (!session) return null;
  const { exercises, paths } = await readExerciseList(session.absDir, session.dir);
  let markdown = '';
  try { markdown = await readFile(path.join(session.absDir, 'content.md'), 'utf8'); } catch { /* pas encore de descriptif */ }
  return {
    seance: {
      ...session.data,
      id: String(session.data.id || seanceId),
      name: session.title || text(session.data.name) || seanceId,
      sheet: String(session.data.sheet || ''),
      date: String(session.data.date || ''),
      phase: String(session.data.phase || ''),
      principle: String(session.data.principle || ''),
      means: String(session.data.means || ''),
      markdown,
      exercises: orderByIds(exercises, session.data.exercises)
    },
    paths,
    theme: await readTheme(entries, session.dir)
  };
}

async function readInputFile(file: string): Promise<string> {
  if (!/^[\w.-]+$/.test(file)) return '';
  try { return await readFile(path.join(shared(), 'templates', 'inputs', file), 'utf8'); }
  catch { return ''; }
}

async function readTemplateFile(name: TemplateName): Promise<string> {
  return readInputFile(`${name}.md`);
}

async function markdownFrom(name: TemplateName, values: Record<string, string>): Promise<string> {
  const filled = fillTemplate(await readTemplateFile(name), values).replace(/\n+$/, '');
  const title = values.name || values.date || '';
  return `${filled || (title ? `# ${title}` : '')}\n`;
}

function seasonAbs(id: string): string | null {
  const parts = id.split('/').filter(Boolean);
  if ((parts.length !== 2 && parts.length !== 3) || parts[0] !== SEASONS_DIR) return null;
  if (parts.some(part => directoryIssue(part, 'répertoire'))) return null;
  const dir = path.resolve(root(), ...parts);
  const rel = path.relative(root(), dir);
  if (rel.startsWith('..') || path.isAbsolute(rel)) return null;
  return dir;
}

async function readStoredPlayers(absDir: string): Promise<StoredPlayer[]> {
  const stored: StoredPlayer[] = [];
  let entries;
  try { entries = await readdir(path.join(absDir, PLAYERS_DIR), { withFileTypes: true }); }
  catch { return stored; }
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const data = await readJsonAt(path.join(absDir, PLAYERS_DIR, entry.name, 'index.json'));
    const id = text(data?.id) || (isUuidFolder(entry.name) ? entry.name : '');
    stored.push({ folder: entry.name, id: id || entry.name, name: text(data?.name) });
  }
  return stored;
}

async function ensurePlayerFolder(absDir: string, name: string, stored: StoredPlayer[]): Promise<StoredPlayer> {
  const hit = matchStoredPlayer(stored, name, new Set());
  if (hit) {
    if (hit.name !== name || !isUuidFolder(hit.id) || hit.folder !== hit.id) {
      const id = isUuidFolder(hit.id) ? hit.id : crypto.randomUUID();
      const from = path.join(absDir, PLAYERS_DIR, hit.folder);
      const to = path.join(absDir, PLAYERS_DIR, id);
      await mkdir(from, { recursive: true });
      await writeFile(path.join(from, 'index.json'), JSON.stringify(playerIndex(id, name), null, 2) + '\n');
      if (hit.folder !== id && !(await exists(to))) await rename(from, to);
      hit.folder = id;
      hit.id = id;
      hit.name = name;
      return hit;
    }
    return hit;
  }
  const id = crypto.randomUUID();
  const dir = path.join(absDir, PLAYERS_DIR, id);
  await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, 'index.json'), JSON.stringify(playerIndex(id, name), null, 2) + '\n');
  const created = { folder: id, id, name };
  stored.push(created);
  return created;
}

async function seasonMarkdown(absDir: string): Promise<string> {
  try { return await readFile(path.join(absDir, 'content.md'), 'utf8'); } catch { return ''; }
}

async function listPlayers(absDir: string, markdown: string): Promise<SeasonPlayer[]> {
  const players: SeasonPlayer[] = [];
  const stored = await readStoredPlayers(absDir);
  for (const name of seasonPlayerNames(markdown)) {
    const folder = await ensurePlayerFolder(absDir, name, stored);
    const playerDir = path.join(absDir, PLAYERS_DIR, folder.folder);
    let evaluations: string[] = [];
    try {
      const files = await readdir(path.join(playerDir, EVALUATIONS_DIR));
      evaluations = files.flatMap(file => {
        const match = /^(\d{4}-\d{2}-\d{2})\.md$/.exec(file);
        return match ? [match[1]] : [];
      }).sort();
    } catch { /* pas encore d'évaluations */ }
    players.push({ id: folder.id, name, evaluations });
  }
  return players;
}

async function playerDirOf(seasonDir: string, player: string): Promise<string | null> {
  if (!player || directoryIssue(player, 'répertoire')) return null;
  const direct = path.join(seasonDir, PLAYERS_DIR, player);
  if (await exists(direct)) return direct;
  const stored = await readStoredPlayers(seasonDir);
  const hit = stored.find(item => item.id === player || item.folder === player);
  return hit ? path.join(seasonDir, PLAYERS_DIR, hit.folder) : null;
}

async function readPlayerSheet(seasonId: string, player: string, evaluation: string): Promise<Response> {
  const seasonDir = seasonAbs(seasonId);
  const playerDir = seasonDir ? await playerDirOf(seasonDir, player) : null;
  if (!playerDir) return json({ error: 'Joueur invalide.' }, { status: 400 });
  const file = evaluation
    ? canonicalIso(evaluation) === evaluation ? path.join(playerDir, EVALUATIONS_DIR, `${evaluation}.md`) : ''
    : path.join(playerDir, 'content.md');
  if (!file) return json({ error: 'Date invalide.' }, { status: 400 });
  try {
    return json({ markdown: await readFile(file, 'utf8') });
  } catch {
    return json({ error: 'Cette fiche n’existe pas.' }, { status: 404 });
  }
}

async function exerciseIdOf(dir: string): Promise<string> {
  try {
    const page = JSON.parse(await readFile(path.join(dir, 'index.json'), 'utf8')) as { id?: string };
    return String(page.id || '');
  } catch {
    return '';
  }
}

function rememberFolder(folders: Map<string, string>, id: string, name: string) {
  const current = folders.get(id);
  if (!current || (current !== id && name === id)) folders.set(id, name);
}

async function keepSchema(fromDir: string, toDir: string) {
  if (!(await exists(path.join(fromDir, 'schema.yaml'))) || await exists(path.join(toDir, 'schema.yaml'))) return;
  await mkdir(toDir, { recursive: true });
  for (const name of ['schema.yaml', 'schema.svg']) {
    if (await exists(path.join(fromDir, name))) await copyFile(path.join(fromDir, name), path.join(toDir, name));
  }
}

async function writeExercises(absDir: string, relDir: string, exercises: Array<Record<string, unknown>>) {
  const schema = await readInputFile('practice.yaml');
  const folders = new Map<string, string>();
  const entries = await readdir(absDir, { withFileTypes: true });
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    try {
      const page = JSON.parse(await readFile(path.join(absDir, entry.name, 'index.json'), 'utf8')) as { type?: string; id?: string };
      if (page.type === 'fccn-practice:0') rememberFolder(folders, page.id || entry.name, entry.name);
    } catch { /* dossier déjà absent */ }
  }
  const keep = new Set<string>();
  const paths: Record<string, string> = {};
  const used = new Set(folders.values());
  for (const page of exercises) {
    const exerciseId = String(page.id || '').trim();
    const created = !folders.has(exerciseId);
    let folder = folders.get(exerciseId);
    if (!folder) {
      folder = exerciseId;
      if (directoryIssue(folder, 'répertoire')) continue;
      used.add(folder);
    } else if (folder !== exerciseId && !directoryIssue(exerciseId, 'répertoire') && !(await exists(path.join(absDir, exerciseId)))) {
      await rename(path.join(absDir, folder), path.join(absDir, exerciseId));
      used.delete(folder);
      used.add(exerciseId);
      folders.set(exerciseId, exerciseId);
      folder = exerciseId;
    }
    keep.add(folder);
    paths[exerciseId] = `${relDir}/${folder}`;
    const exerciseDir = path.join(absDir, folder);
    await mkdir(exerciseDir, { recursive: true });
    const stored = splitExerciseRecord({ ...page, type: 'fccn-practice:0', id: exerciseId });
    await writeFile(path.join(exerciseDir, 'index.json'), JSON.stringify(stored.index, null, 2) + '\n');
    await writeFile(path.join(exerciseDir, 'content.md'), stored.document);
    if (created && schema) await writeFile(path.join(exerciseDir, 'schema.yaml'), schema);
  }
  const after = await readdir(absDir, { withFileTypes: true });
  for (const entry of after) {
    if (!entry.isDirectory() || keep.has(entry.name)) continue;
    try {
      const page = JSON.parse(await readFile(path.join(absDir, entry.name, 'index.json'), 'utf8')) as { type?: string; id?: string };
      if (page.type !== 'fccn-practice:0') continue;
      const survivor = folders.get(page.id || '');
      if (survivor && survivor !== entry.name) await keepSchema(path.join(absDir, entry.name), path.join(absDir, survivor));
      const schemaFile = path.join(absDir, entry.name, 'schema.yaml');
      const keptSchema = survivor ? path.join(absDir, survivor, 'schema.yaml') : '';
      if (await exists(schemaFile) && !(keptSchema && await exists(keptSchema))) continue;
      await rm(path.join(absDir, entry.name), { recursive: true, force: true });
    } catch { /* dossier déjà absent */ }
  }
  return paths;
}

async function readLibrary() {
  const out: Array<{ path: string; name: string; kind: 'folder' | 'yaml' | 'svg' }> = [];
  async function walk(dir: string, prefix: string[]) {
    let entries;
    try { entries = await readdir(dir, { withFileTypes: true }); }
    catch { return; }
    for (const entry of entries) {
      if (entry.name.startsWith('.')) continue;
      const next = [...prefix, entry.name];
      const itemPath = ['components', ...next].join('/');
      if (entry.isDirectory()) {
        out.push({ path: itemPath, name: entry.name, kind: 'folder' });
        await walk(path.join(dir, entry.name), next);
      } else if (/\.ya?ml$/i.test(entry.name) && entry.name !== 'palette.yaml') {
        out.push({ path: itemPath, name: entry.name, kind: 'yaml' });
      } else if (/\.svg$/i.test(entry.name)) {
        out.push({ path: itemPath, name: entry.name, kind: 'svg' });
      }
    }
  }
  await walk(libraryRoot(), []);
  out.sort((a, b) => a.path.localeCompare(b.path, 'fr'));
  return out;
}

function elementAbs(file: string): string | null {
  const parts = file.split('/').filter(Boolean);
  if ((parts[0] !== 'components' && parts[0] !== 'elements') || parts.length < 2) return null;
  if (parts.some(part => directoryIssue(part, 'fichier'))) return null;
  const abs = path.resolve(libraryRoot(), ...parts.slice(1));
  const home = path.resolve(libraryRoot());
  if (abs !== home && !abs.startsWith(home + path.sep)) return null;
  return abs;
}

function text(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function slotView(entries: CatalogEntry[], data: Record<string, unknown>) {
  return (Array.isArray(data.slots) ? data.slots as Slot[] : []).map(slot => {
    const sessionId = String(slot.session || '');
    const session = entries.find(item => item.data.type === 'fccn-principle:0' && item.data.id === sessionId);
    return {
      date: String(slot.date || ''),
      session: sessionId,
      sessionName: session?.title || text(session?.data.name) || sessionId,
      exercises: Array.isArray(slot.exercises) ? idList(slot.exercises) : undefined,
      bilan: typeof slot.bilan === 'string' ? slot.bilan : undefined
    };
  });
}

async function readBrowse() {
  const entries = await catalog();
  const seasonEntries = entries.filter(entry => entry.data.type === 'fccn-season:0' && entry.dir.split('/').length === 2 && entry.dir.startsWith(`${SEASONS_DIR}/`));
  const seasons = await Promise.all(seasonEntries.map(async entry => {
    const categories = await Promise.all(entries
      .filter(item => item.data.type === 'fccn-category:0' && item.dir.startsWith(`${entry.dir}/`) && item.dir.split('/').length === 3)
      .map(async item => {
        const markdown = await seasonMarkdown(item.absDir);
        const order = idList(entry.data.categories);
        const uuid = text(item.data.id) || item.dir.split('/')[2];
        return {
          id: uuid,
          uuid,
          name: item.title || text(item.data.name) || uuid,
          markdown,
          players: await listPlayers(item.absDir, markdown),
          slots: slotView(entries, item.data),
          order: order.indexOf(uuid)
        };
      }));
    categories.sort((a, b) => (a.order < 0 ? 999 : a.order) - (b.order < 0 ? 999 : b.order) || a.name.localeCompare(b.name, 'fr'));
    const uuid = text(entry.data.id) || entry.dir.split('/')[1];
    return {
      id: `${SEASONS_DIR}/${uuid}`,
      uuid,
      name: entry.title || text(entry.data.name) || uuid,
      markdown: await seasonMarkdown(entry.absDir),
      categories: categories.map(({ order: _order, ...category }) => category)
    };
  }));
  seasons.sort((a, b) => a.name.localeCompare(b.name, 'fr'));
  return { seasons, themes: themesOf(entries), library: await readLibrary() };
}

function legacyOrder(entry: CatalogEntry): number {
  return typeof entry.data.order === 'number' ? entry.data.order : 0;
}

function themesOf(entries: CatalogEntry[]) {
  const repertoire = entries.find(entry => entry.dir === THEMES_DIR && entry.data.type === REPERTOIRE_TYPE);
  const themes = entries.filter(entry => entry.data.type === 'fccn-phase:0' && entry.dir.split('/').length === 2 && entry.dir.startsWith(`${THEMES_DIR}/`)).map(entry => {
    const folder = entry.dir.split('/')[1];
    const id = text(entry.data.id) || folder;
    const sessions = entries
      .filter(item => item.data.type === 'fccn-principle:0' && item.dir.startsWith(`${THEMES_DIR}/${folder}/`) && item.dir.split('/').length === 3)
      .sort((a, b) => legacyOrder(a) - legacyOrder(b) || (a.title || text(a.data.name)).localeCompare(b.title || text(b.data.name), 'fr'))
      .map(item => ({
        id: text(item.data.id) || item.dir.split('/').pop() || '',
        folder: item.dir.split('/').pop() || '',
        name: item.title || text(item.data.name),
        exercises: idList(item.data.exercises).length
      }));
    return { id, name: entry.title || text(entry.data.name) || id, uuid: id, sessions: orderByIds(sessions, entry.data.sessions) };
  }).sort((a, b) => a.name.localeCompare(b.name, 'fr'));
  return orderByIds(themes, repertoire?.data.phases ?? repertoire?.data.themes, themeKey);
}

function idList(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((id): id is string => typeof id === 'string' && id !== '') : [];
}

async function writeThemeOrder(themes: string[]) {
  const orderFile = path.join(themesRoot(), 'index.json');
  let current: Record<string, unknown> = {};
  try { current = JSON.parse(await readFile(orderFile, 'utf8')) as Record<string, unknown>; } catch { /* premier ordre enregistré */ }
  await mkdir(themesRoot(), { recursive: true });
  const { themes: _dropped, phases: _phases, ...rest } = current;
  await writeFile(orderFile, JSON.stringify({ type: REPERTOIRE_TYPE, ...rest, phases: themes }, null, 2) + '\n');
}

async function writeSessionOrder(themeDir: string, sessions: string[]) {
  const orderFile = path.join(themeDir, 'index.json');
  const current = JSON.parse(await readFile(orderFile, 'utf8')) as Record<string, unknown>;
  await writeFile(orderFile, JSON.stringify({ ...current, sessions }, null, 2) + '\n');
}

const LOCKED = 'Suppression impossible : un fichier est utilisé par un autre programme.';

async function removePath(target: string): Promise<Response | null> {
  try {
    await rm(target, { recursive: true, maxRetries: 3 });
    return null;
  } catch {
    return json({ error: LOCKED }, { status: 409 });
  } finally {
    invalidateCatalog();
  }
}

async function dropSeasonRefs(sessions: Set<string>, exercises: Set<string>) {
  for (const season of (await catalog()).filter(entry => entry.data.type === 'fccn-category:0')) {
    if (!Array.isArray(season.data.slots)) continue;
    const slots = pruneSlots(season.data.slots as Slot[], sessions, exercises);
    if (slots) await writeFile(path.join(season.absDir, 'index.json'), JSON.stringify({ ...season.data, slots }, null, 2) + '\n');
  }
  invalidateCatalog();
}

async function exerciseDir(sessionDir: string, id: string): Promise<string> {
  for (const entry of await readdir(sessionDir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const dir = path.join(sessionDir, entry.name);
    if (await exerciseIdOf(dir) === id) return dir;
  }
  return '';
}

async function listDirNames(dir: string): Promise<string[]> {
  try {
    return (await readdir(dir, { withFileTypes: true })).filter(entry => entry.isDirectory()).map(entry => entry.name);
  } catch {
    return [];
  }
}

async function heading(absDir: string, data: Record<string, unknown>): Promise<string> {
  const stored = text(data.name).trim();
  if (stored) return stored;
  try { return markdownTitle(await readFile(path.join(absDir, 'content.md'), 'utf8')); }
  catch { return ''; }
}

async function readJsonAt(filePath: string): Promise<Record<string, unknown> | null> {
  try { return JSON.parse(await readFile(filePath, 'utf8')) as Record<string, unknown>; }
  catch { return null; }
}

type SessionHit = {
  id: string;
  folder: string;
  name: string;
  audience: string;
  phase: string;
  abs: string;
  rel: string;
  themeFolder: string;
  data: Record<string, unknown>;
};

async function scanThemes(): Promise<{ themes: ReturnType<typeof themesOf>; sessions: SessionHit[] }> {
  const [repertoire, folders] = await Promise.all([
    readJsonAt(path.join(themesRoot(), 'index.json')),
    listDirNames(themesRoot())
  ]);
  const entries: CatalogEntry[] = [];
  if (repertoire) entries.push({ dir: THEMES_DIR, absDir: themesRoot(), data: repertoire, title: await heading(themesRoot(), repertoire) });
  const sessions: SessionHit[] = [];
  await Promise.all(folders.map(async folder => {
    const abs = path.join(themesRoot(), folder);
    const data = await readJsonAt(path.join(abs, 'index.json'));
    if (!data || data.type !== 'fccn-phase:0') return;
    entries.push({ dir: `${THEMES_DIR}/${folder}`, absDir: abs, data, title: await heading(abs, data) });
    const names = await listDirNames(abs);
    await Promise.all(names.map(async name => {
      const sessionAbs = path.join(abs, name);
      const session = await readJsonAt(path.join(sessionAbs, 'index.json'));
      if (!session || session.type !== 'fccn-principle:0') return;
      const rel = `${THEMES_DIR}/${folder}/${name}`;
      const title = await heading(sessionAbs, session);
      entries.push({ dir: rel, absDir: sessionAbs, data: session, title });
      sessions.push({
        id: text(session.id) || name,
        folder: name,
        name: title,
        audience: text(session.audience),
        phase: text(session.phase),
        abs: sessionAbs,
        rel,
        themeFolder: text(data.id) || folder,
        data: session
      });
    }));
  }));
  return { themes: themesOf(entries), sessions };
}

async function scanSeasons(sessions: SessionHit[]) {
  const names = await listDirNames(seasonRoot());
  const byId = new Map(sessions.map(session => [session.id, session.name]));
  const seasons = [];
  for (const name of names) {
    const abs = path.join(seasonRoot(), name);
    const data = await readJsonAt(path.join(abs, 'index.json'));
    if (data?.type !== 'fccn-season:0') continue;
    const categories = [];
    for (const cat of await listDirNames(abs)) {
      const catAbs = path.join(abs, cat);
      const catData = await readJsonAt(path.join(catAbs, 'index.json'));
      if (catData?.type !== 'fccn-category:0') continue;
      const markdown = await seasonMarkdown(catAbs);
      const slots = (Array.isArray(catData.slots) ? catData.slots as Slot[] : []).map(slot => {
        const sessionId = String(slot.session || '');
        return {
          date: String(slot.date || ''),
          session: sessionId,
          sessionName: byId.get(sessionId) || sessionId,
          exercises: Array.isArray(slot.exercises) ? idList(slot.exercises) : undefined,
          bilan: typeof slot.bilan === 'string' ? slot.bilan : undefined
        };
      });
      const uuid = text(catData.id) || cat;
      categories.push({
        id: uuid,
        uuid,
        name: await heading(catAbs, catData),
        markdown,
        players: await listPlayers(catAbs, markdown),
        slots
      });
    }
    const order = idList(data.categories);
    categories.sort((a, b) => {
      const left = order.indexOf(a.uuid);
      const right = order.indexOf(b.uuid);
      return (left < 0 ? 999 : left) - (right < 0 ? 999 : right) || a.name.localeCompare(b.name, 'fr');
    });
    const uuid = text(data.id) || name;
    seasons.push({
      id: `${SEASONS_DIR}/${uuid}`,
      uuid,
      name: await heading(abs, data),
      markdown: await seasonMarkdown(abs),
      categories
    });
  }
  return seasons.sort((a, b) => a.name.localeCompare(b.name, 'fr'));
}

async function readView(pathname: string) {
  const index = await readIndex();
  const trainer = { name: coachName(index.coach), folder: path.basename(root()) };
  const parts = pathname.split('/').filter(Boolean);
  if (parts[0] === 'season') parts[0] = 'seasons';
  if (parts[0] === 'library') parts[0] = 'repertoire';
  if (!parts.length || (parts[0] !== 'seasons' && parts[0] !== 'repertoire')) return { trainer };
  const scanned = await scanThemes();
  if (parts[0] === 'repertoire') {
    const theme = parts[1] ? matchNamed(scanned.themes, parts[1]) : undefined;
    const session = parts[2] && theme
      ? matchNamed(theme.sessions, parts[2])
      : parts[2]
        ? scanned.sessions.find(item => item.id === parts[2] || item.folder === parts[2] || folderSlug(item.name) === parts[2])
        : undefined;
    const sessionHit = session ? scanned.sessions.find(item => item.id === session.id) : undefined;
    let opened = null;
    if (sessionHit) {
      const { exercises, paths } = await readExerciseList(sessionHit.abs, sessionHit.rel);
      let markdown = '';
      try { markdown = await readFile(path.join(sessionHit.abs, 'content.md'), 'utf8'); } catch { /* pas de descriptif */ }
      const themeEntry = scanned.themes.find(item => item.id === sessionHit.themeFolder);
      let themeMarkdown = '';
      if (themeEntry) {
        const themeAbs = (await catalog()).find(entry => entry.data.type === 'fccn-phase:0' && (entry.data.id === themeEntry.id || entry.dir === `${THEMES_DIR}/${themeEntry.id}`))?.absDir;
        if (themeAbs) {
          try { themeMarkdown = await readFile(path.join(themeAbs, 'content.md'), 'utf8'); } catch { /* pas de descriptif */ }
        }
      }
      opened = {
        seance: {
          ...sessionHit.data,
          id: sessionHit.id,
          name: sessionHit.name || sessionHit.id,
          sheet: text(sessionHit.data.sheet),
          date: text(sessionHit.data.date),
          phase: text(sessionHit.data.phase),
          principle: text(sessionHit.data.principle),
          means: text(sessionHit.data.means),
          markdown,
          exercises: orderByIds(exercises, sessionHit.data.exercises)
        },
        paths,
        theme: { name: themeEntry?.name || '', markdown: themeMarkdown }
      };
    }
    const missing = parts[1] && !theme
      ? 'Cette phase n’existe plus.'
      : parts[2] && !session
        ? 'Ce principe n’existe plus.'
        : '';
    return { trainer, themes: scanned.themes, session: opened, missing };
  }
  const seasons = await scanSeasons(scanned.sessions);
  const season = parts[1]
    ? matchNamed(seasons, parts[1], item => item.uuid || item.id)
      || seasons.find(item => item.categories.some(category => category.uuid === parts[1] || category.id === parts[1] || folderSlug(category.name) === parts[1]))
    : undefined;
  const category = season && parts[2]
    ? matchNamed(season.categories, parts[2])
    : season?.categories.find(item => item.uuid === parts[1] || item.id === parts[1] || folderSlug(item.name) === parts[1]);
  const dated = Boolean(category && parts[2] && matchNamed(season?.categories || [], parts[2])?.id === category.id);
  const tail = dated ? parts.slice(3) : parts.slice(2);
  const playerMode = tail[0] === 'players';
  const dateToken = playerMode ? '' : (tail[0] || '');
  const slot = dateToken ? category?.slots.find(item => item.date === dateToken) : undefined;
  const session = slot ? scanned.sessions.find(item => item.id === slot.session) : undefined;
  let opened = null;
  if (season && session) {
    const { exercises, paths } = await readExerciseList(session.abs, session.rel);
    let markdown = '';
    try { markdown = await readFile(path.join(session.abs, 'content.md'), 'utf8'); } catch { /* pas de descriptif */ }
    const themeEntry = scanned.themes.find(item => item.id === session.themeFolder);
    let themeMarkdown = '';
    if (themeEntry) {
      const themeAbs = (await catalog()).find(entry => entry.data.type === 'fccn-phase:0' && entry.data.id === themeEntry.id)?.absDir;
      if (themeAbs) {
        try { themeMarkdown = await readFile(path.join(themeAbs, 'content.md'), 'utf8'); } catch { /* pas de descriptif */ }
      }
    }
    opened = {
      seance: {
        ...session.data,
        id: session.id,
        name: session.name || session.id,
        sheet: text(session.data.sheet),
        date: text(session.data.date),
        phase: text(session.data.phase),
        principle: text(session.data.principle),
        means: text(session.data.means),
        markdown,
        exercises: orderByIds(exercises, session.data.exercises)
      },
      paths,
      theme: { name: themeEntry?.name || '', markdown: themeMarkdown }
    };
  }
  const playerStem = playerMode ? (tail[1] || '') : '';
  const player = category?.players.find(item => item.id === playerStem || folderSlug(item.name) === playerStem);
  const knownPlayer = Boolean(player);
  const evalDate = playerMode ? (tail[2] || '') : '';
  const missing = parts[1] && !season
    ? 'Cette saison n’existe plus.'
    : parts[2] && !category
      ? 'Cette catégorie n’existe plus.'
    : knownPlayer && evalDate && !player?.evaluations.includes(evalDate)
      ? `Cette évaluation ne fait plus partie du suivi de ${player?.name || playerStem}.`
    : playerStem && category && !knownPlayer
      ? `Ce joueur ne fait plus partie de la catégorie « ${category.name} ».`
    : dateToken && category && !slot
      ? `Cette date ne fait plus partie du calendrier de « ${category.name} ».`
      : '';
  return {
    trainer,
    seasons,
    themes: session ? scanned.themes.filter(item => item.id === session.themeFolder) : [],
    session: opened,
    missing
  };
}

export const GET: RequestHandler = async ({ url, cookies }) => {
  for (const name of await profileNames()) await migrateDataRoot(userRoot(name));
  const sheet = url.searchParams.get('markdown');
  if (sheet != null) {
    const parts = sheet.split('/').filter(Boolean);
    if (!parts.length || parts.some(part => directoryIssue(part, 'répertoire'))) return json({ error: 'Chemin invalide.' }, { status: 400 });
    const abs = path.resolve(root(), ...parts, 'content.md');
    const home = path.resolve(root());
    if (abs !== home && !abs.startsWith(home + path.sep)) return json({ error: 'Chemin invalide.' }, { status: 400 });
    try { return json({ markdown: await readFile(abs, 'utf8') }); }
    catch { return json({ markdown: '' }); }
  }
  const template = url.searchParams.get('template');
  if (template === 'practice.yaml') return json({ markdown: await readInputFile('practice.yaml') });
  if (template && (TEMPLATE_NAMES as readonly string[]).includes(template)) {
    return json({ markdown: await readTemplateFile(template as TemplateName) });
  }
  const player = url.searchParams.get('player');
  const seasonId = url.searchParams.get('season');
  if (player && seasonId) return readPlayerSheet(seasonId, player, url.searchParams.get('evaluation') || '');
  const view = url.searchParams.get('view');
  if (view != null) return json(await readView(view));
  const category = url.searchParams.get('category');
  const seance = url.searchParams.get('seance');
  if (category && seance) {
    const loaded = await readSeance(category, seance);
    return json({ seance: loaded?.seance ?? null, paths: loaded?.paths ?? {}, theme: loaded?.theme ?? { name: '', markdown: '' } });
  }
  const practices = url.searchParams.get('practices');
  if (practices != null) {
    const ids = practices.split(',').map(id => id.trim()).filter(Boolean);
    return json(await readPracticesByIds(ids));
  }
  if (category) return json({ seances: await readSeances(category) });
  const index = await readIndex();
  delete index.folder;
  const browse = await readBrowse();
  const account = await readAccount(cookies.get(ACCOUNT_COOKIE));
  const profile = activeProfile();
  const canEdit = Boolean(account && (account === profile || await accountIsAdmin(account)));
  let accountThemes = browse.themes;
  if (account && account !== profile) {
    accountThemes = await withProfile(account, async () => (await readBrowse()).themes);
    invalidateCatalog();
  } else if (!account) {
    accountThemes = [];
  }
  return json({
    ...index,
    folder: path.basename(root()),
    categories: await readCategories(),
    ...browse,
    account,
    profile,
    directory: await directoryEntries(),
    canEdit,
    accountThemes
  });
};

const READ_TYPES = new Set(['use']);

export const POST: RequestHandler = async (event) => {
  try {
    return await postWorkspace(event);
  } finally {
    invalidateCatalog();
  }
};

const postWorkspace: RequestHandler = async ({ request, cookies, url }) => {
  invalidateCatalog();
  const body = await request.json() as {
    type?: string;
    explicit?: boolean;
    id?: string;
    name?: string;
    category?: string;
    sheet?: string;
    date?: string;
    nextDate?: string;
    bilan?: string;
    phase?: string;
    principle?: string;
    means?: string;
    exercises?: Array<Record<string, unknown>>;
    zone?: string;
    from?: string;
    to?: string;
    season?: string;
    session?: string;
    theme?: string;
    themes?: unknown;
    sessions?: unknown;
    domain?: string;
    kind?: string;
    dir?: string;
    markdown?: string;
    player?: string;
    file?: string;
    profile?: string;
    slug?: string;
    schema?: string;
    color?: string;
    password?: string;
    admin?: boolean;
    ids?: string[];
    prefix?: string;
    folder?: string;
  };

  if (body.type === 'use') {
    const asked = String(body.profile || body.name || '').trim();
    const names = (await directoryEntries()).map(item => item.id);
    if (!asked || !names.includes(asked)) return json({ error: 'Coach introuvable.' }, { status: 404 });
    cookies.set(PROFILE_COOKIE, asked, profileCookie(url));
    return json({ profile: asked });
  }
  if (body.type === 'create-profile') {
    try {
      await requireAdmin(cookies.get(ACCOUNT_COOKIE));
      const id = await createProfile(String(body.slug || body.id || ''), String(body.name || ''));
      return json({ id });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Création impossible.';
      const status = message.includes('administrateur') || message.includes('Connexion') ? 403 : 400;
      return json({ error: message }, { status });
    }
  }
  if (body.type === 'rename-profile') {
    try {
      await requireAdmin(cookies.get(ACCOUNT_COOKIE));
      const id = await renameProfile(String(body.from || ''), String(body.to || body.slug || ''), String(body.name || ''));
      const account = await readAccount(cookies.get(ACCOUNT_COOKIE));
      if (account === String(body.from || '')) cookies.set(ACCOUNT_COOKIE, id, profileCookie(url));
      if (activeProfile() === String(body.from || '')) cookies.set(PROFILE_COOKIE, id, profileCookie(url));
      return json({ id });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Renommage impossible.';
      return json({ error: message }, { status: message.includes('administrateur') || message.includes('Connexion') ? 403 : 400 });
    }
  }
  if (body.type === 'update-profile') {
    try {
      await requireAdmin(cookies.get(ACCOUNT_COOKIE));
      const from = String(body.id || body.profile || '').trim();
      const asked = String(body.slug || body.to || from).trim();
      let id = from;
      if (asked.toLocaleLowerCase('fr') !== from) {
        id = await renameProfile(from, asked, body.name != null ? String(body.name) : '');
        const account = await readAccount(cookies.get(ACCOUNT_COOKIE));
        if (account === from) cookies.set(ACCOUNT_COOKIE, id, profileCookie(url));
        if (activeProfile() === from) cookies.set(PROFILE_COOKIE, id, profileCookie(url));
      }
      await updateProfile(id, {
        name: body.name != null ? String(body.name) : undefined,
        color: body.color != null ? String(body.color) : undefined,
        password: body.password != null ? String(body.password) : undefined,
        admin: typeof body.admin === 'boolean' ? body.admin : undefined
      });
      return json({ id });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Enregistrement impossible.';
      return json({ error: message }, { status: message.includes('administrateur') || message.includes('Connexion') ? 403 : 400 });
    }
  }
  if (body.type === 'reorder-profiles') {
    try {
      await requireAdmin(cookies.get(ACCOUNT_COOKIE));
      await reorderProfiles(Array.isArray(body.ids) ? body.ids.map(id => String(id)) : []);
      return json({ ok: true });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Réordonnancement impossible.';
      return json({ error: message }, { status: message.includes('administrateur') || message.includes('Connexion') ? 403 : 400 });
    }
  }
  if (body.type === 'delete-profile') {
    try {
      await requireAdmin(cookies.get(ACCOUNT_COOKIE));
      const id = String(body.profile || body.id || '').trim();
      await deleteProfile(id);
      const account = await readAccount(cookies.get(ACCOUNT_COOKIE));
      if (account === id) cookies.delete(ACCOUNT_COOKIE, profileCookie(url));
      return json({ ok: true });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Suppression impossible.';
      return json({ error: message }, { status: message.includes('administrateur') || message.includes('Connexion') ? 403 : 400 });
    }
  }
  if (body.type === 'duplicate-practice') {
    try {
      const account = await requireAccount(cookies.get(ACCOUNT_COOKIE));
      const sourceSession = themeSession(await catalog(), String(body.from || body.session || '').trim());
      if (!sourceSession) return json({ error: 'Ce principe source n’existe pas.' }, { status: 404 });
      const practiceId = String(body.id || '').trim();
      if (!practiceId) return json({ error: 'Procédé invalide.' }, { status: 400 });
      const folders = new Map<string, string>();
      for (const entry of await readdir(sourceSession.absDir, { withFileTypes: true })) {
        if (!entry.isDirectory()) continue;
        try {
          const page = JSON.parse(await readFile(path.join(sourceSession.absDir, entry.name, 'index.json'), 'utf8')) as { type?: string; id?: string };
          if (page.type === 'fccn-practice:0' && page.id) folders.set(page.id, entry.name);
        } catch { /* ignore */ }
      }
      const folder = folders.get(practiceId);
      if (!folder) return json({ error: 'Ce procédé n’existe pas.' }, { status: 404 });
      const markdown = await readFile(path.join(sourceSession.absDir, folder, 'content.md'), 'utf8');
      let schema = '';
      try { schema = await readFile(path.join(sourceSession.absDir, folder, 'schema.yaml'), 'utf8'); } catch { schema = await readInputFile('practice.yaml'); }
      const targetId = String(body.to || body.principle || '').trim();
      const targetRoot = userRoot(account);
      const targetAbs = await (async () => {
        const themeWalk = async () => {
          const themes = path.join(targetRoot, THEMES_DIR);
          for (const phase of await listDirNames(themes)) {
            for (const principle of await listDirNames(path.join(themes, phase))) {
              const abs = path.join(themes, phase, principle);
              try {
                const data = JSON.parse(await readFile(path.join(abs, 'index.json'), 'utf8')) as { type?: string; id?: string };
                if (data.type === 'fccn-principle:0' && data.id === targetId) return abs;
              } catch { /* ignore */ }
            }
          }
          return '';
        };
        return themeWalk();
      })();
      if (!targetAbs) return json({ error: 'Ce principe destination n’existe pas.' }, { status: 404 });
      const created = await createPracticeDir(targetAbs, String(body.markdown || markdown), schema || await readInputFile('practice.yaml'));
      invalidateCatalog();
      return json(created);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Copie impossible.';
      if (message === 'titre') return json({ error: 'Le texte commence par un titre.' }, { status: 400 });
      return json({ error: message }, { status: message.includes('Connexion') ? 403 : 500 });
    }
  }

  const LIBRARY_TYPES = new Set(['library', 'delete-library', 'component-category', 'delete-component-category', 'component-object', 'duplicate-component', 'move-component']);
  if (LIBRARY_TYPES.has(String(body.type || ''))) {
    try { await requireAdmin(cookies.get(ACCOUNT_COOKIE)); }
    catch (error) {
      const message = error instanceof Error ? error.message : 'Réservé à l’administrateur';
      return json({ error: message }, { status: 403 });
    }
  } else if (!READ_TYPES.has(String(body.type || ''))) {
    try { await requireEdit(cookies.get(ACCOUNT_COOKIE)); }
    catch (error) {
      const message = error instanceof Error ? error.message : 'Lecture seule';
      return json({ error: message }, { status: 403 });
    }
  }

  if (body.type === 'save-slot-exercises') {
    if (body.explicit !== true) return json({ ok: false });
    const date = String(body.date || '').trim();
    const session = String(body.session || '').trim();
    const seasonKey = String(body.season || '').trim();
    if ((!session && !date) || !seasonKey) return json({ error: 'Séance introuvable.' }, { status: 400 });
    const season = (await catalog()).find(entry => entry.data.type === 'fccn-category:0' && (entry.dir === seasonKey || entry.data.id === seasonKey));
    if (!season) return json({ error: 'Cette catégorie n’existe pas.' }, { status: 404 });
    const slots = Array.isArray(season.data.slots) ? season.data.slots as Slot[] : [];
    const exercises = idList(body.exercises);
    let found = false;
    for (const slot of slots) {
      if (date ? String(slot.date || '') !== date : String(slot.session || '') !== session) continue;
      slot.exercises = exercises;
      found = true;
    }
    if (!found) return json({ error: 'Cette date n’existe pas.' }, { status: 404 });
    season.data.slots = slots;
    await writeFile(path.join(season.absDir, 'index.json'), JSON.stringify(season.data, null, 2) + '\n');
    return json({ ok: true });
  }
  if (body.type === 'save-slot-bilan') {
    if (body.explicit !== true) return json({ ok: false });
    const date = String(body.date || '').trim();
    const seasonKey = String(body.season || '').trim();
    if (!date || !seasonKey) return json({ error: 'Séance introuvable.' }, { status: 400 });
    const season = (await catalog()).find(entry => entry.data.type === 'fccn-category:0' && (entry.dir === seasonKey || entry.data.id === seasonKey));
    if (!season) return json({ error: 'Cette catégorie n’existe pas.' }, { status: 404 });
    const slots = Array.isArray(season.data.slots) ? season.data.slots as Slot[] : [];
    const slot = slots.find(item => String(item.date || '') === date);
    if (!slot) return json({ error: 'Cette date n’existe pas.' }, { status: 404 });
    const bilan = String(body.bilan || '').replace(/\r\n/g, '\n').replace(/\n+$/, '');
    if (bilan) slot.bilan = `${bilan}\n`;
    else delete slot.bilan;
    season.data.slots = slots;
    await writeFile(path.join(season.absDir, 'index.json'), JSON.stringify(season.data, null, 2) + '\n');
    invalidateCatalog();
    return json({ ok: true });
  }
  if (body.type === 'save-session-markdown') {
    if (body.explicit !== true) return json({ ok: false });
    const id = String(body.id || '').trim();
    if (directoryIssue(id, 'répertoire')) return json({ error: 'Répertoire invalide.' }, { status: 400 });
    const session = themeSession(await catalog(), id);
    if (!session) return json({ error: 'Cette séance n’existe pas.' }, { status: 404 });
    const text = String(body.markdown || '').replace(/\r\n/g, '\n').replace(/\n+$/, '') + '\n';
    await writeFile(path.join(session.absDir, 'content.md'), text);
    return json({ ok: true, folder: path.basename(session.absDir) });
  }
  if (body.type === 'category' || body.type === 'seance') {
    return json({ error: 'Les catégories ne font plus partie du répertoire.' }, { status: 410 });
  }
  if (body.type === 'save-seance') {
    if (body.explicit !== true) return json({ id: String(body.id || ''), paths: {} });
    const category = String(body.category || '').trim();
    const id = String(body.id || '').trim();
    if (directoryIssue(id, 'répertoire') || (category && directoryIssue(category, 'répertoire'))) {
      return json({ error: 'Répertoire invalide.' }, { status: 400 });
    }
    const entries = await catalog();
    const session = themeSession(entries, id);
    if (session) {
      await writeFile(path.join(session.absDir, 'index.json'), JSON.stringify(orderSessionIndex({
        ...session.data,
        exercises: (body.exercises || []).map(page => String(page.id || '')).filter(Boolean)
      }), null, 2) + '\n');
      const paths = await writeExercises(session.absDir, session.dir, body.exercises || []);
      return json({ id, paths });
    }
    return json({ error: 'Cette séance n’existe pas.' }, { status: 404 });
  }
  if (body.type === 'season') {
    const markdown = String(body.markdown || '');
    const title = markdown.trim() ? markdownTitle(markdown) : String(body.name || '').trim();
    const issue = title ? null : 'Le texte commence par un titre.';
    if (issue) return json({ error: issue }, { status: 400 });
    const id = crypto.randomUUID();
    const dir = path.join(seasonRoot(), id);
    await mkdir(dir, { recursive: true });
    await writeFile(path.join(dir, 'index.json'), JSON.stringify({
      type: 'fccn-season:0',
      id,
      categories: []
    }, null, 2) + '\n');
    const text = markdown.trim() ? markdown.replace(/\r\n/g, '\n').replace(/\n+$/, '') + '\n' : await markdownFrom('season', { name: title });
    await writeFile(path.join(dir, 'content.md'), text);
    return json({ id: `${SEASONS_DIR}/${id}`, name: title });
  }
  if (body.type === 'delete-season') {
    const seasonDir = seasonAbs(String(body.id || ''));
    if (!seasonDir || !(await exists(path.join(seasonDir, 'index.json')))) return json({ error: 'Cette saison n’existe pas.' }, { status: 404 });
    return await removePath(seasonDir) || json({ ok: true });
  }
  if (body.type === 'delete-theme') {
    const entries = await catalog();
    const id = String(body.id || '').trim();
    const theme = themesOf(entries).find(item => item.id === id || item.uuid === id);
    const themeEntry = entries.find(entry => entry.data.type === 'fccn-phase:0' && (entry.data.id === theme?.id || entry.dir.split('/')[1] === id));
    if (!theme || !themeEntry) return json({ error: 'Ce thème n’existe pas.' }, { status: 404 });
    const failed = await removePath(themeEntry.absDir);
    if (failed) return failed;
    await writeThemeOrder(themesOf(entries).filter(item => item.id !== id).map(themeKey));
    await dropSeasonRefs(new Set(theme.sessions.map(session => session.id)), new Set());
    return json({ ok: true });
  }
  if (body.type === 'delete-session') {
    const entries = await catalog();
    const theme = themesOf(entries).find(item => item.id === String(body.theme || '').trim() || item.uuid === String(body.theme || '').trim());
    const session = theme?.sessions.find(item => item.id === String(body.id || '').trim());
    const sessionEntry = session ? themeSession(entries, session.id) : undefined;
    const themeEntry = theme ? entries.find(entry => entry.data.type === 'fccn-phase:0' && entry.data.id === theme.id) : undefined;
    if (!theme || !session || !sessionEntry || !themeEntry) return json({ error: 'Cette séance n’existe pas.' }, { status: 404 });
    const failed = await removePath(sessionEntry.absDir);
    if (failed) return failed;
    await writeSessionOrder(themeEntry.absDir, theme.sessions.filter(item => item.id !== session.id).map(item => item.id));
    await dropSeasonRefs(new Set([session.id]), new Set());
    return json({ ok: true });
  }
  if (body.type === 'move-session') {
    const entries = await catalog();
    const from = themesOf(entries).find(item => item.id === String(body.theme || '').trim() || item.uuid === String(body.theme || '').trim());
    const to = themesOf(entries).find(item => item.id === String(body.to || '').trim() || item.uuid === String(body.to || '').trim());
    const session = from?.sessions.find(item => item.id === String(body.id || '').trim());
    const fromEntry = from ? entries.find(entry => entry.data.type === 'fccn-phase:0' && entry.data.id === from.id) : undefined;
    const toEntry = to ? entries.find(entry => entry.data.type === 'fccn-phase:0' && entry.data.id === to.id) : undefined;
    if (!from || !to || !session || !fromEntry || !toEntry || from.id === to.id) return json({ error: 'Déplacement impossible.' }, { status: 400 });
    try {
      const moved = await movePrincipleDir(fromEntry.absDir, toEntry.absDir, session.id);
      invalidateCatalog();
      return json(moved);
    } catch (error) {
      if (error instanceof Error && error.message === 'absent') return json({ error: 'Ce principe n’existe pas.' }, { status: 404 });
      return json({ error: 'Déplacement impossible.' }, { status: 500 });
    }
  }
  if (body.type === 'delete-exercise') {
    const session = themeSession(await catalog(), String(body.session || '').trim());
    const id = String(body.id || '').trim();
    if (!session || !id) return json({ error: 'Cet exercice n’existe pas.' }, { status: 404 });
    const dir = await exerciseDir(session.absDir, id);
    const failed = dir ? await removePath(dir) : null;
    if (failed) return failed;
    const exercises = idList(session.data.exercises).filter(item => item !== id);
    await writeFile(path.join(session.absDir, 'index.json'), JSON.stringify(orderSessionIndex({ ...session.data, exercises }), null, 2) + '\n');
    await dropSeasonRefs(new Set(), new Set([id]));
    return json({ ok: true });
  }
  if (body.type === 'delete-library') {
    const file = elementAbs(String(body.file || ''));
    if (!file || !(await exists(file))) return json({ error: 'Cet élément n’existe pas.' }, { status: 404 });
    return await removePath(file) || json({ ok: true });
  }
  if (body.type === 'slot') {
    const season = String(body.season || '').trim();
    const parts = season.split('/');
    if (parts.length !== 3 || parts[0] !== SEASONS_DIR || parts.some(part => directoryIssue(part, 'répertoire'))) {
      return json({ error: 'Catégorie invalide.' }, { status: 400 });
    }
    const date = String(body.date || '').trim();
    const session = String(body.session || '').trim();
    if (!date || !session) return json({ error: 'Indique la date et le principe.' }, { status: 400 });
    const entries = await catalog();
    const found = entries.find(entry => entry.dir === season && entry.data.type === 'fccn-category:0');
    if (!found) return json({ error: 'Cette catégorie n’existe pas.' }, { status: 404 });
    if (!themeSession(entries, session)) {
      return json({ error: 'Cette séance n’existe pas.' }, { status: 400 });
    }
    const slots = Array.isArray(found.data.slots) ? found.data.slots as Slot[] : [];
    if (slots.some(slot => slot.date === date)) return json({ error: 'Cette date existe déjà.' }, { status: 409 });
    slots.push({ date, session });
    found.data.slots = slots;
    await writeFile(path.join(found.absDir, 'index.json'), JSON.stringify(found.data, null, 2) + '\n');
    return json({ id: season });
  }
  if (body.type === 'update-slot') {
    const season = String(body.season || '').trim();
    const from = String(body.date || '').trim();
    const nextDate = String(body.nextDate || '').trim();
    const session = String(body.session || '').trim();
    const parts = season.split('/');
    if (parts.length !== 3 || parts[0] !== SEASONS_DIR || !from) return json({ error: 'Catégorie invalide.' }, { status: 400 });
    const entries = await catalog();
    const found = entries.find(entry => entry.dir === season && entry.data.type === 'fccn-category:0');
    if (!found) return json({ error: 'Cette catégorie n’existe pas.' }, { status: 404 });
    const slots = Array.isArray(found.data.slots) ? found.data.slots as Slot[] : [];
    const slot = slots.find(item => item.date === from);
    if (!slot) return json({ error: 'Cette date n’existe pas.' }, { status: 404 });
    if (nextDate && nextDate !== from && slots.some(item => item.date === nextDate)) return json({ error: 'Cette date existe déjà.' }, { status: 409 });
    if (session && session !== String(slot.session || '')) {
      if (!themeSession(entries, session)) return json({ error: 'Ce principe n’existe pas.' }, { status: 400 });
      slot.session = session;
      slot.exercises = [];
    }
    if (nextDate) slot.date = nextDate;
    found.data.slots = slots;
    await writeFile(path.join(found.absDir, 'index.json'), JSON.stringify(found.data, null, 2) + '\n');
    return json({ ok: true, date: slot.date });
  }
  if (body.type === 'category-create') {
    const seasonKey = String(body.season || '').trim();
    const markdown = String(body.markdown || '');
    const title = markdown.trim() ? markdownTitle(markdown) : String(body.name || '').trim();
    const seasonDir = seasonAbs(seasonKey);
    if (!seasonDir || seasonKey.split('/').length !== 2) return json({ error: 'Saison invalide.' }, { status: 400 });
    const issue = title ? null : 'Le texte commence par un titre.';
    if (issue) return json({ error: issue }, { status: 400 });
    const entries = await catalog();
    const seasonEntry = entries.find(entry => entry.data.type === 'fccn-season:0' && (entry.dir === seasonKey || entry.data.id === seasonKey.split('/').pop()));
    if (!seasonEntry) return json({ error: 'Cette saison n’existe pas.' }, { status: 404 });
    const id = crypto.randomUUID();
    const dir = path.join(seasonEntry.absDir, id);
    await mkdir(dir, { recursive: true });
    await writeFile(path.join(dir, 'index.json'), JSON.stringify({ type: 'fccn-category:0', id, slots: [] }, null, 2) + '\n');
    const text = markdown.trim() ? markdown.replace(/\r\n/g, '\n').replace(/\n+$/, '') + '\n' : await markdownFrom('category', { name: title });
    await writeFile(path.join(dir, 'content.md'), text);
    const categories = idList(seasonEntry.data.categories);
    seasonEntry.data.categories = [...categories, id];
    await writeFile(path.join(seasonEntry.absDir, 'index.json'), JSON.stringify(seasonEntry.data, null, 2) + '\n');
    return json({ id, name: title });
  }
  if (body.type === 'coach') {
    const name = String(body.name || '').trim();
    await writeUserIndex(root(), name);
    return json({ ok: true });
  }
  if (body.type === 'rename-player') {
    const seasonDir = seasonAbs(String(body.season || ''));
    const contentPath = seasonDir ? path.join(seasonDir, 'content.md') : '';
    if (!contentPath || !(await exists(contentPath))) return json({ error: 'Saison invalide.' }, { status: 400 });
    const currentId = String(body.player || '').trim();
    if (!currentId || directoryIssue(currentId, 'répertoire')) return json({ error: 'Joueur invalide.' }, { status: 400 });
    const label = String(body.name || '').trim();
    const slug = folderSlug(label);
    if (!slug) return json({ error: 'Indique un nom.' }, { status: 400 });
    const markdown = await readFile(contentPath, 'utf8');
    const listed = await listPlayers(seasonDir!, markdown);
    const current = listed.find(player => player.id === currentId);
    if (!current) return json({ error: 'Ce joueur n’existe pas.' }, { status: 404 });
    const renamed = renameSeasonPlayer(markdown, current.name, label);
    if (renamed == null) return json({ error: 'Ce joueur n’existe pas.' }, { status: 404 });
    if (folderSlug(current.name) !== slug && listed.some(player => player.id !== currentId && folderSlug(player.name) === slug)) {
      return json({ error: 'Ce joueur existe déjà.' }, { status: 409 });
    }
    const playerDir = await playerDirOf(seasonDir!, currentId);
    if (playerDir) await writeFile(path.join(playerDir, 'index.json'), JSON.stringify(playerIndex(current.id, label), null, 2) + '\n');
    await writeFile(contentPath, renamed);
    return json({ id: current.id });
  }
  if (body.type === 'save-player-markdown') {
    if (body.explicit !== true) return json({ ok: false });
    const seasonDir = seasonAbs(String(body.season || ''));
    const playerDir = seasonDir ? await playerDirOf(seasonDir, String(body.player || '')) : null;
    if (!playerDir) return json({ error: 'Ce joueur n’existe pas.' }, { status: 404 });
    const text = String(body.markdown || '').replace(/\r\n/g, '\n').replace(/\n+$/, '') + '\n';
    await mkdir(playerDir, { recursive: true });
    await writeFile(path.join(playerDir, 'content.md'), text);
    return json({ ok: true, id: String(body.player || path.basename(playerDir)) });
  }
  if (body.type === 'evaluation') {
    const seasonDir = seasonAbs(String(body.season || ''));
    const playerDir = seasonDir ? await playerDirOf(seasonDir, String(body.player || '')) : null;
    const listed = seasonDir ? await listPlayers(seasonDir, await seasonMarkdown(seasonDir)) : [];
    if (!playerDir || !listed.some(player => player.id === String(body.player || ''))) return json({ error: 'Ce joueur n’existe pas.' }, { status: 404 });
    const date = canonicalIso(String(body.date || ''));
    if (!date) return json({ error: 'Date invalide.' }, { status: 400 });
    const evaluationFile = path.join(playerDir, EVALUATIONS_DIR, `${date}.md`);
    if (await exists(evaluationFile)) return json({ error: 'Cette date existe déjà.' }, { status: 409 });
    await mkdir(path.dirname(evaluationFile), { recursive: true });
    await writeFile(evaluationFile, await markdownFrom('evaluation', { date: longFrenchDate(date) }));
    return json({ date });
  }
  if (body.type === 'save-evaluation') {
    if (body.explicit !== true) return json({ ok: false });
    const seasonDir = seasonAbs(String(body.season || ''));
    const playerDir = seasonDir ? await playerDirOf(seasonDir, String(body.player || '')) : null;
    const date = canonicalIso(String(body.date || ''));
    if (!playerDir || !date) return json({ error: 'Évaluation invalide.' }, { status: 400 });
    const listed = await listPlayers(seasonDir!, await seasonMarkdown(seasonDir!));
    if (!listed.some(player => player.id === String(body.player || ''))) return json({ error: 'Ce joueur n’existe pas.' }, { status: 404 });
    const current = path.join(playerDir, EVALUATIONS_DIR, `${date}.md`);
    const text = String(body.markdown || '').replace(/\r\n/g, '\n').replace(/\n+$/, '') + '\n';
    const nextDate = canonicalIso(markdownTitle(text)) || date;
    const target = path.join(playerDir, EVALUATIONS_DIR, `${nextDate}.md`);
    const currentExists = await exists(current);
    if (!currentExists && await exists(target)) return json({ error: 'Cette date existe déjà.' }, { status: 409 });
    if (currentExists && nextDate !== date && await exists(target)) return json({ error: 'Cette date existe déjà.' }, { status: 409 });
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, text);
    if (nextDate !== date && currentExists) await rm(current, { force: true });
    return json({ ok: true, date: nextDate });
  }
  if (body.type === 'save-season-markdown') {
    if (body.explicit !== true) return json({ ok: false });
    const id = String(body.id || '').trim();
    const entries = await catalog();
    const season = entries.find(entry => (entry.data.type === 'fccn-season:0' && entry.dir.split('/').length === 2 || entry.data.type === 'fccn-category:0' && entry.dir.split('/').length === 3) && entry.dir.startsWith(`${SEASONS_DIR}/`) && (entry.dir === id || entry.dir.split('/').pop() === id || entry.data.id === id));
    if (!season) return json({ error: 'Cette saison n’existe pas.' }, { status: 404 });
    const text = String(body.markdown || '').replace(/\r\n/g, '\n').replace(/\n+$/, '') + '\n';
    await writeFile(path.join(season.absDir, 'content.md'), text);
    return json({ ok: true, folder: path.basename(season.absDir) });
  }
  if (body.type === 'save-theme-markdown') {
    if (body.explicit !== true) return json({ ok: false });
    const id = String(body.id || '').trim();
    const entries = await catalog();
    const theme = entries.find(entry => entry.data.type === 'fccn-phase:0' && entry.dir.split('/').length === 2 && entry.dir.startsWith(`${THEMES_DIR}/`) && (entry.dir.split('/')[1] === id || entry.data.id === id));
    if (!theme) return json({ error: 'Ce thème n’existe pas.' }, { status: 404 });
    const text = String(body.markdown || '').replace(/\r\n/g, '\n').replace(/\n+$/, '') + '\n';
    await writeFile(path.join(theme.absDir, 'content.md'), text);
    return json({ ok: true, folder: path.basename(theme.absDir) });
  }
  if (body.type === 'theme') {
    const markdown = String(body.markdown || '');
    const name = markdown.trim() ? markdownTitle(markdown) : String(body.name || '').trim();
    if (!name) return json({ error: 'Le texte commence par un titre.' }, { status: 400 });
    const listed = themesOf(await catalog()).map(themeKey);
    const themeId = crypto.randomUUID();
    const dir = path.join(themesRoot(), themeId);
    if (await exists(dir)) return json({ error: 'Ce répertoire existe déjà.' }, { status: 409 });
    await mkdir(dir, { recursive: true });
    await writeFile(path.join(dir, 'index.json'), JSON.stringify(orderThemeIndex({ type: 'fccn-phase:0', id: themeId, sessions: [] }), null, 2) + '\n');
    const text = markdown.trim() ? markdown.replace(/\r\n/g, '\n').replace(/\n+$/, '') + '\n' : await markdownFrom('phase', { name });
    await writeFile(path.join(dir, 'content.md'), text);
    await writeThemeOrder([...listed, themeId]);
    return json({ id: themeId, name });
  }
  if (body.type === 'order-themes') {
    await writeThemeOrder(idList(body.themes));
    return json({ ok: true });
  }
  if (body.type === 'order-sessions') {
    const theme = String(body.theme || '').trim();
    const themeEntry = (await catalog()).find(entry => entry.data.type === 'fccn-phase:0' && (entry.data.id === theme || entry.dir.split('/')[1] === theme));
    if (!themeEntry) return json({ error: 'Ce thème n’existe pas.' }, { status: 404 });
    await writeSessionOrder(themeEntry.absDir, idList(body.sessions));
    return json({ ok: true });
  }
  if (body.type === 'order-exercises') {
    const session = themeSession(await catalog(), String(body.id || '').trim());
    if (!session) return json({ error: 'Cette séance n’existe pas.' }, { status: 404 });
    await writeFile(path.join(session.absDir, 'index.json'), JSON.stringify(orderSessionIndex({ ...session.data, exercises: idList(body.exercises) }), null, 2) + '\n');
    return json({ ok: true });
  }
  if (body.type === 'session') {
    const theme = String(body.theme || '').trim();
    const markdown = String(body.markdown || '');
    const name = markdown.trim() ? markdownTitle(markdown) : String(body.name || '').trim();
    if (!name) return json({ error: 'Le texte commence par un titre.' }, { status: 400 });
    const themeEntry = (await catalog()).find(entry => entry.data.type === 'fccn-phase:0' && (entry.data.id === theme || entry.dir.split('/')[1] === theme));
    if (!themeEntry) return json({ error: 'Cette phase n’existe pas.' }, { status: 404 });
    const listed = themesOf(await catalog()).find(item => item.id === themeEntry.data.id)?.sessions.map(session => session.id) || [];
    const sessionId = crypto.randomUUID();
    const dir = path.join(themeEntry.absDir, sessionId);
    if (await exists(dir)) return json({ error: 'Ce répertoire existe déjà.' }, { status: 409 });
    await mkdir(dir, { recursive: true });
    await writeFile(path.join(dir, 'index.json'), JSON.stringify(orderSessionIndex({
      type: 'fccn-principle:0',
      id: sessionId,
      exercises: []
    }), null, 2) + '\n');
    const text = markdown.trim() ? markdown.replace(/\r\n/g, '\n').replace(/\n+$/, '') + '\n' : await markdownFrom('principle', { name });
    await writeFile(path.join(dir, 'content.md'), text);
    await writeSessionOrder(themeEntry.absDir, [...listed, sessionId]);
    return json({ id: sessionId, name, folder: sessionId });
  }
  if (body.type === 'create-practice') {
    try {
      const account = await requireAccount(cookies.get(ACCOUNT_COOKIE));
      const sessionId = String(body.session || '').trim();
      const session = await withProfile(account, async () => themeSession(await catalog(), sessionId));
      if (!session) return json({ error: 'Ce principe n’existe pas.' }, { status: 404 });
      const created = await createPracticeDir(session.absDir, String(body.markdown || ''), await readInputFile('practice.yaml'));
      invalidateCatalog();
      return json(created);
    } catch (error) {
      if (error instanceof Error && error.message === 'titre') return json({ error: 'Le texte commence par un titre.' }, { status: 400 });
      const message = error instanceof Error ? error.message : 'Enregistrement impossible.';
      if (message.includes('Connexion')) return json({ error: message }, { status: 403 });
      return json({ error: 'Enregistrement impossible.' }, { status: 500 });
    }
  }
  if (body.type === 'move-exercise') {
    const entries = await catalog();
    const from = themeSession(entries, String(body.from || '').trim());
    const to = themeSession(entries, String(body.to || '').trim());
    const id = String(body.id || '').trim();
    if (!from || !to || !id || from.data.id === to.data.id) return json({ error: 'Déplacement impossible.' }, { status: 400 });
    try {
      const moved = await movePracticeDir(from.absDir, to.absDir, id);
      let removed = 0;
      for (const season of entries) {
        if (season.data.type !== 'fccn-category:0' || !Array.isArray(season.data.slots)) continue;
        const next = dropPracticeSlots(season.data.slots as Slot[], String(from.data.id || ''), id);
        if (!next.removed) continue;
        removed += next.removed;
        season.data.slots = next.slots;
        await writeFile(path.join(season.absDir, 'index.json'), JSON.stringify(season.data, null, 2) + '\n');
      }
      invalidateCatalog();
      return json({ ...moved, removed });
    } catch (error) {
      if (error instanceof Error && error.message === 'absent') return json({ error: 'Cet exercice n’existe pas.' }, { status: 404 });
      return json({ error: 'Déplacement impossible.' }, { status: 500 });
    }
  }
  if (body.type === 'component-category') {
    const created = await createComponentCategory(String(body.folder || body.name || ''), String(body.name || ''), String(body.prefix || ''));
    if ('error' in created) return json({ error: created.error }, { status: created.status });
    return json(created);
  }
  if (body.type === 'delete-component-category') {
    const removed = await deleteComponentCategory(String(body.folder || body.name || ''));
    if ('error' in removed) return json({ error: removed.error }, { status: removed.status });
    return json(removed);
  }
  if (body.type === 'component-object') {
    const created = await createComponentObject(String(body.folder || ''), String(body.name || ''));
    if ('error' in created) return json({ error: created.error }, { status: created.status });
    return json(created);
  }
  if (body.type === 'duplicate-component') {
    const copied = await duplicateComponentObject(String(body.file || ''));
    if ('error' in copied) return json({ error: copied.error }, { status: copied.status });
    return json(copied);
  }
  if (body.type === 'move-component') {
    const moved = await moveComponentObject(String(body.file || ''), String(body.folder || body.to || ''));
    if ('error' in moved) return json({ error: moved.error }, { status: moved.status });
    return json(moved);
  }
  if (body.type === 'library') {
    const kind = String(body.kind || '').trim();
    let name = String(body.name || '').trim();
    const nameIssue = directoryIssue(name, kind === 'folder' ? 'répertoire' : 'fichier');
    if (nameIssue) return json({ error: nameIssue }, { status: 400 });
    if (kind !== 'folder' && kind !== 'yaml' && kind !== 'svg') return json({ error: 'Type invalide.' }, { status: 400 });
    const dirParts = String(body.dir || '').split('/').filter(Boolean);
    if (dirParts.some(part => directoryIssue(part, 'répertoire'))) return json({ error: 'Dossier invalide.' }, { status: 400 });
    const dir = path.resolve(libraryRoot(), ...dirParts);
    const home = path.resolve(libraryRoot());
    if (dir !== home && !dir.startsWith(home + path.sep)) return json({ error: 'Dossier invalide.' }, { status: 400 });
    if (dirParts.length && !(await exists(dir))) return json({ error: 'Ce dossier n’existe pas.' }, { status: 404 });
    if (kind !== 'folder' && !name.includes('.')) {
      const entries = await readdir(dir, { withFileTypes: true });
      const files = entries.filter(entry => entry.isFile() && /\.(ya?ml|svg)$/i.test(entry.name)).map(entry => entry.name);
      const prefix = sharedElementPrefix(files);
      if (prefix) name = `${prefix}.${name}`;
    }
    if (kind !== 'folder' && !name.includes('.')) return json({ error: 'Le nom est un chemin pointé, par exemple object.plot.' }, { status: 400 });
    const ext = kind === 'yaml' ? 'yaml' : 'svg';
    const target = kind === 'folder' ? path.join(dir, name) : path.join(dir, `${name}.${ext}`);
    if (await exists(target)) return json({ error: kind === 'folder' ? 'Ce dossier existe déjà.' : 'Ce fichier existe déjà.' }, { status: 409 });
    await mkdir(dir, { recursive: true });
    if (kind === 'folder') {
      await mkdir(target, { recursive: true });
      return json({ path: path.relative(root(), target).replaceAll('\\', '/') });
    }
    const yaml = `version: fccn-schema:1\n`;
    if (kind === 'yaml') {
      await writeFile(target, yaml, 'utf8');
    } else {
      await writeFile(target, '<svg xmlns="http://www.w3.org/2000/svg" viewBox="-1 -1 2 2">\n</svg>\n', 'utf8');
    }
    return json({ path: path.relative(root(), target).replaceAll('\\', '/') });
  }
  return json({ error: 'Requête inconnue.' }, { status: 400 });
};

export const PUT: RequestHandler = async () => {
  const current = await readIndex();
  const coach = coachName(current.coach);
  await writeUserIndex(root(), coach);
  return json({ version: 'fccn-user:1', ...(coach ? { coach } : {}), folder: path.basename(root()), categories: await readCategories() });
};
