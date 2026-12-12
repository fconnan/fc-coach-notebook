import { appendText, cellAt, DRAW, ensureManifest, findFrame, findTable, parseAddress, readText, retargetFrame, rezip, serialize, setText, SVG, takeRow, unzip, XLINK, xmlBytes, xmlText } from '$lib/ods/sheet';
import type { ExportContext, ExportExercise } from './context';
import type { LegendMap, SheetMap } from './map';

const CHECKS = new Set(['moving', 'dribbling', 'finishing']);

function field(source: object, key: string): string {
  if (!key || !(key in source)) return '';
  const value = (source as Record<string, unknown>)[key];
  return value === undefined || value === null ? '' : String(value);
}

function plainLabel(value: string): string {
  return value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
}

/** Le texte déjà présent dans la cellule est le titre : il désigne la section du markdown. */
function titledBody(label: string, sections: { title: string; body: string }[]): string | null {
  const current = plainLabel(label);
  if (!current) return null;
  const found = sections.find(section => {
    const title = plainLabel(section.title);
    return title.length > 0 && (current === title || current.startsWith(`${title}\n`) || current.startsWith(`${title} `));
  });
  return found ? found.body : null;
}

function writeValue(table: Element, row: number, col: number, text: string, sections: { title: string; body: string }[]) {
  const found = takeRow(table, row);
  if (!found) return;
  const cell = cellAt(found, col);
  if (!cell) return;
  const current = readText(cell);
  const body = titledBody(current, sections);
  if (body !== null) {
    if (body.trim()) appendText(cell, body);
    return;
  }
  if (current.trim() && !text.trim()) return;
  setText(cell, text);
}

function cellText(exercise: ExportExercise | undefined, key: string): string {
  const raw = exercise ? field(exercise, key) : '';
  if (CHECKS.has(key)) return raw.trim() ? 'X' : '';
  return raw;
}

export interface LegendChip {
  png: Uint8Array;
  svg: string;
}

export interface LegendPng {
  teams: (LegendChip | null)[];
  materials: (LegendChip | null)[];
  arrows: (LegendChip | null)[];
}

function clearDraw(cell: Element) {
  for (const child of [...cell.children]) {
    if (child.namespaceURI === DRAW) cell.removeChild(child);
  }
}

function frameSize(svg: string, widthCm: number): { w: string; h: string } {
  const box = svg.match(/viewBox="0 0 ([0-9.]+) ([0-9.]+)"/);
  const width = Number(box?.[1] || 36);
  const height = Number(box?.[2] || 16);
  return { w: `${widthCm.toFixed(2)}cm`, h: `${(widthCm * height / width).toFixed(2)}cm` };
}

function putImage(cell: Element, href: string, size: { w: string; h: string }) {
  const doc = cell.ownerDocument;
  if (!doc) return;
  const frame = doc.createElementNS(DRAW, 'draw:frame');
  frame.setAttributeNS(SVG, 'svg:x', '0cm');
  frame.setAttributeNS(SVG, 'svg:y', '0.04cm');
  frame.setAttributeNS(SVG, 'svg:width', size.w);
  frame.setAttributeNS(SVG, 'svg:height', size.h);
  const img = doc.createElementNS(DRAW, 'draw:image');
  img.setAttributeNS(XLINK, 'xlink:href', href);
  img.setAttributeNS(XLINK, 'xlink:type', 'simple');
  img.setAttributeNS(XLINK, 'xlink:show', 'embed');
  img.setAttributeNS(XLINK, 'xlink:actuate', 'onLoad');
  frame.appendChild(img);
  cell.appendChild(frame);
}

function paintSlots(
  table: Element,
  addresses: string[],
  chips: (LegendChip | null)[],
  block: number,
  step: number,
  widthCm: number,
  hrefOf: (index: number) => string,
  files: Record<string, Uint8Array>,
  pictures: string[]
) {
  addresses.forEach((at, index) => {
    const pos = parseAddress(at);
    const row = takeRow(table, pos.row + block * step);
    const cell = row ? cellAt(row, pos.col) : null;
    if (!cell) return;
    clearDraw(cell);
    const chip = chips[index];
    if (!chip) return;
    const href = hrefOf(index);
    putImage(cell, href, frameSize(chip.svg, widthCm));
    files[href] = chip.png;
    pictures.push(href);
  });
}

function paintLegend(
  table: Element,
  legend: LegendMap,
  block: number,
  step: number,
  sheet: string,
  chips: LegendPng | undefined,
  files: Record<string, Uint8Array>,
  pictures: string[]
) {
  const empty: LegendPng = { teams: [], materials: [], arrows: [] };
  const drawn = chips || empty;
  const stem = `Pictures/fct-${sheet}-${block + 1}`;
  paintSlots(table, legend.teams, drawn.teams, block, step, 0.95, index => `${stem}-team-${index + 1}.png`, files, pictures);
  paintSlots(table, legend.materials, drawn.materials, block, step, 0.95, index => `${stem}-gear-${index + 1}.png`, files, pictures);
  paintSlots(table, legend.arrows, drawn.arrows, block, step, 0.9, index => `${stem}-arrow-${index + 1}.png`, files, pictures);
}

/** Remplit la feuille du modèle. Les autres feuilles restent en place. */
export function fillSheet(
  bytes: Uint8Array,
  map: SheetMap,
  ctx: ExportContext,
  images: (Uint8Array | null)[],
  legends: LegendPng[] = []
): { bytes: Uint8Array; warning?: string } {
  const files = unzip(bytes);
  if (!files['content.xml']) throw new Error('Classeur sans content.xml');
  const doc = new DOMParser().parseFromString(xmlText(files['content.xml']), 'application/xml');
  const table = findTable(doc, map.sheet);
  if (!table) throw new Error(`Feuille ${map.sheet} introuvable`);

  for (const cell of map.cells) {
    const at = parseAddress(cell.at);
    writeValue(table, at.row, at.col, field(ctx, cell.value), ctx.bilan);
  }

  const pictures: string[] = [];
  for (let i = 0; i < map.blocks.count; i++) {
    const exercise = ctx.exercises[i];
    for (const cell of map.blocks.cells) {
      const at = parseAddress(cell.at);
      const row = at.row + i * map.blocks.step;
      const blockEnd = map.blocks.first - 1 + (i + 1) * map.blocks.step;
      if (cell.value === 'schema') {
        const png = images[i];
        if (!png || !exercise) continue;
        const frame = findFrame(table, row, at.col, Math.max(1, blockEnd - row));
        if (!frame) continue;
        const href = `Pictures/fct-${map.sheet}-${i + 1}.png`;
        retargetFrame(frame, href);
        files[href] = png;
        pictures.push(href);
        continue;
      }
      writeValue(table, row, at.col, cellText(exercise, cell.value), []);
    }
    if (map.legend) paintLegend(table, map.legend, i, map.blocks.step, map.sheet, legends[i], files, pictures);
  }

  files['content.xml'] = xmlBytes(serialize(doc));
  if (pictures.length && files['META-INF/manifest.xml']) {
    files['META-INF/manifest.xml'] = xmlBytes(ensureManifest(xmlText(files['META-INF/manifest.xml']), pictures));
  }
  const extra = ctx.exercises.length - map.blocks.count;
  const warning = extra > 0
    ? `L'ODS ne garde que ${map.blocks.count} exercices. ${extra} restent dans la séance et dans le HTML.`
    : undefined;
  return { bytes: rezip(files), warning };
}
