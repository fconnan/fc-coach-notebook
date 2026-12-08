import { get, writable } from 'svelte/store';

/** Le schéma occupe la fenêtre : le titre et les chemins sont masqués. */
export const schemaFill = writable(false);

/** La vue ouverte n’est plus limitée en largeur. Chaque vue garde la sienne. */
export const pageWide = writable(false);

/** Plafond des barres Éléments et Fond après un élargissement ou un agrandissement. */
export const sideLock = writable<{ left: number; right: number } | null>(null);

/** Vues qui tiennent le cadre, de la plus ancienne à la plus récente. */
const owners: string[] = [];

function slot(view: string, kind: 'wide' | 'fill'): string {
  return `fctactics.view.${kind}:${view}`;
}

function readFlag(key: string): boolean {
  try { return sessionStorage.getItem(key) === '1'; } catch { return false; }
}

function writeFlag(key: string, next: boolean): void {
  try { sessionStorage.setItem(key, next ? '1' : '0'); } catch { /* quota */ }
}

function applyOwner(view: string | undefined): void {
  if (!view) {
    pageWide.set(false);
    schemaFill.set(false);
    return;
  }
  const fill = readFlag(slot(view, 'fill'));
  pageWide.set(!fill && readFlag(slot(view, 'wide')));
  schemaFill.set(fill);
}

/** La vue prend le cadre et retrouve son élargissement et son agrandissement. */
export function attachViewChrome(view: string): { wide: boolean; fill: boolean } {
  owners.push(view);
  const fill = readFlag(slot(view, 'fill'));
  const wide = !fill && readFlag(slot(view, 'wide'));
  pageWide.set(wide);
  schemaFill.set(fill);
  return { wide, fill };
}

/** La vue lâche le cadre. La vue d’en dessous, ou l’accueil, reprend sa place. */
export function detachViewChrome(view: string): void {
  const top = owners[owners.length - 1] === view;
  const index = owners.lastIndexOf(view);
  if (index >= 0) owners.splice(index, 1);
  if (top) applyOwner(owners[owners.length - 1]);
}

export function setPageWide(next: boolean): void {
  pageWide.set(next);
  const view = owners[owners.length - 1];
  if (view) writeFlag(slot(view, 'wide'), next);
}

export function setViewFill(next: boolean): void {
  schemaFill.set(next);
  const view = owners[owners.length - 1];
  if (!view) return;
  writeFlag(slot(view, 'fill'), next);
  if (next) setPageWide(false);
}

export function togglePageWide(): void {
  setPageWide(!get(pageWide));
}

/** Mode sombre de l’interface. Les vignettes s’en servent quand aucun schéma ni terrain ne décide. */
export const uiDark = writable(false);
