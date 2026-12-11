<script lang="ts">
  import { createExercise } from '$lib/workspace/state';
  import { fillTemplate, readTemplate } from '$lib/workspace/templates';
  import MarkdownDialog from './MarkdownDialog.svelte';

  let { open = $bindable(false) }: { open?: boolean } = $props();

  let starter = $state('');
  let ready = $state(false);

  $effect(() => {
    if (!open) {
      ready = false;
      return;
    }
    let stop = false;
    void readTemplate('practice').then(text => {
      if (stop) return;
      const filled = fillTemplate(text, { name: '' }).replace(/\n+$/, '');
      starter = `${filled || '# '}\n`;
      ready = true;
    });
    return () => { stop = true; };
  });

  async function save(markdown: string): Promise<string | void> {
    return (await createExercise(markdown)) || undefined;
  }
</script>

{#if ready}
  <MarkdownDialog title="Nouveau procédé" value={starter} bind:open onsave={save} />
{/if}
