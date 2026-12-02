import { writable } from 'svelte/store';

/** Le schéma occupe la fenêtre : le titre et les chemins sont masqués. */
export const schemaFill = writable(false);

/** Mode sombre de l’interface. Les vignettes s’en servent quand aucun schéma ni terrain ne décide. */
export const uiDark = writable(false);
