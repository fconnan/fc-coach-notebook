import { derived, get, writable } from 'svelte/store';
import type { ThemeInfo } from './catalog';

export interface CoachCard {
  id: string;
  name: string;
  admin: boolean;
  color?: string;
}

export const DEFAULT_AVATAR_COLOR = '#94a3b8';

export function coachInitial(name: string): string {
  return [...name.trim()][0]?.toLocaleUpperCase('fr') ?? '';
}

/** Encre lisible sur le fond de l’avatar. */
export function avatarInk(color: string): string {
  const hex = color.trim();
  const full = /^#[0-9a-fA-F]{3}$/.test(hex)
    ? `#${hex[1]}${hex[1]}${hex[2]}${hex[2]}${hex[3]}${hex[3]}`
    : /^#[0-9a-fA-F]{8}$/.test(hex) ? hex.slice(0, 7) : hex;
  const value = Number.parseInt(full.slice(1), 16);
  if (!/^#[0-9a-fA-F]{6}$/.test(full) || !Number.isFinite(value)) return '#1f2937';
  const red = (value >> 16) & 255;
  const green = (value >> 8) & 255;
  const blue = value & 255;
  return red * 299 + green * 587 + blue * 114 > 160000 ? '#1f2937' : '#ffffff';
}

export const account = writable('');
export const viewedProfile = writable('');
export const directory = writable<CoachCard[]>([]);
export const accountThemes = writable<ThemeInfo[]>([]);

/** Dossier local : édition libre. Serveur : le coach consulté, ou un administrateur. */
export const canEdit = derived(
  [account, viewedProfile, directory],
  ([name, current, list]) => !current || Boolean(name && (name === current || list.some(item => item.id === name && item.admin)))
);

export const canCopy = derived(account, name => Boolean(name));

export const accountAdmin = derived(
  [account, directory],
  ([name, list]) => Boolean(name && list.some(item => item.id === name && item.admin))
);

export function applyProfilePayload(data: {
  account?: string;
  profile?: string;
  directory?: CoachCard[];
  accountThemes?: ThemeInfo[];
  themes?: ThemeInfo[];
  canEdit?: boolean;
}) {
  if (typeof data.account === 'string') account.set(data.account);
  if (typeof data.profile === 'string') viewedProfile.set(data.profile);
  if (Array.isArray(data.directory)) directory.set(data.directory);
  if (Array.isArray(data.accountThemes)) accountThemes.set(data.accountThemes);
  else if (data.canEdit && Array.isArray(data.themes)) accountThemes.set(data.themes);
}

export async function fetchAccount(): Promise<void> {
  try {
    const response = await fetch('/api/account');
    if (!response.ok) return;
    const data = await response.json() as {
      name?: string;
      profile?: string;
      admin?: boolean;
      directory?: CoachCard[];
    };
    account.set(data.name || '');
    if (typeof data.profile === 'string') viewedProfile.set(data.profile);
    if (Array.isArray(data.directory)) directory.set(data.directory);
  } catch { /* hors ligne */ }
}

export async function connectProfile(name: string, password: string): Promise<string | null> {
  const response = await fetch('/api/account', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ profile: name, password })
  });
  const data = await response.json().catch(() => ({})) as { name?: string; error?: string };
  if (!response.ok) return data.error || 'Connexion impossible.';
  const id = data.name || name;
  account.set(id);
  const switched = await selectViewedProfile(id);
  if (switched) return switched;
  return null;
}

export async function disconnectProfile(): Promise<void> {
  await fetch('/api/account', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'logout' })
  });
  account.set('');
}

export async function selectViewedProfile(id: string): Promise<string | null> {
  const response = await fetch('/api/workspace', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ type: 'use', profile: id })
  });
  const data = await response.json().catch(() => ({})) as { profile?: string; error?: string };
  if (!response.ok) return data.error || 'Profil introuvable.';
  viewedProfile.set(data.profile || id);
  return null;
}

export async function updateCoach(id: string, patch: { slug: string; name: string; color: string; password: string; admin: boolean }): Promise<string | null> {
  const response = await fetch('/api/workspace', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      type: 'update-profile',
      id,
      slug: patch.slug.trim().toLocaleLowerCase('fr'),
      name: patch.name,
      color: patch.color,
      admin: patch.admin,
      password: patch.password.trim() || undefined
    })
  });
  const data = await response.json().catch(() => ({})) as { id?: string; error?: string };
  if (!response.ok) return data.error || 'Enregistrement impossible.';
  const next = data.id || id;
  if (get(account) === id) account.set(next);
  if (get(viewedProfile) === id) viewedProfile.set(next);
  await fetchAccount();
  return null;
}

export async function deleteCoach(id: string): Promise<string | null> {
  const response = await fetch('/api/workspace', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ type: 'delete-profile', id })
  });
  const data = await response.json().catch(() => ({})) as { error?: string };
  if (!response.ok) return data.error || 'Suppression impossible.';
  await fetchAccount();
  return null;
}

export async function reorderCoaches(ids: string[]): Promise<string | null> {
  const response = await fetch('/api/workspace', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ type: 'reorder-profiles', ids })
  });
  const data = await response.json().catch(() => ({})) as { error?: string };
  if (!response.ok) return data.error || 'Réordonnancement impossible.';
  await fetchAccount();
  return null;
}

export async function createCoach(slug: string, displayName: string): Promise<string | null> {
  const response = await fetch('/api/workspace', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ type: 'create-profile', slug, name: displayName })
  });
  const data = await response.json().catch(() => ({})) as { id?: string; error?: string };
  if (!response.ok) return data.error || 'Création impossible.';
  await fetchAccount();
  return null;
}

export function editingAllowed(): boolean {
  return get(canEdit);
}
