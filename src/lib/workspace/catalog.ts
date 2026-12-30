import { folderSlug } from './exerciseFile';

export type WorkspaceArea = 'categories' | 'elements' | 'seasons' | 'themes';
export type WorkspaceDoor = 'repertoire' | 'season' | 'elements';

export const WORKSPACE_AREAS: { id: WorkspaceArea; label: string }[] = [
  { id: 'categories', label: 'Catégories' },
  { id: 'elements', label: 'Composants' },
  { id: 'seasons', label: 'Séances' },
  { id: 'themes', label: 'Bibliothèque' }
];

export const WORKSPACE_DOORS: {
  id: WorkspaceDoor;
  label: string;
  line: string;
  children: { id: WorkspaceArea; label: string }[];
}[] = [
  {
    id: 'repertoire',
    label: 'Bibliothèque',
    line: 'Vos procédés, rangés par phase et par principe de jeu.',
    children: []
  },
  {
    id: 'season',
    label: 'Séances',
    line: 'Planifier les séances de vos catégories et suivre vos joueurs.',
    children: [
      { id: 'seasons', label: 'Séances' }
    ]
  },
  {
    id: 'elements',
    label: 'Composants',
    line: 'Objets du panneau Composants, partagés par tous les coachs.',
    children: []
  }
];

export function doorOf(area: WorkspaceArea | ''): WorkspaceDoor | '' {
  if (area === 'themes') return 'repertoire';
  if (area === 'elements') return 'elements';
  return WORKSPACE_DOORS.find(door => door.children.some(child => child.id === area))?.id || '';
}

export interface SeasonSlot {
  date: string;
  session: string;
  sessionName: string;
  exercises?: string[];
  bilan?: string;
}

export const COACH_IMAGE = 'coach.jpg';
export const PLAYER_IMAGE = 'player.jpg';
export const PLAYERS_DIR = 'players';
export const EVALUATIONS_DIR = 'evaluations';

export function coachName(value: unknown): string {
  if (typeof value === 'string') return value.trim();
  if (value && typeof value === 'object' && typeof (value as { name?: unknown }).name === 'string') {
    return (value as { name: string }).name.trim();
  }
  return '';
}

export function playerNames(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const names: string[] = [];
  const seen = new Set<string>();
  for (const item of value) {
    if (typeof item !== 'string') continue;
    const name = item.trim();
    const id = folderSlug(name);
    if (!name || !id || seen.has(id)) continue;
    seen.add(id);
    names.push(name);
  }
  return names;
}

const PLAYER_ITEM = /^([-*+]\s+)(.+?)\s*$/;

/** Les joueurs de la saison sont les items de premier niveau de son content.md. */
export function seasonPlayerNames(markdown: string): string[] {
  return playerNames(markdown.split(/\r?\n/).flatMap(line => {
    const match = PLAYER_ITEM.exec(line);
    return match ? [match[2]] : [];
  }));
}

export function renameSeasonPlayer(markdown: string, currentName: string, name: string): string | null {
  const current = folderSlug(currentName);
  if (!current) return null;
  let found = false;
  const lines = markdown.split(/\r?\n/).map(line => {
    const match = PLAYER_ITEM.exec(line);
    if (found || !match || folderSlug(match[2]) !== current) return line;
    found = true;
    return `${match[1]}${name}`;
  });
  return found ? lines.join('\n') : null;
}

export interface SeasonPlayer {
  id: string;
  name: string;
  evaluations: string[];
}

export interface CategoryInfo {
  id: string;
  uuid?: string;
  name: string;
  markdown: string;
  players: SeasonPlayer[];
  slots: SeasonSlot[];
}

export interface SeasonInfo {
  id: string;
  uuid?: string;
  name: string;
  markdown: string;
  categories: CategoryInfo[];
}

export function findCategory(season: SeasonInfo | null | undefined, token: string): CategoryInfo | null {
  if (!season || !token) return null;
  return season.categories.find(category => category.id === token || category.uuid === token)
    || season.categories.find(category => folderSlug(category.name) === token)
    || null;
}

export interface ThemeSessionInfo {
  id: string;
  folder: string;
  name: string;
  exercises: number;
}

type StoredSlot = { session?: unknown; exercises?: unknown };

/** Créneaux d'une saison sans les séances ni les exercices supprimés, ou null si rien ne change. */
export function pruneSlots<T extends StoredSlot>(slots: T[], sessions: Set<string>, exercises: Set<string>): T[] | null {
  let changed = false;
  const next = slots.flatMap(slot => {
    if (sessions.has(String(slot.session || ''))) {
      changed = true;
      return [];
    }
    if (!Array.isArray(slot.exercises) || !slot.exercises.some(id => exercises.has(id))) return [slot];
    changed = true;
    return [{ ...slot, exercises: slot.exercises.filter(id => !exercises.has(id)) }];
  });
  return changed ? next : null;
}

export interface ThemeInfo {
  id: string;
  name: string;
  uuid: string;
  sessions: ThemeSessionInfo[];
}

export const REPERTOIRE_TYPE = 'fccn-library:0';
export const PHASE_TYPE = 'fccn-phase:0';
export const PRINCIPLE_TYPE = 'fccn-principle:0';
export const PRACTICE_TYPE = 'fccn-practice:0';
export const SEASON_TYPE = 'fccn-season:0';
export const CATEGORY_TYPE = 'fccn-category:0';
export const PLAYER_TYPE = 'fccn-player:0';

/** Dossier de la bibliothèque (`data/library`). */
export const THEMES_DIR = 'library';

/** Dossier des composants de schéma (`data/components`). */
export const COMPONENTS_DIR = 'components';

export const COMPONENT_FAMILIES: { id: string; label: string }[] = [
  { id: 'pitches', label: 'Terrains' },
  { id: 'bandes', label: 'Bandes' },
  { id: 'players', label: 'Joueurs' },
  { id: 'equipment', label: 'Matériel' },
  { id: 'setups', label: 'Dispositifs' },
  { id: 'zones', label: 'Zones' },
  { id: 'arrows', label: 'Tracés' },
  { id: 'formations', label: 'Compositions' },
  { id: 'samples', label: 'Exemples' }
];

export function familyLabel(folder: string): string {
  return COMPONENT_FAMILIES.find(family => family.id === folder)?.label || folder;
}

/** Dossier des saisons dans l'espace de travail (`data/seasons/<uuid>`). */
export const SEASONS_DIR = 'seasons';

/** Key stored in the `themes` list of themes/index.json. */
export function themeKey(theme: Pick<ThemeInfo, 'id' | 'uuid'>): string {
  return theme.uuid || theme.id;
}

export type LibraryFileKind = 'folder' | 'yaml' | 'svg';

export interface LibraryItem {
  /** Chemin depuis la racine des données, par exemple `elements/objects/cone.yaml`. */
  path: string;
  name: string;
  kind: LibraryFileKind;
}

/** Chemin sous `components/` ou `elements/`, sans le préfixe. */
export function elementRel(path: string): string {
  if (path.startsWith('elements/')) return path.slice('elements/'.length);
  if (path.startsWith('components/')) return path.slice('components/'.length);
  return path;
}

/** Famille d'un fichier : `sample` pour `sample.zones` ou `sample.zones.yaml`, `arrow` pour `arrow.svg`. */
export function elementFamily(name: string): string {
  const stem = name.trim().replace(/\.(ya?ml|svg)$/i, '');
  const dot = stem.indexOf('.');
  return (dot === -1 ? stem : stem.slice(0, dot)).trim();
}

/** Préfixe partagé par les fichiers d'un dossier. Vide si les familles diffèrent ou si le dossier est vide. */
export function sharedElementPrefix(names: string[]): string {
  const families = new Set<string>();
  for (const name of names) {
    const family = elementFamily(name);
    if (family) families.add(family);
  }
  return families.size === 1 ? [...families][0] : '';
}

/** Ajoute le préfixe du dossier quand le nom n'est pas déjà un chemin pointé. */
export function withElementPrefix(fileName: string, siblingNames: string[]): string {
  const name = fileName.trim();
  if (!name || name.includes('.')) return name;
  const prefix = sharedElementPrefix(siblingNames);
  return prefix ? `${prefix}.${name}` : name;
}

export function areaLabel(id: WorkspaceArea): string {
  return WORKSPACE_AREAS.find(area => area.id === id)?.label || id;
}
