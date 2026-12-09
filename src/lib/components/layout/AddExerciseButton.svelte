<script lang="ts">
  import { createExercise } from '$lib/workspace/state';
  import { Button } from 'flowbite-svelte';
  import MarkdownDialog from './MarkdownDialog.svelte';

  const starter = '# \n\n- Procédé : \n- Difficulté : 1/5\n';
  let adding = $state(false);

  async function save(markdown: string): Promise<string | void> {
    return (await createExercise(markdown)) || undefined;
  }
</script>

<Button size="sm" color="brand" class="shrink-0" onclick={() => { adding = true; }}>Ajouter un procédé</Button>
<MarkdownDialog title="Nouveau procédé" value={starter} bind:open={adding} onsave={save} />
