import type { ShapeStyle } from '$lib/schema/shapeStyle';

export type InspectorTabId = 'params' | 'engine' | 'layout' | 'style' | 'speed' | 'visibility' | 'styles' | 'toolbar';

export interface InspectorOption {
  value: string;
  label: string;
  preview?: string;
}

export interface InspectorField {
  id: string;
  label: string;
  kind: 'text' | 'number' | 'bool' | 'choice' | 'color' | 'tiles';
  value: string;
  options?: InspectorOption[];
  min?: number;
  max?: number;
  step?: number;
  /** Couleur et curseur : écriture à chaque mouvement, fusionnée dans un pas d’annulation. */
  live?: boolean;
  /** Occupe toute la largeur du panneau. */
  wide?: boolean;
  /** Valeur montrée en gris quand le champ est vide : le réglage hérité. */
  placeholder?: string;
  /** Le champ affiche l’héritage, pas une valeur écrite ici. */
  inherited?: boolean;
}

export interface InspectorAction {
  id: string;
  label: string;
  disabled?: boolean;
  title?: string;
}

export interface InspectorGroup {
  id: string;
  title: string;
  fields: InspectorField[];
  actions?: InspectorAction[];
  /** `style` : le tracé. `styles` : la liste seule. */
  pane?: 'style' | 'styles';
  style?: ShapeStyle;
  styles?: ShapeStyle[];
}

export interface InspectorTab {
  id: InspectorTabId;
  label: string;
  groups: InspectorGroup[];
}
