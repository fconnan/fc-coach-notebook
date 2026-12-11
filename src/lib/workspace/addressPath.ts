import { WORKSPACE_AREAS, WORKSPACE_DOORS, type WorkspaceArea, type WorkspaceDoor } from './catalog';

export interface AddressTarget {
  door: WorkspaceDoor | '';
  area: WorkspaceArea | '';
  item: string;
  child: string;
  exercise: string;
  player?: string;
  /** Page Réglages. `/` reste la liste des coachs. */
  settings?: boolean;
  /** Coach ouvert : `/home/<id>` est son ancienne page d’accueil. */
  coach?: string;
}

const doors = new Set<string>(WORKSPACE_DOORS.map(door => door.id));
const areas = new Set<string>(WORKSPACE_AREAS.map(area => area.id));

export function parseAddress(pathname: string): AddressTarget | null {
  const parts = pathname.split('/').filter(Boolean);
  const empty = { door: '', area: '', item: '', child: '', exercise: '' } as AddressTarget;
  if (!parts.length) return empty;
  if (parts[0] === 'home') {
    const coach = parts[1] || '';
    if (!coach) return empty;
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(coach)) return null;
    if (parts.length === 2) return { ...empty, coach };
    const inner = parseAddress(`/${parts.slice(2).join('/')}`);
    if (!inner || inner.settings) return null;
    return { ...inner, coach };
  }
  if (parts[0] === 'settings' && parts.length === 1) return { ...empty, settings: true };
  if (parts[0] === 'settings' && parts[1] === 'components') {
    return { door: 'elements', area: 'elements', item: parts.slice(2).join('/'), child: '', exercise: '' };
  }
  if (parts[0] === 'library' || parts[0] === 'repertoire') {
    let rest = parts.slice(1);
    if (rest[0] === 'themes') rest = rest.slice(1);
    if (rest[0] === 'categories') rest = [];
    return { door: 'repertoire', area: 'themes', item: rest[0] || '', child: rest[1] || '', exercise: rest[2] || '' };
  }
  if (parts[0] === 'seasons' || parts[0] === 'season') {
    if (parts[3] === 'players') {
      return { door: 'season', area: 'seasons', item: parts[1] || '', child: parts[2] || '', player: parts[4] || '', exercise: parts[5] || '' };
    }
    return { door: 'season', area: 'seasons', item: parts[1] || '', child: parts[2] || '', exercise: parts[3] || '' };
  }
  if (parts[0] === 'elements' || parts[0] === 'components') {
    return { door: 'elements', area: 'elements', item: parts.slice(1).join('/'), child: '', exercise: '' };
  }
  const door = parts[0];
  if (!doors.has(door)) return empty;
  const area = parts[1] || '';
  if (area && !areas.has(area)) return null;
  return {
    door: door as WorkspaceDoor,
    area: area as WorkspaceArea | '',
    item: parts[2] || '',
    child: parts[3] || '',
    exercise: parts[4] || ''
  };
}

export function addressPath(target: AddressTarget): string {
  if (target.settings) return '/settings';
  const body = doorPath(target);
  if (!target.coach || target.door === 'elements') return body;
  if (body === '/') return `/home/${target.coach}`;
  return `/home/${target.coach}${body}`;
}

function doorPath(target: AddressTarget): string {
  if (!target.door) return '/';
  if (target.door === 'repertoire') {
    const parts = ['library', target.item, target.child, target.exercise].filter(Boolean);
    return `/${parts.join('/')}`;
  }
  if (target.door === 'season') {
    const parts = ['seasons', target.item, target.child].filter(Boolean);
    if (target.player) parts.push('players', target.player);
    if (target.exercise) parts.push(target.exercise);
    return `/${parts.join('/')}`;
  }
  if (target.door === 'elements') {
    return target.item ? `/settings/components/${target.item}` : '/settings/components';
  }
  const parts: string[] = [target.door];
  if (target.area) {
    parts.push(target.area);
    if (target.item) parts.push(target.item);
    if (target.child) parts.push(target.child);
    if (target.exercise) parts.push(target.exercise);
  }
  return `/${parts.join('/')}`;
}
