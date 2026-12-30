import type { PathKind } from '$lib/editor/pathEdit';
import type { ArrowStyle, ShapeStyle } from '$lib/schema/shapeStyle';

export type ObjectSection = { key: string; names: string[]; current: string; color?: boolean; bool?: boolean; number?: boolean; list?: boolean; columns?: number; rows?: number };

export type ObjectTools = {
  /** Référence de l’objet dont les outils ont été calculés. */
  ref: string;
  kind: string;
  sections: ObjectSection[];
  shape: {
    kind: PathKind | null;
    canAdd: boolean;
    canRemove: boolean;
  } | null;
  style: ShapeStyle | null;
  arrowStyle: ArrowStyle | null;
  arrow: {
    wave: boolean;
    waveValue: number;
    ampValue: number;
    canAdd: boolean;
    canRemove: boolean;
  } | null;
  setParam: (key: string, value: string) => void;
  restyle: (style: ShapeStyle) => void;
  setKind: (kind: PathKind) => void;
  addPoint: () => void;
  removePoint: () => void;
  remove: () => void;
  tune: (key: 'wave' | 'amp', value: number) => void;
};
