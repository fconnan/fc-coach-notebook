<script lang="ts">
  import EvaluationCharts from '$lib/components/layout/EvaluationCharts.svelte';
  import { renderMarkdown } from '$lib/workspace/markdownHtml';
  import { expectPrintParts, printDoc, printLandscape } from './print';
  import PrintSchema from './PrintSchema.svelte';

  const doc = $derived($printDoc);

  $effect(() => {
    const current = doc;
    if (!current) return;
    const count = current.kind === 'schema' ? 1 : current.kind === 'session' ? current.exercises.length : 0;
    expectPrintParts(count);
  });
</script>

{#if doc}
  <div class="print-root" class:print-land={doc.kind === 'schema' && $printLandscape}>
    {#if doc.kind === 'schema'}
      <PrintSchema at={doc.at} id={doc.id} source={doc.source} element={doc.element} elementId={doc.elementId} orient />
    {:else if doc.kind === 'session'}
      <section class="print-card">
        <h1>Thème</h1>
        <div class="md">{@html renderMarkdown(doc.theme)}</div>
      </section>
      <section class="print-card">
        <h1>Séance</h1>
        <div class="md">{@html renderMarkdown(doc.session)}</div>
      </section>
      {#each doc.exercises as page (page.id)}
        <article class="print-fiche">
          <h2>{page.name}</h2>
          <div class="md">{@html page.html}</div>
          <PrintSchema at={page.at} id={page.id} widthMm={186} />
        </article>
      {/each}
    {:else}
      <header class="print-player">
        {#if doc.photo}<img src={doc.photo} alt="" />{/if}
        <div>
          <h1>{doc.name}</h1>
          {#if doc.date}<p>{doc.date}</p>{/if}
          {#if doc.context}<p>{doc.context}</p>{/if}
        </div>
      </header>
      {#if doc.before}<div class="md">{@html renderMarkdown(doc.before)}</div>{/if}
      <div class="print-charts">
        <EvaluationCharts markdown={doc.markdown} marker={doc.marker} zoom={1} />
      </div>
      {#if doc.after}<div class="md">{@html renderMarkdown(doc.after)}</div>{/if}
    {/if}
  </div>
{/if}

<style>
  h1, h2 { margin: 0 0 0.4rem; }
  .print-card { margin-bottom: 6mm; }
  .print-fiche { break-before: auto; margin-top: 8mm; }
  .print-player { display: flex; gap: 6mm; align-items: center; margin-bottom: 6mm; }
  .print-player img { width: 28mm; height: 28mm; object-fit: cover; }
  .md { font-size: 11pt; line-height: 1.45; }
  .md :global(h1) { font-size: 14pt; margin: 0 0 0.4rem; }
  .md :global(h2) { font-size: 12pt; margin: 0.6rem 0 0.2rem; }
  .md :global(h3) { font-size: 11pt; margin: 0.5rem 0 0.2rem; }
  .md :global(p) { margin: 0.2rem 0; }
  .md :global(ul) { margin: 0.2rem 0 0.4rem; padding-left: 1.1rem; }
  :global(.print-charts .charts) {
    display: grid;
    grid-template-columns: 1fr 1fr;
    width: 100%;
    gap: 4mm;
    padding: 0;
  }
  :global(.print-charts .chart-card) {
    width: auto;
    flex: none;
    break-inside: avoid;
  }
</style>
