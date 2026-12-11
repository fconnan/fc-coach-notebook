import { createHash, timingSafeEqual } from 'node:crypto';

export const ACCOUNT_COOKIE = 'fccn_account';
export const PROFILE_COOKIE = 'fccn_profile';

export function accountCookie(url: URL) {
  return { path: '/', httpOnly: true, sameSite: 'lax' as const, secure: url.protocol === 'https:', maxAge: 60 * 60 * 24 * 400 };
}

export function profileCookie(url: URL) {
  return accountCookie(url);
}

/** Mot de passe par défaut : double initiale du slug (`ia` → `ii`). */
export function profilePassword(name: string): string {
  const letter = [...name.trim()][0]?.toLocaleLowerCase('fr') ?? '';
  return letter ? letter + letter : '';
}

export function hashProfilePassword(password: string): string {
  return createHash('sha256').update(`fccn-profile:${password}`).digest('hex');
}

export function sameSecret(left: string, right: string): boolean {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}
