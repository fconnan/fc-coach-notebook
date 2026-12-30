<script lang="ts">
  import { figureTitlePoint, readFigureBox } from '$lib/export/schemaFigure';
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
  let box = $state(readFigureBox(''));
  let textPx = $state(13);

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
        const frame = readFigureBox(drawn.svg);
        const land = orient && frame.w > frame.h;
        if (orient) printLandscape.set(land);
        const mm = orient ? (land ? 273 : 186) : widthMm;
        const printPpm = frame.w > 0 ? (mm / 25.4) * 96 / frame.w : 0;
        const displayPpm = frame.ppm;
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
    const { x, y } = figureTitlePoint(title, box);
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
