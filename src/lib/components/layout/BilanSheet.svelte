<script lang="ts">
  import { fillTemplate } from '$lib/export/template';
  import { skillsHeading, type SkillsMarker } from '$lib/workspace/evaluation';
  import EvaluationCharts from './EvaluationCharts.svelte';

  let {
    name = '',
    photo = '',
    date = '',
    context = '',
    lead = '',
    after = '',
    logo = '',
    columns = 3,
    markdown = '',
    marker = null
  } = $props<{
    name?: string;
    photo?: string;
    date?: string;
    context?: string;
    lead?: string;
    after?: string;
    logo?: string;
    columns?: number;
    markdown?: string;
    marker?: SkillsMarker | null;
  }>();

  const MARK = '<!--bilan-charts-->';
  let source = $state('');

  $effect(() => {
    let stop = false;
    void fetch('/api/templates?file=html/player/bilan.html')
      .then(response => response.ok ? response.text() : '')
      .then(text => { if (!stop) source = text; });
    return () => { stop = true; };
  });

  const parts = $derived.by(() => {
    const cut = source.indexOf(MARK);
    if (cut < 0) return { head: '', tail: '' };
    const data = { name, photo, date, context, lead, after, logo, skills: skillsHeading(markdown, marker) };
    return {
      head: fillTemplate(source.slice(0, cut), data),
      tail: fillTemplate(source.slice(cut + MARK.length), data)
    };
  });
</script>

{#if parts.head}
  <article class="bilan" style:--chart-cols={columns}>
    {@html parts.head}
    <div class="graphs">
      <EvaluationCharts {markdown} {marker} {columns} layout="sheet" />
    </div>
    {@html parts.tail}
  </article>
{/if}
