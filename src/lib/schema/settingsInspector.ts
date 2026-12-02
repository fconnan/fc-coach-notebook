import type { InspectorField, InspectorGroup, InspectorOption } from '$lib/components/layout/inspector';
import type { ActionSpeed } from './play';
import type { ParamSession } from './parameters';
import type { VisibilityFloor, VisibilitySettings } from './viewStyles';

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
  visibility: {
    schema?: VisibilityFloor;
    thumb?: VisibilityFloor;
    print?: VisibilityFloor;
  };
  /** `null` : l'application. Sinon, les valeurs qu'un schéma hérite. */
  inherited: {
    speed: ActionSpeed;
    visibility: VisibilitySettings;
    params: ParamSession;
  } | null;
}

const PACE = [
  { key: 'run', label: 'Course' },
  { key: 'dribble', label: 'Conduite' },
  { key: 'pass', label: 'Passe' },
  { key: 'shoot', label: 'Tir' }
] as const;

const SURFACES = [
  { key: 'schema', label: 'Schéma' },
  { key: 'thumb', label: 'Vignette' },
  { key: 'print', label: 'Impression' }
] as const;

const FLOORS = [
  { key: 'line', label: 'Trait' },
  { key: 'text', label: 'Texte' },
  { key: 'token', label: 'Jeton' }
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

/** Groupes partagés par la page Réglages et le fond d'un schéma. */
export function settingsGroups(values: SettingsValues): { params: InspectorGroup[]; speed: InspectorGroup[]; visibility: InspectorGroup[] } {
  const byElement = new Map<string, InspectorGroup>();
  for (const slot of values.defaults) {
    const group = byElement.get(slot.element) || { id: `defaults-${slot.element}`, title: slot.element, fields: [] };
    group.fields.push(defaultField(slot, values.inherited));
    byElement.set(slot.element, group);
  }
  const inherit = values.inherited !== null;
  return {
    params: [...byElement.values()],
    speed: [{
      id: 'speed',
      title: 'En m/s',
      fields: PACE.map(item => numberField(`speed:${item.key}`, item.label, values.speed[item.key], values.inherited?.speed[item.key], inherit))
    }],
    visibility: SURFACES.map(surface => ({
      id: `visibility-${surface.key}`,
      title: surface.label,
      fields: FLOORS.map(floor => numberField(
        `visibility:${surface.key}:${floor.key}`,
        floor.label,
        values.visibility[surface.key]?.[floor.key],
        values.inherited?.visibility[surface.key]?.[floor.key],
        inherit
      ))
    }))
  };
}
