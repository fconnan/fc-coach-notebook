import type { ShapeStyle } from '$lib/schema/shapeStyle';
import type { PitchStyle } from '$lib/schema/viewStyles';
import type { PitchFormHeld, PitchFormModel } from './pitchForm';

/** Identifiant d'onglet. Le fond d'un schéma reprend le nom écrit dans les réglages. */
export type InspectorTabId = string;

export interface InspectorOption {
  value: string;
  label: string;
  preview?: string;
}

export interface InspectorField {
  id: string;
  label: string;
  kind: 'text' | 'number' | 'bool' | 'choice' | 'color' | 'tiles' | 'factor' | 'numbers';
  value: string;
  options?: InspectorOption[];
  min?: number;
  max?: number;
  step?: number;
  /** Couleur et curseur : écriture à chaque mouvement, fusionnée dans un pas d’annulation. */
  live?: boolean;
  /** Occupe toute la largeur du panneau. */
  wide?: boolean;
  /** Une liste fermée n'offre pas de valeur vide. */
  clear?: boolean;
  /** Valeur montrée en gris quand le champ est vide : le réglage hérité. */
  placeholder?: string;
  /** Le champ affiche l’héritage, pas une valeur écrite ici. */
  inherited?: boolean;
  /** Colonnes de la grille de numéros. */
  columns?: number;
  /** Lignes de la grille de numéros. La case 1 est en bas. */
  rows?: number;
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
  /** `style` : le tracé. `styles` : la liste seule. `logo` : l’image du club. `pitches` : les styles de terrain. `pitch` : le formulaire du terrain. */
  pane?: 'style' | 'styles' | 'logo' | 'pitches' | 'pitch';
  pitchLook?: { value: PitchFormModel; bands: boolean; held: PitchFormHeld };
  logo?: string;
  style?: ShapeStyle;
  styles?: ShapeStyle[];
  pitches?: PitchStyle[];
  pitch?: string;
  pitchPreviews?: Record<string, string>;
}

export interface InspectorTab {
  id: InspectorTabId;
  label: string;
  groups: InspectorGroup[];
}
