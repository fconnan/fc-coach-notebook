<script lang="ts">
  import { Alert, Button, Modal } from 'flowbite-svelte';
  import { themes } from '$lib/workspace/state';
  import { loadPrinciplePractices } from '$lib/workspace/state';
  import type { Page } from '$lib/stores/workspace';

  let {
    open = $bindable(false),
    currentId = '',
    selected = [],
    onadd
  }: {
    open?: boolean;
    currentId?: string;
    selected?: string[];
    onadd: (ids: string[], pages: Page[], paths: Record<string, string>) => void;
  } = $props();

  let principleId = $state('');
  let pages = $state<Page[]>([]);
  let paths = $state<Record<string, string>>({});
  let picked = $state<string[]>([]);
  let error = $state('');
  let loading = $state(false);

  const choices = $derived($themes.flatMap(theme => theme.sessions
    .filter(session => session.id !== currentId)
    .map(session => ({ value: session.id, name: `${theme.name} · ${session.name}` }))));

  $effect(() => {
    if (!open) return;
    error = '';
    picked = [];
    principleId = choices[0]?.value || '';
  });

  $effect(() => {
    const id = principleId;
    if (!open || !id) {
      pages = [];
      paths = {};
      return;
    }
    let stop = false;
    loading = true;
    void loadPrinciplePractices(id).then(loaded => {
      if (stop) return;
      pages = loaded.pages;
      paths = loaded.paths;
      picked = [];
      loading = false;
    }).catch(() => {
      if (stop) return;
      error = 'Lecture impossible.';
      loading = false;
    });
    return () => { stop = true; };
  });

  function toggle(id: string) {
    picked = picked.includes(id) ? picked.filter(item => item !== id) : [...picked, id];
  }

  function confirm() {
    const ids = picked.filter(id => !selected.includes(id));
    onadd(ids, pages.filter(page => ids.includes(page.id)), paths);
    open = false;
  }
</script>

<Modal title="Ajouter un procédé" bind:open size="md">
  {#if open}
    <div class="space-y-3">
      <label class="block text-sm font-semibold">Principe
        <select class="mt-1 w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm font-normal dark:border-gray-600 dark:bg-gray-800" bind:value={principleId}>
          {#each choices as item (item.value)}
            <option value={item.value}>{item.name}</option>
          {/each}
        </select>
      </label>
      {#if loading}
        <p class="text-sm">Lecture des procédés…</p>
      {:else}
        <ul class="max-h-72 space-y-1 overflow-auto">
          {#each pages as page (page.id)}
            <li>
              <label class="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={selected.includes(page.id) || picked.includes(page.id)} disabled={selected.includes(page.id)} onchange={() => toggle(page.id)} />
                {page.name}
              </label>
            </li>
          {:else}
            <li class="text-sm">Aucun procédé</li>
          {/each}
        </ul>
      {/if}
      {#if error}<Alert color="red">{error}</Alert>{/if}
    </div>
  {/if}
  {#snippet footer()}
    <Button color="alternative" onclick={() => { open = false; }}>Annuler</Button>
    <Button color="brand" disabled={!picked.length} onclick={confirm}>Ajouter</Button>
  {/snippet}
</Modal>
