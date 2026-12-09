import { renderMarkdown } from '$lib/workspace/markdownHtml';
import { fillTemplate } from './template';
import { buildExportContext, exportExerciseCount, SCHEMA_WIDTH_MM, type ExportContext, type ExportExercise } from './context';
import { readSheetMap } from './map';
import { fillSheet, type LegendPng } from './ods';
import type { SheetLegend } from './legend';

export interface ExportOffer {
  name: string;
  formats: string[];
}

async function templateFile(file: string): Promise<Response> {
  const response = await fetch(`/api/templates?file=${encodeURIComponent(file)}`);
  if (!response.ok) throw new Error('Modèle introuvable');
  return response;
}

async function dataUrl(file: string): Promise<string> {
  try {
    const response = await templateFile(file);
    const blob = await response.blob();
    return await new Promise(resolve => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => resolve('');
      reader.readAsDataURL(blob);
    });
  } catch {
    return '';
  }
}

function viewOf(exercise: ExportExercise): Record<string, unknown> {
  return {
    ...exercise,
    objectif: exercise.html.objectif,
    but: exercise.html.but,
    consignes: exercise.html.consignes,
    variables: exercise.html.variables,
    collectifs: exercise.html.collectifs,
    individuels: exercise.html.individuels,
    criteres: exercise.html.criteres,
    schema: exercise.html.schema,
    legend: exercise.legend.html
  };
}

function prose(text: string): string {
  const body = text.trim();
  return body ? renderMarkdown(body) : '';
}

export type PrintOrientation = 'portrait' | 'landscape';

export function renderHtml(template: string, ctx: ExportContext, logos: { fff: string; ligue: string }, orientation: PrintOrientation = 'landscape'): string {
  return fillTemplate(template, {
    ...ctx,
    orientation,
    portrait: orientation === 'portrait',
    landscape: orientation === 'landscape',
    evaluation: prose(ctx.evaluation),
    observations: prose(ctx.observations),
    fff: logos.fff,
    ligue: logos.ligue,
    exercises: ctx.exercises.map(viewOf)
  });
}

/** Raster du schéma, à la largeur du cadre de la feuille. `matte` pose un fond blanc. */
export function schemaPng(svg: string, widthMm = SCHEMA_WIDTH_MM, matte = true): Promise<Uint8Array | null> {
  if (!svg.trim()) return Promise.resolve(null);
  return new Promise(resolve => {
    const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }));
    const image = new Image();
    image.onload = () => {
      const width = Math.max(1, Math.round((widthMm / 25.4) * 192));
      const ratio = image.naturalWidth > 0 ? image.naturalHeight / image.naturalWidth : 0.7;
      const height = Math.max(1, Math.round(width * ratio));
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const pen = canvas.getContext('2d');
      if (!pen) {
        URL.revokeObjectURL(url);
        resolve(null);
        return;
      }
      if (matte) {
        pen.fillStyle = '#ffffff';
        pen.fillRect(0, 0, width, height);
      }
      pen.drawImage(image, 0, 0, width, height);
      canvas.toBlob(async blob => {
        URL.revokeObjectURL(url);
        if (!blob) {
          resolve(null);
          return;
        }
        resolve(new Uint8Array(await blob.arrayBuffer()));
      }, 'image/png');
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(null);
    };
    image.src = url;
  });
}

async function chipPng(svg: string, widthMm: number): Promise<Uint8Array | null> {
  return svg ? schemaPng(svg, widthMm, false) : Promise.resolve(null);
}

async function rasterLegend(legend: SheetLegend): Promise<LegendPng> {
  const teams = [];
  for (const svg of legend.teams) teams.push(await chipPng(svg, 14));
  const materials = [];
  for (const svg of legend.materials) materials.push(await chipPng(svg, 14));
  const arrows: (Uint8Array | null)[] = [];
  for (const svg of legend.arrows) arrows.push(await chipPng(svg, 12));
  return {
    teams: teams.map((png, index) => png ? { png, svg: legend.teams[index] } : null),
    materials: materials.map((png, index) => png ? { png, svg: legend.materials[index] } : null),
    arrows: arrows.map((png, index) => png ? { png, svg: legend.arrows[index] } : null)
  };
}

export async function listExports(): Promise<ExportOffer[]> {
  const response = await fetch('/api/templates');
  if (!response.ok) throw new Error('Liste des exports illisible');
  const body = await response.json() as { templates?: ExportOffer[] };
  return body.templates || [];
}

export interface PreparedExport {
  filename: string;
  blob: Blob;
  warning?: string;
}

/** `done` est le nombre d'étapes terminées, `label` le travail en cours. */
export type ExportReport = (done: number, total: number, label: string) => void;

/** Prépare le fichier sans le télécharger. */
export async function prepareExport(name: string, format: string, report?: ExportReport, orientation: PrintOrientation = 'landscape', only?: readonly string[]): Promise<PreparedExport> {
  const count = exportExerciseCount(only);
  if (format === 'html') {
    const total = count + 2;
    report?.(0, total, 'Lecture du modèle');
    const template = await (await templateFile(`html/${name}.html`)).text();
    const logos = {
      fff: await dataUrl(`html/${name}/fff.png`),
      ligue: await dataUrl(`html/${name}/ligue.png`)
    };
    const ctx = await buildExportContext((index, exercise) => {
      report?.(1 + index, total, `Schéma · ${exercise}`);
    }, only);
    report?.(total - 1, total, 'Mise en page');
    const html = renderHtml(template, ctx, logos, orientation);
    report?.(total, total, 'Prêt');
    return {
      filename: `${name}-seance.html`,
      blob: new Blob([html], { type: 'text/html;charset=utf-8' })
    };
  }
  if (format === 'ods') {
    report?.(0, 1, 'Lecture du modèle');
    const [book, mapText] = await Promise.all([
      templateFile(`ods/${name}.ods`).then(response => response.arrayBuffer()),
      templateFile(`ods/${name}.yaml`).then(response => response.text())
    ]);
    const map = readSheetMap(mapText);
    const pictures = Math.min(count, map.blocks.count);
    const total = count + pictures + 2;
    const ctx = await buildExportContext((index, exercise) => {
      report?.(1 + index, total, `Schéma · ${exercise}`);
    }, only);
    const images: (Uint8Array | null)[] = [];
    const legends: LegendPng[] = [];
    for (let i = 0; i < pictures; i++) {
      report?.(1 + count + i, total, `Image · ${ctx.exercises[i].name}`);
      images.push(await schemaPng(ctx.exercises[i].schema));
      legends.push(await rasterLegend(ctx.exercises[i].legend));
    }
    report?.(total - 1, total, 'Écriture du classeur');
    const filled = fillSheet(new Uint8Array(book), map, ctx, images, legends);
    report?.(total, total, 'Prêt');
    return {
      filename: `${name}-seance.ods`,
      blob: new Blob([filled.bytes], { type: 'application/vnd.oasis.opendocument.spreadsheet' }),
      warning: filled.warning
    };
  }
  throw new Error('Format inconnu');
}
