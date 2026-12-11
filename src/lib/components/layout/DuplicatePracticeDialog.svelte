<script lang="ts">
  import { untrack } from 'svelte';
  import { Alert, Button, Modal } from 'flowbite-svelte';
  import { preferExerciseSchema } from '$lib/workspace/exerciseDraft';
  import { accountThemes } from '$lib/workspace/profiles';
  import { pages } from '$lib/stores/workspace';
  import { duplicatePractice, exercisePaths, loadFolderMarkdown, seanceHeader } from '$lib/workspace/state';

  let {
    open = $bindable(false),
    exerciseId = '',
    fromId = ''
  }: {
    open?: boolean;
    exerciseId?: string;
    fromId?: string;
  } = $props();

  let target = $state('');
  let draft = $state('');
  let error = $state('');
  let saving = $state(false);
  let ready = $state(false);
  let host = $state<HTMLDivElement | null>(null);
  let armed = false;

  const choices = $derived($accountThemes.flatMap(theme => theme.sessions.map(session => ({
    id: session.id,
    label: `${theme.name} · ${session.name}`
  }))));
  const sourceId = $derived(fromId || $seanceHeader.id);

  $effect(() => {
    if (!open) {
      armed = false;
      ready = false;
      return;
    }
    if (armed) {
      if (!choices.some(item => item.id === target)) target = choices[0]?.id || '';
      return;
    }
    armed = true;
    error = '';
    target = choices.some(item => item.id === sourceId) ? sourceId : (choices[0]?.id || '');
    let stop = false;
    ready = false;
    void (async () => {
      const page = $pages.find(item => item.id === exerciseId);
      const rel = $exercisePaths[exerciseId];
      let text = '';
      if (rel) text = await loadFolderMarkdown(rel);
      if (!text && page) {
        const title = page.name ? `# ${page.name}` : '#';
        const body = (page.markdownContent || '').trim();
        text = body ? `${title}\n\n${body}\n` : `${title}\n`;
      }
      if (stop || !open) return;
      draft = text.endsWith('\n') ? text : `${text || '# '}\n`;
      ready = true;
    })();
    return () => { stop = true; };
  });

  $effect(() => {
    const node = host;
    if (!open || !ready || !node) return;
    const started = untrack(() => draft);
    let dead = false;
    let editor: { dispose: () => void; getModel: () => { dispose: () => void } | null } | null = null;
    void import('$lib/schema/monaco').then(monaco => {
      if (dead) return;
      editor = monaco.mountMarkdown(node, started, text => { draft = text; }, `file:///duplicate/${crypto.randomUUID()}.md`);
    }).catch(() => { error = 'Éditeur indisponible'; });
    return () => {
      dead = true;
      editor?.getModel()?.dispose();
      editor?.dispose();
    };
  });

  async function confirm() {
    if (!target) {
      error = 'Choisis un principe.';
      return;
    }
    if (!choices.length) {
      error = 'Aucun principe dans ta bibliothèque.';
      return;
    }
    if (!exerciseId || !sourceId) {
      error = 'Procédé introuvable.';
      return;
    }
    saving = true;
    error = '';
    try {
      const result = await duplicatePractice({
        id: exerciseId,
        from: sourceId,
        to: target,
        markdown: draft
      });
      if (result.error) {
        error = result.error;
        return;
      }
      preferExerciseSchema();
      open = false;
    } finally {
      saving = false;
    }
  }
</script>

<Modal title="Dupliquer" bind:open size="xl">
  {#if open}
    <div class="dup-form">
      <label class="field">Principe destination
        <select bind:value={target} disabled={saving || !choices.length}>
          {#each choices as item (item.id)}
            <option value={item.id}>{item.label}</option>
          {/each}
        </select>
      </label>
      {#if ready}
        <div class="monaco" bind:this={host}></div>
      {:else}
        <p class="note">Chargement…</p>
      {/if}
      {#if error}<Alert color="red">{error}</Alert>{/if}
    </div>
  {/if}
  {#snippet footer()}
    <Button color="alternative" disabled={saving} onclick={() => { open = false; }}>Annuler</Button>
    <Button color="brand" disabled={saving || !ready || !target || !choices.length} onclick={() => { void confirm(); }}>OK</Button>
  {/snippet}
</Modal>

<style>
  .dup-form { display: flex; flex-direction: column; gap: 0.75rem; }
  .field { display: flex; flex-direction: column; gap: 0.25rem; font-size: 0.875rem; font-weight: 600; }
  .field :global(select) {
    width: 100%;
    border: 1px solid var(--color-default-medium);
    border-radius: 0.5rem;
    background: var(--color-neutral-primary-soft);
    color: var(--color-heading);
    font: inherit;
    font-weight: 400;
    padding: 0.5rem 0.65rem;
  }
  .monaco { height: min(55vh, 28rem); min-height: 16rem; border: 1px solid var(--color-default-medium); border-radius: 0.5rem; overflow: hidden; }
  .note { margin: 0; font-size: 0.875rem; }
</style>
