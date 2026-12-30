<script lang="ts">
  import { boundsOf, paintArrow } from '$lib/schema/arrowPaint';
  import { applyParams } from '$lib/schema/params';
  import { liveElementPreview } from '$lib/schema/preview';
  import type { ParamSession } from '$lib/schema/parameters';
  import type { DisplaySize } from '$lib/schema/size';
  import { settings, styledSession } from '$lib/schema/viewStyles';
  import { crisp } from '$lib/schema/crisp';
  import { groundColor, libraryFor, previewDraw, previewTheme, thumbSvg } from '$lib/schema/scene';
  import { readSvg } from '$lib/schema/svg';
  import { generateTrajectory } from '$lib/trajectory';

  let { file, kind }: { file: string; kind: 'yaml' | 'svg' } = $props();

  let markup = $state('');
  let ground = $state('');

  $effect(() => {
    const target = file;
    const shape = kind;
    const display = $settings.display;
    const session = styledSession($settings);
    let alive = true;
    void paint(target, shape, display, session).then(svg => {
      if (!alive) return;
      markup = svg;
      ground = groundColor(svg) || previewDraw(session, previewTheme(undefined, libraryFor('', []), null)).fill;
    });
    return () => { alive = false; };
  });

  function trackThumb(source: string): string {
    const path = generateTrajectory({ start: { x: 0, y: 0 }, end: { x: 5, y: 0 }, motif: 'none' });
    const markup = paintArrow(readSvg(applyParams(source, {})).markup, path.d, {});
    const box = boundsOf(path.d);
    const pad = 1.2;
    const x = box.minX - pad;
    const y = -(box.maxY + pad);
    const w = Math.max(box.maxX - box.minX + pad * 2, 1);
    const h = Math.max(box.maxY - box.minY + pad * 2, 1);
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x} ${y} ${w} ${h}"><g transform="scale(1,-1)">${markup}</g></svg>`;
  }

  function drawnSvg(source: string): string {
    if (/\bdata-track="1"/.test(source)) return trackThumb(source);
    return applyParams(source.replace(/<script\b[\s\S]*?<\/script>/gi, ''), {});
  }

  async function paint(target: string, shape: 'yaml' | 'svg', display: DisplaySize, session: ParamSession): Promise<string> {
    try {
      const response = await fetch(`/api/elements?file=${encodeURIComponent(target)}`);
      const body = await response.json() as { source?: string };
      if (!response.ok) return '';
      const source = body.source || '';
      if (shape === 'svg') return thumbSvg(drawnSvg(source));
      const preview = await liveElementPreview(source, target, 'dark', true);
      return thumbSvg(preview.render(0, false, undefined, session, undefined, display));
    } catch {
      return '';
    }
  }
</script>

{#if markup}
  <span class="draw" use:crisp style:background={ground || undefined}>{@html markup}</span>
{/if}

<style>
  .draw {
    display: flex;
    width: 100%;
    height: 100%;
    padding: 8%;
  }

  .draw :global(svg) {
    width: 100%;
    height: 100%;
  }
</style>
