import { displayPoint, fieldAxes, fieldFrame, parseBox, svgPoint } from '$lib/editor/board';
import { loadExercisePreview } from '$lib/schema/preview';
import { readSchema } from '$lib/schema/layout';
import type { PlacedTitle } from '$lib/schema/title';
import type { SchemaDoc } from '$lib/schema/types';
import { settings, styledSession } from '$lib/schema/viewStyles';
import { blankLegend, sheetLegend, type SheetLegend } from './legend';
import { get } from 'svelte/store';

export function readFigureBox(markup: string) {
  const root = markup.match(/<svg(?:\s[^>]*)?>/i)?.[0] ?? '';
  const attr = (name: string) => root.match(new RegExp(`\\s${name}="([^"]+)"`))?.[1];
  const box = parseBox(attr('viewBox') || '') ?? { x: 0, y: 0, w: 1, h: 1 };
  const axes = fieldAxes({ width: attr('data-width'), length: attr('data-length'), fieldTurn: attr('data-field-turn') });
  return {
    ...box,
    axes,
    frame: fieldFrame(Number(attr('data-left')) || 0, Number(attr('data-top')) || 0, axes.length),
    ppm: Number(attr('data-ppm')) || 0
  };
}

type FigureBox = ReturnType<typeof readFigureBox>;

/** L'ancre suit le terrain. Le texte et ses décalages restent dans les axes de la page. */
export function figureTitlePoint(title: Pick<PlacedTitle, 'x' | 'y' | 'dx' | 'dy'>, box: FigureBox) {
  const at = displayPoint(box.axes, title);
  return svgPoint(box.frame, at.x + title.dx, at.y + title.dy);
}

function escapeXml(text: string): string {
  return text.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch] || ch);
}

function embedTitles(svg: string, titles: PlacedTitle[], box: FigureBox, textPx: number, ppm: number): string {
  if (!titles.length) return svg;
  const size = ppm > 0 ? textPx / ppm : textPx;
  const nodes = titles.map(title => {
    const { x, y } = figureTitlePoint(title, box);
    const baseline = title.seat === 'above' ? 'auto' : title.seat === 'top' ? 'hanging' : 'middle';
    const dy = title.seat === 'above' ? -size * 0.2 : 0;
    return `<text x="${x}" y="${y + dy}" text-anchor="middle" dominant-baseline="${baseline}" font-size="${size}" font-weight="600" fill="#111">${escapeXml(title.text)}</text>`;
  }).join('');
  return svg.replace(/<\/svg>\s*$/i, `${nodes}</svg>`);
}

/** SVG du schéma, titres inclus, et la légende lue sur la même scène. */
export async function schemaFigure(at: string, id: string, widthMm: number): Promise<{ svg: string; legend: SheetLegend }> {
  if (!at && !id) return { svg: '', legend: blankLegend() };
  const query = new URLSearchParams({ part: 'source' });
  if (at) query.set('at', at);
  if (id) query.set('id', id);
  const [preview, response] = await Promise.all([
    loadExercisePreview(at, id),
    fetch(`/api/schema?${query}`)
  ]);
  let doc: SchemaDoc | null = null;
  try {
    const body = await response.json() as { source?: string };
    doc = readSchema(body.source || '');
  } catch {
    doc = null;
  }
  const display = get(settings).display;
  const look = styledSession(get(settings), doc);
  const drawn = preview.picture(0, false, undefined, look, undefined, display);
  const box = readFigureBox(drawn.svg);
  const printPpm = box.w > 0 ? (widthMm / 25.4) * 96 / box.w : 0;
  const displayPpm = box.ppm;
  const textPx = displayPpm > 0 && printPpm > 0 ? 13 * printPpm / displayPpm : 13;
  return {
    svg: embedTitles(drawn.svg, drawn.titles, box, textPx, printPpm),
    legend: sheetLegend(preview.scene(0, look, undefined, display, 'light'))
  };
}
