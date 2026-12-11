<script lang="ts">
  import { browser } from '$app/environment';
  import { onMount, untrack } from 'svelte';
  import { Alert, Button, Modal } from 'flowbite-svelte';
  import { registerEditorGate } from '$lib/workspace/editorLeave';
  import { renderMarkdown } from '$lib/workspace/markdownHtml';
  import SplitPane from './SplitPane.svelte';

  let {
    title,
    value,
    open = $bindable(false),
    onsave
  }: {
    title: string;
    value: string;
    open?: boolean;
    onsave: (markdown: string) => Promise<string | void> | string | void;
  } = $props();

  let draft = $state('');
  let baseline = $state('');
  let host = $state<HTMLDivElement | null>(null);
  let error = $state('');
  let saving = $state(false);
  let preview = $state(false);
  let phone = $state(browser && window.matchMedia('(max-width: 639px)').matches);

  $effect(() => {
    if (!open) return;
    draft = value;
    baseline = value;
    error = '';
    preview = false;
  });

  onMount(() => {
    const media = window.matchMedia('(max-width: 639px)');
    const sync = () => { phone = media.matches; };
    sync();
    media.addEventListener('change', sync);
    return () => media.removeEventListener('change', sync);
  });

  $effect(() => {
    const showing = open;
    const node = host;
    if (!browser || !showing || !node) return;
    const started = untrack(() => draft);
    let dead = false;
    let editor: { dispose: () => void; getModel: () => { dispose: () => void } | null } | null = null;
    void import('$lib/schema/monaco').then(monaco => {
      if (dead) return;
      editor = monaco.mountMarkdown(node, started, text => { draft = text; }, `file:///dialog/${crypto.randomUUID()}.md`);
    }).catch(() => { error = 'Éditeur indisponible'; });
    return () => {
      dead = true;
      editor?.getModel()?.dispose();
      editor?.dispose();
    };
  });

  onMount(() => registerEditorGate({
    dirty: () => open && draft !== baseline,
    save: async () => save(),
    discard: () => { open = false; }
  }));

  async function save(): Promise<boolean> {
    saving = true;
    error = '';
    try {
      const result = await onsave(draft);
      if (typeof result === 'string' && result) {
        error = result;
        return false;
      }
      baseline = draft;
      open = false;
      return true;
    } catch {
      error = 'Enregistrement impossible.';
      return false;
    } finally {
      saving = false;
    }
  }
</script>

<Modal {title} bind:open size="xl">
  {#if open}
    <div class="md-split">
      {#if phone}
        <div class="md-phone-bar">
          <Button size="sm" color="alternative" onclick={() => { preview = !preview; }}>{preview ? 'Éditer' : 'Aperçu'}</Button>
        </div>
        {#if preview}
          <div class="md-pane md-preview">{@html renderMarkdown(draft)}</div>
        {:else}
          <div class="md-pane"><div class="md-monaco" bind:this={host}></div></div>
        {/if}
      {:else}
        <SplitPane view="markdown-dialog">
          {#snippet left()}
            <div class="md-pane"><div class="md-monaco" bind:this={host}></div></div>
          {/snippet}
          {#snippet right()}
            <div class="md-pane md-preview">{@html renderMarkdown(draft)}</div>
          {/snippet}
        </SplitPane>
      {/if}
    </div>
    {#if error}<Alert color="red" class="mt-3">{error}</Alert>{/if}
  {/if}
  {#snippet footer()}
    <Button color="alternative" disabled={saving} onclick={() => { open = false; }}>Annuler</Button>
    <Button color="brand" disabled={saving} onclick={() => { void save(); }}>Sauver</Button>
  {/snippet}
</Modal>

<style>
  .md-split { height: min(70vh, 40rem); min-height: 22rem; display: flex; flex-direction: column; }
  .md-phone-bar { flex: 0 0 auto; margin-bottom: 0.5rem; }
  @media (max-width: 639px) {
    :global(dialog:has(.md-split) [data-part="body"]) {
      display: flex;
      flex-direction: column;
    }
    .md-split { height: auto; min-height: 0; flex: 1 1 auto; }
    .md-pane { flex: 1 1 auto; height: auto; min-height: 0; display: flex; flex-direction: column; }
    .md-monaco { flex: 1 1 auto; height: auto; min-height: 0; }
    .md-preview { flex: 1 1 auto; min-height: 0; }
  }
  .md-pane { height: 100%; min-height: 0; overflow: auto; }
  .md-monaco { height: 100%; min-height: 20rem; }
  .md-preview { padding: 0.75rem 1rem; font-size: 0.975rem; line-height: 1.5; }
  .md-preview :global(h1) { margin: 0 0 0.75rem; font-size: 1.15rem; font-weight: 700; }
  .md-preview :global(h2) { margin: 0.9rem 0 0.3rem; font-size: 1rem; }
  .md-preview :global(p) { margin: 0.35rem 0; }
  .md-preview :global(ul) { margin: 0.25rem 0 0.6rem; padding-left: 1.15rem; list-style: disc; }
</style>
