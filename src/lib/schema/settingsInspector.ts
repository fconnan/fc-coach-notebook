import type { InspectorField, InspectorGroup, InspectorOption } from '$lib/components/layout/inspector';
import type { ActionSpeed } from './play';
import type { ParamSession } from './parameters';
import type { DisplaySize } from './size';
import type { PitchStyle } from './viewStyles';

/** Un paramètre d'élément proposé dans les propriétés. */
export interface DefaultSlot {
  element: string;
  key: string;
  names: string[];
  current: string;
  /** Valeur déclarée par l'élément, montrée quand rien n'est écrit. */
  declared: string;
  options?: InspectorOption[];
  /** Vignette du choix Défaut, dans un schéma. */
  blankPreview?: string;
}

export interface SettingsValues {
  defaults: DefaultSlot[];
  speed: Partial<ActionSpeed>;
  /** Rectangle du display, en pixels. */
  display: DisplaySize;
  /** `null` : l'application. Sinon, les valeurs qu'un schéma hérite. */
  inherited: {
    speed: ActionSpeed;
    display: DisplaySize;
    params: ParamSession;
  } | null;
  /** Styles de terrain. Absent : le groupe n'est pas montré. */
  pitch?: {
    styles: PitchStyle[];
    /** Nom écrit ici. Vide sur un schéma : le style de l'application. */
    current: string;
    /** L'application édite les couleurs. Un schéma choisit seulement. */
    edit: boolean;
    /** Nom du style de l'application, cité par Défaut. */
    fallback: string;
    options: InspectorOption[];
    /** Vignette de Défaut, le style de l'application. */
    blank?: string;
  };
}

const PACE = [
  { key: 'run', label: 'Course' },
  { key: 'dribble', label: 'Conduite' },
  { key: 'pass', label: 'Passe' },
  { key: 'shoot', label: 'Tir' }
] as const;

function numberField(id: string, label: string, own: number | undefined, base: number | undefined, inherit: boolean): InspectorField {
  const set = typeof own === 'number' && own > 0;
  if (!inherit) {
    return { id, label, kind: 'number', value: set ? String(own) : '', min: 0.1, step: 0.1 };
  }
  return {
    id,
    label,
    kind: 'number',
    value: set ? String(own) : '',
    placeholder: base ? String(base) : '',
    inherited: !set,
    min: 0.1,
    step: 0.1
  };
}

function defaultField(slot: DefaultSlot, inherited: SettingsValues['inherited']): InspectorField {
  const fromApp = inherited?.params[slot.element]?.[slot.key] || '';
  const shown = fromApp || slot.declared;
  if (!slot.names.length && !(slot.options && slot.options.length) && (slot.key === 'color' || slot.key === 'fill' || slot.key === 'ink')) {
    return {
      id: `default:${slot.element}:${slot.key}`,
      label: slot.key === 'ink' ? 'Encre' : 'Couleur',
      kind: 'color',
      value: slot.current || shown,
      inherited: Boolean(inherited) && !slot.current
    };
  }
  const named: InspectorOption[] = slot.options?.length
    ? slot.options
    : slot.names.map(name => ({ value: name, label: name }));
  const known = new Set(named.map(item => item.value));
  const options: InspectorOption[] = [...named];
  if (slot.declared && !known.has(slot.declared)) options.unshift({ value: slot.declared, label: slot.declared });
  if (inherited) {
    const label = shown ? `Défaut (${shown})` : 'Défaut';
    options.unshift({ value: '', label, ...(slot.blankPreview ? { preview: slot.blankPreview } : {}) });
  }
  const tiles = options.some(item => item.preview);
  const value = inherited ? slot.current : (slot.current || slot.declared || options[0]?.value || '');
  return {
    id: `default:${slot.element}:${slot.key}`,
    label: slot.key,
    kind: tiles ? 'tiles' : 'choice',
    value,
    options,
    inherited: Boolean(inherited) && !slot.current
  };
}

function pitchGroup(board: NonNullable<SettingsValues['pitch']>): InspectorGroup {
  const selected = board.styles.find(item => item.name === board.current) || (board.edit ? board.styles[0] : undefined);
  const options = board.edit
    ? board.options
    : [{ value: '', label: board.fallback ? `Défaut (${board.fallback})` : 'Défaut', ...(board.blank ? { preview: board.blank } : {}) }, ...board.options];
  const fields: InspectorField[] = [{
    id: 'look:pitch',
    label: 'Style',
    kind: options.some(item => item.preview) ? 'tiles' : 'choice',
    value: board.edit ? (selected?.name || board.current) : board.current,
    options
  }];
  if (board.edit && selected) {
    fields.push(
      { id: 'look:around', label: 'Pourtour', kind: 'color', value: selected.around },
      { id: 'look:stripe', label: 'Fond', kind: 'color', value: selected.stripe },
      { id: 'look:shade', label: 'Bande', kind: 'color', value: selected.shade },
      { id: 'look:lines', label: 'Nombre', kind: 'number', value: String(selected.lines), min: 0, step: 1 },
      { id: 'look:ink', label: 'Lignes', kind: 'color', value: selected.ink }
    );
  }
  return {
    id: 'pitches',
    title: board.edit ? '' : 'Terrains',
    fields,
    actions: board.edit ? [
      { id: 'look:add', label: 'Ajouter' },
      { id: 'look:remove', label: 'Supprimer', disabled: !board.styles.length }
    ] : undefined
  };
}

/** Groupes partagés par la page Réglages et le fond d'un schéma. */
export function settingsGroups(values: SettingsValues): { params: InspectorGroup[]; speed: InspectorGroup[]; display: InspectorGroup[] } {
  const byElement = new Map<string, InspectorGroup>();
  for (const slot of values.defaults) {
    const title = slot.element === 'player' ? 'Joueur' : slot.element === 'equipement.ball' ? 'Ballon' : slot.element;
    const group = byElement.get(slot.element) || { id: `defaults-${slot.element}`, title, fields: [] };
    group.fields.push(defaultField(slot, values.inherited));
    byElement.set(slot.element, group);
  }
  const inherit = values.inherited !== null;
  const params = [...byElement.values()];
  if (values.pitch) params.unshift(pitchGroup(values.pitch));
  return {
    params,
    speed: [{
      id: 'speed',
      title: 'En m/s',
      fields: PACE.map(item => numberField(`speed:${item.key}`, item.label, values.speed[item.key], values.inherited?.speed[item.key], inherit))
    }],
    display: [{
      id: 'app-display',
      title: 'En pixels',
      fields: [
        numberField('display:width', 'Largeur', values.display.width, values.inherited?.display.width, inherit),
        numberField('display:height', 'Hauteur', values.display.height, values.inherited?.display.height, inherit)
      ].map(field => ({ ...field, min: 1, step: 1 }))
    }]
  };
}
