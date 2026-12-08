import { parse } from 'yaml';

export interface CellBinding {
  at: string;
  value: string;
}

export interface BlockMap {
  first: number;
  step: number;
  count: number;
  cells: CellBinding[];
}

export interface LegendMap {
  teams: string[];
  materials: string[];
  arrows: string[];
}

export interface SheetMap {
  sheet: string;
  cells: CellBinding[];
  blocks: BlockMap;
  legend?: LegendMap;
}

function addresses(value: unknown, label: string): string[] {
  if (!Array.isArray(value) || value.some(item => typeof item !== 'string')) {
    throw new Error(`Modèle ODS : ${label} illisible`);
  }
  return value as string[];
}

function bindings(value: unknown, label: string): CellBinding[] {
  if (!Array.isArray(value)) throw new Error(`Modèle ODS : ${label} illisible`);
  return value.map(item => {
    const cell = item as { at?: unknown; value?: unknown };
    if (typeof cell?.at !== 'string' || typeof cell.value !== 'string') throw new Error(`Modèle ODS : ${label} illisible`);
    return { at: cell.at, value: cell.value };
  });
}

/** Correspondance éditée dans le YAML du template. */
export function readSheetMap(source: string): SheetMap {
  const raw = parse(source) as { sheet?: unknown; cells?: unknown; blocks?: unknown; legend?: unknown };
  const blocks = raw?.blocks as { first?: unknown; step?: unknown; count?: unknown; cells?: unknown } | undefined;
  if (typeof raw?.sheet !== 'string' || !blocks) throw new Error('Modèle ODS illisible');
  const first = Number(blocks.first);
  const step = Number(blocks.step);
  const count = Number(blocks.count);
  if (!first || !step || !count) throw new Error('Modèle ODS : blocs illisibles');
  const legend = raw.legend as { teams?: unknown; materials?: unknown; arrows?: unknown } | undefined;
  return {
    sheet: raw.sheet,
    cells: bindings(raw.cells, 'cellules'),
    blocks: { first, step, count, cells: bindings(blocks.cells, 'bloc') },
    legend: legend
      ? {
        teams: addresses(legend.teams, 'effectif'),
        materials: addresses(legend.materials, 'matériels'),
        arrows: addresses(legend.arrows, 'flèches')
      }
      : undefined
  };
}
