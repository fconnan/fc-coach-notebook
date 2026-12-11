<script lang="ts">
  import RadarChart from './RadarChart.svelte';
  import { domainAverage, formatAverage, parseEvaluation, type SkillsMarker } from '$lib/workspace/evaluation';

  let { markdown = '', marker = null, zoom = 1, layout = 'zoom', columns = 3 } = $props<{
    markdown?: string;
    marker?: SkillsMarker | null;
    zoom?: number;
    layout?: 'zoom' | 'sheet';
    columns?: number;
  }>();

  const sheet = $derived(parseEvaluation(markdown, marker));
  let root = $state<HTMLDivElement | null>(null);
  let ratio = $state(0.72);
  let span = $state(1);

  $effect(() => {
    const node = root;
    sheet;
    zoom;
    layout;
    if (!node) return;
    const read = () => {
      let maxW = 0;
      let maxH = 0;
      for (const svg of node.querySelectorAll('svg')) {
        if (!(svg instanceof SVGSVGElement)) continue;
        const box = svg.viewBox.baseVal;
        if (!(box.width > 0) || !(box.height > 0)) continue;
        maxW = Math.max(maxW, box.width);
        maxH = Math.max(maxH, box.height);
        svg.style.setProperty('--vb-w', String(box.width));
      }
      if (!(maxW > 0)) return;
      const next = maxH / maxW;
      if (Math.abs(next - ratio) > 0.01) ratio = next;
      if (Math.abs(maxW - span) > 0.5) span = maxW;
    };
    read();
    const frame = requestAnimationFrame(read);
    return () => cancelAnimationFrame(frame);
  });
</script>

<div class="charts" class:sheet={layout === 'sheet'} style:--chart-zoom={zoom} style:--chart-cols={columns} style:--vb-max={span} bind:this={root}>
  {#if sheet.skillsTitle && sheet.domains.length}
    <article class="chart-card overflow-hidden rounded-xl border border-default-medium bg-white shadow-[0_4px_14px_rgba(15,23,42,0.14)] dark:bg-neutral-primary dark:shadow-[0_4px_14px_rgba(0,0,0,0.45)]">
      <header class="chart-title border-b border-default-medium bg-gray-100 px-2 text-center text-xs font-medium dark:bg-gray-800">{sheet.skillsTitle}</header>
      <div class="plot" style:aspect-ratio="1 / {ratio}">
        <RadarChart compact labels={sheet.domains.map(domain => domain.name)} values={sheet.domains.map(domain => domainAverage(sheet, domain))} />
      </div>
    </article>
  {/if}
  {#each sheet.domains as domain (domain.id)}
    <article class="chart-card overflow-hidden rounded-xl border border-default-medium bg-white shadow-[0_4px_14px_rgba(15,23,42,0.14)] dark:bg-neutral-primary dark:shadow-[0_4px_14px_rgba(0,0,0,0.45)]">
      <header class="chart-title border-b border-default-medium bg-gray-100 px-2 text-center text-xs font-medium dark:bg-gray-800">{domain.name} · {formatAverage(domainAverage(sheet, domain))}</header>
      <div class="plot" style:aspect-ratio="1 / {ratio}">
        <RadarChart compact labels={domain.criteria.map(item => item.name)} values={domain.criteria.map(item => item.score)} />
      </div>
    </article>
  {/each}
</div>

<style>
  .charts {
    display: flex;
    flex-wrap: wrap;
    align-items: stretch;
    gap: 1rem;
    padding: 0.75rem;
    width: max(100%, calc(26rem * var(--chart-zoom) + 1.5rem));
  }

  .charts.sheet {
    display: grid;
    grid-template-columns: repeat(var(--chart-cols, 3), minmax(0, 1fr));
    width: 100%;
    padding: 0.75rem 0;
  }

  .chart-card {
    display: flex;
    flex-direction: column;
    flex: 0 0 calc(26rem * var(--chart-zoom));
    width: calc(26rem * var(--chart-zoom));
  }

  .charts.sheet .chart-card {
    width: auto;
    flex: none;
  }

  .chart-title {
    flex: 0 0 auto;
    overflow: hidden;
    padding-top: 0.2rem;
    padding-bottom: 0.2rem;
    line-height: 1.25rem;
    white-space: nowrap;
    text-overflow: ellipsis;
  }

  .plot {
    display: flex;
    flex: 0 0 auto;
    align-items: center;
    justify-content: center;
    min-height: 0;
  }

  .plot :global(svg) {
    width: 100%;
    height: auto;
  }

  .plot :global(svg[style*="--vb-w"]) {
    width: calc(100% * var(--vb-w) / var(--vb-max));
  }

  @media (max-width: 639px) {
    .charts.sheet { grid-template-columns: minmax(0, 1fr); }
  }
</style>
