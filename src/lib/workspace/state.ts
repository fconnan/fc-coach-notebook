import { get, writable } from 'svelte/store';
import { parse } from 'yaml';
import { idbGet, idbSet } from '$lib/storage/idb';
import {
  currentPageId,
  isDirty,
  migratePage,
  pages,
  selectedIds,
  showNotes,
  tacticName,
  type Page
} from '$lib/stores/workspace';
import {
  CATEGORY_TYPE,
  EXERCISE_TYPE,
  ODS_NAME,
  PRODUCT,
  SEANCE_TYPE,
  WORKSPACE_TYPE,
  blankExercise,
  directoryNameIssue,
  emptyTrainer,
  isWorkspaceIndex,
  slug,
  type CategoryInfo,
  type SeanceFile,
  type SeanceHeader,
  type TrainerInfo
} from './model';
import { canonicalIso, frenchDateOrder, longFrenchDate } from './calendar';
import { applyExerciseDocument, folderSlug, isUuidFolder, markdownTitle, orderByIds, orderSessionIndex, orderThemeIndex, parseExerciseDocument, splitExerciseRecord } from './exerciseFile';
import { matchNamed, matchStoredPlayer, playerIndex, slugOf, type StoredPlayer } from './idFolders';
import { fillTemplate, readPracticeSchema, readTemplate, type TemplateName } from './templates';
import {
  coachName,
  COACH_IMAGE,
  doorOf,
  EVALUATIONS_DIR,
  PLAYER_IMAGE,
  PLAYERS_DIR,
  pruneSlots,
  renameSeasonPlayer,
  seasonPlayerNames,
  SEASONS_DIR,
  THEMES_DIR,
  REPERTOIRE_TYPE,
  PHASE_TYPE,
  CATEGORY_TYPE as SEASON_CATEGORY_TYPE,
  findCategory,
  elementRel,
  withElementPrefix,
  themeKey,
  type LibraryFileKind,
  type LibraryItem,
  type SeasonInfo,
  type CategoryInfo as SeasonCategory,
  type SeasonPlayer,
  type ThemeInfo,
  type WorkspaceArea,
  type WorkspaceDoor
} from './catalog';
import { settingsPage } from '$lib/schema/viewStyles';
import { armAddress, bindAddress, currentAddress, followAddress, parseAddress, publishAddress, type AddressTarget } from './address';
import { confirmLeaveEditors } from './editorLeave';
import { account, accountAdmin, accountThemes, applyProfilePayload, canEdit, selectViewedProfile, viewedProfile } from './profiles';
import type { CoachCard } from './profiles';
import { newUuid } from '$lib/utils/uuid';

const HANDLE_KEY = 'workspace_dir';
const CURSOR_KEY = 'fctactics_ws_cursor';

type Dir = FileSystemDirectoryHandle & {
  entries: () => AsyncIterable<[string, FileSystemHandle]>;
};

export interface SeanceRef {
  file: string;
  name: string;
  sheet: string;
  date?: string;
}

export type WorkspaceScreen = 'gate' | 'home' | 'category' | 'seance' | 'practice' | 'exercise';

export interface WorkspaceCursor {
  categoryId: string;
  seanceFile: string;
  exerciseId: string;
  showNotes: boolean;
  folderName: string;
  screen?: WorkspaceScreen;
  area?: WorkspaceArea | '';
  door?: WorkspaceDoor | '';
  item?: string;
  child?: string;
}

export const workspaceOpen = writable(false);
export const workspaceWritable = writable(false);
export const needsPermission = writable(false);
export const folderLabel = writable('');
export const screen = writable<WorkspaceScreen>('home');
export const restoring = writable(true);
export const catalogReady = writable(false);
export const workspaceError = writable<string | null>(null);
export const trainer = writable<TrainerInfo>(emptyTrainer());
export const categories = writable<CategoryInfo[]>([]);
export const categoryInfo = writable<CategoryInfo | null>(null);
export const seanceList = writable<SeanceRef[]>([]);
export const seanceFile = writable<string | null>(null);
export const exercisePaths = writable<Record<string, string>>({});
export const seanceHeader = writable<SeanceHeader>(emptyHeader());
export const sessionTheme = writable<{ name: string; markdown: string }>({ name: '', markdown: '' });
export const seasonSelection = writable<string[] | null>(null);
/** La prochaine séance datée ouverte entre dans le choix des procédés. */
export const editSeasonOnOpen = writable(false);
export const seasons = writable<SeasonInfo[]>([]);
export const themes = writable<ThemeInfo[]>([]);
export const libraryItems = writable<LibraryItem[]>([]);
export const libraryDraft = writable<{ path: string; kind: Extract<LibraryFileKind, 'yaml' | 'svg'>; source: string } | null>(null);
export const portraitUrl = writable('');
export const navDoor = writable<WorkspaceDoor | ''>('');
/** Coach affiché dans le chemin. Vide : la liste des coachs. */
export const navCoach = writable('');
export const navArea = writable<WorkspaceArea | ''>('');
export const navItem = writable('');
export const navChild = writable('');
export const navLeaf = writable('');
export const navPlayer = writable('');

let root: Dir | null = null;
let ready = false;
let applying = false;
let saving = false;
let savePending = false;

function emptyHeader(): SeanceHeader {
  return { id: '', name: '', sheet: 'S1', date: '', phase: '', principle: '', means: '' };
}

function asDir(handle: Dir): Dir & {
  queryPermission?: (o: { mode: 'readwrite' }) => Promise<PermissionState>;
  requestPermission?: (o: { mode: 'readwrite' }) => Promise<PermissionState>;
} {
  return handle;
}

async function permitted(handle: Dir, ask: boolean): Promise<boolean> {
  const dir = asDir(handle);
  const opts = { mode: 'readwrite' as const };
  let perm: PermissionState = 'prompt';
  try { perm = (await dir.queryPermission?.(opts)) || 'prompt'; } catch { perm = 'prompt'; }
  if (perm !== 'granted' && ask) {
    try { perm = (await dir.requestPermission?.(opts)) || 'prompt'; } catch { return false; }
  }
  if (perm === 'granted') return true;
  try {
    await handle.getFileHandle('index.yaml');
    return true;
  } catch { /* ancien index */ }
  try {
    await handle.getFileHandle('index.json');
    return true;
  } catch {
    return false;
  }
}

async function readJson<T>(dir: Dir, name: string): Promise<T | null> {
  try {
    const file = await dir.getFileHandle(name);
    const text = await (await file.getFile()).text();
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}

async function writeJson(dir: Dir, name: string, value: unknown) {
  await writeText(dir, name, JSON.stringify(value, null, 2));
}

async function readText(dir: Dir, name: string): Promise<string | null> {
  try {
    const file = await dir.getFileHandle(name);
    return await (await file.getFile()).text();
  } catch {
    return null;
  }
}

async function writeText(dir: Dir, name: string, text: string) {
  const file = await dir.getFileHandle(name, { create: true });
  const writable = await file.createWritable();
  await writable.write(text);
  await writable.close();
}

async function loadExercise(dir: Dir): Promise<(Page & { type?: string }) | null> {
  const page = await readJson<Record<string, unknown>>(dir, 'index.json');
  if (!page || page.type !== EXERCISE_TYPE) return null;
  return applyExerciseDocument(page, await readText(dir, 'content.md')) as Page & { type?: string };
}

async function storeExercise(dir: Dir, page: Page) {
  const { index, document } = splitExerciseRecord({ type: EXERCISE_TYPE, ...page, id: page.id });
  await writeJson(dir, 'index.json', index);
  await writeText(dir, 'content.md', document);
}

async function readBytes(dir: Dir, name: string): Promise<Uint8Array | null> {
  try {
    const file = await dir.getFileHandle(name);
    return new Uint8Array(await (await file.getFile()).arrayBuffer());
  } catch {
    return null;
  }
}

async function writeBytes(dir: Dir, name: string, bytes: Uint8Array) {
  const file = await dir.getFileHandle(name, { create: true });
  const writable = await file.createWritable();
  await writable.write(new Blob([bytes as BlobPart]));
  await writable.close();
}

async function childDir(dir: Dir, name: string, create = false): Promise<Dir> {
  return dir.getDirectoryHandle(name, { create }) as Promise<Dir>;
}

async function under(dir: Dir, names: string[], create = false): Promise<Dir> {
  let current = dir;
  for (const name of names) current = await childDir(current, name, create);
  return current;
}

function cursor(): WorkspaceCursor | null {
  try {
    const raw = sessionStorage.getItem(CURSOR_KEY);
    return raw ? JSON.parse(raw) as WorkspaceCursor : null;
  } catch {
    return null;
  }
}

export function persistCursor() {
  if (!get(workspaceOpen)) return;
  const payload: WorkspaceCursor = {
    categoryId: get(categoryInfo)?.id || '',
    seanceFile: get(seanceFile) || '',
    exerciseId: get(currentPageId),
    showNotes: get(showNotes),
    folderName: get(folderLabel),
    screen: get(screen),
    area: get(navArea),
    door: get(navDoor),
    item: get(navItem),
    child: get(navChild)
  };
  try { sessionStorage.setItem(CURSOR_KEY, JSON.stringify(payload)); } catch { /* quota */ }
  if (!get(restoring)) publishAddress('push');
}

function within<T>(work: Promise<T>, ms: number, fallback: T): Promise<T> {
  return new Promise(resolve => {
    const timer = setTimeout(() => resolve(fallback), ms);
    work.then(value => { clearTimeout(timer); resolve(value); }, () => { clearTimeout(timer); resolve(fallback); });
  });
}

function currentSeance(): SeanceFile | null {
  const header = get(seanceHeader);
  if (!header.id) return null;
  return {
    ...header,
    name: get(tacticName) || header.name || 'Séance',
    exercises: get(pages).map(page => migratePage(page))
  };
}

async function saveSnapshot() {
  persistCursor();
}

function applySeance(data: SeanceFile, file: string, exerciseId?: string, paths?: Record<string, string>) {
  applying = true;
  if (paths && Object.keys(paths).length) exercisePaths.set(paths);
  const exercises = (data.exercises || []).map(page => migratePage(page));
  seanceFile.set(file);
  seanceHeader.set({
    id: data.id,
    name: data.name || 'Séance',
    sheet: data.sheet || '',
    date: data.date || '',
    phase: data.phase || '',
    principle: data.principle || '',
    means: data.means || '',
    markdown: data.markdown || ''
  });
  pages.set(exercises);
  const wanted = exercises.find(page => page.id === exerciseId) || exercises[0];
  currentPageId.set(wanted?.id || '');
  tacticName.set(data.name || 'Séance');
  selectedIds.set([]);
  isDirty.set(false);
  applying = false;
}

async function ensureAccess(ask: boolean): Promise<boolean> {
  if (!root) return false;
  if (!(await permitted(root, ask))) {
    needsPermission.set(true);
    workspaceWritable.set(false);
    return false;
  }
  const wasLocked = !get(workspaceWritable);
  workspaceWritable.set(true);
  needsPermission.set(false);
  if (wasLocked && get(isDirty)) scheduleWorkspaceSave();
  return true;
}

export function scheduleWorkspaceSave() {
  // Le disque n’est écrit que par Ctrl+S ou le bouton Enregistrer.
}

export function startWorkspaceAutosave() {
  showNotes.subscribe(() => persistCursor());
  currentPageId.subscribe(() => persistCursor());
  window.addEventListener('beforeunload', () => { void saveSnapshot(); });
}

let coachWrite: Promise<void> = Promise.resolve();
let portraitObjectUrl = '';

function showPortrait(url: string) {
  if (portraitObjectUrl) URL.revokeObjectURL(portraitObjectUrl);
  portraitObjectUrl = url.startsWith('blob:') ? url : '';
  portraitUrl.set(url);
}

function openSeasonId(): string {
  if (get(navArea) !== 'seasons') return '';
  const seasonId = get(navItem);
  const category = findCategory(get(seasons).find(item => item.id === seasonId), get(navChild));
  return category ? `${seasonId}/${category.id}` : seasonId;
}

let workspaceCoach = '';

function finishCoach() {
  trainer.set({ type: WORKSPACE_TYPE, name: workspaceCoach });
}

function rememberCoach(name: string) {
  workspaceCoach = name.trim();
  finishCoach();
}

export async function jpegBytes(file: File): Promise<Uint8Array | null> {
  try {
    const bitmap = await createImageBitmap(file);
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(bitmap, 0, 0);
    bitmap.close();
    const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.9));
    if (!blob) return null;
    return new Uint8Array(await blob.arrayBuffer());
  } catch {
    return null;
  }
}

async function readPortraitUrl(playerId = '', coachId = ''): Promise<string> {
  const seasonId = playerId ? openSeasonId() : '';
  if (playerId && !seasonId) return '';
  const params = new URLSearchParams();
  if (playerId) {
    params.set('season', seasonId);
    params.set('player', playerId);
  } else if (coachId) params.set('profile', coachId);
  const query = params.toString();
  if (usesSharedDisk()) {
    try {
      const response = await fetch(`/api/workspace/portrait${query ? `?${query}` : ''}`, { cache: 'no-store' });
      if (!response.ok) return '';
      return URL.createObjectURL(await response.blob());
    } catch {
      return '';
    }
  }
  if (!root) return '';
  try {
    const dir = playerId ? await under(root, [...seasonId.split('/'), PLAYERS_DIR, playerId]) : root;
    const bytes = await readBytes(dir, playerId ? PLAYER_IMAGE : COACH_IMAGE);
    if (!bytes) return '';
    return URL.createObjectURL(new Blob([bytes as BlobPart], { type: 'image/jpeg' }));
  } catch {
    return '';
  }
}

let portraitGeneration = 0;
let shownCoach = '';

export async function refreshPortrait(coachId = get(navCoach)) {
  const generation = ++portraitGeneration;
  if (coachId && coachId !== shownCoach) showPortrait('');
  const url = await readPortraitUrl('', coachId);
  if (generation !== portraitGeneration) {
    if (url.startsWith('blob:')) URL.revokeObjectURL(url);
    return;
  }
  shownCoach = coachId;
  showPortrait(url);
}

export async function playerPortraitUrl(playerId: string): Promise<string> {
  return readPortraitUrl(playerId);
}

async function storePortrait(file: File, playerId = ''): Promise<string | null> {
  const seasonId = playerId ? openSeasonId() : '';
  if (playerId) {
    const season = get(seasons).find(item => item.id === get(navItem));
    const category = findCategory(season, get(navChild));
    if (!category) return 'Ouvre une catégorie.';
    if (!category.players.some(player => player.id === playerId)) return 'Ouvre un joueur.';
  }
  if (!file.type.startsWith('image/')) return 'Choisis une image.';
  if (file.size > 2 * 1024 * 1024) return 'Image trop lourde.';
  const bytes = await jpegBytes(file);
  if (!bytes || bytes.length > 2 * 1024 * 1024) return bytes ? 'Image trop lourde.' : 'Image impossible à enregistrer.';
  const handleOk = Boolean(root) && await ensureAccess(true);
  if (handleOk && root) {
    const dir = playerId ? await under(root, [...seasonId.split('/'), PLAYERS_DIR, playerId], true) : root;
    await writeBytes(dir, playerId ? PLAYER_IMAGE : COACH_IMAGE, bytes);
  }
  if (usesSharedDisk()) {
    try {
      const query = playerId ? `season=${encodeURIComponent(seasonId)}&player=${encodeURIComponent(playerId)}` : '';
      const response = await fetch(`/api/workspace/portrait${query ? `?${query}` : ''}`, {
        method: 'PUT',
        headers: { 'content-type': 'image/jpeg' },
        body: bytes
      });
      if (!response.ok) {
        const data = await response.json().catch(() => ({})) as { error?: string };
        return data.error || 'Image impossible à enregistrer.';
      }
    } catch {
      return 'Image impossible à enregistrer.';
    }
  } else if (!handleOk) {
    return 'Le dossier n’est pas accessible.';
  }
  if (!playerId) await refreshPortrait();
  return null;
}

export async function savePortrait(file: File): Promise<string | null> {
  return storePortrait(file);
}

export async function savePlayerPortrait(playerId: string, file: File): Promise<string | null> {
  return storePortrait(file, playerId);
}

async function persistCoach(name: string) {
  if (root) {
    try {
      const yamlText = await readText(root, 'index.yaml');
      if (yamlText != null) {
        await writeText(root, 'index.yaml', name.trim() ? `version: fccn-user:1\ncoach: ${JSON.stringify(name.trim())}\n` : 'version: fccn-user:1\n');
      } else {
        const data = await readJson<Record<string, unknown>>(root, 'index.json');
        if (data) {
          const { type, ...rest } = data;
          delete rest.coach;
          await writeJson(root, 'index.json', { type: type || WORKSPACE_TYPE, coach: name, ...rest });
        }
      }
    } catch { /* dossier non ouvert */ }
  }
  if (usesSharedDisk()) await postShared({ type: 'coach', name });
}

export function commitCoachName(name: string) {
  rememberCoach(name);
  const run = coachWrite.then(() => persistCoach(workspaceCoach));
  coachWrite = run.catch(() => undefined);
}

const SOURCE_KEY = 'fctactics_workspace_source';

function storedSource(): 'server' | 'local' {
  try { localStorage.removeItem(SOURCE_KEY); } catch { /* ignore */ }
  return 'server';
}

export const workspaceSource = writable<'server' | 'local'>(storedSource());

export function chooseWorkspaceSource(_source: 'server' | 'local') {
  workspaceSource.set('server');
  try { localStorage.removeItem(SOURCE_KEY); } catch { /* ignore */ }
}

function usesSharedDisk(): boolean {
  return true;
}

type SharedDisk = {
  coach?: unknown;
  folder?: string;
  categories?: CategoryInfo[];
  seasons?: SeasonInfo[];
  themes?: ThemeInfo[];
  library?: LibraryItem[];
  account?: string;
  profile?: string;
  directory?: CoachCard[];
  canEdit?: boolean;
  accountThemes?: ThemeInfo[];
};

type QuickView = {
  trainer?: { name?: string; folder?: string };
  seasons?: SeasonInfo[];
  themes?: ThemeInfo[];
  session?: { seance: SeanceFile; paths: Record<string, string>; theme?: { name?: string; markdown?: string } } | null;
  missing?: string;
};

async function readSharedView(pathname: string): Promise<QuickView | null> {
  if (!usesSharedDisk()) return null;
  try {
    const response = await fetch(`/api/workspace?view=${encodeURIComponent(pathname)}`);
    if (!response.ok) return null;
    return await response.json() as QuickView;
  } catch {
    return null;
  }
}

function viewReady(target: AddressTarget | null, view: QuickView): boolean {
  if (!target) return false;
  if (view.missing) return true;
  if (!target.door) return true;
  if (target.door === 'season') {
    if (!view.seasons) return false;
    if (!target.child) return true;
    const season = matchNamed(view.seasons, target.item, item => item.uuid || item.id)
      || view.seasons.find(item => item.categories.some(category => category.uuid === target.item || folderSlug(category.name) === target.item));
    const category = season && target.child ? matchNamed(season.categories, target.child) : findCategory(season, target.child);
    if (!category) return Boolean(season);
    if (target.player) return true;
    if (!target.exercise) return true;
    return Boolean(view.session?.seance) || category.slots.some(slot => slot.date === target.exercise);
  }
  if (target.door === 'repertoire') return Boolean(view.themes) && (!target.child || Boolean(view.session?.seance));
  return false;
}

function applyQuickView(target: AddressTarget | null, view: QuickView) {
  try {
  if (view.trainer?.folder && !get(folderLabel)) folderLabel.set(view.trainer.folder);
  if (view.seasons) seasons.set(view.seasons);
  if (view.themes) themes.set(view.themes);
  workspaceOpen.set(true);
  if (usesSharedDisk()) workspaceWritable.set(get(canEdit));
  else workspaceWritable.set(true);
  needsPermission.set(false);
  ready = true;
  if (target?.coach) navCoach.set(target.coach);
  else if (!target?.door) navCoach.set('');
  if (!target?.door) {
    navDoor.set('');
    navArea.set('');
    navLeaf.set('');
    screen.set('home');
    return;
  }
  navDoor.set(target.door);
  navArea.set(target.area);
  if (view.missing) {
    navDoor.set('');
    navArea.set('');
    navItem.set('');
    navChild.set('');
    navLeaf.set('');
    navPlayer.set('');
    screen.set('home');
    missingPage.set(view.missing);
    return;
  }
  if (target.door === 'season') {
    const season = matchNamed(get(seasons), target.item, item => item.uuid || item.id)
      || get(seasons).find(item => item.categories.some(category => category.uuid === target.item || category.id === target.item || folderSlug(category.name) === target.item));
    const category = (season && target.child ? matchNamed(season.categories, target.child) : null)
      || season?.categories.find(item => item.uuid === target.item || item.id === target.item) || null;
    navItem.set(season?.id || '');
    navChild.set(category?.id || '');
    const openedPlayer = category && target.player ? matchNamed(category.players, target.player) : undefined;
    navPlayer.set(openedPlayer?.id || target.player || '');
    if (!target.item || !category) {
      navLeaf.set('');
      screen.set('home');
      return;
    }
    if (target.player) {
      const player = openedPlayer;
      navLeaf.set(target.exercise && player?.evaluations.includes(target.exercise) ? target.exercise : '');
      screen.set('home');
      return;
    }
    const slot = category.slots.find(item => item.date === target.exercise);
    if (!slot || !view.session?.seance) {
      navLeaf.set(slot ? target.exercise : '');
      screen.set('home');
      return;
    }
    navLeaf.set(target.exercise);
    applySeance(view.session.seance, slot.session, '', view.session.paths);
    rememberTheme(slot.session, view.session.theme ? { name: view.session.theme.name || '', markdown: view.session.theme.markdown || '' } : undefined);
    applySeasonView(slot.session, category, target.exercise);
    void ensureSeasonPractices();
    screen.set('seance');
    return;
  }
  if (target.door === 'repertoire') {
    const theme = matchNamed(get(themes), target.item);
    const session = theme && target.child ? matchNamed(theme.sessions, target.child) : undefined;
    const sessionId = session?.id || target.child;
    navItem.set(theme?.id || '');
    navChild.set(sessionId);
    navLeaf.set('');
    if (!target.item || !target.child) {
      seasonSelection.set(null);
      screen.set('home');
      return;
    }
    if (!view.session?.seance) return;
    applySeance(view.session.seance, sessionId, target.exercise, view.session.paths);
    rememberTheme(sessionId, view.session.theme ? { name: view.session.theme.name || '', markdown: view.session.theme.markdown || '' } : undefined);
    seasonSelection.set(null);
    screen.set(target.exercise && get(pages).some(page => page.id === target.exercise) ? 'practice' : 'seance');
  }
  } finally {
    if (typeof view.trainer?.name === 'string') rememberCoach(view.trainer.name);
    else finishCoach();
  }
}

async function readSharedDisk(): Promise<SharedDisk | null> {
  if (!usesSharedDisk()) return null;
  try {
    const response = await fetch('/api/workspace');
    if (!response.ok) return null;
    return await response.json() as SharedDisk;
  } catch {
    return null;
  }
}

async function readSharedSeance(categoryId: string, seanceId: string): Promise<{ seance: SeanceFile; paths: Record<string, string>; theme: { name: string; markdown: string } } | null> {
  if (!usesSharedDisk()) return null;
  try {
    const response = await fetch(`/api/workspace?category=${encodeURIComponent(categoryId)}&seance=${encodeURIComponent(seanceId)}`);
    if (!response.ok) return null;
    const data = await response.json() as { seance?: SeanceFile | null; paths?: Record<string, string>; theme?: { name?: string; markdown?: string } };
    if (!data.seance) return null;
    return {
      seance: data.seance,
      paths: data.paths || {},
      theme: { name: data.theme?.name || '', markdown: data.theme?.markdown || '' }
    };
  } catch {
    return null;
  }
}

async function readSharedSeances(id: string): Promise<SeanceRef[] | null> {
  if (!usesSharedDisk()) return null;
  try {
    const response = await fetch(`/api/workspace?category=${encodeURIComponent(id)}`);
    if (!response.ok) return null;
    const data = await response.json() as { seances?: SeanceRef[] };
    return data.seances || [];
  } catch {
    return null;
  }
}

async function postShared(body: unknown): Promise<string | null> {
  const sent = await postJson(body);
  return sent.error || null;
}

async function postJson<T>(body: unknown): Promise<{ data?: T; error?: string }> {
  if (!usesSharedDisk()) return { error: 'Le dossier n’est pas accessible.' };
  try {
    const response = await fetch('/api/workspace', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body)
    });
    const data = await response.json().catch(() => ({})) as T & { error?: string };
    if (!response.ok) return { error: data.error || 'Enregistrement impossible.' };
    return { data };
  } catch {
    return { error: 'Enregistrement impossible.' };
  }
}

async function markdownFrom(name: TemplateName, values: Record<string, string>): Promise<string> {
  const filled = fillTemplate(await readTemplate(name), values).replace(/\n+$/, '');
  const title = values.name || values.date || '';
  return `${filled || (title ? `# ${title}` : '')}\n`;
}

function applySharedDisk(info: SharedDisk) {
  if (!get(folderLabel)) folderLabel.set(info.folder || 'data');
  categories.set(info.categories || []);
  seasons.set(info.seasons || []);
  themes.set(info.themes || []);
  libraryItems.set(info.library || []);
  applyProfilePayload(info);
  workspaceWritable.set(Boolean(info.canEdit));
  rememberCoach(coachName(info.coach));
}

async function reloadSharedWorkspace() {
  if (!get(workspaceOpen)) return;
  const info = await readSharedDisk();
  if (info) applySharedDisk(info);
}

function repertoireSession(node: IndexNode, id: string): boolean {
  return node.data.type === SEANCE_TYPE && node.data.id === id && node.segments[0] === THEMES_DIR && node.segments.length === 3;
}

export async function saveSessionMarkdown(markdown: string, sessionId = ''): Promise<boolean> {
  const id = sessionId || get(seanceHeader).id;
  if (!id) return false;
  const text = `${markdown.replace(/\r\n/g, '\n').replace(/\n+$/, '')}\n`;
  const handleOk = Boolean(root) && await ensureAccess(false);
  if (handleOk && root) {
    const nodes: IndexNode[] = [];
    await collectIndexes(root, [], nodes);
    const session = nodes.find(node => repertoireSession(node, id));
    if (!session) return false;
    await writeText(await dirAt(root, session.segments), 'content.md', text);
  } else if (usesSharedDisk()) {
    try {
      const response = await fetch('/api/workspace', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ type: 'save-session-markdown', explicit: true, id, markdown: text })
      });
      if (!response.ok) return false;
    } catch {
      return false;
    }
  } else {
    return false;
  }
  const title = markdownTitle(text);
  seanceHeader.update(header => header.id === id ? { ...header, markdown: text, name: title || header.name } : header);
  if (title && get(seanceHeader).id === id) tacticName.set(title);
  themes.update(list => list.map(item => ({
    ...item,
    sessions: item.sessions.map(session => session.id === id ? { ...session, name: title || session.name } : session)
  })));
  seasons.update(list => list.map(season => ({
    ...season,
    categories: season.categories.map(category => ({
      ...category,
      slots: category.slots.map(slot => slot.session === id ? { ...slot, sessionName: title || slot.sessionName } : slot)
    }))
  })));
  publishAddress('replace');
  return true;
}

export async function saveThemeMarkdown(themeId: string, markdown: string): Promise<boolean> {
  const theme = get(themes).find(item => item.id === themeId || item.uuid === themeId);
  if (!theme) return false;
  const text = `${markdown.replace(/\r\n/g, '\n').replace(/\n+$/, '')}\n`;
  const handleOk = Boolean(root) && await ensureAccess(false);
  if (handleOk && root) {
    const dir = await under(root, [THEMES_DIR, theme.id]);
    await writeText(dir, 'content.md', text);
  } else if (usesSharedDisk()) {
    try {
      const response = await fetch('/api/workspace', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ type: 'save-theme-markdown', explicit: true, id: theme.uuid || theme.id, markdown: text })
      });
      if (!response.ok) return false;
    } catch {
      return false;
    }
  } else {
    return false;
  }
  const title = markdownTitle(text);
  sessionTheme.update(current => ({ ...current, markdown: text, name: title || current.name }));
  themes.update(list => list.map(item => item.id === theme.id ? { ...item, name: title || item.name } : item));
  persistCursor();
  publishAddress('replace');
  return true;
}

export async function saveSeasonMarkdown(markdown: string): Promise<boolean> {
  const season = get(seasons).find(item => item.id === get(navItem));
  if (!season) return false;
  const text = `${markdown.replace(/\r\n/g, '\n').replace(/\n+$/, '')}\n`;
  const current = season.id.split('/')[1] || '';
  const handleOk = Boolean(root) && await ensureAccess(false);
  if (handleOk && root) {
    const dir = await under(root, [SEASONS_DIR, current]);
    await writeText(dir, 'content.md', text);
  } else if (usesSharedDisk()) {
    try {
      const response = await fetch('/api/workspace', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ type: 'save-season-markdown', explicit: true, id: season.uuid || season.id, markdown: text })
      });
      if (!response.ok) return false;
    } catch {
      return false;
    }
  } else {
    return false;
  }
  const title = markdownTitle(text);
  seasons.update(list => list.map(item => item.id === season.id ? { ...item, name: title || item.name, markdown: text } : item));
  persistCursor();
  await reloadBrowse();
  publishAddress('replace');
  return true;
}

export async function saveCategoryMarkdown(markdown: string): Promise<boolean> {
  const season = get(seasons).find(item => item.id === get(navItem));
  const category = findCategory(season, get(navChild));
  if (!season || !category) return false;
  const text = `${markdown.replace(/\r\n/g, '\n').replace(/\n+$/, '')}\n`;
  const categoryPath = `${season.id}/${category.id}`;
  const handleOk = Boolean(root) && await ensureAccess(false);
  if (handleOk && root) {
    await writeText(await under(root, categoryPath.split('/')), 'content.md', text);
  } else if (usesSharedDisk()) {
    try {
      const response = await fetch('/api/workspace', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ type: 'save-season-markdown', explicit: true, id: categoryPath, markdown: text })
      });
      if (!response.ok) return false;
    } catch {
      return false;
    }
  } else {
    return false;
  }
  persistCursor();
  await reloadBrowse();
  publishAddress('replace');
  return true;
}

export async function loadFolderMarkdown(rel: string): Promise<string> {
  const parts = rel.split('/').filter(Boolean);
  if (root && await ensureAccess(false)) {
    try { return (await readText(await under(root, parts), 'content.md')) || ''; }
    catch { return ''; }
  }
  if (!usesSharedDisk()) return '';
  try {
    const response = await fetch(`/api/workspace?markdown=${encodeURIComponent(parts.join('/'))}`);
    if (!response.ok) return '';
    const data = await response.json() as { markdown?: string };
    return data.markdown || '';
  } catch {
    return '';
  }
}

function rememberSlotExercises(seasonId: string, categoryId: string, date: string, ids: string[]) {
  seasons.update(list => list.map(season => {
    if (season.id !== seasonId && season.uuid !== seasonId) return season;
    return {
      ...season,
      categories: season.categories.map(category => {
        if (category.id !== categoryId && category.uuid !== categoryId) return category;
        return {
          ...category,
          slots: category.slots.map(slot => slot.date === date ? { ...slot, exercises: ids } : slot)
        };
      })
    };
  }));
}

async function writeHandleSlotExercises(workspace: Dir, seasonId: string, date: string, ids: string[]): Promise<string | null> {
  const nodes: IndexNode[] = [];
  await collectIndexes(workspace, [], nodes);
  const season = nodes.find(node => node.data.type === SEASON_CATEGORY_TYPE && (node.segments.join('/') === seasonId || node.data.id === seasonId));
  if (!season) return 'Cette catégorie n’existe pas.';
  const slots = season.data.slots || [];
  let found = false;
  for (const slot of slots) {
    if (String(slot.date || '') !== date) continue;
    slot.exercises = ids;
    found = true;
  }
  if (!found) return 'Cette date n’existe pas.';
  season.data.slots = slots;
  await writeJson(await dirAt(workspace, season.segments), 'index.json', season.data);
  return null;
}

export async function saveSeasonExercises(ids: string[]): Promise<string | null> {
  const seasonId = openSeasonId();
  const date = get(navLeaf);
  if (get(navArea) !== 'seasons' || !seasonId || !date) return 'Cette séance n’est pas ouverte.';
  const handleOk = Boolean(root) && await ensureAccess(false);
  if (handleOk && root) {
    const error = await writeHandleSlotExercises(root, seasonId, date, ids);
    if (error) return error;
  } else if (usesSharedDisk()) {
    const season = get(seasons).find(item => item.id === get(navItem));
    const category = findCategory(season, get(navChild));
    const slot = category?.slots.find(item => item.date === date);
    const error = await postShared({ type: 'save-slot-exercises', explicit: true, season: seasonId, session: slot?.session || '', date, exercises: ids });
    if (error) return error;
  } else {
    return 'Le dossier n’est pas accessible.';
  }
  rememberSlotExercises(get(navItem), get(navChild), date, ids);
  seasonSelection.set(ids);
  await ensureSeasonPractices();
  return null;
}

function rememberSlotBilan(seasonId: string, categoryId: string, date: string, bilan: string) {
  seasons.update(list => list.map(season => {
    if (season.id !== seasonId && season.uuid !== seasonId) return season;
    return {
      ...season,
      categories: season.categories.map(category => {
        if (category.id !== categoryId && category.uuid !== categoryId) return category;
        return {
          ...category,
          slots: category.slots.map(slot => slot.date === date ? { ...slot, bilan: bilan || undefined } : slot)
        };
      })
    };
  }));
}

async function writeHandleSlotBilan(workspace: Dir, seasonId: string, date: string, bilan: string): Promise<string | null> {
  const nodes: IndexNode[] = [];
  await collectIndexes(workspace, [], nodes);
  const season = nodes.find(node => node.data.type === SEASON_CATEGORY_TYPE && (node.segments.join('/') === seasonId || node.data.id === seasonId));
  if (!season) return 'Cette catégorie n’existe pas.';
  const slots = season.data.slots || [];
  const slot = slots.find(item => String(item.date || '') === date);
  if (!slot) return 'Cette date n’existe pas.';
  if (bilan) slot.bilan = bilan;
  else delete slot.bilan;
  season.data.slots = slots;
  await writeJson(await dirAt(workspace, season.segments), 'index.json', season.data);
  return null;
}

export async function saveSlotBilan(markdown: string): Promise<string | null> {
  const seasonId = openSeasonId();
  const date = get(navLeaf);
  if (get(navArea) !== 'seasons' || !seasonId || !date) return 'Cette séance n’est pas ouverte.';
  const bilan = markdown.replace(/\r\n/g, '\n').replace(/\n+$/, '');
  const stored = bilan ? `${bilan}\n` : '';
  const handleOk = Boolean(root) && await ensureAccess(false);
  if (handleOk && root) {
    const error = await writeHandleSlotBilan(root, seasonId, date, stored);
    if (error) return error;
  } else if (usesSharedDisk()) {
    const error = await postShared({ type: 'save-slot-bilan', explicit: true, season: seasonId, date, bilan: stored });
    if (error) return error;
  } else {
    return 'Le dossier n’est pas accessible.';
  }
  rememberSlotBilan(get(navItem), get(navChild), date, stored);
  return null;
}

export function currentSlotBilan(): string {
  const season = get(seasons).find(item => item.id === get(navItem));
  const category = findCategory(season, get(navChild));
  const slot = category?.slots.find(item => item.date === get(navLeaf));
  return slot?.bilan || '';
}

export async function saveOpenSeance() {
  if (!get(workspaceOpen) || saving) return;
  saving = true;
  try {
    const seance = currentSeance();
    await saveSnapshot();
    await coachWrite;
    const cat = get(categoryInfo);
    const file = get(seanceFile);
    const handleOk = Boolean(root) && await ensureAccess(false);
    if (handleOk && root) {
      if (seance && file) await saveHandleSeance(root, cat?.id || '', file, seance);
    } else if (seance && file && usesSharedDisk()) {
      try {
        const response = await fetch('/api/workspace', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            ...seanceIndex(seance),
            type: 'save-seance',
            explicit: true,
            category: cat?.id || '',
            id: file,
            exercises: seance.exercises
          })
        });
        if (!response.ok) return;
        const data = await response.json().catch(() => ({})) as { paths?: Record<string, string> };
        if (data.paths && Object.keys(data.paths).length) exercisePaths.set(data.paths);
      } catch {
        return;
      }
    } else if (!handleOk) {
      return;
    }
    isDirty.set(false);
  } catch (err) {
    console.error(err);
  } finally {
    saving = false;
    if (savePending) {
      savePending = false;
      scheduleWorkspaceSave();
    }
  }
}

async function listCategories(dir: Dir): Promise<CategoryInfo[]> {
  const out: CategoryInfo[] = [];
  try {
    const categoriesDir = await under(dir, [THEMES_DIR, 'categories']);
    for await (const [name, handle] of categoriesDir.entries()) {
      if (handle.kind !== 'directory') continue;
      const info = await readJson<{ type?: string; name?: string; audience?: string; id?: string }>(handle as Dir, 'index.json');
      if (!info || (info.type && info.type !== CATEGORY_TYPE)) continue;
      out.push({
        id: name,
        name: info.name?.trim() ? info.name : name,
        audience: info.audience || '',
        uuid: info.id || ''
      });
    }
  } catch { /* no categories yet */ }
  out.sort((a, b) => a.name.localeCompare(b.name, 'fr'));
  return out;
}

function categoryIndex(name: string) {
  return { type: CATEGORY_TYPE, name };
}

function seanceIndex(seance: SeanceFile) {
  return orderSessionIndex({
    type: SEANCE_TYPE,
    id: seance.id,
    exercises: seance.exercises.map(page => page.id).filter(Boolean)
  });
}

async function removeChild(dir: Dir, name: string) {
  await (dir as FileSystemDirectoryHandle).removeEntry(name, { recursive: true });
}

async function writeSeanceTree(categoryDir: Dir, seanceId: string, seance: SeanceFile) {
  const dir = await childDir(await childDir(categoryDir, 'seances', true), seanceId, true);
  await writeJson(dir, 'index.json', seanceIndex(seance));
  const keep = new Set(seance.exercises.map(page => page.id));
  for await (const [name, handle] of dir.entries()) {
    if (handle.kind !== 'directory' || keep.has(name)) continue;
    const info = await readJson<{ type?: string }>(handle as Dir, 'index.json');
    if (info?.type === EXERCISE_TYPE) await removeChild(dir, name);
  }
  for (const [index, page] of seance.exercises.entries()) {
    await storeExercise(await childDir(dir, page.id, true), page);
  }
}

async function readSeanceFolder(parent: Dir, id: string): Promise<SeanceFile | null> {
  const dir = await childDir(parent, id);
  const info = await readJson<SeanceHeader & { type?: string }>(dir, 'index.json');
  if (!info || info.type !== SEANCE_TYPE) return null;
  const found: Array<{ folder: string; page: Page }> = [];
  for await (const [name, handle] of dir.entries()) {
    if (handle.kind !== 'directory') continue;
    const page = await loadExercise(handle as Dir);
    if (!page) continue;
    const { type: _type, ...rest } = page;
    found.push({ folder: name, page: migratePage({ ...rest, id: rest.id || name }) });
  }
  found.sort((a, b) => a.folder.localeCompare(b.folder, 'fr', { numeric: true }));
  const seen = new Set<string>();
  const exercises = orderByIds(found.flatMap(({ page }) => {
    if (seen.has(page.id)) return [];
    seen.add(page.id);
    return [page];
  }), (info as { exercises?: unknown }).exercises);
  const markdown = (await readText(dir, 'content.md')) || '';
  return {
    id,
    name: info.name || markdownTitle(markdown) || id,
    sheet: info.sheet || 'S1',
    date: info.date || '',
    phase: info.phase || '',
    principle: info.principle || '',
    means: info.means || '',
    markdown,
    exercises
  };
}

async function listSeances(folder: Dir): Promise<SeanceRef[]> {
  const out: SeanceRef[] = [];
  try {
    const dir = await childDir(folder, 'seances');
    for await (const [name, handle] of dir.entries()) {
      if (handle.kind !== 'directory') continue;
      const info = await readJson<{ type?: string; name?: string; sheet?: string }>(handle as Dir, 'index.json');
      if (!info || info.type !== SEANCE_TYPE) continue;
      out.push({ file: name, name: info.name?.trim() || name, sheet: info.sheet || 'S1' });
    }
  } catch { /* empty */ }
  out.sort((a, b) => a.sheet.localeCompare(b.sheet, 'fr', { numeric: true }) || a.name.localeCompare(b.name, 'fr'));
  return out;
}

const SEASON_TYPE = 'fccn-season:0';

type IndexNode = {
  segments: string[];
  title?: string;
  data: {
    type?: string;
    id?: string;
    name?: string;
    sheet?: string;
    date?: string;
    order?: number;
    audience?: string;
    phase?: string;
    principle?: string;
    means?: string;
    slots?: Array<{ date?: string; session?: string; exercises?: string[]; bilan?: string }>;
    coach?: unknown;
    exercises?: string[];
    sessions?: string[];
    themes?: string[];
    phases?: string[];
    categories?: string[];
  };
};

async function collectIndexes(dir: Dir, segments: string[], out: IndexNode[], depth = 0) {
  if (depth > 8) return;
  let entries: Array<[string, FileSystemHandle]> = [];
  try {
    for await (const entry of dir.entries()) entries.push(entry);
  } catch { return; }
  for (const [name, handle] of entries) {
    if (handle.kind === 'directory') await collectIndexes(handle as Dir, [...segments, name], out, depth + 1);
    else if (name === 'index.json') {
      const data = await readJson<IndexNode['data']>(dir, 'index.json');
      if (!data) continue;
      let title = '';
      if ((data.type === SEANCE_TYPE || data.type === PHASE_TYPE || data.type === SEASON_TYPE || data.type === SEASON_CATEGORY_TYPE) && !data.name?.trim()) title = markdownTitle((await readText(dir, 'content.md')) || '');
      out.push({ segments: segments.slice(), data, title });
    }
  }
}

async function dirAt(start: Dir, segments: string[]): Promise<Dir> {
  let current = start;
  for (const name of segments) current = await childDir(current, name);
  return current;
}

async function listLibrary(dir: Dir): Promise<LibraryItem[]> {
  const out: LibraryItem[] = [];
  let library: Dir;
  try { library = await under(dir, ['components']); } catch {
    try { library = await under(dir, ['elements']); } catch { return out; }
  }
  const rootName = library.name || 'components';
  async function walk(handle: Dir, prefix: string[]) {
    for await (const [name, child] of handle.entries()) {
      if (name.startsWith('.')) continue;
      const next = [...prefix, name];
      const itemPath = [rootName, ...next].join('/');
      if (child.kind === 'directory') {
        out.push({ path: itemPath, name, kind: 'folder' });
        await walk(child as Dir, next);
      } else if (/\.ya?ml$/i.test(name)) {
        out.push({ path: itemPath, name, kind: 'yaml' });
      } else if (/\.svg$/i.test(name)) {
        out.push({ path: itemPath, name, kind: 'svg' });
      }
    }
  }
  await walk(library, []);
  out.sort((a, b) => a.path.localeCompare(b.path, 'fr'));
  return out;
}

function sessionNameOf(node: Pick<IndexNode, 'title' | 'data'> | undefined, fallback = ''): string {
  return node?.title?.trim() || node?.data.name?.trim() || fallback;
}

async function readStoredPlayers(dir: Dir): Promise<StoredPlayer[]> {
  const stored: StoredPlayer[] = [];
  try {
    const players = await under(dir, [PLAYERS_DIR]);
    for await (const [folder, handle] of players.entries()) {
      if (handle.kind !== 'directory') continue;
      const data = await readJson<{ type?: string; id?: string; name?: string }>(handle as Dir, 'index.json');
      const id = data?.id || (isUuidFolder(folder) ? folder : '');
      stored.push({ folder, id: id || folder, name: data?.name || '' });
    }
  } catch { /* pas encore de joueurs */ }
  return stored;
}

async function ensureHandlePlayer(dir: Dir, name: string, stored: StoredPlayer[]): Promise<StoredPlayer> {
  const hit = matchStoredPlayer(stored, name, new Set());
  if (hit) {
    const id = isUuidFolder(hit.id) ? hit.id : newUuid();
    const players = await under(dir, [PLAYERS_DIR], true);
    if (hit.folder !== id) {
      try {
        const handle = await players.getDirectoryHandle(hit.folder);
        const movable = handle as FileSystemDirectoryHandle & { move?: (name: string) => Promise<void> };
        if (movable.move) await movable.move(id);
      } catch { /* le dossier sera recréé sous l'uuid */ }
    }
    const folder = await childDir(players, id, true);
    await writeJson(folder, 'index.json', playerIndex(id, name));
    return { folder: id, id, name };
  }
  const id = newUuid();
  const folder = await under(dir, [PLAYERS_DIR, id], true);
  await writeJson(folder, 'index.json', playerIndex(id, name));
  const created = { folder: id, id, name };
  stored.push(created);
  return created;
}

async function readPlayers(dir: Dir, names: string[]): Promise<SeasonPlayer[]> {
  const players: SeasonPlayer[] = [];
  const stored = await readStoredPlayers(dir);
  for (const name of names) {
    const folder = await ensureHandlePlayer(dir, name, stored);
    const evaluations: string[] = [];
    try {
      const evals = await under(dir, [PLAYERS_DIR, folder.folder, EVALUATIONS_DIR]);
      for await (const [file, fileHandle] of evals.entries()) {
        const match = /^(\d{4}-\d{2}-\d{2})\.md$/.exec(file);
        if (fileHandle.kind === 'file' && match) evaluations.push(match[1]);
      }
    } catch { /* pas encore d'évaluations */ }
    evaluations.sort();
    players.push({ id: folder.id, name, evaluations });
  }
  return players;
}

async function moveHandleEntry(parent: Dir, from: string, to: string): Promise<boolean> {
  if (!from || !to || from === to) return false;
  try {
    await parent.getDirectoryHandle(to);
    return false;
  } catch { /* le nom cible est libre */ }
  try {
    const handle = await parent.getDirectoryHandle(from);
    const movable = handle as FileSystemDirectoryHandle & { move?: (name: string) => Promise<void> };
    if (!movable.move) return false;
    await movable.move(to);
    return true;
  } catch {
    return false;
  }
}

async function migrateHandlePlayers(categoryDir: Dir) {
  const markdown = (await readText(categoryDir, 'content.md')) || '';
  const stored = await readStoredPlayers(categoryDir);
  for (const name of seasonPlayerNames(markdown)) await ensureHandlePlayer(categoryDir, name, stored);
}

async function migrateHandleIdFolders(workspace: Dir) {
  try {
    const library = await under(workspace, [THEMES_DIR]);
    const phaseNames: string[] = [];
    for await (const [phaseName, phaseHandle] of library.entries()) if (phaseHandle.kind === 'directory') phaseNames.push(phaseName);
    for (const phaseName of phaseNames) {
      const phaseDir = await childDir(library, phaseName);
      const phase = await readJson<{ type?: string; id?: string }>(phaseDir, 'index.json');
      if (phase?.type !== PHASE_TYPE) continue;
      const phaseId = phase.id || newUuid();
      if (!phase.id) await writeJson(phaseDir, 'index.json', { ...phase, id: phaseId });
      const principleNames: string[] = [];
      for await (const [principleName, principleHandle] of phaseDir.entries()) if (principleHandle.kind === 'directory') principleNames.push(principleName);
      for (const principleName of principleNames) {
        const principleDir = await childDir(phaseDir, principleName);
        const principle = await readJson<{ type?: string; id?: string }>(principleDir, 'index.json');
        if (principle?.type !== SEANCE_TYPE) continue;
        const principleId = principle.id || newUuid();
        if (!principle.id) await writeJson(principleDir, 'index.json', { ...principle, id: principleId });
        const practiceNames: string[] = [];
        for await (const [practiceName, practiceHandle] of principleDir.entries()) if (practiceHandle.kind === 'directory') practiceNames.push(practiceName);
        for (const practiceName of practiceNames) {
          const practiceDir = await childDir(principleDir, practiceName);
          const practice = await readJson<{ type?: string; id?: string }>(practiceDir, 'index.json');
          if (practice?.type !== EXERCISE_TYPE) continue;
          const practiceId = practice.id || newUuid();
          if (!practice.id) await writeJson(practiceDir, 'index.json', { ...practice, id: practiceId });
          await moveHandleEntry(principleDir, practiceName, practiceId);
        }
        await moveHandleEntry(phaseDir, principleName, principleId);
      }
      await moveHandleEntry(library, phaseName, phaseId);
    }
  } catch { /* pas encore de bibliothèque */ }
  try {
    const seasonsDir = await under(workspace, [SEASONS_DIR]);
    const seasonNames: string[] = [];
    for await (const [seasonName, seasonHandle] of seasonsDir.entries()) if (seasonHandle.kind === 'directory') seasonNames.push(seasonName);
    for (const seasonName of seasonNames) {
      const seasonDir = await childDir(seasonsDir, seasonName);
      const season = await readJson<{ type?: string; id?: string }>(seasonDir, 'index.json');
      if (season?.type !== SEASON_TYPE) continue;
      const seasonId = season.id || newUuid();
      if (!season.id) await writeJson(seasonDir, 'index.json', { ...season, id: seasonId });
      const categoryNames: string[] = [];
      for await (const [categoryName, categoryHandle] of seasonDir.entries()) {
        if (categoryHandle.kind === 'directory' && categoryName !== PLAYERS_DIR) categoryNames.push(categoryName);
      }
      for (const categoryName of categoryNames) {
        const categoryDir = await childDir(seasonDir, categoryName);
        const category = await readJson<{ type?: string; id?: string }>(categoryDir, 'index.json');
        if (category?.type !== SEASON_CATEGORY_TYPE) continue;
        const categoryId = category.id || newUuid();
        if (!category.id) await writeJson(categoryDir, 'index.json', { ...category, id: categoryId });
        await migrateHandlePlayers(categoryDir);
        await moveHandleEntry(seasonDir, categoryName, categoryId);
      }
      await moveHandleEntry(seasonsDir, seasonName, seasonId);
    }
  } catch { /* pas encore de saisons */ }
}

async function readHandleBrowse(dir: Dir) {
  await migrateHandleIdFolders(dir);
  const nodes: IndexNode[] = [];
  await collectIndexes(dir, [], nodes);
  const seasonNodes = nodes.filter(node => node.data.type === SEASON_TYPE && node.segments[0] === SEASONS_DIR && node.segments.length === 2);
  const seasonList: SeasonInfo[] = await Promise.all(seasonNodes.map(async node => {
    const folder = node.segments[1];
    const seasonUuid = node.data.id || folder;
    const categoryNodes = nodes.filter(item => item.data.type === SEASON_CATEGORY_TYPE && item.segments[0] === SEASONS_DIR && item.segments[1] === folder && item.segments.length === 3);
    const categories: SeasonCategory[] = await Promise.all(categoryNodes.map(async cat => {
      const slots = (cat.data.slots || []).map(slot => {
        const sessionId = String(slot.session || '');
        const session = nodes.find(item => item.data.type === SEANCE_TYPE && item.data.id === sessionId);
        return {
          date: slot.date || '',
          session: sessionId,
          sessionName: sessionNameOf(session, sessionId),
          exercises: Array.isArray(slot.exercises) ? slot.exercises.filter(id => id !== '') : undefined,
          bilan: typeof slot.bilan === 'string' ? slot.bilan : undefined
        };
      });
      const categoryDir = await dirAt(dir, cat.segments);
      const markdown = (await readText(categoryDir, 'content.md')) || '';
      const uuid = cat.data.id || cat.segments[2] || '';
      return {
        id: uuid,
        uuid,
        name: cat.title || cat.data.name || uuid,
        markdown,
        players: await readPlayers(categoryDir, seasonPlayerNames(markdown)),
        slots
      };
    }));
    const order = node.data.categories || [];
    categories.sort((a, b) => {
      const left = order.indexOf(a.uuid || '');
      const right = order.indexOf(b.uuid || '');
      return (left < 0 ? 999 : left) - (right < 0 ? 999 : right) || a.name.localeCompare(b.name, 'fr');
    });
    const seasonDir = await dirAt(dir, node.segments);
    return {
      id: `${SEASONS_DIR}/${seasonUuid}`,
      uuid: seasonUuid,
      name: node.title || node.data.name || seasonUuid,
      markdown: (await readText(seasonDir, 'content.md')) || '',
      categories
    };
  }));
  seasonList.sort((a, b) => a.name.localeCompare(b.name, 'fr'));
  seasons.set(seasonList);
  themes.set(themesOf(nodes));
  libraryItems.set(await listLibrary(dir));
}

function themesOf(nodes: IndexNode[]): ThemeInfo[] {
  const repertoire = nodes.find(node => node.data.type === REPERTOIRE_TYPE && node.segments.join('/') === THEMES_DIR);
  const list = nodes.filter(node => node.data.type === PHASE_TYPE && node.segments[0] === THEMES_DIR && node.segments.length === 2).map(node => {
    const folder = node.segments[1];
    const id = node.data.id || folder;
    const sessions = nodes
      .filter(item => item.data.type === SEANCE_TYPE && item.segments[0] === THEMES_DIR && item.segments[1] === folder && item.segments.length === 3)
      .sort((a, b) => (a.data.order || 0) - (b.data.order || 0) || sessionNameOf(a).localeCompare(sessionNameOf(b), 'fr'))
      .map(item => ({
        id: item.data.id || item.segments[2] || '',
        folder: item.segments[2] || '',
        name: sessionNameOf(item),
        exercises: Array.isArray(item.data.exercises) ? item.data.exercises.length : 0
      }));
    return { id, name: node.title || node.data.name || id, uuid: id, sessions: orderByIds(sessions, node.data.sessions) };
  }).sort((a, b) => a.name.localeCompare(b.name, 'fr'));
  return orderByIds(list, repertoire?.data.phases ?? repertoire?.data.themes, themeKey);
}

async function writeThemeOrder(workspace: Dir, keys: string[]) {
  const dir = await under(workspace, [THEMES_DIR], true);
  const current = await readJson<Record<string, unknown>>(dir, 'index.json');
  const { themes: _dropped, phases: _phases, ...rest } = current || {};
  await writeJson(dir, 'index.json', { type: REPERTOIRE_TYPE, ...rest, phases: keys });
}

async function writeSessionOrder(themeDir: Dir, keys: string[]) {
  const current = await readJson<Record<string, unknown>>(themeDir, 'index.json');
  await writeJson(themeDir, 'index.json', orderThemeIndex({ ...current, sessions: keys }));
}

function seasonsFor(_nodes: IndexNode[], _categoryId: string, _categoryUuid: string): Array<{ data: { slots?: Array<{ date?: string; session?: string }> } }> {
  return [];
}

async function listCategorySeances(workspace: Dir, categoryId: string): Promise<SeanceRef[]> {
  const nodes: IndexNode[] = [];
  await collectIndexes(workspace, [], nodes);
  const category = nodes.find(node => node.segments.join('/') === `${THEMES_DIR}/categories/${categoryId}`);
  const seasons = seasonsFor(nodes, categoryId, category?.data.id || '');
  const slots = seasons.flatMap(season => season.data.slots || []);
  if (slots.length) {
    const refs = slots.map(slot => {
      const sessionId = String(slot.session || '');
      const session = nodes.find(node => node.data.type === SEANCE_TYPE && node.data.id === sessionId);
      return {
        file: sessionId,
        name: sessionNameOf(session, sessionId),
        sheet: '',
        date: slot.date || ''
      };
    });
    refs.sort((a, b) => frenchDateOrder(a.date) - frenchDateOrder(b.date) || a.sheet.localeCompare(b.sheet, 'fr', { numeric: true }));
    return refs;
  }
  try {
    return await listSeances(await under(workspace, [THEMES_DIR, 'categories', categoryId]));
  } catch {
    return [];
  }
}

async function readSessionDirectory(dir: Dir, rel: string, header: SeanceHeader, order: unknown = []): Promise<{ seance: SeanceFile; paths: Record<string, string> }> {
  const found: Array<{ folder: string; page: Page & { type?: string } }> = [];
  for await (const [name, handle] of dir.entries()) {
    if (handle.kind !== 'directory') continue;
    const page = await loadExercise(handle as Dir);
    if (!page) continue;
    found.push({ folder: name, page });
  }
  found.sort((a, b) => a.folder.localeCompare(b.folder, 'fr', { numeric: true }));
  const paths: Record<string, string> = {};
  const seen = new Set<string>();
  const exercises = orderByIds(found.flatMap(({ folder, page }) => {
    const { type: _type, ...rest } = page;
    const id = rest.id || folder;
    if (seen.has(id)) return [];
    seen.add(id);
    paths[id] = `${rel}/${folder}`;
    return [migratePage({ ...rest, id })];
  }), order);
  return { seance: { ...header, markdown: (await readText(dir, 'content.md')) || '', exercises }, paths };
}

async function readHandleSeance(workspace: Dir, categoryId: string, file: string): Promise<{ seance: SeanceFile; paths: Record<string, string>; theme: { name: string; markdown: string } } | null> {
  const nodes: IndexNode[] = [];
  await collectIndexes(workspace, [], nodes);
  const session = nodes.find(node => node.data.type === SEANCE_TYPE && (node.data.id === file || node.segments.join('/') === `${THEMES_DIR}/categories/${categoryId}/seances/${file}`));
  if (!session) {
    try {
      const parent = await under(workspace, [THEMES_DIR, 'categories', categoryId, 'seances']);
      const data = await readSeanceFolder(parent, file);
      if (!data) return null;
      const paths: Record<string, string> = {};
      for (const page of data.exercises) paths[page.id] = `${THEMES_DIR}/categories/${categoryId}/seances/${file}/${page.id}`;
      return { seance: data, paths, theme: { name: '', markdown: '' } };
    } catch {
      return null;
    }
  }
  const header: SeanceHeader = {
    id: session.data.id || file,
    name: sessionNameOf(session, file),
    sheet: session.data.sheet || '',
    date: session.data.date || '',
    phase: session.data.phase || '',
    principle: session.data.principle || '',
    means: session.data.means || ''
  };
  const loaded = await readSessionDirectory(await dirAt(workspace, session.segments), session.segments.join('/'), header, session.data.exercises);
  return { ...loaded, theme: await readThemeText(workspace, session.segments) };
}

async function readThemeText(workspace: Dir, segments: string[]): Promise<{ name: string; markdown: string }> {
  if (segments.length < 2) return { name: '', markdown: '' };
  const dir = await dirAt(workspace, segments.slice(0, 2));
  const info = await readJson<{ name?: string }>(dir, 'index.json');
  const markdown = (await readText(dir, 'content.md')) || '';
  return { name: info?.name || markdownTitle(markdown), markdown };
}

function rememberFolder(folders: Map<string, string>, id: string, name: string) {
  const current = folders.get(id);
  if (!current || (current !== id && name === id)) folders.set(id, name);
}

async function keepSchema(from: Dir, to: Dir) {
  const schema = await readText(from, 'schema.yaml');
  if (schema === null || await readText(to, 'schema.yaml') !== null) return;
  await writeText(to, 'schema.yaml', schema);
}

async function writeExerciseFolders(dir: Dir, exercises: Page[], prefix: string): Promise<Record<string, string>> {
  const folders = new Map<string, string>();
  for await (const [name, handle] of dir.entries()) {
    if (handle.kind !== 'directory') continue;
    const info = await readJson<{ type?: string; id?: string }>(handle as Dir, 'index.json');
    if (info?.type === EXERCISE_TYPE) rememberFolder(folders, info.id || name, name);
  }
  const keep = new Set<string>();
  const paths: Record<string, string> = {};
  const used = new Set(folders.values());
  for (const page of exercises) {
    const created = !folders.has(page.id);
    let folder = folders.get(page.id);
    if (!folder) {
      folder = page.id;
      if (directoryNameIssue(folder, 'répertoire')) continue;
      used.add(folder);
      folders.set(page.id, folder);
    } else if (folder !== page.id && !directoryNameIssue(page.id, 'répertoire') && !(await hasDirectory(dir, page.id))) {
      try {
        const handle = await dir.getDirectoryHandle(folder);
        const movable = handle as FileSystemDirectoryHandle & { move?: (name: string) => Promise<void> };
        if (movable.move) {
          await movable.move(page.id);
          used.delete(folder);
          used.add(page.id);
          folders.set(page.id, page.id);
          folder = page.id;
        }
      } catch { /* le dossier reste sous son nom actuel */ }
    }
    keep.add(folder);
    paths[page.id] = `${prefix}/${folder}`;
    const exerciseDir = await childDir(dir, folder, true);
    await storeExercise(exerciseDir, page);
    if (created) {
      const schema = await readPracticeSchema();
      if (schema) await writeText(exerciseDir, 'schema.yaml', schema);
    }
  }
  for await (const [name, handle] of dir.entries()) {
    if (handle.kind !== 'directory' || keep.has(name)) continue;
    const info = await readJson<{ type?: string; id?: string }>(handle as Dir, 'index.json');
    if (info?.type !== EXERCISE_TYPE) continue;
    const survivor = info.id ? folders.get(info.id) : '';
    if (survivor && survivor !== name) await keepSchema(handle as Dir, await childDir(dir, survivor, true));
    if (await readText(handle as Dir, 'schema.yaml') !== null) {
      const kept = survivor ? await readText(await childDir(dir, survivor, true), 'schema.yaml') : null;
      if (kept === null) continue;
    }
    await removeChild(dir, name);
  }
  return paths;
}

async function saveHandleSeance(workspace: Dir, _categoryId: string, _file: string, seance: SeanceFile) {
  const nodes: IndexNode[] = [];
  await collectIndexes(workspace, [], nodes);
  const session = nodes.find(node => repertoireSession(node, seance.id));
  if (!session) return;
  const dir = await dirAt(workspace, session.segments);
  await writeJson(dir, 'index.json', orderSessionIndex({
    ...session.data,
    type: SEANCE_TYPE,
    id: session.data.id,
    exercises: seance.exercises.map(page => page.id).filter(Boolean)
  }));
  exercisePaths.set(await writeExerciseFolders(dir, seance.exercises, session.segments.join('/')));
}

async function isEmptyDir(dir: Dir): Promise<boolean> {
  for await (const _entry of dir.entries()) return false;
  return true;
}

async function hasDirectory(dir: Dir, name: string): Promise<boolean> {
  try {
    await dir.getDirectoryHandle(name);
    return true;
  } catch {
    return false;
  }
}

function uniqueSlug(base: string, used: Set<string>): string {
  let name = slug(base);
  let n = 2;
  while (used.has(name)) name = `${slug(base)}-${n++}`;
  return name;
}

export const breadcrumbEpoch = writable(0);
export const missingPage = writable('');

async function releaseExercise(): Promise<boolean> {
  missingPage.set('');
  const ok = await confirmLeaveEditors();
  if (!ok) breadcrumbEpoch.update(n => n + 1);
  return ok;
}

export function showSettings() {
  settingsPage.set(true);
  if (!get(restoring)) publishAddress('push');
}

export function hideSettings(publish: 'push' | false = 'push') {
  settingsPage.set(false);
  if (publish && !get(restoring)) publishAddress(publish);
}

function clearDoor() {
  navDoor.set('');
  navArea.set('');
  navItem.set('');
  navChild.set('');
  navLeaf.set('');
  navPlayer.set('');
}

async function useCoach(id: string): Promise<string | null> {
  if (!id || get(viewedProfile) === id) return null;
  const error = await selectViewedProfile(id);
  if (error) return error;
  await refreshWorkspace();
  return null;
}

/** Liste des coachs. `/` ne montre plus la page d’un coach. */
export async function showHome() {
  if (!(await releaseExercise())) return;
  settingsPage.set(false);
  navCoach.set('');
  clearDoor();
  screen.set('home');
  finishCoach();
  persistCursor();
}

/** Page d’un coach : l’ancienne page d’accueil, sous `/home/<id>`. */
export async function openCoach(id: string) {
  if (!(await releaseExercise())) return;
  settingsPage.set(false);
  navCoach.set(id);
  clearDoor();
  screen.set('home');
  const error = await useCoach(id);
  if (error) {
    await failAddress(error);
    return;
  }
  finishCoach();
  persistCursor();
}

/** Revient à la page du coach ouvert, sans quitter ce coach. */
export async function showCoachHome() {
  if (!get(navCoach)) {
    await showHome();
    return;
  }
  if (!(await releaseExercise())) return;
  settingsPage.set(false);
  clearDoor();
  screen.set('home');
  finishCoach();
  persistCursor();
}

export async function openDoor(door: WorkspaceDoor) {
  if (door === 'elements' && !get(accountAdmin)) return;
  if (!(await releaseExercise())) return;
  navDoor.set(door);
  navItem.set('');
  navChild.set('');
  navLeaf.set('');
  navPlayer.set('');
  navArea.set(door === 'season' ? 'seasons' : door === 'repertoire' ? 'themes' : door === 'elements' ? 'elements' : '');
  screen.set('home');
  finishCoach();
  persistCursor();
}

export async function openArea(area: WorkspaceArea | '') {
  if (!(await releaseExercise())) return;
  navDoor.set(doorOf(area));
  navArea.set(area);
  navItem.set('');
  navChild.set('');
  navLeaf.set('');
  navPlayer.set('');
  screen.set('home');
  finishCoach();
  persistCursor();
}

export async function openNavItem(id: string) {
  if (!(await releaseExercise())) return;
  const draft = get(libraryDraft);
  if (draft && elementRel(draft.path) !== id) libraryDraft.set(null);
  navItem.set(id);
  navChild.set('');
  navLeaf.set('');
  navPlayer.set('');
  const area = get(navArea);
  if (area === 'categories' && id) {
    await showCategory(id);
    return;
  }
  screen.set('home');
  finishCoach();
  persistCursor();
}

export async function openEvaluation(date: string) {
  if (!(await releaseExercise())) return;
  navLeaf.set(date);
  persistCursor();
}

export async function closeEvaluation() {
  if (!(await releaseExercise())) return;
  navLeaf.set('');
  persistCursor();
}

export async function openNavChild(id: string) {
  if (!(await releaseExercise())) return;
  navLeaf.set('');
  navPlayer.set('');
  navChild.set(id);
  const area = get(navArea);
  if (!id) {
    screen.set(area === 'categories' && get(navItem) ? 'category' : 'home');
    persistCursor();
    return;
  }
  if (area === 'categories') {
    await showSeance(id);
    return;
  }
  if (area === 'themes') {
    await openThemeSession(id);
    return;
  }
  if (area === 'seasons') {
    const season = get(seasons).find(item => item.id === get(navItem));
    if (findCategory(season, id)) {
      screen.set('home');
      persistCursor();
      return;
    }
    return;
  }
  screen.set('home');
  persistCursor();
}

async function openThemeSession(file: string) {
  const theme = get(themes).find(item => item.id === get(navItem));
  if (!theme?.sessions.some(item => item.id === file)) return;
  await loadSessionScreen(file);
}

export async function openSeasonDate(date: string) {
  const season = get(seasons).find(item => item.id === get(navItem));
  const category = findCategory(season, get(navChild));
  const slot = category?.slots.find(item => item.date === date);
  if (!category || !slot) return;
  navPlayer.set('');
  navLeaf.set(date);
  await loadSessionScreen(slot.session, category);
}

async function openSeasonSession(file: string) {
  await openSeasonDate(file);
}

function applySeasonView(file: string, category: SeasonCategory | undefined, date = '') {
  if (!category) {
    seasonSelection.set(null);
    return;
  }
  const when = date || get(navLeaf);
  const chosen = category.slots.find(slot => slot.date === when && slot.session === file && Array.isArray(slot.exercises));
  seasonSelection.set(chosen?.exercises ?? []);
}

async function readSharedPractices(ids: string[]): Promise<{ pages: Page[]; paths: Record<string, string> } | null> {
  if (!usesSharedDisk() || !ids.length) return ids.length ? null : { pages: [], paths: {} };
  try {
    const response = await fetch(`/api/workspace?practices=${encodeURIComponent(ids.join(','))}`);
    if (!response.ok) return null;
    const data = await response.json() as { exercises?: Page[]; paths?: Record<string, string> };
    return {
      pages: (data.exercises || []).map(page => migratePage(page)),
      paths: data.paths || {}
    };
  } catch {
    return null;
  }
}

async function readHandlePractices(workspace: Dir, ids: string[]): Promise<{ pages: Page[]; paths: Record<string, string> }> {
  const wanted = new Set(ids);
  const pagesOut: Page[] = [];
  const paths: Record<string, string> = {};
  if (!wanted.size) return { pages: pagesOut, paths };
  const nodes: IndexNode[] = [];
  await collectIndexes(workspace, [], nodes);
  for (const node of nodes) {
    if (node.data.type !== EXERCISE_TYPE || node.segments[0] !== THEMES_DIR || node.segments.length !== 4) continue;
    const id = node.data.id || node.segments[3];
    if (!wanted.has(id) || paths[id]) continue;
    const page = await loadExercise(await dirAt(workspace, node.segments));
    if (!page) continue;
    const { type: _type, ...rest } = page;
    pagesOut.push(migratePage({ ...rest, id }));
    paths[id] = node.segments.join('/');
  }
  return { pages: pagesOut, paths };
}

export async function loadPracticesByIds(ids: string[]): Promise<{ pages: Page[]; paths: Record<string, string> }> {
  const unique = [...new Set(ids.filter(Boolean))];
  if (!unique.length) return { pages: [], paths: {} };
  const shared = await readSharedPractices(unique);
  if (shared) return shared;
  if (root && await ensureAccess(false)) return readHandlePractices(root, unique);
  return { pages: [], paths: {} };
}

export async function loadPrinciplePractices(sessionId: string): Promise<{ pages: Page[]; paths: Record<string, string> }> {
  if (!sessionId) return { pages: [], paths: {} };
  let loaded = usesSharedDisk() ? await readSharedSeance('themes', sessionId) : null;
  if (!loaded && root && await ensureAccess(false)) loaded = await readHandleSeance(root, 'themes', sessionId);
  if (!loaded) return { pages: [], paths: {} };
  return {
    pages: (loaded.seance.exercises || []).map(page => migratePage(page)),
    paths: loaded.paths
  };
}

async function ensureSeasonPractices() {
  if (get(navArea) !== 'seasons') return;
  const ids = get(seasonSelection) ?? [];
  const known = new Set(get(pages).map(page => page.id));
  const missing = ids.filter(id => !known.has(id));
  if (!missing.length) return;
  const loaded = await loadPracticesByIds(missing);
  if (!loaded.pages.length) return;
  const byId = new Map(loaded.pages.map(page => [page.id, page]));
  pages.update(list => [...list, ...missing.flatMap(id => byId.get(id) ?? [])]);
  exercisePaths.update(paths => ({ ...paths, ...loaded.paths }));
}

function rememberTheme(file: string, theme?: { name: string; markdown: string }) {
  const known = get(themes).find(item => item.sessions.some(session => session.id === file));
  sessionTheme.set({
    name: theme?.name || known?.name || '',
    markdown: theme?.markdown || ''
  });
}

async function loadSessionScreen(file: string, category?: SeasonCategory, force = false) {
  const categoryId = category ? 'themes' : (get(categoryInfo)?.id || 'themes');
  const known = get(exercisePaths);
  const openPages = get(pages);
  const pathsReady = openPages.length > 0 && openPages.every(page => page.id && known[page.id]);
  if (!force && file === get(seanceFile) && get(seanceHeader).id && pathsReady) {
    applySeasonView(file, category);
    await ensureSeasonPractices();
    screen.set('seance');
    persistCursor();
    return;
  }
  let loaded = usesSharedDisk() ? await readSharedSeance(categoryId, file) : null;
  if (!loaded && root && await ensureAccess(true)) loaded = await readHandleSeance(root, categoryId, file);
  if (!loaded) return;
  applySeance(loaded.seance, file, undefined, loaded.paths);
  rememberTheme(file, loaded.theme);
  applySeasonView(file, category);
  await ensureSeasonPractices();
  screen.set('seance');
  await saveSnapshot();
  persistCursor();
}

export async function showCategory(id: string) {
  if (!(await releaseExercise())) return;
  const info = get(categories).find(cat => cat.id === id);
  if (!info) return;
  let listed = usesSharedDisk() ? await readSharedSeances(id) : null;
  if (!listed && root && await ensureAccess(true)) listed = await listCategorySeances(root, info.id);
  if (!listed) return;
  categoryInfo.set(info);
  seanceList.set(listed);
  if (!listed.some(item => item.file === get(seanceFile))) seanceFile.set(null);
  screen.set('category');
  await saveSnapshot();
  persistCursor();
}

export async function showSeance(file: string) {
  if (!(await releaseExercise())) return;
  if (file !== get(seanceFile)) await openSeance(file);
  screen.set('seance');
  persistCursor();
}

export async function showSeanceScreen() {
  if (!(await releaseExercise())) return;
  screen.set('seance');
  persistCursor();
}

/** Procédé à remettre dans la vue au retour sur la liste. */
export const practiceAnchor = writable('');

export async function showPractice(id: string) {
  if (get(screen) === 'practice' && get(currentPageId) === id) return;
  if (!(await releaseExercise())) return;
  screen.set('practice');
  if (get(pages).some(page => page.id === id)) currentPageId.set(id);
  persistCursor();
}

export async function showExercise(id: string) {
  if (get(screen) === 'exercise' && get(currentPageId) === id) return;
  if (!(await releaseExercise())) return;
  screen.set('exercise');
  if (get(pages).some(page => page.id === id)) currentPageId.set(id);
  persistCursor();
}

const RETURN_KEY = 'fctactics_return';

export function rememberReturn(path: string) {
  try { sessionStorage.setItem(RETURN_KEY, path); } catch { /* quota */ }
}

export function consumeReturn(): string {
  try {
    const value = sessionStorage.getItem(RETURN_KEY) || '';
    sessionStorage.removeItem(RETURN_KEY);
    return value;
  } catch {
    return '';
  }
}

export async function openLibraryPractice(id: string) {
  const rel = get(exercisePaths)[id] || '';
  const parts = rel.split('/').filter(Boolean);
  const theme = parts[0] === THEMES_DIR && parts.length >= 3
    ? get(themes).find(item => item.id === parts[1])
    : get(themes).find(item => item.sessions.some(session => session.id === get(seanceHeader).id));
  const session = theme?.sessions.find(item => item.id === (parts[2] || get(seanceHeader).id));
  if (!theme || !session) {
    await showPractice(id);
    return;
  }
  rememberReturn(currentAddress());
  navDoor.set('repertoire');
  navArea.set('themes');
  navItem.set(theme.id);
  navChild.set(session.id);
  navLeaf.set('');
  navPlayer.set('');
  if (session.id !== get(seanceHeader).id) await loadSessionScreen(session.id);
  await showPractice(id);
}

export async function renameCategory(id: string, name: string): Promise<string | null> {
  const issue = directoryNameIssue(name);
  if (issue) return issue;
  const label = name.trim();
  if (label === id) return null;
  if (get(categories).some(cat => cat.id === label)) return 'Cette catégorie existe déjà.';
  if (!root || !(await ensureAccess(true))) return 'Le dossier n’est pas accessible.';
  const parent = await under(root, [THEMES_DIR, 'categories']);
  const folder = await childDir(parent, id);
  const movable = folder as FileSystemDirectoryHandle & { move?: (next: string) => Promise<void> };
  if (!movable.move) return 'Ce navigateur ne peut pas renommer le dossier.';
  try { await movable.move(label); }
  catch { return 'Impossible de renommer le dossier.'; }
  const next: CategoryInfo = { id: label, name: label };
  await writeJson(await childDir(parent, label), 'index.json', categoryIndex(label));
  categories.update(list => list.map(cat => (cat.id === id ? next : cat)).sort((a, b) => a.name.localeCompare(b.name, 'fr')));
  if (get(categoryInfo)?.id === id) categoryInfo.set(next);
  await saveSnapshot();
  return null;
}

export async function refreshWorkspace() {
  const sharedPromise = readSharedDisk();
  const handleOk = Boolean(root) && await ensureAccess(true);
  const shared = await sharedPromise;
  if (!shared && !handleOk) return;
  const catId = get(categoryInfo)?.id || '';
  const file = get(seanceFile);
  const listed = shared ? (shared.categories || []) : await listCategories(root!);
  if (shared) applySharedDisk(shared);
  else {
    categories.set(listed);
    await readHandleBrowse(root!);
  }
  if (catId && !listed.some(cat => cat.id === catId)) {
    categoryInfo.set(null);
    seanceList.set([]);
    seanceFile.set(null);
    screen.set('home');
    await saveSnapshot();
    return;
  }
  if (catId) {
    let seances = usesSharedDisk() ? await readSharedSeances(catId) : null;
    if (!seances && handleOk) seances = await listCategorySeances(root!, catId);
    if (!seances) {
      await saveSnapshot();
      persistCursor();
      return;
    }
    seanceList.set(seances);
    if (file && !seances.some(item => item.file === file)) {
      seanceFile.set(null);
      if (get(screen) === 'seance' || get(screen) === 'practice' || get(screen) === 'exercise') screen.set('category');
    }
  }
  await saveSnapshot();
  persistCursor();
}

export async function createCategory(dirName: string, displayName: string): Promise<string | null> {
  const issue = directoryNameIssue(dirName);
  if (issue) return issue;
  const label = displayName.trim();
  if (!label) return 'Indique un nom.';
  const id = dirName.trim();
  if (get(categories).some(cat => cat.id === id)) return 'Ce répertoire existe déjà.';
  const info: CategoryInfo = { id, name: label };
  if (root && await ensureAccess(true)) {
    const parent = await under(root, [THEMES_DIR, 'categories'], true);
    try {
      await parent.getDirectoryHandle(id);
      return 'Ce répertoire existe déjà.';
    } catch { /* le répertoire n'existe pas */ }
    const folder = await childDir(parent, id, true);
    await writeJson(folder, 'index.json', categoryIndex(label));
    await childDir(folder, 'seances', true);
    const template = await readBytes(root, ODS_NAME);
    if (template) await writeBytes(folder, ODS_NAME, template);
  } else {
    const error = await postShared({ type: 'category', id, name: label });
    if (error) return error;
  }
  categories.update(list => [...list, info].sort((a, b) => a.name.localeCompare(b.name, 'fr')));
  await saveSnapshot();
  return null;
}

export async function createSeance(dirName: string, displayName: string): Promise<string | null> {
  const issue = directoryNameIssue(dirName);
  if (issue) return issue;
  const label = displayName.trim();
  if (!label) return 'Indique un nom.';
  const id = dirName.trim();
  const cat = get(categoryInfo);
  if (!cat) return 'Ouvre une catégorie.';
  if (get(seanceList).some(item => item.file === id)) return 'Ce répertoire existe déjà.';
  const usedSheets = new Set(get(seanceList).map(item => item.sheet));
  let sheet = 'S1';
  for (let n = 1; n <= 80; n++) {
    if (!usedSheets.has(`S${n}`)) { sheet = `S${n}`; break; }
  }
  const seance: SeanceFile = { id, name: label, sheet, date: '', phase: '', principle: '', means: '', exercises: [] };
  if (root && await ensureAccess(true)) {
    const parent = await under(root, [THEMES_DIR, 'categories', cat.id, 'seances'], true);
    try {
      await parent.getDirectoryHandle(id);
      return 'Ce répertoire existe déjà.';
    } catch { /* le répertoire n'existe pas */ }
    await writeJson(await childDir(parent, id, true), 'index.json', seanceIndex(seance));
  } else {
    const error = await postShared({ type: 'seance', category: cat.id, id, name: label, sheet });
    if (error) return error;
  }
  seanceList.update(list => [...list, { file: id, name: label, sheet }].sort((a, b) => a.sheet.localeCompare(b.sheet, 'fr', { numeric: true })));
  applySeance(seance, id);
  navChild.set(id);
  showNotes.set(true);
  screen.set('seance');
  await saveSnapshot();
  persistCursor();
  return null;
}

async function reloadBrowse() {
  if (usesSharedDisk()) {
    const info = await readSharedDisk();
    if (info) applySharedDisk(info);
    return;
  }
  if (root && await ensureAccess(true)) await readHandleBrowse(root);
}

function titledMarkdown(source: string): { text: string; label: string } | null {
  const text = `${source.replace(/\r\n/g, '\n').replace(/\n+$/, '')}\n`;
  const label = markdownTitle(text);
  return label ? { text, label } : null;
}

export async function createSeason(source: string): Promise<string | null> {
  const titled = titledMarkdown(source.trim().startsWith('#') ? source : `# ${source.trim()}\n`);
  if (!titled) return 'Le texte commence par un titre.';
  const uuid = newUuid();
  const id = `${SEASONS_DIR}/${uuid}`;
  const doc = {
    type: SEASON_TYPE,
    id: uuid,
    categories: [] as string[]
  };
  if (root && await ensureAccess(true)) {
    const dir = await under(root, [SEASONS_DIR, uuid], true);
    await writeJson(dir, 'index.json', doc);
    await writeText(dir, 'content.md', titled.text);
    await reloadBrowse();
    navItem.set(id);
  } else {
    const sent = await postJson<{ id?: string }>({ type: 'season', markdown: titled.text });
    if (sent.error) return sent.error;
    await reloadBrowse();
    navItem.set(sent.data?.id || id);
  }
  persistCursor();
  return null;
}

export async function createSeasonCategory(source: string): Promise<string | null> {
  const season = get(seasons).find(item => item.id === get(navItem));
  if (!season) return 'Ouvre une saison.';
  const titled = titledMarkdown(source.trim().startsWith('#') ? source : `# ${source.trim()}\n`);
  if (!titled) return 'Le texte commence par un titre.';
  const id = newUuid();
  if (root && await ensureAccess(true)) {
    const parent = await under(root, season.id.split('/'), true);
    const dir = await childDir(parent, id, true);
    await writeJson(dir, 'index.json', { type: SEASON_CATEGORY_TYPE, id, slots: [] });
    await writeText(dir, 'content.md', titled.text);
    const index = await readJson<Record<string, unknown>>(parent, 'index.json');
    const categories = Array.isArray(index?.categories) ? [...index.categories as string[]] : [];
    categories.push(id);
    await writeJson(parent, 'index.json', { ...index, type: SEASON_TYPE, categories });
    await reloadBrowse();
    navChild.set(id);
  } else {
    const sent = await postJson<{ id?: string }>({ type: 'category-create', season: season.id, markdown: titled.text });
    if (sent.error) return sent.error;
    await reloadBrowse();
    navChild.set(sent.data?.id || id);
  }
  persistCursor();
  return null;
}

export async function deleteSeason(seasonId: string): Promise<string | null> {
  const season = get(seasons).find(item => item.id === seasonId);
  const folder = season?.id.split('/')[1] || '';
  if (!season || !folder) return 'Cette saison n’existe pas.';
  if (root && await ensureAccess(true)) {
    const failed = await removeHere(await under(root, [SEASONS_DIR]), folder);
    if (failed) return failed;
  } else {
    const error = await postShared({ type: 'delete-season', id: season.id });
    if (error) return error;
  }
  await reloadBrowse();
  return null;
}

async function removeHere(dir: Dir, name: string): Promise<string | null> {
  try {
    await removeChild(dir, name);
    return null;
  } catch {
    return 'Suppression impossible.';
  }
}

async function dropHandleSeasonRefs(workspace: Dir, sessions: Set<string>, exercises: Set<string>) {
  let dir: Dir;
  try {
    dir = await under(workspace, [SEASONS_DIR]);
  } catch {
    return;
  }
  const folders: Dir[] = [];
  for await (const [, handle] of dir.entries()) if (handle.kind === 'directory') folders.push(handle as Dir);
  for (const folder of folders) {
    for await (const [, handle] of folder.entries()) {
      if (handle.kind !== 'directory') continue;
      const child = handle as Dir;
      const data = await readJson<Record<string, unknown>>(child, 'index.json');
      if (data?.type !== SEASON_CATEGORY_TYPE || !Array.isArray(data.slots)) continue;
      const slots = pruneSlots(data.slots as Array<{ session?: unknown; exercises?: unknown }>, sessions, exercises);
      if (slots) await writeJson(child, 'index.json', { ...data, slots });
    }
  }
}

export async function deleteTheme(themeId: string): Promise<string | null> {
  const list = get(themes);
  const theme = list.find(item => item.id === themeId);
  if (!theme) return 'Ce thème n’existe pas.';
  if (root && await ensureAccess(true)) {
    const failed = await removeHere(await under(root, [THEMES_DIR]), theme.id);
    if (failed) return failed;
    await writeThemeOrder(root, list.filter(item => item !== theme).map(themeKey));
    await dropHandleSeasonRefs(root, new Set(theme.sessions.map(session => session.id)), new Set());
  } else {
    const error = await postShared({ type: 'delete-theme', id: theme.id });
    if (error) return error;
  }
  await reloadBrowse();
  return null;
}

export async function deleteThemeSession(themeId: string, sessionId: string): Promise<string | null> {
  const theme = get(themes).find(item => item.id === themeId);
  const session = theme?.sessions.find(item => item.id === sessionId);
  if (!theme || !session) return 'Cette séance n’existe pas.';
  if (root && await ensureAccess(true)) {
    const themeDir = await under(root, [THEMES_DIR, theme.id]);
    const failed = await removeHere(themeDir, session.folder);
    if (failed) return failed;
    await writeSessionOrder(themeDir, theme.sessions.filter(item => item !== session).map(item => item.id));
    await dropHandleSeasonRefs(root, new Set([session.id]), new Set());
  } else {
    const error = await postShared({ type: 'delete-session', theme: theme.id, id: session.id });
    if (error) return error;
  }
  await reloadBrowse();
  return null;
}

export async function moveThemeSession(themeId: string, sessionId: string, toThemeId: string): Promise<string | null> {
  const from = get(themes).find(item => item.id === themeId);
  const to = get(themes).find(item => item.id === toThemeId);
  const session = from?.sessions.find(item => item.id === sessionId);
  if (!from || !session) return 'Ce principe n’existe pas.';
  if (!to) return 'Cette phase n’existe pas.';
  if (from.id === to.id) return 'Choisis une autre phase.';
  if (root && await ensureAccess(true)) {
    const failed = await movePrincipleHandle(from.id, to.id, session);
    if (failed) return failed;
  } else {
    const error = await postShared({ type: 'move-session', theme: from.id, id: session.id, to: to.id });
    if (error) return error;
  }
  await reloadBrowse();
  if (get(navChild) === session.id) {
    navItem.set(to.id);
    await openThemeSession(session.id);
  }
  return null;
}

export async function deleteExercise(id: string): Promise<string | null> {
  const sessionId = get(seanceHeader).id;
  const rest = get(pages).filter(page => page.id !== id);
  if (!sessionId || rest.length === get(pages).length) return 'Cet exercice n’existe pas.';
  if (root && await ensureAccess(true)) {
    const nodes: IndexNode[] = [];
    await collectIndexes(root, [], nodes);
    const session = nodes.find(node => repertoireSession(node, sessionId));
    if (!session) return 'Cette séance n’existe pas.';
    const parent = session.segments.join('/');
    const exercise = nodes.find(node => node.data.type === EXERCISE_TYPE && node.data.id === id && node.segments.slice(0, -1).join('/') === parent);
    const dir = await dirAt(root, session.segments);
    const failed = exercise ? await removeHere(dir, exercise.segments[exercise.segments.length - 1]) : null;
    if (failed) return failed;
    await writeJson(dir, 'index.json', orderSessionIndex({ ...session.data, exercises: rest.map(page => page.id) }));
    await dropHandleSeasonRefs(root, new Set(), new Set([id]));
  } else {
    const error = await postShared({ type: 'delete-exercise', session: sessionId, id });
    if (error) return error;
  }
  const readingDeleted = get(screen) === 'practice' && get(currentPageId) === id;
  pages.set(rest);
  if (get(currentPageId) === id) currentPageId.set(rest[0]?.id || '');
  if (readingDeleted) screen.set('seance');
  exercisePaths.update(paths => {
    const { [id]: _removed, ...kept } = paths;
    return kept;
  });
  await reloadBrowse();
  await saveSnapshot();
  return null;
}

export async function postComponent(body: Record<string, unknown>): Promise<{ data?: Record<string, unknown>; error?: string }> {
  const sent = await postJson<Record<string, unknown>>(body);
  if (sent.error) return { error: sent.error };
  await reloadBrowse();
  return { data: sent.data };
}

export async function deleteLibraryItem(file: string): Promise<string | null> {
  if (!get(libraryItems).some(item => item.path === file)) return 'Cet élément n’existe pas.';
  if (root && await ensureAccess(true)) {
    const segments = file.split('/');
    const name = segments.pop() || '';
    const failed = await removeHere(await under(root, segments), name);
    if (failed) return failed;
  } else {
    const error = await postShared({ type: 'delete-library', file });
    if (error) return error;
  }
  const current = get(navItem);
  const rel = elementRel(file);
  if (current === rel || current.startsWith(`${rel}/`)) {
    navItem.set(rel.split('/').slice(0, -1).join('/'));
  }
  await reloadBrowse();
  return null;
}

const LAST_PRINCIPLE = 'fctactics_last_principle';

export function rememberPrinciple(id: string) {
  if (!id) return;
  try { localStorage.setItem(LAST_PRINCIPLE, id); } catch { /* navigation privée */ }
}

export function lastPrinciple(): string {
  try { return localStorage.getItem(LAST_PRINCIPLE) || ''; } catch { return ''; }
}

/** Séances datées qui citent ce procédé. */
export function plannedUses(id: string, _sessionId = ''): number {
  if (!id) return 0;
  let count = 0;
  for (const season of get(seasons)) {
    for (const category of season.categories) {
      for (const slot of category.slots) {
        if (slot.exercises?.includes(id)) count += 1;
      }
    }
  }
  return count;
}

export async function openPrinciple(sessionId: string) {
  const theme = get(themes).find(item => item.sessions.some(session => session.id === sessionId));
  if (!theme) return;
  if (get(navDoor) !== 'repertoire' || get(navArea) !== 'themes') await openDoor('repertoire');
  if (get(navItem) !== theme.id) await openNavItem(theme.id);
  if (get(navChild) !== sessionId || get(screen) !== 'seance') await openNavChild(sessionId);
}

export async function createSlotIn(categoryPath: string, date: string, session: string): Promise<string | null> {
  const when = date.trim();
  if (!when || !session) return 'Indique la date et le principe.';
  const found = categoryAt(categoryPath);
  if (!found) return 'Cette catégorie n’existe pas.';
  if (found.category.slots.some(slot => slot.date === when)) return 'Cette date existe déjà.';
  if (root && await ensureAccess(true)) {
    const dir = await under(root, categoryPath.split('/'));
    const data = await readJson<Record<string, unknown>>(dir, 'index.json');
    if (!data) return 'Cette catégorie n’existe pas.';
    const slots = Array.isArray(data.slots) ? [...data.slots as object[]] : [];
    slots.push({ date: when, session });
    data.slots = slots;
    await writeJson(dir, 'index.json', data);
  } else {
    const error = await postShared({ type: 'slot', season: categoryPath, date: when, session });
    if (error) return error;
  }
  await reloadBrowse();
  await openDoor('season');
  await openNavItem(found.season.id);
  await openNavChild(found.category.id);
  await openSeasonDate(when);
  return null;
}

function categoryAt(categoryPath: string): { season: SeasonInfo; category: SeasonInfo['categories'][number] } | null {
  for (const season of get(seasons)) {
    const category = season.categories.find(item => `${season.id}/${item.id}` === categoryPath);
    if (category) return { season, category };
  }
  return null;
}

export async function createSlot(date: string, session: string): Promise<string | null> {
  const season = get(seasons).find(item => item.id === get(navItem));
  const category = findCategory(season, get(navChild));
  if (!category || !season) return 'Ouvre une catégorie.';
  return createSlotIn(`${season.id}/${category.id}`, date, session);
}

export async function updateSlot(date: string, session: string): Promise<string | null> {
  const season = get(seasons).find(item => item.id === get(navItem));
  const category = findCategory(season, get(navChild));
  const from = get(navLeaf);
  if (!season || !category || !from) return 'Ouvre une date.';
  const when = date.trim();
  if (!when || !session) return 'Indique la date et le principe.';
  const current = category.slots.find(slot => slot.date === from);
  if (!current) return 'Cette date n’existe pas.';
  if (when !== from && category.slots.some(slot => slot.date === when)) return 'Cette date existe déjà.';
  const categoryPath = `${season.id}/${category.id}`;
  if (root && await ensureAccess(true)) {
    const dir = await under(root, categoryPath.split('/'));
    const data = await readJson<Record<string, unknown>>(dir, 'index.json');
    const slots = Array.isArray(data?.slots) ? data.slots as { date?: string; session?: string; exercises?: string[] }[] : null;
    const slot = slots?.find(item => item.date === from);
    if (!data || !slot) return 'Cette date n’existe pas.';
    if (when !== from && slots!.some(item => item.date === when)) return 'Cette date existe déjà.';
    if (session !== String(slot.session || '')) {
      slot.session = session;
      slot.exercises = [];
    }
    slot.date = when;
    await writeJson(dir, 'index.json', data);
  } else {
    const error = await postShared({ type: 'update-slot', season: categoryPath, date: from, nextDate: when, session });
    if (error) return error;
  }
  await reloadBrowse();
  await openSeasonDate(when);
  publishAddress('replace');
  return null;
}

async function readSheet(playerId: string, date = ''): Promise<string> {
  const seasonId = openSeasonId();
  if (!seasonId || !playerId) return '';
  if (usesSharedDisk()) {
    const query = `season=${encodeURIComponent(seasonId)}&player=${encodeURIComponent(playerId)}${date ? `&evaluation=${encodeURIComponent(date)}` : ''}`;
    try {
      const response = await fetch(`/api/workspace?${query}`);
      if (!response.ok) return '';
      const data = await response.json() as { markdown?: string };
      return data.markdown || '';
    } catch {
      return '';
    }
  }
  if (!root) return '';
  try {
    const dir = await under(root, date
      ? [...seasonId.split('/'), PLAYERS_DIR, playerId, EVALUATIONS_DIR]
      : [...seasonId.split('/'), PLAYERS_DIR, playerId]);
    return (await readText(dir, date ? `${date}.md` : 'content.md')) || '';
  } catch {
    return '';
  }
}

export function loadPlayerMarkdown(playerId: string): Promise<string> {
  return readSheet(playerId);
}

export function loadEvaluation(playerId: string, date: string): Promise<string> {
  return readSheet(playerId, date);
}

export async function renamePlayer(playerId: string, name: string): Promise<string | null> {
  const seasonId = openSeasonId();
  const season = get(seasons).find(item => item.id === get(navItem));
  const category = findCategory(season, get(navChild));
  if (!category) return 'Ouvre une catégorie.';
  const current = category.players.find(player => player.id === playerId);
  if (!current) return 'Ce joueur n’existe pas.';
  const label = name.trim();
  const slug = folderSlug(label);
  if (!slug) return 'Indique un nom.';
  if (label === current.name) return null;
  if (category.players.some(player => player.id !== playerId && folderSlug(player.name) === slug)) return 'Ce joueur existe déjà.';
  if (root && await ensureAccess(true)) {
    const dir = await under(root, seasonId.split('/'));
    const markdown = await readText(dir, 'content.md');
    if (markdown == null) return 'Cette saison n’existe pas.';
    const renamed = renameSeasonPlayer(markdown, current.name, label);
    if (renamed == null) return 'Ce joueur n’existe pas.';
    try {
      const playerDir = await under(root, [...seasonId.split('/'), PLAYERS_DIR, playerId], true);
      await writeJson(playerDir, 'index.json', playerIndex(playerId, label));
    } catch { /* pas encore de dossier */ }
    await writeText(dir, 'content.md', renamed);
  } else {
    const error = await postShared({ type: 'rename-player', season: seasonId, player: playerId, name: label });
    if (error) return error;
  }
  seasons.update(list => list.map(item => item.id !== get(navItem) ? item : {
    ...item,
    categories: item.categories.map(category => category.id !== get(navChild) ? category : {
      ...category,
      players: category.players.map(player => player.id === playerId ? { ...player, name: label } : player)
    })
  }));
  await reloadBrowse();
  publishAddress('replace');
  return null;
}

export async function savePlayerMarkdown(playerId: string, markdown: string): Promise<{ id: string } | { error: string }> {
  const seasonId = openSeasonId();
  if (!seasonId || !playerId) return { error: 'Ouvre un joueur.' };
  const text = `${markdown.replace(/\r\n/g, '\n').replace(/\n+$/, '')}\n`;
  const handleOk = Boolean(root) && await ensureAccess(false);
  const id = playerId;
  if (handleOk && root) {
    const parent = await under(root, [...seasonId.split('/'), PLAYERS_DIR]);
    await writeText(await under(parent, [playerId], true), 'content.md', text);
  } else if (usesSharedDisk()) {
    const sent = await postJson<{ id?: string }>({ type: 'save-player-markdown', explicit: true, season: seasonId, player: playerId, markdown: text });
    if (sent.error || !sent.data?.id) return { error: sent.error || 'Enregistrement impossible.' };
  } else {
    return { error: 'Le dossier n’est pas accessible.' };
  }
  await reloadBrowse();
  return { id };
}

export async function createEvaluation(playerId: string, date: string): Promise<string | null> {
  const seasonId = openSeasonId();
  const player = findCategory(get(seasons).find(item => item.id === get(navItem)), get(navChild))?.players.find(item => item.id === playerId);
  if (!player) return 'Ouvre un joueur.';
  const when = canonicalIso(date);
  if (!when) return 'Date invalide.';
  if (player.evaluations.includes(when)) return 'Cette date existe déjà.';
  if (root && await ensureAccess(true)) {
    const dir = await under(root, [...seasonId.split('/'), PLAYERS_DIR, playerId, EVALUATIONS_DIR], true);
    if (await readText(dir, `${when}.md`)) return 'Cette date existe déjà.';
    await writeText(dir, `${when}.md`, await markdownFrom('evaluation', { date: longFrenchDate(when) }));
  } else {
    const error = await postShared({ type: 'evaluation', season: seasonId, player: playerId, date: when });
    if (error) return error;
  }
  await reloadBrowse();
  return null;
}

export async function saveEvaluation(playerId: string, date: string, markdown: string): Promise<{ date: string } | { error: string }> {
  const seasonId = openSeasonId();
  const when = canonicalIso(date);
  if (!seasonId || !playerId || !when) return { error: 'Évaluation invalide.' };
  const text = `${markdown.replace(/\r\n/g, '\n').replace(/\n+$/, '')}\n`;
  const nextDate = canonicalIso(markdownTitle(text)) || when;
  const handleOk = Boolean(root) && await ensureAccess(false);
  if (handleOk && root) {
    const dir = await under(root, [...seasonId.split('/'), PLAYERS_DIR, playerId, EVALUATIONS_DIR], true);
    const current = await readText(dir, `${when}.md`);
    if (!current && await readText(dir, `${nextDate}.md`)) return { error: 'Cette date existe déjà.' };
    if (current && nextDate !== when && await readText(dir, `${nextDate}.md`)) return { error: 'Cette date existe déjà.' };
    await writeText(dir, `${nextDate}.md`, text);
    if (nextDate !== when) {
      try { await dir.removeEntry(`${when}.md`); } catch { /* l'ancien fichier reste */ }
    }
  } else if (usesSharedDisk()) {
    const sent = await postJson<{ date?: string }>({ type: 'save-evaluation', explicit: true, season: seasonId, player: playerId, date: when, markdown: text });
    if (sent.error || !sent.data?.date) return { error: sent.error || 'Enregistrement impossible.' };
    await reloadBrowse();
    return { date: sent.data.date };
  } else {
    return { error: 'Le dossier n’est pas accessible.' };
  }
  await reloadBrowse();
  return { date: nextDate };
}

export async function createTheme(markdown: string): Promise<string | null> {
  const titled = titledMarkdown(markdown);
  if (!titled) return 'Le texte commence par un titre.';
  const themeId = newUuid();
  if (root && await ensureAccess(true)) {
    const parent = await under(root, [THEMES_DIR], true);
    const folder = await childDir(parent, themeId, true);
    await writeJson(folder, 'index.json', orderThemeIndex({ type: PHASE_TYPE, id: themeId, sessions: [] }));
    await writeText(folder, 'content.md', titled.text);
    await writeThemeOrder(root, [...get(themes).map(themeKey), themeId]);
    await reloadBrowse();
  } else {
    const sent = await postJson<{ id?: string }>({ type: 'theme', markdown: titled.text });
    if (sent.error) return sent.error;
    await reloadBrowse();
  }
  persistCursor();
  return null;
}

export async function createThemeSession(markdown: string): Promise<string | null> {
  const theme = get(themes).find(item => item.id === get(navItem));
  if (!theme) return 'Ouvre une phase.';
  const titled = titledMarkdown(markdown);
  if (!titled) return 'Le texte commence par un titre.';
  const sessionId = newUuid();
  if (root && await ensureAccess(true)) {
    const themeDir = await under(root, [THEMES_DIR, theme.id]);
    const sessionDir = await childDir(themeDir, sessionId, true);
    await writeJson(sessionDir, 'index.json', orderSessionIndex({
      type: SEANCE_TYPE,
      id: sessionId,
      exercises: []
    }));
    await writeText(sessionDir, 'content.md', titled.text);
    await writeSessionOrder(themeDir, [...theme.sessions.map(item => item.id), sessionId]);
  } else {
    const error = await postShared({ type: 'session', theme: theme.id, markdown: titled.text });
    if (error) return error;
  }
  await reloadBrowse();
  return null;
}

export async function reorderThemes(ids: string[]): Promise<string | null> {
  const byId = new Map(get(themes).map(theme => [theme.id, theme]));
  const next = ids.flatMap(id => byId.get(id) ?? []);
  themes.set(next);
  const keys = next.map(themeKey);
  if (root && await ensureAccess(true)) {
    await writeThemeOrder(root, keys);
    return null;
  }
  const error = await postShared({ type: 'order-themes', themes: keys });
  if (error) await reloadBrowse();
  return error;
}

export async function reorderThemeSessions(themeId: string, ids: string[]): Promise<string | null> {
  const theme = get(themes).find(item => item.id === themeId);
  if (!theme) return 'Ouvre un thème.';
  const byId = new Map(theme.sessions.map(session => [session.id, session]));
  const sessions = ids.flatMap(id => byId.get(id) ?? []);
  themes.update(list => list.map(item => (item.id === themeId ? { ...item, sessions } : item)));
  const keys = sessions.map(session => session.id);
  if (root && await ensureAccess(true)) {
    await writeSessionOrder(await under(root, [THEMES_DIR, themeId]), keys);
    return null;
  }
  const error = await postShared({ type: 'order-sessions', theme: themeId, sessions: keys });
  if (error) await reloadBrowse();
  return error;
}

export async function reorderExercises(ids: string[]): Promise<string | null> {
  const id = get(seanceHeader).id;
  if (!id) return 'Ouvre une séance.';
  const byId = new Map(get(pages).map(page => [page.id, page]));
  pages.set(ids.flatMap(key => byId.get(key) ?? []));
  if (root && await ensureAccess(true)) {
    const nodes: IndexNode[] = [];
    await collectIndexes(root, [], nodes);
    const session = nodes.find(node => repertoireSession(node, id));
    if (!session) return 'Cette séance n’existe pas.';
    await writeJson(await dirAt(root, session.segments), 'index.json', { ...session.data, exercises: ids });
    return null;
  }
  return postShared({ type: 'order-exercises', id, exercises: ids });
}

function libraryFolder(): { rel: string } | string {
  const rel = get(navItem);
  if (!rel) return { rel: '' };
  const found = get(libraryItems).find(item => elementRel(item.path) === rel);
  if (!found || found.kind !== 'folder') return 'Ouvre un dossier.';
  return { rel };
}

function elementDir(rel: string): string {
  const slash = rel.lastIndexOf('/');
  return slash === -1 ? '' : rel.slice(0, slash);
}

function libraryTaken(rel: string): boolean {
  return get(libraryItems).some(item => elementRel(item.path) === rel);
}

export async function createLibraryFolder(folderName: string): Promise<string | null> {
  const parent = libraryFolder();
  if (typeof parent === 'string') return parent;
  const issue = directoryNameIssue(folderName, 'répertoire');
  if (issue) return issue;
  const name = folderName.trim();
  const rel = [parent.rel, name].filter(Boolean).join('/');
  if (libraryTaken(rel)) return 'Ce dossier existe déjà.';
  if (root && await ensureAccess(true)) {
    await under(root, ['components', ...rel.split('/')], true);
  } else {
    const error = await postShared({ type: 'library', dir: parent.rel, name, kind: 'folder' });
    if (error) return error;
  }
  await reloadBrowse();
  return null;
}

export async function createLibraryItem(fileName: string, kind: Extract<LibraryFileKind, 'yaml' | 'svg'>): Promise<string | null> {
  const parent = libraryFolder();
  if (typeof parent === 'string') return parent;
  const issue = directoryNameIssue(fileName, 'fichier');
  if (issue) return issue;
  const siblings = get(libraryItems)
    .filter(item => item.kind !== 'folder' && elementDir(elementRel(item.path)) === parent.rel)
    .map(item => item.name);
  const name = withElementPrefix(fileName, siblings);
  if (!name.includes('.')) return 'Le nom est un chemin pointé, par exemple object.plot.';
  const ext = kind === 'yaml' ? 'yaml' : 'svg';
  const rel = [parent.rel, `${name}.${ext}`].filter(Boolean).join('/');
  if (libraryTaken(rel)) return 'Ce fichier existe déjà.';
  const yaml = 'version: fccn-schema:1\n';
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="-1 -1 2 2">\n</svg>\n';
  libraryDraft.set({ path: ['components', rel].join('/'), kind, source: kind === 'yaml' ? yaml : svg });
  return null;
}

/** Le fichier vient d'être enregistré : il rejoint la liste et n'est plus un brouillon. */
export function rememberLibraryFile(file: string) {
  const kind: LibraryFileKind = /\.svg$/i.test(file) ? 'svg' : 'yaml';
  const base = file.split('/').pop() || file;
  const name = base.replace(/\.(ya?ml|svg)$/i, '');
  libraryItems.update(list => (
    list.some(item => item.path === file) ? list : [...list, { path: file, name, kind }].sort((a, b) => a.path.localeCompare(b.path, 'fr'))
  ));
  if (get(libraryDraft)?.path === file) libraryDraft.set(null);
}

export async function createExercise(markdown: string): Promise<string | null> {
  const titled = titledMarkdown(markdown);
  if (!titled) return 'Le texte commence par un titre.';
  if (!get(seanceHeader).id || !get(seanceFile)) return 'Ouvre un principe.';
  const drafted = parseExerciseDocument(titled.text);
  const page = blankExercise(titled.label);
  page.name = titled.label;
  page.drill = { ...(page.drill || {}), ...drafted.drill };
  page.markdownContent = drafted.markdownContent;
  pages.update(list => [...list, page]);
  currentPageId.set(page.id);
  isDirty.set(true);
  rememberPrinciple(get(seanceHeader).id);
  await saveOpenSeance();
  return null;
}

export async function createPracticeIn(sessionId: string, markdown: string): Promise<{ id?: string; error?: string }> {
  const titled = titledMarkdown(markdown);
  if (!titled) return { error: 'Le texte commence par un titre.' };
  if (!knownPrinciple(sessionId) && !ownPrinciple(sessionId)) return { error: 'Ce principe n’existe pas.' };
  let id = '';
  if (root && await ensureAccess(true)) {
    const dir = await principleDir(sessionId);
    if (!dir) return { error: 'Ce principe n’existe pas.' };
    const written = await writePracticeHandle(dir, titled.text);
    if ('error' in written) return written;
    id = written.id;
  } else {
    const sent = await postJson<{ id?: string }>({ type: 'create-practice', session: sessionId, markdown: titled.text });
    if (sent.error || !sent.data?.id) return { error: sent.error || 'Enregistrement impossible.' };
    id = sent.data.id;
  }
  rememberPrinciple(sessionId);
  const mine = get(account);
  if (mine && get(viewedProfile) !== mine && ownPrinciple(sessionId)) {
    const switched = await selectViewedProfile(mine);
    if (switched) return { error: switched };
  }
  await reloadBrowse();
  if (get(seanceHeader).id === sessionId && get(screen) === 'seance') await loadSessionScreen(sessionId, undefined, true);
  return { id };
}

/** Copie un procédé du profil consulté vers un principe du compte connecté. */
export async function duplicatePractice(opts: {
  id: string;
  from: string;
  to: string;
  markdown?: string;
}): Promise<{ id?: string; error?: string }> {
  if (!usesSharedDisk()) return { error: 'Duplication réservée au serveur.' };
  const sent = await postJson<{ id?: string }>({
    type: 'duplicate-practice',
    id: opts.id,
    from: opts.from,
    to: opts.to,
    markdown: opts.markdown
  });
  if (sent.error || !sent.data?.id) return { error: sent.error || 'Copie impossible.' };
  const mine = get(account);
  if (mine && get(viewedProfile) !== mine) {
    const switched = await selectViewedProfile(mine);
    if (switched) return { error: switched };
  }
  await reloadBrowse();
  await openCreatedPractice(opts.to, sent.data.id);
  return { id: sent.data.id };
}

/** Ouvre le procédé créé et mémorise le principe comme retour de Fermer et Annuler. */
export async function openCreatedPractice(sessionId: string, exerciseId: string) {
  await openPrinciple(sessionId);
  if (get(navChild) !== sessionId) return;
  if (get(screen) !== 'seance' && !get(pages).some(page => page.id === exerciseId)) return;
  if (!get(pages).some(page => page.id === exerciseId)) await loadSessionScreen(sessionId, undefined, true);
  if (!get(pages).some(page => page.id === exerciseId)) return;
  rememberReturn(currentAddress());
  await showExercise(exerciseId);
}

export async function moveExercise(id: string, to: string): Promise<string | null> {
  const from = get(seanceHeader).id;
  if (!id || !from || !to || from === to) return 'Choisis un autre principe.';
  if (!knownPrinciple(from) || !knownPrinciple(to)) return 'Ce principe n’existe pas.';
  if (root && await ensureAccess(true)) {
    const source = await principleDir(from);
    const target = await principleDir(to);
    if (!source || !target) return 'Ce principe n’existe pas.';
    const failed = await movePracticeHandle(source, target, id, from);
    if (failed) return failed;
  } else {
    const error = await postShared({ type: 'move-exercise', from, id, to });
    if (error) return error;
  }
  await reloadBrowse();
  if ((get(screen) === 'seance' || get(screen) === 'practice') && get(seanceHeader).id === from) await loadSessionScreen(from, undefined, true);
  return null;
}

function knownPrinciple(sessionId: string): boolean {
  return get(themes).some(item => item.sessions.some(session => session.id === sessionId));
}

function ownPrinciple(sessionId: string): boolean {
  return get(accountThemes).some(item => item.sessions.some(session => session.id === sessionId));
}

async function principleDir(sessionId: string): Promise<Dir | null> {
  if (!root) return null;
  const theme = get(themes).find(item => item.sessions.some(session => session.id === sessionId));
  const session = theme?.sessions.find(item => item.id === sessionId);
  if (!theme || !session) return null;
  try { return await under(root, [THEMES_DIR, theme.id, session.folder]); }
  catch { return null; }
}

async function writePracticeHandle(dir: Dir, markdown: string): Promise<{ id: string } | { error: string }> {
  const title = markdownTitle(markdown);
  if (!title) return { error: 'Le texte commence par un titre.' };
  const id = newUuid();
  const child = await childDir(dir, id, true);
  await writeJson(child, 'index.json', { type: EXERCISE_TYPE, id });
  await writeText(child, 'content.md', markdown);
  const schema = await readPracticeSchema();
  if (schema) await writeText(child, 'schema.yaml', schema);
  const index = await readJson<Record<string, unknown>>(dir, 'index.json');
  if (!index) return { error: 'Ce principe n’existe pas.' };
  const exercises = [...(Array.isArray(index.exercises) ? index.exercises.filter((item): item is string => typeof item === 'string') : []), id];
  await writeJson(dir, 'index.json', orderSessionIndex({ ...index, exercises }));
  return { id };
}

async function movePracticeHandle(fromDir: Dir, toDir: Dir, id: string, fromId: string): Promise<string | null> {
  let sourceName = '';
  let source: Dir | null = null;
  for await (const [name, handle] of fromDir.entries()) {
    if (handle.kind !== 'directory') continue;
    const page = await readJson<{ id?: string; type?: string }>(handle as Dir, 'index.json');
    if (page?.type === EXERCISE_TYPE && page.id === id) {
      sourceName = name;
      source = handle as Dir;
      break;
    }
  }
  if (!source || !sourceName) return 'Cet exercice n’existe pas.';
  const folder = id;
  const movable = source as FileSystemDirectoryHandle & { move?: (dest: FileSystemDirectoryHandle, name?: string) => Promise<void> };
  try {
    if (movable.move) {
      await movable.move(toDir, folder);
    } else {
      const dest = await childDir(toDir, folder, true);
      for await (const [name, handle] of source.entries()) {
        if (handle.kind !== 'file') continue;
        const bytes = await readBytes(source, name);
        if (bytes) await writeBytes(dest, name, bytes);
      }
      await removeChild(fromDir, sourceName);
    }
  } catch {
    return 'Déplacement impossible.';
  }
  await rewriteHandleExercises(fromDir, ids => ids.filter(item => item !== id));
  await rewriteHandleExercises(toDir, ids => [...ids, id]);
  await forgetPracticeInSlots(fromId, id);
  return null;
}

async function movePrincipleHandle(fromId: string, toId: string, session: { id: string; folder: string }): Promise<string | null> {
  if (!root) return 'Le dossier n’est pas accessible.';
  let fromDir: Dir;
  let toDir: Dir;
  let source: Dir;
  try {
    fromDir = await under(root, [THEMES_DIR, fromId]);
    toDir = await under(root, [THEMES_DIR, toId]);
    source = await under(fromDir, [session.folder]);
  } catch {
    return 'Ce principe n’existe pas.';
  }
  const folder = session.id;
  const movable = source as FileSystemDirectoryHandle & { move?: (dest: FileSystemDirectoryHandle, name?: string) => Promise<void> };
  try {
    if (movable.move) {
      await movable.move(toDir, folder);
    } else {
      const dest = await childDir(toDir, folder, true);
      await copyHandleTree(source, dest);
      await removeChild(fromDir, session.folder);
    }
  } catch {
    return 'Déplacement impossible.';
  }
  await writeSessionOrder(fromDir, (get(themes).find(item => item.id === fromId)?.sessions || []).filter(item => item.id !== session.id).map(item => item.id));
  const destSessions = (get(themes).find(item => item.id === toId)?.sessions || []).map(item => item.id);
  await writeSessionOrder(toDir, destSessions.includes(session.id) ? destSessions : [...destSessions, session.id]);
  return null;
}

async function copyHandleTree(from: Dir, to: Dir) {
  for await (const [name, handle] of from.entries()) {
    if (handle.kind === 'file') {
      const bytes = await readBytes(from, name);
      if (bytes) await writeBytes(to, name, bytes);
    } else {
      await copyHandleTree(handle as Dir, await childDir(to, name, true));
    }
  }
}

async function rewriteHandleExercises(dir: Dir, change: (ids: string[]) => string[]) {
  const index = await readJson<Record<string, unknown>>(dir, 'index.json');
  if (!index) return;
  const current = Array.isArray(index.exercises) ? index.exercises.filter((item): item is string => typeof item === 'string') : [];
  await writeJson(dir, 'index.json', orderSessionIndex({ ...index, exercises: change(current) }));
}

async function forgetPracticeInSlots(principleId: string, practiceId: string) {
  if (!root) return;
  let seasonsDir: Dir;
  try { seasonsDir = await under(root, [SEASONS_DIR]); } catch { return; }
  for await (const [, year] of seasonsDir.entries()) {
    if (year.kind !== 'directory') continue;
    for await (const [, category] of (year as Dir).entries()) {
      if (category.kind !== 'directory') continue;
      const dir = category as Dir;
      const data = await readJson<Record<string, unknown>>(dir, 'index.json');
      if (!data || !Array.isArray(data.slots)) continue;
      let changed = false;
      const slots = (data.slots as Array<{ session?: string; exercises?: string[] }>).map(slot => {
        if (slot.session !== principleId || !slot.exercises?.includes(practiceId)) return slot;
        changed = true;
        return { ...slot, exercises: slot.exercises.filter(item => item !== practiceId) };
      });
      if (changed) await writeJson(dir, 'index.json', { ...data, slots });
    }
  }
}

export async function openSeance(file: string) {
  const cat = get(categoryInfo);
  if (!cat) return;
  if (file === get(seanceFile)) return;
  let loaded = usesSharedDisk() ? await readSharedSeance(cat.id, file) : null;
  if (!loaded && root && await ensureAccess(true)) loaded = await readHandleSeance(root, cat.id, file);
  if (!loaded) return;
  applySeance(loaded.seance, file, undefined, loaded.paths);
  await saveSnapshot();
  persistCursor();
}

export async function pickWorkspace(askTemplate = false): Promise<boolean> {
  const picker = (window as unknown as { showDirectoryPicker?: (o: { mode: 'readwrite' }) => Promise<Dir> }).showDirectoryPicker;
  if (!picker) {
    alert("Ce navigateur ne peut pas ouvrir un dossier. Utilisez Chrome ou Edge.");
    return false;
  }
  let handle: Dir;
  try { handle = await picker({ mode: 'readwrite' }); }
  catch (err) {
    if ((err as DOMException)?.name === 'AbortError') return false;
    throw err;
  }
  chooseWorkspaceSource('local');
  return adoptWorkspace(handle, true);
}

export function openWorkspaceDirectory(handle: FileSystemDirectoryHandle): Promise<boolean> {
  return adoptWorkspace(handle as Dir, true);
}

async function recognize(handle: Dir): Promise<boolean> {
  workspaceError.set(null);
  if (await isEmptyDir(handle)) {
    await writeJson(handle, 'index.json', { type: WORKSPACE_TYPE });
    await under(handle, [THEMES_DIR], true);
    return true;
  }
  const yamlText = await readText(handle, 'index.yaml');
  if (yamlText) {
    try {
      const info = parse(yamlText) as { version?: string } | null;
      if (info?.version === 'fccn-user:1') return true;
    } catch { /* yaml illisible */ }
  }
  const info = await readJson<TrainerInfo & { produit?: string; prenom?: string; nom?: string; product?: string }>(handle, 'index.json');
  if (info?.type === WORKSPACE_TYPE || info?.type === 'fc-tactics-workspace' || info?.product === PRODUCT || info?.product === 'fc-tactics' || info?.produit === PRODUCT || info?.produit === 'fc-tactics') return true;
  if (isWorkspaceIndex(info) && await hasDirectory(handle, THEMES_DIR)) {
    await writeJson(handle, 'index.json', { type: WORKSPACE_TYPE });
    return true;
  }
  workspaceError.set('Ce dossier n’est pas un espace de travail FC Coach Notebook. index.json doit contenir "type": "fccn-workspace:0".');
  screen.set('gate');
  workspaceOpen.set(false);
  return false;
}

async function adoptWorkspace(handle: Dir, ask: boolean): Promise<boolean> {
  if (!(await permitted(handle, ask))) {
    root = handle;
    folderLabel.set(handle.name);
    needsPermission.set(true);
    workspaceOpen.set(false);
    screen.set('gate');
    return false;
  }
  if (!(await recognize(handle))) return false;
  root = handle;
  await idbSet(HANDLE_KEY, handle);
  if (handle.name) folderLabel.set(handle.name);
  workspaceWritable.set(true);
  needsPermission.set(false);
  workspaceError.set(null);
  ready = false;
  categories.set(await listCategories(handle));
  await readHandleBrowse(handle);
  workspaceOpen.set(true);
  const saved = cursor();
  if (saved?.folderName === handle.name) await restoreScreen(saved);
  else screen.set('home');
  const yamlText = await readText(handle, 'index.yaml');
  let coach = '';
  if (yamlText) {
    try {
      const info = parse(yamlText) as { coach?: unknown } | null;
      coach = typeof info?.coach === 'string' ? info.coach : '';
    } catch { /* yaml illisible */ }
  }
  if (!coach) {
    const index = await readJson<{ coach?: unknown }>(handle, 'index.json');
    coach = typeof index?.coach === 'string' ? index.coach : '';
  }
  rememberCoach(coachName(coach));
  ready = true;
  await saveSnapshot();
  persistCursor();
  return true;
}

function applyNav(saved: WorkspaceCursor | null) {
  if (!saved) return;
  if (saved.area === 'categories') {
    navDoor.set('repertoire');
    navArea.set('themes');
    navItem.set('');
    navChild.set('');
    return;
  }
  if (saved.area || saved.door) {
    navDoor.set(saved.door || doorOf(saved.area || ''));
    navArea.set(saved.area === 'themes' ? 'themes' : (saved.area || ''));
    navItem.set(saved.item || '');
    navChild.set(saved.child || '');
    return;
  }
  if (saved.categoryId && saved.screen && saved.screen !== 'home' && saved.screen !== 'gate') {
    navDoor.set('repertoire');
    navArea.set('categories');
    navItem.set(saved.categoryId);
    navChild.set(saved.seanceFile || '');
  }
}

async function restoreScreen(saved: WorkspaceCursor) {
  applyNav(saved);
  const want = saved.screen || 'home';
  const cat = get(categories).find(item => item.id === saved.categoryId);
  if (!cat || want === 'home' || want === 'gate') {
    screen.set('home');
    return;
  }
  categoryInfo.set(cat);
  seanceList.set(await listCategorySeances(root!, cat.id));
  if (want === 'category' || !saved.seanceFile) {
    screen.set('category');
    return;
  }
  const loaded = await readHandleSeance(root!, cat.id, saved.seanceFile);
  if (!loaded) {
    screen.set('category');
    return;
  }
  applySeance(loaded.seance, saved.seanceFile, saved.exerciseId, loaded.paths);
  screen.set(want === 'exercise' ? 'exercise' : want === 'practice' ? 'practice' : 'seance');
}

async function ensureExercisePaths() {
  const here = get(screen);
  if (here !== 'seance' && here !== 'practice' && here !== 'exercise') return;
  const list = get(pages);
  const known = get(exercisePaths);
  if (list.length && list.every(page => page.id && known[page.id])) return;
  const file = get(seanceFile);
  if (!file) return;
  const categoryId = get(categoryInfo)?.id || 'themes';
  let loaded = usesSharedDisk() ? await readSharedSeance(categoryId, file) : null;
  if (!loaded && root && await ensureAccess(false)) loaded = await readHandleSeance(root, categoryId, file);
  if (!loaded?.paths || !Object.keys(loaded.paths).length) return;
  exercisePaths.set(loaded.paths);
}

export async function restoreWorkspace(): Promise<boolean> {
  const path = typeof location === 'undefined' ? '/' : location.pathname;
  const target = parseAddress(path);
  if (target?.door) {
    navDoor.set(target.door);
    navArea.set(target.area);
  }
  const saved = cursor();
  if (saved?.folderName) folderLabel.set(saved.folderName);
  workspaceSource.set('server');
  try { localStorage.removeItem(SOURCE_KEY); } catch { /* ignore */ }
  const wantsView = target !== null && !target.settings && (target.door === '' || target.door === 'season' || target.door === 'repertoire');
  const viewPromise = wantsView ? readSharedView(path) : Promise.resolve(null);
  let painted = false;
  try {
    const view = await viewPromise;
    if (view && viewReady(target, view)) {
      applyQuickView(target, view);
      painted = true;
      restoring.set(false);
    }
    const shared = await readSharedDisk();
    if (shared) {
      applySharedDisk(shared);
      workspaceOpen.set(true);
      needsPermission.set(false);
      ready = true;
      return true;
    }
    if (painted) return true;
    workspaceError.set('Le serveur n’est pas accessible.');
    screen.set('home');
    return false;
  } finally {
    try {
      if (path === '/' || path === '') {
        await followAddress(path, 'fill');
      } else if (!painted || (typeof location !== 'undefined' && location.pathname === path)) {
        await followAddress(path, painted ? 'url' : 'disk');
      }
      await ensureExercisePaths();
    } catch (error) {
      console.error('Restauration du chemin:', error);
      try {
        await failAddress(error instanceof Error && error.message ? error.message : 'Cette page n’est pas accessible.');
      } catch { /* rester sur l’écran courant */ }
    }
    armAddress();
    catalogReady.set(true);
    restoring.set(false);
    if ((path === '/' || path === '') && get(workspaceOpen)) publishAddress('replace');
  }
}

export async function resumeWorkspace(): Promise<boolean> {
  const handle = root || await idbGet<Dir>(HANDLE_KEY);
  if (!handle) return pickWorkspace(false);
  if (!(await permitted(handle, true))) return false;
  return adoptWorkspace(handle, true);
}

export async function categoryOds(): Promise<Uint8Array | null> {
  if (!root || !get(categoryInfo)) return null;
  const folder = await under(root, [THEMES_DIR, 'categories', get(categoryInfo)!.id]);
  return readBytes(folder, ODS_NAME) || readBytes(root, ODS_NAME);
}

export async function storeCategoryOds(bytes: Uint8Array) {
  if (!root || !get(categoryInfo)) return;
  const folder = await under(root, [THEMES_DIR, 'categories', get(categoryInfo)!.id]);
  await writeBytes(folder, ODS_NAME, bytes);
  const existing = await readBytes(root, ODS_NAME);
  if (!existing) await writeBytes(root, ODS_NAME, bytes);
}

export async function reloadSeances(files: SeanceFile[]) {
  if (!root || !get(categoryInfo)) return;
  const folder = await under(root, [THEMES_DIR, 'categories', get(categoryInfo)!.id]);
  const used = new Set<string>();
  const refs: SeanceRef[] = [];
  let first: { id: string; seance: SeanceFile } | null = null;
  for (const seance of files) {
    const id = uniqueSlug(seance.name || seance.sheet || 'seance', used);
    used.add(id);
    const exerciseIds = new Set<string>();
    const exercises = (seance.exercises || []).map(page => {
      const exerciseId = !directoryNameIssue(page.id) && !exerciseIds.has(page.id)
        ? page.id
        : uniqueSlug(page.name || 'exercice', exerciseIds);
      exerciseIds.add(exerciseId);
      return { ...page, id: exerciseId };
    });
    const stored = { ...seance, id, exercises };
    await writeSeanceTree(folder, id, stored);
    refs.push({ file: id, name: seance.name, sheet: seance.sheet });
    if (!first) first = { id, seance: stored };
  }
  seanceList.set(refs);
  if (first) applySeance(first.seance, first.id);
  await saveSnapshot();
}

export function patchHeader(updates: Partial<SeanceHeader>) {
  seanceHeader.update(header => ({ ...header, ...updates }));
  if (updates.name) {
    tacticName.set(updates.name);
    const file = get(seanceFile);
    seanceList.update(list => list.map(item => (item.file === file ? { ...item, name: updates.name! } : item)));
  }
  if (updates.sheet) {
    const file = get(seanceFile);
    seanceList.update(list => list.map(item => (item.file === file ? { ...item, sheet: updates.sheet! } : item)));
  }
  isDirty.set(true);
}

export async function attachTemplate(bytes: Uint8Array) {
  if (!root) return;
  await writeBytes(root, ODS_NAME, bytes);
  if (get(categoryInfo)) await storeCategoryOds(bytes);
}

function publicItem(area: WorkspaceArea | '', item: string): string {
  if (!item) return '';
  if (area === 'themes') return slugOf(get(themes), item);
  if (area === 'seasons') {
    const season = get(seasons).find(entry => entry.id === item || entry.uuid === item || entry.id.endsWith(`/${item}`));
    return season ? slugOf(get(seasons).map(entry => ({ id: entry.uuid || entry.id, name: entry.name })), season.uuid || season.id) : (item.split('/').filter(Boolean).pop() || item);
  }
  return item;
}

function publicChild(area: WorkspaceArea | '', child: string): string {
  if (!child) return '';
  if (area === 'themes') {
    const theme = get(themes).find(entry => entry.id === get(navItem));
    return theme ? slugOf(theme.sessions, child) : child;
  }
  if (area === 'seasons') {
    const season = get(seasons).find(entry => entry.id === get(navItem));
    return season ? slugOf(season.categories, child) : child;
  }
  return child;
}

function resolveItem(area: WorkspaceArea | '', token: string): string {
  if (area === 'themes') return matchNamed(get(themes), token)?.id || token;
  if (area === 'seasons') {
    const direct = matchNamed(get(seasons), token, item => item.uuid || item.id);
    if (direct) return direct.id;
    return get(seasons).find(season => season.categories.some(category => category.uuid === token || category.id === token || folderSlug(category.name) === token))?.id || token;
  }
  return token;
}

function resolveChild(area: WorkspaceArea | '', item: string, token: string): string {
  if (area === 'themes') {
    const theme = get(themes).find(entry => entry.id === item);
    return theme ? matchNamed(theme.sessions, token)?.id || token : token;
  }
  if (area === 'seasons') {
    const season = get(seasons).find(entry => entry.id === item);
    return season ? matchNamed(season.categories, token)?.id || token : token;
  }
  return token;
}

function libraryHit(item: string): boolean {
  if (!item) return false;
  const want = item.replace(/\.(ya?ml|svg)$/i, '');
  return get(libraryItems).some(entry => {
    const rel = elementRel(entry.path);
    return rel === item || rel.replace(/\.(ya?ml|svg)$/i, '') === want;
  });
}

function missingItem(area: WorkspaceArea | '', item: string): string {
  if (area === 'themes' && !get(themes).some(theme => theme.id === item)) return 'Cette phase n’existe plus.';
  if (area === 'seasons' && !get(seasons).some(season => season.id === item)) return 'Cette saison n’existe plus.';
  if (area === 'elements' && item && !libraryHit(item) && !libraryHit(elementRel(get(libraryDraft)?.path || ''))) return 'Cet élément n’existe plus.';
  return '';
}

function missingChild(area: WorkspaceArea | '', item: string, child: string): string {
  if (area === 'themes') {
    const theme = get(themes).find(entry => entry.id === item);
    if (!theme?.sessions.some(session => session.id === child)) return `Ce principe n’existe plus dans la phase « ${theme?.name || item} ».`;
  }
  if (area === 'seasons') {
    const season = get(seasons).find(entry => entry.id === item);
    if (findCategory(season, child)) return '';
    if (season?.categories.some(category => category.slots.some(slot => slot.session === child))) return '';
    return `Cette catégorie n’existe plus dans la saison « ${season?.name || item} ».`;
  }
  return '';
}

/** Accueil + message : l’URL revient à `/` via publishAddress. */
async function failAddress(message: string) {
  await showHome();
  missingPage.set(message);
}

async function goToAddress(target: AddressTarget) {
  if (!get(workspaceOpen)) return;
  try {
    missingPage.set('');
    if (target.settings) {
      settingsPage.set(true);
      return;
    }
    if (get(settingsPage)) {
      if (!(await confirmLeaveEditors())) return;
      settingsPage.set(false);
    }
    if (target.coach && !target.door) {
      await openCoach(target.coach);
      return;
    }
    if (target.coach && target.coach !== get(viewedProfile)) {
      if (!(await releaseExercise())) return;
      navCoach.set(target.coach);
      const error = await useCoach(target.coach);
      if (error) {
        await failAddress(error);
        return;
      }
    } else if (target.coach) {
      navCoach.set(target.coach);
    } else if (target.door && get(viewedProfile)) {
      navCoach.set(get(viewedProfile));
    }
    if (!target.door) {
      if (get(navCoach) || get(navDoor) || get(screen) !== 'home') await showHome();
      return;
    }
    if (target.door === 'elements' && !get(accountAdmin)) {
      await failAddress('Réservé à l’administrateur.');
      return;
    }
    if (target.area === 'categories') {
      await openDoor('repertoire');
      return;
    }
    if (!target.area) {
      if (get(navDoor) !== target.door || get(navArea) || get(screen) === 'gate') await openDoor(target.door);
      return;
    }
    const onDoor = get(navDoor) === target.door && (target.door === 'season' || target.door === 'elements' || get(navArea) === target.area);
    if (!onDoor) {
      if (target.door === 'season' || target.door === 'elements') await openDoor(target.door);
      else await openArea(target.area);
    }
    if (!target.item) {
      if (get(navItem) || get(navChild) || get(screen) === 'seance' || get(screen) === 'practice' || get(screen) === 'exercise') await openNavItem('');
      else if (get(screen) === 'gate') screen.set('home');
      return;
    }
    const item = resolveItem(target.area, target.item);
    const lostItem = missingItem(target.area, item);
    if (lostItem) {
      await failAddress(lostItem);
      return;
    }
    const child = target.child ? resolveChild(target.area, item, target.child) : '';
    const here = get(screen);
    const itemOpen = get(navItem) === item && (target.area !== 'categories' || Boolean(child) || here === 'category');
    if (!itemOpen) await openNavItem(item);
    if (!child) {
      if (get(navChild) || get(screen) === 'seance' || get(screen) === 'practice' || get(screen) === 'exercise') await openNavChild('');
      return;
    }
    const lostChild = missingChild(target.area, item, child);
    if (lostChild) {
      await failAddress(lostChild);
      return;
    }
    const knownPaths = get(exercisePaths);
    const openPages = get(pages);
    const pathsReady = (target.area !== 'themes' && target.area !== 'seasons') || (openPages.length > 0 && openPages.every(page => page.id && knownPaths[page.id]));
    const childOpen = pathsReady && get(navChild) === child && (get(screen) === 'seance' || get(screen) === 'practice' || get(screen) === 'exercise' || target.area === 'elements');
    if (!childOpen) await openNavChild(child);
    if (target.area === 'seasons') {
      const openedSeason = get(seasons).find(entry => entry.id === item);
      const category = findCategory(openedSeason, child) || openedSeason?.categories.find(entry => entry.uuid === target.item) || null;
      if (category && get(navChild) !== category.id) navChild.set(category.id);
      const openedPlayer = category && target.player ? matchNamed(category.players, target.player) : undefined;
      navPlayer.set(openedPlayer?.id || '');
      if (target.player) {
        const player = openedPlayer;
        if (!player) {
          await failAddress('Ce joueur n’existe plus.');
          return;
        }
        const date = target.exercise;
        if (date && !player.evaluations.includes(date)) {
          await failAddress(`Cette évaluation ne fait plus partie du suivi de ${player.name}.`);
          return;
        }
        navLeaf.set(date);
        screen.set('home');
        return;
      }
      const dated = category?.slots.find(slot => slot.date === target.exercise);
      const legacy = dated ? null : category?.slots.find(slot => slot.session === target.child || slot.session === child);
      const slot = dated || legacy;
      if (target.exercise && !slot && !legacy) {
        await failAddress(`Cette date ne fait plus partie du calendrier de « ${category?.name || 'la catégorie'} ».`);
        return;
      }
      if (slot) await openSeasonDate(slot.date);
      return;
    }
    const practice = target.exercise;
    const page = practice
      ? matchNamed(get(pages).map(entry => ({ id: entry.id, name: entry.name || '' })), practice)
        || get(pages).find(entry => (get(exercisePaths)[entry.id] || '').endsWith(`/${practice}`))
      : undefined;
    const knownPractice = !practice || Boolean(page);
    if (practice && !knownPractice) {
      await failAddress(`Cet exercice n’existe plus dans la séance « ${get(seanceHeader).name || 'Séance'} ».`);
      return;
    }
    if (page && get(screen) === 'exercise' && get(currentPageId) === page.id) return;
    if (page && (get(screen) !== 'practice' || get(currentPageId) !== page.id)) await showPractice(page.id);
    else if (!practice && (get(screen) === 'exercise' || get(screen) === 'practice')) await showSeanceScreen();
  } catch (error) {
    console.error(error);
    await failAddress(error instanceof Error && error.message ? error.message : 'Cette page n’est pas accessible.');
  }
}

function evaluationStem(area: WorkspaceArea | ''): string {
  if (area === 'themes' && (get(screen) === 'exercise' || get(screen) === 'practice')) {
    const id = get(currentPageId);
    const named = get(pages).map(page => ({ id: page.id, name: page.name || '' }));
    return slugOf(named, id) || id;
  }
  if (area !== 'seasons') return '';
  if (get(navPlayer)) return get(navLeaf);
  return get(navLeaf);
}

bindAddress(
  () => {
    if (get(settingsPage)) return { door: '', area: '', item: '', child: '', exercise: '', settings: true };
    if (!get(workspaceOpen) || get(screen) === 'gate') return { door: '', area: '', item: '', child: '', exercise: '' };
    const area = get(navArea);
    const coach = get(navCoach);
    return {
      door: get(navDoor),
      area,
      item: publicItem(area, get(navItem)),
      child: publicChild(area, get(navChild)),
      player: area === 'seasons' && get(navPlayer)
        ? slugOf(findCategory(get(seasons).find(item => item.id === get(navItem)), get(navChild))?.players || [], get(navPlayer))
        : '',
      exercise: evaluationStem(area),
      ...(coach ? { coach } : {})
    };
  },
  goToAddress
);
