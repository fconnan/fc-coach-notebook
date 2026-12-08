import { engineCategories, engineField, type EngineField } from './engineFields';
import { PIVOT_TURNS, pivotTurn } from './layout';
import type { InspectorField, InspectorGroup, InspectorOption, InspectorTab } from '$lib/components/layout/inspector';
import type { ActionSpeed } from './play';
import type { ParamSession } from './parameters';
import { settingsGroups, type DefaultSlot, type SettingsValues } from './settingsInspector';
import type { ArrowStyle, ShapeStyle } from './shapeStyle';
import type { SchemaDoc } from './types';
import { DEFAULT_PROPERTIES, type PropertyTab, type VisibilitySettings } from './viewStyles';

export interface InspectorParam {
  key: string;
  names: string[];
  current: string;
  options?: InspectorOption[];
}

export interface InspectorInput {
  /** Rien n’est sélectionné : le fond du fichier. */
  page: boolean;
  /** Un nœud de tracé : seulement Disposition. */
  knot: boolean;
  label: string;
  editable: boolean;
  locked: boolean;
  canGroup: boolean;
  canUngroup: boolean;
  ungroupTitle: string;
  title: string;
  dx: number;
  dy: number;
  placeHint: string;
  doc: SchemaDoc | null;
  /** Paramètres d’auteur du fichier élément. */
  author: Array<{ key: string; value: string; names: string[] }>;
  /** Défauts `type.champ` du schéma. */
  defaults: DefaultSlot[];
  /** Réglages de l'application, hérités par le fond d'un schéma. */
  appSpeed: ActionSpeed;
  appVisibility: VisibilitySettings;
  appParams: ParamSession;
  pitch?: SettingsValues['pitch'];
  params: InspectorParam[];
  name: string;
  args: Record<string, unknown> | null;
  style: ShapeStyle | null;
  styles: ShapeStyle[];
  arrow: ArrowStyle | null;
  /** Geste sélectionné : course, conduite, passe ou tir. */
  actionKind: '' | 'run' | 'dribble' | 'pass' | 'shoot';
  /** La cible est un joueur : le geste reste une passe. */
  aimsPlayer: boolean;
  /** Course ou conduite visée par une passe. Nul si la case ne s’applique pas. */
  meet: boolean | null;
  canAdd: boolean;
  canRemove: boolean;
  canDelete: boolean;
  /** Onglets du fond. Absent : la disposition par défaut. */
  properties?: PropertyTab[];
}

const COLOR_KEYS = new Set(['color', 'ink', 'line', 'fill', 'stripe', 'shade', 'around']);

function textOf(value: unknown): string {
  if (value === undefined || value === null || value === '') return '';
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (Array.isArray(value)) return value.map(item => String(item)).join(' ');
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}

function pageValue(doc: SchemaDoc, field: EngineField): string {
  if (field.path === 'display.scale') {
    const scale = doc.sizes?.scale;
    return scale == null ? '' : String(scale);
  }
  if (field.path === 'display.min') {
    const sizes = doc.sizes;
    if (!sizes) return '';
    const rest: Record<string, unknown> = { ...sizes };
    delete rest.scale;
    return Object.keys(rest).length ? JSON.stringify(rest) : '';
  }
  if (field.path === 'field.origin' && doc.origin) {
    return `${doc.origin.x ?? 0} ${doc.origin.y ?? 0}`;
  }
  return textOf((doc as Record<string, unknown>)[field.internal]);
}

function fieldOf(field: EngineField, value: string): InspectorField {
  const base = { id: `engine:${field.path}`, label: field.label, value };
  if (field.path === 'view.pivot') {
    return {
      ...base,
      kind: 'choice',
      value: String(pivotTurn(Number(value)) ?? 0),
      clear: false,
      options: PIVOT_TURNS.map(item => ({ value: String(item), label: `${item}°` }))
    };
  }
  if (field.kind === 'bool') return { ...base, kind: 'bool' };
  if (field.kind === 'choice') return { ...base, kind: 'choice', options: (field.options || []).map(item => ({ value: item, label: item })) };
  if (field.kind === 'color') return { ...base, kind: 'color', live: true };
  if (field.kind === 'share') return { ...base, kind: 'text' };
  if (field.kind === 'number') {
    const live = field.path === 'view.perspective';
    return {
      ...base,
      kind: 'number',
      live,
      wide: live,
      min: live ? 0 : undefined,
      max: live ? 60 : undefined,
      step: live ? 1 : undefined
    };
  }
  const wide = field.kind === 'list' || field.kind === 'object' || field.field === 'view-box' || field.field === 'boundary';
  return { ...base, kind: 'text', wide };
}

function paramField(param: InspectorParam): InspectorField {
  if (param.options?.some(item => item.preview) || param.names.length) {
    const options = param.options && param.options.length
      ? param.options
      : [
          { value: '', label: 'Défaut' },
          ...param.names.map(name => ({ value: name, label: name }))
        ];
    return { id: `param:${param.key}`, label: param.key, kind: options.some(item => item.preview) ? 'tiles' : 'choice', value: param.current, options };
  }
  if (COLOR_KEYS.has(param.key) || param.current.startsWith('#')) {
    return { id: `param:${param.key}`, label: param.key, kind: 'color', value: param.current, live: true };
  }
  return { id: `param:${param.key}`, label: param.key, kind: 'text', value: param.current };
}

function styleGroup(style: ShapeStyle, styles: ShapeStyle[]): InspectorGroup {
  return { id: 'style', title: 'Style', fields: [], pane: 'style', style, styles };
}

function arrowGroup(arrow: ArrowStyle): InspectorGroup {
  return {
    id: 'action',
    title: 'Action',
    fields: [
      { id: 'arrow.motif', label: 'Motif', kind: 'choice', value: arrow.motif, options: ['none', 'sine', 'zigzag'].map(item => ({ value: item, label: item })) },
      { id: 'arrow.wave', label: 'Vague', kind: 'number', value: String(arrow.wave), min: 0.1, max: 4, step: 0.05, live: true },
      { id: 'arrow.amp', label: 'Amplitude', kind: 'number', value: String(arrow.amp), min: 0, max: 2, step: 0.01, live: true },
      { id: 'arrow.head', label: 'Tête', kind: 'choice', value: arrow.head, options: ['none', 'start', 'end', 'both'].map(item => ({ value: item, label: item })) },
      { id: 'arrow.width', label: 'Épaisseur', kind: 'number', value: String(arrow.width), min: 0.02, max: 0.6, step: 0.01, live: true },
      {
        id: 'arrow.dash',
        label: 'Tirets',
        kind: 'choice',
        value: arrow.dash,
        options: [
          { value: 'plein', label: 'Plein' },
          { value: 'pointille', label: 'Pointillé' },
          { value: 'tirets', label: 'Tirets' },
          { value: 'tiret-point', label: 'Tiret-point' }
        ]
      },
      { id: 'arrow.ink', label: 'Encre', kind: 'color', value: arrow.ink, live: true },
      { id: 'arrow.curve', label: 'Courbe', kind: 'choice', value: arrow.curve, options: [{ value: 'smooth', label: 'Courbe' }, { value: 'line', label: 'Segments' }, { value: 'free', label: 'Bézier' }] }
    ]
  };
}

function engineGroups(doc: SchemaDoc | null, args: Record<string, unknown> | null, page: boolean, arrow: ArrowStyle | null): InspectorGroup[] {
  const groups: InspectorGroup[] = [];
  for (const category of engineCategories()) {
    if (category.id === 'visibility') continue;
    const fields = category.fields.filter(field => field.path !== 'action.speed' && field.path !== 'action.past' && (page || field.overridable));
    if (!fields.length) continue;
    const shown = fields.map(field => fieldOf(field, page && doc ? pageValue(doc, field) : textOf(args?.[field.internal])));
    if (!page && shown.every(field => field.value === '') && category.id !== 'layer' && category.id !== 'size' && category.id !== 'drawing') continue;
    groups.push({ id: `engine-${category.id}`, title: category.label, fields: shown });
  }
  if (arrow) groups.push(arrowGroup(arrow));
  return groups;
}

function layoutGroup(input: InspectorInput): InspectorGroup {
  const args = input.args || {};
  const fields: InspectorField[] = [];
  if (!input.page && !input.knot) {
    for (const key of ['x', 'y', 'w', 'h'] as const) {
      if (args[key] === undefined && (key === 'w' || key === 'h')) continue;
      fields.push({ id: `place:${key}`, label: key, kind: 'number', value: args[key] === undefined ? '' : String(args[key]), step: 0.1 });
    }
    fields.push({ id: 'place:angle', label: 'Angle', kind: 'number', value: args.rotate === undefined ? '0' : String(args.rotate), min: -180, max: 180, step: 1, live: true });
    fields.push({ id: 'place:mirror', label: 'Retournement', kind: 'bool', value: args.mirror === true || args.mirror === 'true' ? 'true' : 'false' });
  }
  if (!input.page) {
    fields.push({ id: 'place:lock', label: 'Verrou', kind: 'bool', value: input.locked ? 'true' : 'false' });
    fields.push({ id: 'place:title', label: 'Titre', kind: 'text', value: input.title });
    fields.push({ id: 'place:dx', label: 'Décalage x', kind: 'number', value: String(input.dx), step: 0.1 });
    fields.push({ id: 'place:dy', label: 'Décalage y', kind: 'number', value: String(input.dy), step: 0.1 });
  }
  const actions = [
    { id: 'recenter', label: 'Recentrer' },
    { id: 'edit', label: 'Modifier…', disabled: input.page || !input.editable },
    { id: 'group', label: 'Grouper', disabled: !input.canGroup },
    { id: 'ungroup', label: 'Dégrouper', disabled: !input.canUngroup, title: input.ungroupTitle },
    { id: 'add-point', label: 'Ajouter un point', disabled: !input.canAdd },
    { id: 'remove-point', label: 'Retirer un point', disabled: !input.canRemove },
    { id: 'remove', label: 'Supprimer', disabled: !input.canDelete }
  ].filter(item => item.id === 'recenter' || item.id === 'edit' || item.id === 'group' || item.id === 'ungroup' || !item.disabled || item.id === 'remove');
  return { id: 'layout', title: input.placeHint || 'Disposition', fields, actions };
}

function alive(groups: InspectorGroup[]): boolean {
  return groups.some(group => group.fields.length > 0 || (group.actions?.length ?? 0) > 0 || group.pane);
}

function keep(id: InspectorTab['id'], label: string, groups: InspectorGroup[]): InspectorTab | null {
  return alive(groups) ? { id, label, groups } : null;
}

/** Les groupes du fond, indexés par l'identifiant de bloc des réglages. */
function indexGroups(groups: InspectorGroup[]): Map<string, InspectorGroup[]> {
  const map = new Map<string, InspectorGroup[]>();
  const add = (id: string, group: InspectorGroup) => {
    const list = map.get(id);
    if (list) list.push(group);
    else map.set(id, [group]);
  };
  for (const group of groups) {
    if (group.id === 'pitches') add('pitch', group);
    else if (group.id.startsWith('defaults-')) add(group.id.slice('defaults-'.length), group);
    else if (group.id.startsWith('visibility-')) add(`visibility.${group.id.slice('visibility-'.length)}`, group);
    else if (group.id.startsWith('engine-')) add(group.id.slice('engine-'.length), group);
    else if (group.id === 'layout') add('place', group);
    else add(group.id, group);
  }
  return map;
}

function takeBlocks(id: string, bag: Map<string, InspectorGroup[]>, used: Set<string>): InspectorGroup[] {
  if (id === 'visibility') {
    const parts = ['visibility.schema', 'visibility.thumb', 'visibility.print'].filter(part => !used.has(part) && bag.get(part)?.length);
    if (!parts.length) return [];
    used.add('visibility');
    for (const part of parts) used.add(part);
    return parts.flatMap(part => bag.get(part) || []);
  }
  if (used.has(id)) return [];
  const found = bag.get(id) || [];
  if (!found.length) return [];
  used.add(id);
  return found;
}

function arrangeProperties(layout: PropertyTab[] | undefined, bag: Map<string, InspectorGroup[]>): InspectorTab[] {
  const source = layout ?? DEFAULT_PROPERTIES;
  const used = new Set<string>();
  const tabs: InspectorTab[] = [];
  source.forEach((entry, index) => {
    const groups: InspectorGroup[] = [];
    for (const block of entry.blocks) {
      const found = takeBlocks(block.id, bag, used);
      if (!found.length) continue;
      if (block.title && found.length === 1) groups.push({ ...found[0], title: block.title });
      else groups.push(...found);
    }
    if (!alive(groups)) return;
    const id = entry.name && !tabs.some(tab => tab.id === entry.name) ? entry.name : `onglet-${index}`;
    tabs.push({ id, label: entry.name, groups });
  });
  return tabs;
}

function pageGroups(input: InspectorInput): InspectorGroup[] {
  const groups: InspectorGroup[] = [];
  const past = engineField('action.past');
  if (past) {
    groups.push({
      id: 'actions',
      title: 'Actions',
      fields: [{
        id: `engine:${past.path}`,
        label: past.label,
        kind: 'bool',
        value: input.doc?.past === true ? 'true' : 'false'
      }]
    });
  }
  if (input.author.length) {
    groups.push({
      id: 'author',
      title: 'Fichier',
      fields: input.author.map(item => paramField({ key: item.key, names: item.names, current: item.value }))
        .map(field => ({ ...field, id: field.id.replace('param:', 'author:') }))
    });
  }
  const shared = settingsGroups({
    defaults: input.defaults,
    speed: input.doc?.speed || {},
    visibility: input.doc?.visibility || {},
    inherited: { speed: input.appSpeed, visibility: input.appVisibility, params: input.appParams },
    pitch: input.pitch
  });
  groups.push(...shared.params, ...shared.speed, ...shared.visibility, ...engineGroups(input.doc, input.args, true, null), layoutGroup(input));
  return groups;
}

/** Onglets du panneau, selon la sélection. Un onglet vide n'est pas retourné. */
export function buildInspector(input: InspectorInput): { title: string; tabs: InspectorTab[] } {
  const tabs: InspectorTab[] = [];
  if (input.style) {
    const style = keep('style', 'Style', [styleGroup(input.style, input.styles)]);
    if (style) tabs.push(style);
  }
  if (input.page) {
    tabs.push(...arrangeProperties(input.properties, indexGroups(pageGroups(input))));
    return { title: 'Fond', tabs };
  }
  const paramGroups: InspectorGroup[] = [];
  if (!input.knot) {
    const fields: InspectorField[] = [];
    if (input.label === 'Joueur' || input.name) fields.push({ id: 'name', label: 'Nom', kind: 'text', value: input.name });
    if (input.label === 'Joueur') {
      const carried = input.args?.ball === true || input.args?.ball === 'true';
      fields.push({ id: 'ball', label: 'Ballon', kind: 'bool', value: carried ? 'true' : 'false' });
    }
    fields.push(...input.params.map(paramField));
    if (fields.length) paramGroups.push({ id: 'object-params', title: 'Paramètres', fields });
    if (input.actionKind) {
      const kinds = input.aimsPlayer
        ? [{ value: 'pass', label: 'Passe' }]
        : [
            { value: 'run', label: 'Course' },
            { value: 'dribble', label: 'Conduite' },
            { value: 'pass', label: 'Passe' },
            { value: 'shoot', label: 'Tir' }
          ];
      const gesture: InspectorField[] = [{ id: 'action:kind', label: 'Type', kind: 'choice', value: input.actionKind, options: kinds }];
      if (input.meet != null) {
        gesture.push({ id: 'action:meet', label: 'Arriver avec le ballon', kind: 'bool', value: input.meet ? 'true' : 'false', wide: true });
      }
      paramGroups.push({ id: 'gesture', title: 'Geste', fields: gesture });
    }
    const params = keep('params', 'Paramètres', paramGroups);
    if (params) tabs.push(params);
    const engine = keep('engine', 'Moteur', engineGroups(input.doc, input.args, false, input.arrow));
    if (engine) tabs.push(engine);
  }
  const layout = keep('layout', 'Disposition', [layoutGroup(input)]);
  if (layout) tabs.push(layout);
  return { title: input.label, tabs };
}
