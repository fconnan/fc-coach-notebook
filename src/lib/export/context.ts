import { get } from 'svelte/store';
import { pages, type Page } from '$lib/stores/workspace';
import type { SeasonInfo } from '$lib/workspace/catalog';
import { consignesCell, splitMarkdown, trainerLabel } from '$lib/workspace/model';
import { renderMarkdown } from '$lib/workspace/markdownHtml';
import { bilanMarkdown, markdownSections, sessionFields } from '$lib/workspace/sheetFields';
import { exercisePaths, navArea, navChild, navItem, navLeaf, seanceHeader, seasonSelection, seasons, sessionTheme, trainer } from '$lib/workspace/state';
import { schemaFigure } from './schemaFigure';
import { selectPages } from './select';
import { blankLegend, type SheetLegend } from './legend';

const SCHEMA_MM = 72;

export interface ExportExercise {
  id: string;
  name: string;
  kind: string;
  method: string;
  duration: string;
  area: string;
  headcount: string;
  equipment: string;
  moving: string;
  dribbling: string;
  finishing: string;
  objectif: string;
  but: string;
  consignes: string;
  variables: string;
  collectifs: string;
  individuels: string;
  criteres: string;
  schema: string;
  legend: SheetLegend;
  html: {
    objectif: string;
    but: string;
    consignes: string;
    variables: string;
    collectifs: string;
    individuels: string;
    criteres: string;
    schema: string;
  };
}

export interface ExportContext {
  sheet: string;
  name: string;
  phase: string;
  principle: string;
  means: string;
  evaluation: string;
  observations: string;
  bilan: { title: string; body: string; html: string }[];
  coach: string;
  date: string;
  category: string;
  exercises: ExportExercise[];
}

function categoryFor(list: SeasonInfo[], area: string, item: string, child: string, sessionId: string) {
  if (!sessionId) return null;
  if (area === 'seasons') {
    const current = list.find(season => season.id === item);
    const opened = current?.categories.find(category => category.id === child);
    if (opened?.slots.some(slot => slot.session === sessionId)) return opened;
  }
  for (const season of list) {
    const found = season.categories.find(category => category.slots.some(slot => slot.session === sessionId));
    if (found) return found;
  }
  return null;
}

function listedPages(only?: readonly string[]): Page[] {
  const all = get(pages);
  const listed = get(navArea) !== 'seasons'
    ? all
    : (get(seasonSelection) ?? []).flatMap(id => {
      const page = all.find(item => item.id === id);
      return page ? [page] : [];
    });
  return selectPages(listed, only);
}

function htmlOf(text: string): string {
  const body = text.trim();
  return body ? renderMarkdown(body) : '';
}

export function exportExerciseCount(only?: readonly string[]): number {
  return listedPages(only).length;
}

/** Contexte d'export de la séance ouverte. `onSchema` est appelé avant chaque schéma. */
export async function buildExportContext(onSchema?: (index: number, name: string) => void, only?: readonly string[]): Promise<ExportContext> {
  const header = get(seanceHeader);
  const fields = sessionFields(header.markdown || '');
  const category = categoryFor(get(seasons), get(navArea), get(navItem), get(navChild), header.id);
  const seasonDate = get(navArea) === 'seasons' ? get(navLeaf) : '';
  const slot = seasonDate ? category?.slots.find(item => item.date === seasonDate) : undefined;
  const bilanSource = seasonDate ? bilanMarkdown(slot?.bilan || '') : (header.markdown || '');
  const bilanFields = sessionFields(bilanSource);
  const dates = category
    ? category.slots.filter(slot => slot.session === header.id).map(slot => slot.date).filter(Boolean).join(', ')
    : '';
  const paths = get(exercisePaths);
  const exercises: ExportExercise[] = [];
  const source = listedPages(only);
  for (let index = 0; index < source.length; index++) {
    const page = source[index];
    onSchema?.(index, page.name);
    const drill = page.drill || {};
    const markdown = page.markdownContent || '';
    const { sections } = splitMarkdown(markdown);
    const cells = {
      objectif: sections.objectif || '',
      but: sections.but || '',
      consignes: consignesCell(markdown),
      variables: sections.variables || '',
      collectifs: sections.collectifs || '',
      individuels: sections.individuels || '',
      criteres: sections.criteres || ''
    };
    let schema = '';
    let legend = blankLegend();
    try {
      const art = await schemaFigure(paths[page.id] || '', page.id, SCHEMA_MM);
      schema = art.svg;
      legend = art.legend;
    } catch {
      schema = '';
      legend = blankLegend();
    }
    exercises.push({
      id: page.id,
      name: page.name,
      kind: page.name,
      method: drill.method || '',
      duration: drill.duration || '',
      area: drill.area || '',
      headcount: drill.headcount || '',
      equipment: drill.equipment || '',
      moving: drill.moving || '',
      dribbling: drill.dribbling || '',
      finishing: drill.finishing || '',
      ...cells,
      schema,
      legend,
      html: {
        objectif: htmlOf(cells.objectif),
        but: htmlOf(cells.but),
        consignes: htmlOf(cells.consignes),
        variables: htmlOf(cells.variables),
        collectifs: htmlOf(cells.collectifs),
        individuels: htmlOf(cells.individuels),
        criteres: htmlOf(cells.criteres),
        schema
      }
    });
  }
  return {
    sheet: header.id,
    name: fields.name || header.name,
    phase: get(sessionTheme).name || fields.phase || header.phase || '',
    principle: fields.name || header.name || fields.principle || header.principle || '',
    means: '',
    evaluation: bilanFields.evaluation,
    observations: bilanFields.observations,
    bilan: markdownSections(bilanSource).map(section => ({
      title: section.title,
      body: section.body,
      html: htmlOf(section.body)
    })),
    coach: trainerLabel(get(trainer)),
    date: dates || header.date || '',
    category: category?.name || '',
    exercises
  };
}

export const SCHEMA_WIDTH_MM = SCHEMA_MM;
