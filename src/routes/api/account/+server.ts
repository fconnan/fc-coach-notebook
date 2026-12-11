import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { ACCOUNT_COOKIE, accountCookie } from '$lib/server/auth';
import {
  accountIsAdmin,
  activeProfile,
  directoryEntries,
  profilePasswordMatches,
  readAccount,
  resolveProfileName
} from '$lib/server/profiles';

export const GET: RequestHandler = async ({ cookies }) => {
  const name = await readAccount(cookies.get(ACCOUNT_COOKIE));
  const profile = activeProfile();
  const directory = await directoryEntries();
  return json({
    name,
    profile,
    admin: name ? await accountIsAdmin(name) : false,
    directory
  });
};

export const POST: RequestHandler = async ({ request, cookies, url }) => {
  const body = await request.json().catch(() => null) as { action?: string; profile?: string; password?: string } | null;
  if (body?.action === 'logout') {
    cookies.delete(ACCOUNT_COOKIE, accountCookie(url));
    return json({ ok: true });
  }
  const asked = (body?.profile || '').trim();
  if (!asked) return json({ error: 'Indiquez un profil' }, { status: 400 });
  const name = await resolveProfileName(asked);
  if (!name) return json({ error: 'Profil introuvable' }, { status: 400 });
  if (!(await profilePasswordMatches(name, body?.password || ''))) {
    return json({ error: 'Mot de passe incorrect' }, { status: 401 });
  }
  cookies.set(ACCOUNT_COOKIE, name, accountCookie(url));
  return json({ name, admin: await accountIsAdmin(name) });
};
