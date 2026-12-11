import type { Handle } from '@sveltejs/kit';
import { PROFILE_COOKIE } from '$lib/server/auth';
import { ensureProfilesMigrated, profileNames, resolveActiveProfile, withProfile } from '$lib/server/profiles';

let ready: Promise<void> | null = null;

/** Ne bloque jamais le site : la migration est best-effort. */
function prepare(): Promise<void> {
  if (!ready) {
    ready = ensureProfilesMigrated().catch(async error => {
      console.error('Migration profils:', error);
      try { await profileNames(); } catch { /* ignore */ }
    });
  }
  return ready;
}

export const handle: Handle = async ({ event, resolve }) => {
  try {
    await prepare();
  } catch (error) {
    console.error('Préparation profils:', error);
  }
  let profile = 'ia';
  try {
    profile = await resolveActiveProfile(event.cookies.get(PROFILE_COOKIE) || '');
  } catch (error) {
    console.error('Profil actif:', error);
  }
  return withProfile(profile, () => resolve(event));
};
