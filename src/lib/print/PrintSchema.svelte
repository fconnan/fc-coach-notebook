<script lang="ts">
  import { liveElementPreview, liveExercisePreview, loadExercisePreview, type ExercisePreview } from '$lib/schema/preview';
  import type { PlacedTitle } from '$lib/schema/title';
  import { readSchema } from '$lib/schema/layout';
  import type { SchemaDoc } from '$lib/schema/types';
  import { settings, styledSession } from '$lib/schema/viewStyles';
  import { markPrintReady, printLandscape } from './print';

  let {
    at = '',
    id = '',
    source = '',
    element = false,
    elementId = '',
    widthMm = 186,
    orient = false
  }: {
    at?: string;
    id?: string;
    source?: string;
    element?: boolean;
    elementId?: string;
    /** Largeur utile de la page, en millimètres. Ignorée si `orient` choisit le format. */
    widthMm?: number;
    /** Un schéma seul : l'orientation suit ses proportions. */
    orient?: boolean;
  } = $props();

  let svg = $state('');
  let titles = $state<PlacedTitle[]>([]);
  let box = $state({ x: 0, y: 0, w: 1, h: 1, left: 0, top: 0, length: 0 });
  let textPx = $state(13);

  function readBox(markup: string) {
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

  $effect(() => {
    let page: SchemaDoc | null = null;
    if (source) {
      try { page = readSchema(source); } catch { page = null; }
    }
    const session = styledSession($settings, page);
    const display = $settings.display;
    const key = `${element}:${elementId}:${at}:${id}:${source}:${widthMm}:${orient}:${display.width}:${display.height}`;
    let stop = false;
    void (async () => {
      try {
        const preview: ExercisePreview = element
          ? await liveElementPreview(source, elementId)
          : source
            ? await liveExercisePreview(source, at, id)
            : await loadExercisePreview(at, id);
        if (stop) return;
        const drawn = preview.picture(0, false, undefined, session, undefined, display);
        if (stop) return;
        const frame = readBox(drawn.svg);
        const land = orient && frame.w > frame.h;
        if (orient) printLandscape.set(land);
        const mm = orient ? (land ? 273 : 186) : widthMm;
        const printPpm = frame.w > 0 ? (mm / 25.4) * 96 / frame.w : 0;
        const displayPpm = Number(drawn.svg.match(/\bdata-ppm="([^"]+)"/)?.[1]) || 0;
        svg = drawn.svg;
        titles = drawn.titles;
        box = frame;
        textPx = displayPpm > 0 && printPpm > 0 ? 13 * printPpm / displayPpm : 13;
      } catch {
        if (!stop) svg = '';
      } finally {
        if (!stop) markPrintReady();
      }
    })();
    void key;
    return () => { stop = true; };
  });

  function place(title: PlacedTitle): { left: string; top: string } {
    const x = box.left + title.x + title.dx;
    const y = box.top + box.length - (title.y + title.dy);
    return {
      left: `${((x - box.x) / box.w) * 100}%`,
      top: `${((y - box.y) / box.h) * 100}%`
    };
  }
</script>

<figure class="print-schema" style:--box-w={box.w} style:--box-h={box.h}>
  {#if svg}
    <div class="sheet">{@html svg}</div>
    {#if titles.length}
      <div class="titles" style:font-size="{textPx}px">
        {#each titles as title (title.ref)}
          {@const at = place(title)}
          <span class="title seat-{title.seat}" style:left={at.left} style:top={at.top}>{title.text}</span>
        {/each}
      </div>
    {/if}
  {/if}
</figure>

<style>
  .print-schema {
    position: relative;
    margin: 4mm 0 0;
    break-inside: avoid;
    page-break-inside: avoid;
  }
  .sheet :global(svg) { display: block; width: 100%; height: auto; }
  .titles { position: absolute; inset: 0; pointer-events: none; }
  .title {
    position: absolute;
    font-weight: 600;
    line-height: 1.2;
    white-space: pre;
    color: #111;
  }
  .seat-center { transform: translate(-50%, -50%); }
  .seat-above { transform: translate(-50%, -100%); }
  .seat-top { transform: translate(-50%, 0); }
</style>
