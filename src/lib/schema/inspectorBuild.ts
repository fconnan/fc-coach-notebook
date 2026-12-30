import { engineField } from './engineFields';
import type { InspectorField, InspectorGroup, InspectorOption, InspectorTab } from '$lib/components/layout/inspector';
import type { PitchFormHeld, PitchFormModel } from '$lib/components/layout/pitchForm';
import type { ActionSpeed } from './play';
import type { DisplayCategory, ParamSession } from './parameters';
import { settingsGroups, type DefaultSlot, type SettingsValues } from './settingsInspector';
import type { ArrowStyle, ShapeStyle } from './shapeStyle';
import type { SchemaDoc } from './types';
import { fieldIdOf } from './bar';
import type { ToolbarSlot } from './family';
import { DEFAULT_DISPLAY } from './size';
import { DEFAULT_PROPERTIES, type PropertyShortcut, type PropertyTab } from './viewStyles';

export interface InspectorParam {
  key: string;
  names: string[];
  current: string;
  options?: InspectorOption[];
  /** Libellé affiché. Absent : la clé. */
  label?: string;
  /** Liste de numéros, avec la grille qui les place. */
  list?: boolean;
  /** Nombre, éventuellement décimal. */
  number?: boolean;
  columns?: number;
  rows?: number;
  /** Valeur résolue, pour savoir si un groupe lié est actif. */
  resolved?: string;
  /** Le champ montre l’héritage : la clé n’est pas écrite. */
  inherited?: boolean;
}

export interface InspectorInput {
  /** Rien n’est sélectionné : le fond du fichier. */
  page: boolean;
  /** Le terrain cadre : son angle ne vaut que 0° ou 90°. */
  fieldPitch?: boolean;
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
  /** Facteurs d’affichage des catégories posées. Absent : 1. */
  sizes?: Array<DisplayCategory & { factor?: number }>;
  /** Réglages de l'application, hérités par le fond d'un schéma. */
  appSpeed: ActionSpeed;
  appParams: ParamSession;
  pitch?: SettingsValues['pitch'];
  /** Formulaire du terrain sélectionné, partagé avec le dialogue de style. */
  pitchLook?: { value: PitchFormModel; bands: boolean; held: PitchFormHeld };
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
  /** Compte administrateur : Modifier… est proposé. */
  admin?: boolean;
}

const COLOR_KEYS = new Set(['color', 'ink', 'line', 'fill', 'stripe', 'shade', 'around', 'post', 'net', 'hole', 'trace']);

function paramField(param: InspectorParam): InspectorField {
  if (param.list) {
    return {
      id: `param:${param.key}`,
      label: param.label || param.key,
      kind: 'numbers',
      value: param.current,
      columns: param.columns,
      rows: param.rows,
      wide: true
    };
  }
  if (((param.resolved ?? param.current) === 'true' || (param.resolved ?? param.current) === 'false') && !param.names.length && !param.options?.length) {
    return { id: `param:${param.key}`, label: param.label || param.key, kind: 'bool', value: param.inherited ? '' : param.current, inherited: param.inherited };
  }
  if (param.options?.some(item => item.preview) || param.names.length) {
    const options = param.options && param.options.length
      ? param.options
      : [
          { value: '', label: 'Défaut' },
          ...param.names.map(name => ({ value: name, label: name }))
        ];
    return { id: `param:${param.key}`, label: param.key, kind: options.some(item => item.preview) ? 'tiles' : 'choice', value: param.current, options };
  }
  if (COLOR_KEYS.has(param.key) || (param.resolved || param.current).startsWith('#')) {
    return { id: `param:${param.key}`, label: param.label || param.key, kind: 'color', value: param.resolved || param.current, live: true, inherited: param.inherited };
  }
  if (param.number) {
    return {
      id: `param:${param.key}`,
      label: param.label || param.key,
      kind: 'number',
      value: param.inherited ? '' : param.current.replace(',', '.'),
      placeholder: param.inherited ? (param.resolved || param.current) : undefined,
      inherited: param.inherited,
      min: 0,
      step: param.key === 'lines' ? 1 : 0.1
    };
  }
  return { id: `param:${param.key}`, label: param.label || param.key, kind: 'text', value: param.current };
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

function layoutGroup(input: InspectorInput): InspectorGroup {
  const args = input.args || {};
  const fields: InspectorField[] = [];
  if (input.fieldPitch && !input.page && !input.knot) {
    fields.push({
      id: 'place:angle',
      label: 'Angle',
      kind: 'choice',
      value: Number(args.angle) === 90 ? '90' : '0',
      clear: false,
      options: [
        { value: '0', label: '0°' },
        { value: '90', label: '90°' }
      ]
    });
    fields.push({ id: 'place:lock', label: 'Verrou', kind: 'bool', value: input.locked ? 'true' : 'false', clear: false });
    return { id: 'layout', title: input.placeHint || 'Disposition', fields, actions: [] };
  }
  if (!input.page && !input.knot) {
    for (const key of ['x', 'y', 'w', 'h'] as const) {
      if (args[key] === undefined && (key === 'w' || key === 'h')) continue;
      fields.push({ id: `place:${key}`, label: key, kind: 'number', value: args[key] === undefined ? '' : String(args[key]), step: 0.1 });
    }
    fields.push({ id: 'place:angle', label: 'Angle', kind: 'number', value: args.rotate === undefined ? '0' : String(args.rotate), min: -180, max: 180, step: 1, live: true });
    fields.push({ id: 'place:mirror', label: 'Retournement', kind: 'bool', value: args.mirror === true || args.mirror === 'true' ? 'true' : 'false', clear: false });
  }
  if (!input.page) {
    fields.push({ id: 'place:hidden', label: 'Masquer', kind: 'bool', value: input.args?.hidden === true || input.args?.hidden === 'true' ? 'true' : 'false', clear: false });
    fields.push({ id: 'place:lock', label: 'Verrou', kind: 'bool', value: input.locked ? 'true' : 'false', clear: false });
    fields.push({ id: 'place:title', label: 'Titre', kind: 'text', value: input.title });
    fields.push({ id: 'place:dx', label: 'Décalage x', kind: 'number', value: String(input.dx), step: 0.1 });
    fields.push({ id: 'place:dy', label: 'Décalage y', kind: 'number', value: String(input.dy), step: 0.1 });
  }
  const actions = [
    ...(input.admin ? [{ id: 'edit', label: 'Modifier…', disabled: input.page || !input.editable }] : []),
    { id: 'group', label: 'Grouper', disabled: !input.canGroup },
    { id: 'ungroup', label: 'Dégrouper', disabled: !input.canUngroup, title: input.ungroupTitle },
    { id: 'add-point', label: 'Ajouter un point', disabled: !input.canAdd },
    { id: 'remove-point', label: 'Retirer un point', disabled: !input.canRemove }
  ].filter(item => item.id === 'edit' || item.id === 'group' || item.id === 'ungroup' || !item.disabled);
  return { id: 'layout', title: input.placeHint || 'Disposition', fields, actions };
}

function alive(groups: InspectorGroup[]): boolean {
  return groups.some(group => group.fields.length > 0 || (group.actions?.length ?? 0) > 0 || group.pane);
}

function keep(id: InspectorTab['id'], label: string, groups: InspectorGroup[]): InspectorTab | null {
  return alive(groups) ? { id, label, groups } : null;
}

/** Identifiant de bloc des réglages, pour un groupe du panneau. */
function blockId(group: InspectorGroup): string {
  if (group.id === 'pitches') return 'pitch';
  if (group.id.startsWith('defaults-')) return group.id.slice('defaults-'.length);
  if (group.id.startsWith('engine-')) return group.id.slice('engine-'.length);
  if (group.id === 'layout') return 'place';
  return group.id;
}

/** Les groupes du fond, indexés par l'identifiant de bloc des réglages. */
function indexGroups(groups: InspectorGroup[]): Map<string, InspectorGroup[]> {
  const map = new Map<string, InspectorGroup[]>();
  const add = (id: string, group: InspectorGroup) => {
    const list = map.get(id);
    if (list) list.push(group);
    else map.set(id, [group]);
  };
  for (const group of groups) add(blockId(group), group);
  return map;
}

function takeBlocks(id: string, bag: Map<string, InspectorGroup[]>, used: Set<string>): InspectorGroup[] {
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
  if (!used.has('factors')) {
    const sizes = bag.get('factors');
    if (sizes?.length) {
      used.add('factors');
      const host = tabs.find(tab => tab.label === 'Défauts')
        || tabs.find(tab => tab.groups.some(group => group.id.startsWith('defaults-')));
      if (host) host.groups.push(...sizes);
      else {
        const tab = { id: 'Défauts', label: 'Défauts', groups: sizes };
        const after = tabs.findIndex(item => item.label === 'Paramètres');
        if (after >= 0) tabs.splice(after + 1, 0, tab);
        else tabs.unshift(tab);
      }
    }
  }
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
        value: input.doc?.past === true ? 'true' : 'false',
        clear: false
      }]
    });
  }
  const numbers = engineField('display.numbers');
  if (numbers) {
    groups.push({
      id: 'numbers',
      title: 'Joueurs',
      fields: [{
        id: `engine:${numbers.path}`,
        label: numbers.label,
        kind: 'bool',
        value: input.doc?.numbers === false ? 'false' : 'true',
        clear: false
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
    display: DEFAULT_DISPLAY,
    inherited: { speed: input.appSpeed, display: DEFAULT_DISPLAY, params: input.appParams },
    pitch: input.pitch
  });
  groups.push(...shared.params, ...shared.speed, layoutGroup(input));
  const factors = factorGroup(input.sizes || []);
  if (factors) groups.push(factors);
  return groups;
}

/** Rangée de cercles d’une catégorie. Vide : le milieu, 1. */
export function factorControl(category: string, current: number | undefined): InspectorField {
  return {
    id: `factor:${category}`,
    label: category,
    kind: 'factor',
    value: current === undefined ? '' : String(current),
    inherited: current === undefined,
    wide: true
  };
}

function factorGroup(sizes: Array<DisplayCategory & { factor?: number }>): InspectorGroup | null {
  const fields = sizes.map(category => factorControl(category.id, category.factor));
  return fields.length ? { id: 'factors', title: 'Facteurs', fields } : null;
}

const PITCH_HIDDEN = new Set(['penalty.y', 'centre.y', 'cercle.y', 'cercle.radius']);
const BAND_KEYS = new Set(['lines', 'stripe', 'shade']);

function pitchValue(params: InspectorParam[], key: string): string {
  const found = params.find(item => item.key === key);
  return found?.resolved || found?.current || '';
}

/** Terrain : géométrie interne masquée, bandes groupées, tracé seulement si foot8. */
function pitchParamGroups(params: InspectorParam[]): InspectorGroup[] | null {
  if (!params.some(item => item.key === 'foot8' || item.key === 'buts' || item.key === 'lines' || item.key.startsWith('surface.'))) return null;
  const lines = Number(pitchValue(params, 'lines') || '0');
  const bandsOn = lines >= 2 || Boolean(pitchValue(params, 'stripe')) || Boolean(pitchValue(params, 'shade'));
  const foot8 = pitchValue(params, 'foot8') === 'true';
  const main: InspectorField[] = [];
  const bands: InspectorField[] = [];
  for (const param of params) {
    if (param.key.startsWith('surface.') || PITCH_HIDDEN.has(param.key)) continue;
    if (param.key === 'trace' && !foot8) continue;
    if (BAND_KEYS.has(param.key)) {
      if (param.key === 'lines' || bandsOn) bands.push(paramField(param));
      continue;
    }
    const field = paramField(param);
    if (param.key === 'ink') field.label = 'Lignes';
    main.push(field);
  }
  const groups: InspectorGroup[] = [];
  if (main.length) groups.push({ id: 'object-params', title: 'Paramètres', fields: main });
  if (bands.length) groups.push({ id: 'bands', title: 'Bandes', fields: bands });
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
      fields.push({ id: 'ball', label: 'Ballon', kind: 'bool', value: carried ? 'true' : 'false', clear: false });
    }
    const pitch = pitchParamGroups(input.params);
    if (input.fieldPitch && input.pitchLook) {
      if (fields.length) paramGroups.push({ id: 'object-params', title: 'Paramètres', fields });
      paramGroups.push({ id: 'pitch-look', title: '', fields: [], pane: 'pitch', pitchLook: input.pitchLook });
    } else if (pitch) {
      if (fields.length) paramGroups.push({ id: 'object-params', title: 'Paramètres', fields });
      paramGroups.push(...pitch);
    } else {
      fields.push(...input.params.map(paramField));
      if (fields.length) paramGroups.push({ id: 'object-params', title: 'Paramètres', fields });
    }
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
        gesture.push({ id: 'action:meet', label: 'Arriver avec le ballon', kind: 'bool', value: input.meet ? 'true' : 'false', wide: true, clear: false });
      }
      paramGroups.push({ id: 'gesture', title: 'Geste', fields: gesture });
    }
    if (input.arrow) paramGroups.push(arrowGroup(input.arrow));
    const params = keep('params', 'Paramètres', paramGroups);
    if (params) tabs.push(params);
  }
  const layout = keep('layout', 'Disposition', [layoutGroup(input)]);
  if (layout) tabs.push(layout);
  return { title: input.label, tabs };
}

/** Bouton rond retenu : un champ du panneau, ou un bloc entier. */
export interface ShortcutPick {
  id: string;
  title: string;
  field?: InspectorField;
  group?: InspectorGroup;
  /** Un clic bascule la valeur, sans ouvrir de bulle. */
  flip?: boolean;
  /** Boutons du même nom se groupent. Vide : le bouton est seul. */
  bundle?: string;
}

/** Champs et blocs de la sélection qui figurent dans les raccourcis. `on` écarte les autres types. */
export function pickShortcuts(tabs: InspectorTab[], shortcuts: PropertyShortcut[], kind: string): ShortcutPick[] {
  const fields: InspectorField[] = [];
  const groups: InspectorGroup[] = [];
  for (const tab of tabs) {
    for (const group of tab.groups) {
      groups.push(group);
      fields.push(...group.fields);
    }
  }
  const picks: ShortcutPick[] = [];
  for (const shortcut of shortcuts) {
    if (shortcut.on && shortcut.on !== kind) continue;
    const field = fields.find(item => item.id === shortcut.id);
    if (field) {
      picks.push({ id: shortcut.id, title: shortcut.title || field.label, field });
      continue;
    }
    const group = groups.find(item => item.id === shortcut.id || blockId(item) === shortcut.id);
    if (!group) continue;
    picks.push({ id: shortcut.id, title: shortcut.title || group.title, group });
  }
  return picks;
}

/** Boutons `right` ou `left` de `$toolbar`. Un champ absent de la sélection n'apparaît pas. */
export function toolbarPicks(
  tabs: InspectorTab[],
  slots: ToolbarSlot[],
  angle = '0',
  place: 'right' | 'left' = 'right',
  factor?: InspectorField | null
): ShortcutPick[] {
  const fields: InspectorField[] = [];
  const groups: InspectorGroup[] = [];
  for (const tab of tabs) {
    for (const group of tab.groups) {
      groups.push(group);
      fields.push(...group.fields);
    }
  }
  const picks: ShortcutPick[] = [];
  for (const slot of slots) {
    if (slot.place !== place) continue;
    const bundle = slot.group || undefined;
    if (slot.id === '$display.factor') {
      if (factor) picks.push({ id: factor.id, title: 'Facteur', field: factor, bundle });
      continue;
    }
    if (slot.id === '$orientation-0-90') {
      const turned = Number(angle) === 90;
      picks.push({
        id: slot.id,
        title: turned ? 'Terrain couché' : 'Terrain debout',
        flip: true,
        bundle,
        field: { id: slot.id, label: 'Orientation', kind: 'choice', value: turned ? '90' : '0' }
      });
      continue;
    }
    const id = fieldIdOf(slot.id);
    const field = fields.find(item => item.id === id);
    if (field) {
      picks.push({ id: field.id, title: field.label, field, flip: field.kind === 'bool', bundle });
      continue;
    }
    const group = groups.find(item => item.id === id || blockId(item) === id);
    if (!group) continue;
    picks.push({ id, title: group.title, group, bundle });
  }
  return picks;
}
