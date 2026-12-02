import type { ShapeStyle } from '$lib/schema/shapeStyle';

export type InspectorTabId = 'params' | 'engine' | 'layout';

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
  swatches?: Array<{ label: string; style: ShapeStyle }>;
}

export interface InspectorTab {
  id: InspectorTabId;
  label: string;
  groups: InspectorGroup[];
}
