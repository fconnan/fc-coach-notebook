import { AsyncLocalStorage } from 'node:async_hooks';
import { cp, mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { parse, stringify } from 'yaml';
import { dataRoot } from '$lib/server/dataRoot';
import { formatSettings, readSettings } from '$lib/schema/viewStyles';
import { hashProfilePassword, profilePassword, PROFILE_COOKIE, sameSecret } from '$lib/server/auth';

export { PROFILE_COOKIE };
export const DEFAULT_PROFILE = 'ia';
export const USERS_DIR = 'users';
export const USER_INDEX = 'index.yaml';
export const USER_VERSION = 'fccn-user:1';

const RESERVED = new Set(['components', 'templates', 'styles', 'avatars', 'users', 'profiles.json', 'profiles.yaml']);
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

type Card = { admin?: boolean; passwordHash?: string; color?: string; name?: string };

const COLOR = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;

const profileStore = new AsyncLocalStorage<string>();

export function sharedRoot(): string {
  return dataRoot();
}

export function usersRoot(): string {
  return path.join(sharedRoot(), USERS_DIR);
}

export function userRoot(slug: string): string {
  return path.join(usersRoot(), slug);
}

export function withProfile<T>(name: string, run: () => T): T {
  return profileStore.run(name, run);
}

export function viewedProfile(): string {
  return (profileStore.getStore() || '').trim();
}

/** Profil déjà résolu par le hook (AsyncLocalStorage). */
export function activeProfile(): string {
  return viewedProfile() || DEFAULT_PROFILE;
}

export function contentRoot(): string {
  return userRoot(activeProfile());
}

export async function resolveActiveProfile(asked: string): Promise<string> {
  const names = await profileNames();
  const needle = asked.trim();
  if (needle && names.includes(needle)) return needle;
  if (names.includes(DEFAULT_PROFILE)) return DEFAULT_PROFILE;
  return names[0] || DEFAULT_PROFILE;
}

function cardsFile(): string {
  return path.join(sharedRoot(), 'profiles.yaml');
}

function legacyCardsFile(): string {
  return path.join(sharedRoot(), 'profiles.json');
}

export function formatUserIndex(coach: string): string {
  const name = coach.trim();
  return name ? `version: ${USER_VERSION}\ncoach: ${JSON.stringify(name)}\n` : `version: ${USER_VERSION}\n`;
}

export async function readUserIndex(home: string): Promise<{ coach: string }> {
  try {
    const raw = parse(await readFile(path.join(home, USER_INDEX), 'utf8')) as { coach?: unknown } | null;
    return { coach: typeof raw?.coach === 'string' ? raw.coach.trim() : '' };
  } catch { /* yaml absent */ }
  try {
    const raw = JSON.parse(await readFile(path.join(home, 'index.json'), 'utf8')) as { coach?: unknown };
    return { coach: typeof raw.coach === 'string' ? raw.coach.trim() : '' };
  } catch {
    return { coach: '' };
  }
}

export async function writeUserIndex(home: string, coach: string): Promise<void> {
  await mkdir(home, { recursive: true });
  await writeFile(path.join(home, USER_INDEX), formatUserIndex(coach));
  try { await rm(path.join(home, 'index.json')); } catch { /* ancien index déjà retiré */ }
}

export async function migrateUserHome(home: string): Promise<void> {
  const yamlFile = path.join(home, USER_INDEX);
  const jsonFile = path.join(home, 'index.json');
  if (await exists(yamlFile)) {
    if (await exists(jsonFile)) {
      try { await rm(jsonFile); } catch { /* lecture seule */ }
    }
    return;
  }
  const current = await readUserIndex(home);
  if (!(await exists(jsonFile)) && !current.coach) return;
  await writeUserIndex(home, current.coach);
}

async function migrateSettingsHome(home: string): Promise<void> {
  const file = path.join(home, 'settings.yaml');
  try {
    const source = await readFile(file, 'utf8');
    const parsed = parse(source);
    const settings = readSettings(parsed);
    if (!settings) return;
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed) && (parsed as { version?: unknown }).version === 'fccn-settings:1' && source.startsWith('version:')) return;
    await writeFile(file, formatSettings(settings));
  } catch { /* pas de réglages */ }
}

async function exists(target: string): Promise<boolean> {
  try {
    await readdir(target);
    return true;
  } catch {
    try {
      await readFile(target);
      return true;
    } catch {
      return false;
    }
  }
}

/** Windows refuse souvent `rename` si un handle est ouvert : copie puis suppression. */
async function movePath(from: string, to: string): Promise<void> {
  try {
    await rename(from, to);
  } catch {
    await cp(from, to, { recursive: true, force: true });
    await rm(from, { recursive: true, force: true });
  }
  if (!(await exists(to)) || await exists(from)) throw new Error('Déplacement du dossier impossible');
}

function asCards(value: unknown): Record<string, Card> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const cards: Record<string, Card> = {};
  for (const [id, card] of Object.entries(value as Record<string, unknown>)) {
    if (!SLUG.test(id) || !card || typeof card !== 'object' || Array.isArray(card)) continue;
    cards[id] = card as Card;
  }
  return cards;
}

async function readCards(): Promise<Record<string, Card>> {
  try {
    return asCards(parse(await readFile(cardsFile(), 'utf8')));
  } catch { /* pas encore de yaml */ }
  try {
    const cards = asCards(JSON.parse(await readFile(legacyCardsFile(), 'utf8')));
    await writeCards(cards);
    await rm(legacyCardsFile(), { force: true });
    return cards;
  } catch {
    return {};
  }
}

async function writeCards(cards: Record<string, Card>): Promise<void> {
  await mkdir(sharedRoot(), { recursive: true });
  const text = stringify(cards, { lineWidth: 0 });
  await writeFile(cardsFile(), text.endsWith('\n') ? text : `${text}\n`, 'utf8');
}

/** Remplace une fiche sans changer sa place. Un nouvel identifiant prend la place de `replace`. */
function placeCard(cards: Record<string, Card>, id: string, card: Card, replace = id): Record<string, Card> {
  const next: Record<string, Card> = {};
  let placed = false;
  for (const key of Object.keys(cards)) {
    if (key === replace) {
      next[id] = card;
      placed = true;
    } else if (key !== id) next[key] = cards[key];
  }
  if (!placed) next[id] = card;
  return next;
}

function orderedIds(names: string[], cards: Record<string, Card>): string[] {
  const listed = Object.keys(cards).filter(id => names.includes(id));
  const rest = names.filter(id => !listed.includes(id)).sort((a, b) => a.localeCompare(b, 'fr'));
  return [...listed, ...rest];
}

export async function profileNames(): Promise<string[]> {
  let entries;
  try { entries = await readdir(usersRoot(), { withFileTypes: true }); }
  catch { return []; }
  const names = entries
    .filter(entry => entry.isDirectory() && !entry.name.startsWith('.') && SLUG.test(entry.name))
    .map(entry => entry.name)
    .sort((a, b) => a.localeCompare(b, 'fr'));
  return names;
}

export function isAdmin(name: string, names: string[], cards: Record<string, Card>): boolean {
  if (cards[name]?.admin === true) return true;
  if (cards[name]?.admin === false) return false;
  return !names.some(item => cards[item]?.admin === true) && name === DEFAULT_PROFILE;
}

export async function accountIsAdmin(name: string): Promise<boolean> {
  if (!name) return false;
  return isAdmin(name, await profileNames(), await readCards());
}

export async function readAccount(cookie: string | undefined): Promise<string> {
  const name = (cookie || '').trim();
  if (!name) return '';
  return (await profileNames()).includes(name) ? name : '';
}

export async function requireAccount(cookie: string | undefined): Promise<string> {
  const name = await readAccount(cookie);
  if (!name) throw new Error('Connexion requise');
  return name;
}

export async function requireAdmin(cookie: string | undefined): Promise<string> {
  const name = await requireAccount(cookie);
  if (!(await accountIsAdmin(name))) throw new Error('Réservé à l’administrateur');
  return name;
}

export async function requireEdit(cookie: string | undefined): Promise<string> {
  const name = await requireAccount(cookie);
  if (name !== activeProfile() && !(await accountIsAdmin(name))) throw new Error('Lecture seule');
  return name;
}

export async function profilePasswordMatches(name: string, password: string): Promise<boolean> {
  const given = password.trim();
  const hash = (await readCards())[name]?.passwordHash;
  if (hash) return sameSecret(hash, hashProfilePassword(given));
  return given === profilePassword(name);
}

export async function resolveProfileName(asked: string): Promise<string> {
  const needle = asked.trim().toLocaleLowerCase('fr');
  if (!needle) return '';
  const names = await profileNames();
  return names.find(name => name.toLocaleLowerCase('fr') === needle) || '';
}

export async function directoryEntries(): Promise<Array<{ id: string; name: string; admin: boolean; color?: string }>> {
  const names = await profileNames();
  const cards = await readCards();
  const out = [];
  for (const id of orderedIds(names, cards)) {
    let display = cards[id]?.name?.trim() || '';
    if (!display) {
      display = (await readUserIndex(userRoot(id))).coach;
    }
    const color = cards[id]?.color;
    out.push({
      id,
      name: display || id,
      admin: isAdmin(id, names, cards),
      color: color && COLOR.test(color) ? color.toLowerCase() : undefined
    });
  }
  return out;
}

export async function updateProfile(id: string, patch: { name?: string; color?: string; password?: string; admin?: boolean }): Promise<void> {
  const slug = id.trim();
  const names = await profileNames();
  if (!names.includes(slug)) throw new Error('Coach introuvable');
  const cards = await readCards();
  const card: Card = { ...cards[slug] };
  const display = typeof patch.name === 'string' ? patch.name.trim() : '';
  if (display) card.name = display;
  if (typeof patch.color === 'string') {
    const next = patch.color.trim();
    if (next && !COLOR.test(next)) throw new Error('Couleur invalide');
    if (next) card.color = next.toLowerCase();
    else delete card.color;
  }
  if (typeof patch.password === 'string' && patch.password.trim()) {
    card.passwordHash = hashProfilePassword(patch.password.trim());
  }
  if (typeof patch.admin === 'boolean') card.admin = patch.admin;
  const next = placeCard(cards, slug, card);
  if (!names.some(item => isAdmin(item, names, next))) throw new Error('Gardez au moins un administrateur');
  await writeCards(next);
  if (!display) return;
  try {
    await writeUserIndex(userRoot(slug), display);
  } catch { /* index absent */ }
}

export async function ensureProfilesMigrated(): Promise<void> {
  const root = sharedRoot();
  await mkdir(usersRoot(), { recursive: true });

  // Anciens profils à la racine data/<slug> → data/users/<slug>
  let flat;
  try { flat = await readdir(root, { withFileTypes: true }); }
  catch { flat = []; }
  for (const entry of flat) {
    if (!entry.isDirectory() || entry.name.startsWith('.') || RESERVED.has(entry.name) || !SLUG.test(entry.name)) continue;
    const from = path.join(root, entry.name);
    const to = path.join(usersRoot(), entry.name);
    if (await exists(to)) continue;
    const coachLike = (await exists(path.join(from, 'library')))
      || (await exists(path.join(from, 'seasons')))
      || (await exists(path.join(from, 'index.json')))
      || (await exists(path.join(from, USER_INDEX)));
    if (coachLike) await movePath(from, to);
  }

  const legacyLibrary = path.join(root, 'library');
  const legacySeasons = path.join(root, 'seasons');
  const home = userRoot(DEFAULT_PROFILE);
  const hasLegacy = (await exists(legacyLibrary)) || (await exists(legacySeasons));
  if (hasLegacy && !(await exists(path.join(home, 'library'))) && !(await exists(path.join(home, 'seasons')))) {
    await mkdir(home, { recursive: true });
    for (const name of ['library', 'seasons', 'index.json', 'index.yaml', 'coach.jpg', 'settings.yaml']) {
      const from = path.join(root, name);
      const to = path.join(home, name);
      if (await exists(from) && !(await exists(to))) await movePath(from, to);
    }
  }
  const names = await profileNames();
  if (!names.length && !(await exists(home))) {
    await mkdir(home, { recursive: true });
    await writeUserIndex(home, 'Coach');
    await mkdir(path.join(home, 'library'), { recursive: true });
    await mkdir(path.join(home, 'seasons'), { recursive: true });
  }
  for (const name of await profileNames()) {
    await migrateUserHome(userRoot(name));
    await migrateSettingsHome(userRoot(name));
  }
  const present = await profileNames();
  const cards = await readCards();
  if (!present.length) {
    cards[DEFAULT_PROFILE] = { ...(cards[DEFAULT_PROFILE] || {}), admin: true };
    await writeCards(cards);
  } else if (!present.some(name => isAdmin(name, present, cards))) {
    const id = present.includes(DEFAULT_PROFILE) ? DEFAULT_PROFILE : present[0];
    cards[id] = { ...cards[id], admin: true };
    await writeCards(cards);
  }
}

export async function createProfile(slug: string, displayName: string): Promise<string> {
  const id = slug.trim().toLocaleLowerCase('fr');
  if (!SLUG.test(id) || RESERVED.has(id)) throw new Error('Identifiant invalide');
  if ((await profileNames()).includes(id)) throw new Error('Ce coach existe déjà');
  const home = userRoot(id);
  await mkdir(path.join(home, 'library'), { recursive: true });
  await mkdir(path.join(home, 'seasons'), { recursive: true });
  const name = displayName.trim() || id;
  await writeUserIndex(home, name);
  const cards = await readCards();
  await writeCards(placeCard(cards, id, { admin: false, name }));
  return id;
}

export async function renameProfile(from: string, to: string, displayName = ''): Promise<string> {
  const src = from.trim();
  const id = to.trim().toLocaleLowerCase('fr');
  if (!src || !(await profileNames()).includes(src)) throw new Error('Coach introuvable');
  if (!SLUG.test(id) || RESERVED.has(id)) throw new Error('Identifiant invalide');
  if (src !== id && (await profileNames()).includes(id)) throw new Error('Ce coach existe déjà');
  if (src !== id) await movePath(userRoot(src), userRoot(id));
  const cards = await readCards();
  const prev = cards[src] || {};
  await writeCards(placeCard(cards, id, { ...prev, name: displayName.trim() || prev.name || id }, src));
  if (displayName.trim()) {
    try {
      await writeUserIndex(userRoot(id), displayName.trim());
    } catch { /* index absent */ }
  }
  return id;
}

export async function deleteProfile(slug: string): Promise<void> {
  const id = slug.trim();
  const names = await profileNames();
  if (!names.includes(id)) throw new Error('Coach introuvable');
  const cards = await readCards();
  if (isAdmin(id, names, cards) && !names.some(item => item !== id && isAdmin(item, names, cards))) {
    throw new Error('Gardez au moins un administrateur');
  }
  await rm(userRoot(id), { recursive: true, force: true });
  if (cards[id]) {
    const next: Record<string, Card> = {};
    for (const key of Object.keys(cards)) if (key !== id) next[key] = cards[key];
    await writeCards(next);
  }
}

/** L’ordre des clés de profiles.yaml est l’ordre des vignettes. */
export async function reorderProfiles(ids: string[]): Promise<void> {
  const names = await profileNames();
  const wanted = ids.map(id => id.trim()).filter(Boolean);
  if (wanted.length !== names.length || new Set(wanted).size !== wanted.length || wanted.some(id => !names.includes(id))) {
    throw new Error('Ordre invalide');
  }
  const cards = await readCards();
  const next: Record<string, Card> = {};
  for (const id of wanted) next[id] = cards[id] || {};
  await writeCards(next);
}

export function validProfileSlug(raw: string): boolean {
  return SLUG.test(raw.trim()) && !RESERVED.has(raw.trim());
}
