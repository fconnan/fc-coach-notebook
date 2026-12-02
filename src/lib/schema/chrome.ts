import { get, writable } from 'svelte/store';

/** Le schéma occupe la fenêtre : le titre et les chemins sont masqués. */
export const schemaFill = writable(false);

/** La page n’est plus limitée en largeur. Mémorisé pour la session. */
export const pageWide = writable(false);

const WIDE_KEY = 'fctactics.wide';

export function loadPageWide(): void {
  try { pageWide.set(sessionStorage.getItem(WIDE_KEY) === '1'); } catch { /* session fermée */ }
}

export function togglePageWide(): void {
  const next = !get(pageWide);
  pageWide.set(next);
  try { sessionStorage.setItem(WIDE_KEY, next ? '1' : '0'); } catch { /* quota */ }
}

/** Mode sombre de l’interface. Les vignettes s’en servent quand aucun schéma ni terrain ne décide. */
export const uiDark = writable(false);
