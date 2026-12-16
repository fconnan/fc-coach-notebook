import { ENGINE_PATHS, type EnginePath } from './layout';

/** Contrôle du panneau pour un champ `$catégorie.champ`. */
export type EngineKind = 'number' | 'share' | 'bool' | 'choice' | 'color' | 'text' | 'list' | 'object';

export interface EngineField {
  category: string;
  field: string;
  /** Chemin pointé, sans le `$`. */
  path: string;
  internal: string;
  legacy: string;
  categoryLabel: string;
  label: string;
  kind: EngineKind;
  options?: string[];
  overridable: boolean;
}

const CATEGORIES: Record<string, string> = {
  insert: 'Insertion',
  size: 'Taille',
  drawing: 'Dessin',
  field: 'Terrain',
  layout: 'Mise en page',
  layer: 'Calque',
  render: 'Rendu',
  action: 'Action',
  view: 'Vue',
  display: 'Affichage',
  visibility: 'Lisibilité'
};

const META: Record<string, { label: string; kind: EngineKind; options?: string[] }> = {
  'insert.kind': { label: 'Genre', kind: 'choice', options: ['field', 'group', 'number', 'path', 'point'] },
  'insert.length': { label: 'Longueur', kind: 'share' },
  'insert.unique': { label: 'Unique', kind: 'bool' },
  'size.width': { label: 'Largeur', kind: 'number' },
  'size.length': { label: 'Longueur', kind: 'number' },
  'size.min': { label: 'Minimum', kind: 'share' },
  'size.fit': { label: 'Ajustement', kind: 'choice', options: ['none', 'ratio', 'free'] },
  'drawing.width': { label: 'Largeur', kind: 'number' },
  'drawing.height': { label: 'Hauteur', kind: 'number' },
  'drawing.stretch-x': { label: 'Étirement x', kind: 'text' },
  'drawing.stretch-y': { label: 'Étirement y', kind: 'text' },
  'drawing.upright': { label: 'Horizontal', kind: 'list' },
  'drawing.view-box': { label: 'View box', kind: 'text' },
  'field.frame': { label: 'Cadre', kind: 'bool' },
  'field.margin': { label: 'Marge', kind: 'number' },
  'field.around': { label: 'Pourtour', kind: 'color' },
  'field.origin': { label: 'Origine', kind: 'object' },
  'field.inherit-origin': { label: 'Origine héritée', kind: 'bool' },
  'field.guide': { label: 'Guide', kind: 'text' },
  'field.box': { label: 'Boîte', kind: 'choice', options: ['full', 'content'] },
  'field.boundary': { label: 'Limite', kind: 'text' },
  'layout.units': { label: 'Unités', kind: 'choice', options: ['meters', 'relative', 'fill'] },
  'layout.fill': { label: 'Remplissage', kind: 'choice', options: ['parent'] },
  'layer.order': { label: 'Ordre', kind: 'number' },
  'layer.band': { label: 'Couche', kind: 'number' },
  'layer.fixed': { label: 'Fixe', kind: 'bool' },
  'render.theme': { label: 'Thème', kind: 'choice', options: ['dark', 'light'] },
  'render.wash': { label: 'Lavis', kind: 'bool' },
  'action.role': { label: 'Rôle', kind: 'choice', options: ['player', 'ball', 'player_run', 'player_move', 'ball_move'] },
  'action.trace': { label: 'Tracé', kind: 'object' },
  'action.speed': { label: 'Vitesse', kind: 'object' },
  'action.past': { label: 'Garder les flèches passées', kind: 'bool' },
  'visibility.schema': { label: 'Schéma', kind: 'object' },
  'visibility.thumb': { label: 'Vignette', kind: 'object' },
  'visibility.print': { label: 'Impression', kind: 'object' },
  'view.perspective': { label: 'Perspective', kind: 'number' },
  'display.scale': { label: 'Échelle', kind: 'number' },
  'display.min': { label: 'Minimum affiché', kind: 'object' },
  'display.numbers': { label: 'Numéros', kind: 'bool' }
};

function fieldOf(row: EnginePath): EngineField {
  const path = `${row.category}.${row.field}`;
  const meta = META[path];
  if (!meta) throw new Error(`Champ ${path} sans libellé`);
  return {
    category: row.category,
    field: row.field,
    path,
    internal: row.internal,
    legacy: row.legacy,
    categoryLabel: CATEGORIES[row.category] || row.category,
    label: meta.label,
    kind: meta.kind,
    options: meta.options,
    overridable: row.overridable
  };
}

export const ENGINE_FIELDS: EngineField[] = ENGINE_PATHS.map(fieldOf);

export function engineField(path: string): EngineField | undefined {
  return ENGINE_FIELDS.find(item => item.path === path);
}

/** Catégories dans l’ordre du catalogue, sans doublon. */
export function engineCategories(): Array<{ id: string; label: string; fields: EngineField[] }> {
  const groups: Array<{ id: string; label: string; fields: EngineField[] }> = [];
  for (const field of ENGINE_FIELDS) {
    const last = groups.at(-1);
    if (last?.id === field.category) last.fields.push(field);
    else groups.push({ id: field.category, label: field.categoryLabel, fields: [field] });
  }
  return groups;
}
