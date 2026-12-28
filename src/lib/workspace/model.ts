import {
  DEFAULT_PAGE,
  type DrillFields,
  type Page
} from '$lib/stores/workspace';
import { newUuid } from '$lib/utils/uuid';

export const ODS_NAME = 'classeur-fff-ligue-bretagne.ods';
export const PRODUCT = 'fc-coach-notebook';
export const WORKSPACE_TYPE = 'fccn-workspace:1';
export const CATEGORY_TYPE = 'fccn-category:0';
export const SEANCE_TYPE = 'fccn-principle:0';
export const EXERCISE_TYPE = 'fccn-practice:0';

export const PHASES = [
  'Conserver-progresser',
  'Déséquilibrer-finir',
  "S'opposer à la progression",
  "S'organiser pour protéger son but"
];

export const KINDS = [
  'Mise en train',
  'Procédé complémentaire',
  'Jeu',
  'Situation',
  'Exercice'
];

export const METHODS = ['Active', 'Directive'];

export const AREAS = [
  '1/2 terrain',
  'Surface de réparation',
  'Terrain foot à 11',
  'Foot à 8',
  'Zone centrale'
];

export const SECTION_TITLES = [
  'Objectif',
  'But',
  'Consignes',
  'Variables',
  'Comportements collectifs',
  'Comportements individuels',
  'Critères de réussite'
];

export const KNOWN = [
  { title: 'Objectif', key: 'objectif' },
  { title: 'But', key: 'but' },
  { title: 'Consignes', key: 'consignes' },
  { title: 'Variables', key: 'variables' },
  { title: 'Comportements collectifs', key: 'collectifs' },
  { title: 'Comportements individuels', key: 'individuels' },
  { title: 'Critères de réussite', key: 'criteres' }
] as const;

export type SectionKey = (typeof KNOWN)[number]['key'];

export interface TrainerInfo {
  type?: string;
  name: string;
}

export interface CategoryInfo {
  id: string;
  name: string;
  audience?: string;
  uuid?: string;
}

export interface SeanceHeader {
  id: string;
  name: string;
  sheet: string;
  date: string;
  phase: string;
  principle: string;
  means: string;
  markdown?: string;
}

export interface SeanceFile extends SeanceHeader {
  exercises: Page[];
}

export function emptyTrainer(): TrainerInfo {
  return { type: WORKSPACE_TYPE, name: '' };
}

type LegacyTrainer = Partial<TrainerInfo> & { produit?: string; prenom?: string; nom?: string; product?: string; sport?: string };

export function trainerFromJson(info: LegacyTrainer | null | undefined): TrainerInfo {
  const legacy = [info?.prenom, info?.nom].filter(Boolean).join(' ');
  return { type: WORKSPACE_TYPE, name: (info?.name || legacy).trim() };
}

export function isWorkspaceIndex(info: LegacyTrainer | null | undefined): boolean {
  if (!info) return false;
  return info.type === WORKSPACE_TYPE || info.type === 'fc-tactics-workspace' || info.product === PRODUCT || info.product === 'fc-tactics' || info.produit === PRODUCT || info.produit === 'fc-tactics' || Boolean(info.name || info.prenom || info.nom);
}

export function trainerLabel(t: TrainerInfo): string {
  return (t.name || '').trim();
}

const FORBIDDEN_DIR = /[<>:"/\\|?*\u0000-\u001f]/;
const RESERVED_DIR = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i;

export function directoryNameIssue(raw: string, kind: 'répertoire' | 'fichier' = 'répertoire'): string | null {
  const name = raw.trim();
  if (!name) return kind === 'fichier' ? 'Indique un nom de fichier.' : 'Indique un nom de répertoire.';
  if (name === '.' || name === '..' || FORBIDDEN_DIR.test(name) || /[. ]$/.test(name) || RESERVED_DIR.test(name)) {
    return `Ce nom ne peut pas être un ${kind}. Évite \\ / : * ? " < > | et les espaces ou points en fin de nom.`;
  }
  return null;
}

export function slug(name: string): string {
  const s = (name || 'sans-titre')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  return s || 'sans-titre';
}

export function blankExercise(name = 'Exercice 1'): Page {
  const page = structuredClone(DEFAULT_PAGE);
  page.id = newUuid();
  page.name = name;
  page.drill = {};
  return page;
}

function headingKey(title: string): SectionKey | null {
  const t = title.trim().toLowerCase();
  if (/crit[eè]res/.test(t)) return 'criteres';
  return KNOWN.find(h => h.title.toLowerCase() === t)?.key ?? null;
}

/** Split markdown into the cells the official sheet knows, plus everything else. */
export function splitMarkdown(md: string): { sections: Partial<Record<SectionKey, string>>; extra: string } {
  const sections: Partial<Record<SectionKey, string>> = {};
  const extras: string[] = [];
  let bucket: string[] = [];
  let key: SectionKey | 'extra' = 'extra';

  const flush = () => {
    const text = bucket.join('\n').trim();
    bucket = [];
    if (!text) return;
    if (key === 'extra') extras.push(text);
    else sections[key] = sections[key] ? `${sections[key]}\n\n${text}` : text;
  };

  for (const line of (md || '').split(/\r?\n/)) {
    const m = /^(#{1,6})\s+(.*)$/.exec(line);
    if (m) {
      flush();
      const known = headingKey(m[2]);
      if (known) key = known;
      else {
        key = 'extra';
        bucket.push(line);
      }
      continue;
    }
    bucket.push(line);
  }
  flush();
  return { sections, extra: extras.join('\n\n').trim() };
}

/** Consignes cell: the consignes section, then any prose that has no cell of its own. */
export function consignesCell(md: string): string {
  const { sections, extra } = splitMarkdown(md);
  return [sections.consignes || '', extra].filter(Boolean).join('\n\n');
}

/** Replace one sheet section and keep the other cells, including unmapped prose. */
export function writeSection(md: string, key: SectionKey, value: string): string {
  const split = splitMarkdown(md);
  split.sections[key] = value;
  if (key === 'consignes') split.extra = '';
  const base = markdownFromCells(split.sections);
  if (key !== 'consignes' && split.extra) return `${base}\n\n${split.extra}`.trim();
  return base;
}

export function markdownFromCells(cells: Partial<Record<SectionKey, string>>): string {
  const parts: string[] = [];
  for (const h of KNOWN) {
    const text = cells[h.key]?.trim();
    if (text) parts.push(`## ${h.title}\n\n${text}`);
  }
  return parts.join('\n\n');
}

export function drillFromBlock(block: {
  kind?: string;
  method?: string;
  duration?: string;
  area?: string;
  headcount?: string;
}): DrillFields {
  return {
    kind: block.kind || '',
    method: block.method || '',
    duration: block.duration || '',
    area: block.area || '',
    headcount: block.headcount || '',
    equipment: ''
  };
}
