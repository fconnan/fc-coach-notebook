import { loadExercisePreview } from '$lib/schema/preview';
import { readSchema } from '$lib/schema/layout';
import type { PlacedTitle } from '$lib/schema/title';
import type { SchemaDoc } from '$lib/schema/types';
import { settings, styledSession } from '$lib/schema/viewStyles';
import { blankLegend, sheetLegend, type SheetLegend } from './legend';
import { get } from 'svelte/store';

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
  left: number;
  top: number;
  length: number;
}

function readBox(markup: string): Box {
  const parts = markup.match(/\bviewBox="([^"]+)"/)?.[1]?.trim().split(/[\s,]+/).map(Number) ?? [];
  const attr = (name: string) => Number(markup.match(new RegExp(`\\b${name}="([^"]+)"`))?.[1]) || 0;
  return {
    x: parts[0] || 0,
    y: parts[1] || 0,
    w: parts[2] || 1,
    h: parts[3] || 1,
    left: attr('data-left'),
    top: attr('data-top'),
    length: attr('data-length')
  };
}

function escapeXml(text: string): string {
  return text.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch] || ch);
}

function embedTitles(svg: string, titles: PlacedTitle[], box: Box, textPx: number, ppm: number): string {
  if (!titles.length) return svg;
  const size = ppm > 0 ? textPx / ppm : textPx;
  const nodes = titles.map(title => {
    const x = box.left + title.x + title.dx;
    const y = box.top + box.length - (title.y + title.dy);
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
  const box = readBox(drawn.svg);
  const printPpm = box.w > 0 ? (widthMm / 25.4) * 96 / box.w : 0;
  const displayPpm = Number(drawn.svg.match(/\bdata-ppm="([^"]+)"/)?.[1]) || 0;
  const textPx = displayPpm > 0 && printPpm > 0 ? 13 * printPpm / displayPpm : 13;
  return {
    svg: embedTitles(drawn.svg, drawn.titles, box, textPx, printPpm),
    legend: sheetLegend(preview.scene(0, look, undefined, display, 'light'))
  };
}
