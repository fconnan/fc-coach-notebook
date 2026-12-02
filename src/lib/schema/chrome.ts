import { get, writable } from 'svelte/store';

/** Le schéma occupe la fenêtre : le titre et les chemins sont masqués. */
export const schemaFill = writable(false);

/** La page n’est plus limitée en largeur. Mémorisé pour la session. */
export const pageWide = writable(false);

/** Plafond des barres Éléments et Fond après un élargissement ou un agrandissement. */
export const sideLock = writable<{ left: number; right: number } | null>(null);

const WIDE_KEY = 'fctactics.wide';

export function loadPageWide(): void {
  try { pageWide.set(sessionStorage.getItem(WIDE_KEY) === '1'); } catch { /* session fermée */ }
}

export function setPageWide(next: boolean): void {
  pageWide.set(next);
  try { sessionStorage.setItem(WIDE_KEY, next ? '1' : '0'); } catch { /* quota */ }
}

export function togglePageWide(): void {
  setPageWide(!get(pageWide));
}

/** Mode sombre de l’interface. Les vignettes s’en servent quand aucun schéma ni terrain ne décide. */
export const uiDark = writable(false);
