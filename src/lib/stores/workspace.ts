import { writable, derived, get } from 'svelte/store';
import { newUuid } from '$lib/utils/uuid';

// ---------------------------------------------------------
// Schema versioning
// ---------------------------------------------------------

export const SCHEMA_VERSION = 2;

// ---------------------------------------------------------
// Types
// ---------------------------------------------------------

export interface SessionMeta {
  date?: string;
  durationMin?: number;
  level?: string;
  objective?: string;
  description?: string;
  coachingPoints?: string;
}

/** Short optional atoms of an exercise (the rest lives in markdown). */
export interface DrillFields {
  kind?: string;
  method?: string;
  duration?: string;
  area?: string;
  headcount?: string;
  equipment?: string;
  /** Ligne `- Difficulté: 2` du procédé. */
  difficulty?: string;
  /** Case Déplacement : une valeur non vide la coche. */
  moving?: string;
  /** Case Conduite. */
  dribbling?: string;
  /** Case Tir ou passe. */
  finishing?: string;
}

export interface Page {
  id: string;
  name: string;
  schemaVersion: number;
  markdownContent: string;
  /** Session (legacy single-page files; the séance header lives on the séance file). */
  session: SessionMeta;
  /** Optional official atoms. Free text, never required. */
  drill?: DrillFields;
}

// ---------------------------------------------------------
// Defaults
// ---------------------------------------------------------

export const DEFAULT_PAGE: Page = {
  id: '1',
  name: '',
  schemaVersion: SCHEMA_VERSION,
  markdownContent: '',
  session: {},
  drill: {}
};

/**
 * Keeps the exercise identity the notebook reads.
 * Drawing fields from the old board are dropped.
 */
export function migratePage(data: Partial<Page> = {}): Page {
  const source = data as Partial<Page>;
  const session = source.session && typeof source.session === 'object' ? source.session : {};
  const drill = source.drill && typeof source.drill === 'object' ? source.drill : {};
  return {
    id: typeof source.id === 'string' && source.id ? source.id : DEFAULT_PAGE.id,
    name: typeof source.name === 'string' ? source.name : '',
    schemaVersion: SCHEMA_VERSION,
    markdownContent: typeof source.markdownContent === 'string' ? source.markdownContent : '',
    session: { ...session },
    drill: { ...drill }
  };
}

// ---------------------------------------------------------
// Stores
// ---------------------------------------------------------

export const pages = writable<Page[]>([structuredClone(DEFAULT_PAGE)]);

export const currentPageId = writable<string>('1');

export const selectedIds = writable<string[]>([]);

export const isDirty = writable<boolean>(false);

export const isTacticLoaded = writable<boolean>(true);

export const tacticName = writable<string>('Sans titre');

export const theme = writable<'light' | 'dark'>('light');

export const showNotes = writable<boolean>(false);

export const showSaveDialog = writable<boolean>(false);
export const showConnections = writable<boolean>(false);

export const activeDirectoryHandle = writable<FileSystemDirectoryHandle | null>(null);

export const refreshCounter = writable<number>(0);

export const showTacticBrowser = writable<boolean>(false);

export const currentPage = derived(
  [pages, currentPageId],
  ([$pages, $currentPageId]) => {
    return $pages.find(p => p.id === $currentPageId) || $pages[0];
  }
);

// ---------------------------------------------------------
// History (Undo / Redo)
// ---------------------------------------------------------

export const historyPast = writable<Page[][]>([]);
export const historyFuture = writable<Page[][]>([]);
export const canUndo = derived(historyPast, ($p) => $p.length > 0);
export const canRedo = derived(historyFuture, ($f) => $f.length > 0);

const HISTORY_LIMIT = 60;
const COALESCE_MS = 400;
let lastSnapshotTime = 0;

export function pushHistory(force = false) {
  const now = Date.now();
  if (!force && now - lastSnapshotTime < COALESCE_MS) return;
  lastSnapshotTime = now;
  const snap = structuredClone(get(pages));
  historyPast.update(p => {
    const next = [...p, snap];
    return next.length > HISTORY_LIMIT ? next.slice(next.length - HISTORY_LIMIT) : next;
  });
  historyFuture.set([]);
}

export function undo() {
  const past = get(historyPast);
  if (past.length === 0) return;
  const prev = past[past.length - 1];
  historyPast.set(past.slice(0, -1));
  historyFuture.update(f => [structuredClone(get(pages)), ...f]);
  pages.set(prev);
  isDirty.set(true);
  lastSnapshotTime = 0;
}

export function redo() {
  const future = get(historyFuture);
  if (future.length === 0) return;
  const next = future[0];
  historyFuture.set(future.slice(1));
  historyPast.update(p => [...p, structuredClone(get(pages))]);
  pages.set(next);
  isDirty.set(true);
  lastSnapshotTime = 0;
}

function resetHistory() {
  historyPast.set([]);
  historyFuture.set([]);
  lastSnapshotTime = 0;
}

function getCurrentPageId() {
  return get(currentPageId);
}

function patchActivePage(fn: (page: Page) => Page) {
  pages.update(p => {
    const activeId = getCurrentPageId();
    return p.map(page => (page.id === activeId ? fn(page) : page));
  });
}

// ---------------------------------------------------------
// Exercise pages
// ---------------------------------------------------------

export function setMarkdownContent(content: string) {
  isDirty.set(true);
  pages.update(p => {
    const activeId = getCurrentPageId();
    return p.map(page => {
      if (page.id === activeId) {
        return { ...page, markdownContent: content };
      }
      return page;
    });
  });
}

export function updateDrill(updates: Partial<DrillFields>) {
  isDirty.set(true);
  patchActivePage(page => ({ ...page, drill: { ...page.drill, ...updates } }));
}

export function updateExerciseDrill(id: string, updates: Partial<DrillFields>) {
  isDirty.set(true);
  pages.update(list => list.map(page => (
    page.id === id ? { ...page, drill: { ...page.drill, ...updates } } : page
  )));
}

export function setExerciseMarkdown(id: string, content: string) {
  isDirty.set(true);
  pages.update(list => list.map(page => (page.id === id ? { ...page, markdownContent: content } : page)));
}

export function addExercise() {
  const page = structuredClone(DEFAULT_PAGE);
  page.id = newUuid();
  page.name = `Exercice ${get(pages).length + 1}`;
  page.drill = {};
  pages.update(list => [...list, page]);
  currentPageId.set(page.id);
  isDirty.set(true);
  selectedIds.set([]);
}

export function duplicateExercise(id: string) {
  const src = get(pages).find(p => p.id === id);
  if (!src) return;
  const copy = structuredClone(src);
  copy.id = newUuid();
  copy.name = `${src.name || 'Exercice'} (copie)`;
  pages.update(list => {
    const i = list.findIndex(p => p.id === id);
    const next = list.slice();
    next.splice(i + 1, 0, copy);
    return next;
  });
  currentPageId.set(copy.id);
  isDirty.set(true);
  selectedIds.set([]);
}

export function renameExercise(id: string, name: string) {
  isDirty.set(true);
  pages.update(list => list.map(p => (p.id === id ? { ...p, name } : p)));
}

export function removeExercise(id: string) {
  const list = get(pages);
  if (list.length < 2) return;
  const next = list.filter(page => page.id !== id);
  pages.set(next);
  if (get(currentPageId) === id) currentPageId.set(next[0].id);
  isDirty.set(true);
  selectedIds.set([]);
}

export function moveExercise(id: string, dir: -1 | 1) {
  pages.update(list => {
    const i = list.findIndex(p => p.id === id);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= list.length) return list;
    const next = list.slice();
    const [item] = next.splice(i, 1);
    next.splice(j, 0, item);
    return next;
  });
  isDirty.set(true);
}

export function updateSession(updates: Partial<SessionMeta>) {
  isDirty.set(true);
  patchActivePage(page => ({ ...page, session: { ...page.session, ...updates } }));
}

export function importPage(data: Partial<Page>) {
  const newId = data.id || `page-${Date.now()}`;
  const newPage: Page = migratePage({ ...data, id: newId });

  pages.set([newPage]);
  currentPageId.set(newId);
  if (newPage.name) tacticName.set(newPage.name);
  refreshCounter.update(n => n + 1);
  selectedIds.set([]);
  resetHistory();
  isTacticLoaded.set(true);
}

export function newTactic() {
  const blank = structuredClone(DEFAULT_PAGE);
  blank.id = `page-${Date.now()}`;
  pages.set([blank]);
  currentPageId.set(blank.id);
  tacticName.set('Sans titre');
  isTacticLoaded.set(true);
  isDirty.set(false);
  selectedIds.set([]);
  resetHistory();
  refreshCounter.update(n => n + 1);
}

export function unloadTactic() {
  pages.set([structuredClone(DEFAULT_PAGE)]);
  isTacticLoaded.set(false);
  isDirty.set(false);
  selectedIds.set([]);
  resetHistory();
}
