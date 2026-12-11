<script lang="ts">
  import { Button, Modal } from 'flowbite-svelte';
  import { readSchema } from '$lib/schema/layout';
  import type { LibraryEntry } from '$lib/schema/types';
  import { accountAdmin } from '$lib/workspace/profiles';
  import LoadingIcon from './LoadingIcon.svelte';
  import SchemaEditor from './SchemaEditor.svelte';

  let {
    open = $bindable(false),
    id,
    file,
    kind = 'file',
    draft = '',
    library,
    onoriginal,
    onvariant,
    onembed,
    onapply
  }: {
    open?: boolean;
    id: string;
    file: string;
    /** `group` : le schéma est déjà en mémoire, le pied ne propose qu’Annuler et OK. */
    kind?: 'file' | 'group';
    draft?: string;
    library: LibraryEntry[];
    onoriginal: (text: string) => Promise<string | null>;
    onvariant: (name: string, text: string) => Promise<string | null>;
    onembed: (text: string) => void;
    onapply?: (text: string) => void;
  } = $props();

  let clone = $state('');
  let fault = $state('');
  let ready = $state(false);
  let busy = $state(false);
  let note = $state('');
  let variantAsk = $state(false);
  let variantName = $state('');

  $effect(() => {
    if (!open) return;
    const mode = kind;
    const path = file;
    const seed = draft;
    let cancel = false;
    ready = false;
    fault = '';
    note = '';
    busy = false;
    variantAsk = false;
    variantName = '';
    clone = '';
    if (mode === 'group') {
      clone = seed;
      ready = Boolean(seed);
      fault = seed ? '' : 'Lecture impossible';
      return () => { cancel = true; };
    }
    void (async () => {
      try {
        const response = await fetch(`/api/elements?file=${encodeURIComponent(path)}`);
        const body = await response.json() as { source?: string; error?: string };
        if (cancel) return;
        if (!response.ok || !body.source) {
          fault = body.error || 'Lecture impossible';
          return;
        }
        clone = body.source;
        ready = true;
      } catch (err) {
        if (!cancel) fault = err instanceof Error ? err.message : 'Lecture impossible';
      }
    })();
    return () => { cancel = true; };
  });

  const yamlFault = $derived.by(() => {
    if (!ready || !clone) return '';
    try {
      readSchema(clone);
      return '';
    } catch (err) {
      return err instanceof Error ? err.message : 'YAML illisible';
    }
  });

  const blocked = $derived(!ready || busy || Boolean(yamlFault));

  function stored(text: string): string {
    return text.replace(/\r\n/g, '\n').replace(/\n+$/, '') + '\n';
  }

  async function original() {
    if (blocked) return;
    busy = true;
    note = '';
    try { note = await onoriginal(stored(clone)) || ''; }
    finally { busy = false; }
  }

  function askVariant() {
    variantName = `${id}-variante`;
    note = '';
    variantAsk = true;
  }

  async function confirmVariant() {
    if (blocked || !variantName.trim()) return;
    busy = true;
    note = '';
    try { note = await onvariant(variantName.trim(), stored(clone)) || ''; }
    finally { busy = false; }
  }

  function embed() {
    if (blocked) return;
    onembed(stored(clone));
  }

  function apply() {
    if (blocked || kind !== 'group') return;
    onapply?.(stored(clone));
  }
</script>

<Modal title={`Modifier · ${id}`} bind:open size="xl">
  <div class="edit-element">
    {#if ready}
      <SchemaEditor source={clone} {library} loaded element elementId={kind === 'group' ? '' : id} bare onchange={(text) => clone = text} />
    {:else}
      <div class="edit-wait" role="status">
        {#if fault}<p class="text-sm">{fault}</p>{:else}<LoadingIcon />{/if}
      </div>
    {/if}
  </div>
  {#if ready && kind !== 'group'}
    <p class="mt-3 text-sm">Écrire le fichier d’origine change tous les schémas qui utilisent {id}.</p>
  {/if}
  {#if yamlFault}
    <p class="mt-3 text-sm text-red-700">{yamlFault}</p>
  {/if}
  {#if note}
    <p class="mt-3 text-sm text-red-700">{note}</p>
  {/if}
  {#snippet footer()}
    {#if kind === 'group'}
      <Button color="alternative" onclick={() => open = false}>Annuler</Button>
      <Button color="brand" disabled={blocked} onclick={apply}>OK</Button>
    {:else if variantAsk}
      <input class="variant-name" bind:value={variantName} aria-label="Nom du fichier" onkeydown={(event) => { if (event.key === 'Enter') void confirmVariant(); }} />
      <Button color="alternative" onclick={() => variantAsk = false}>Annuler</Button>
      <Button color="brand" disabled={blocked || !variantName.trim()} onclick={() => void confirmVariant()}>Créer</Button>
    {:else}
      <Button color="alternative" onclick={() => open = false}>Annuler</Button>
      {#if $accountAdmin}
        <Button color="brand" disabled={blocked} onclick={() => void original()}>Modifier l'original</Button>
        <Button color="alternative" disabled={blocked} onclick={askVariant}>Enregistrer une variante…</Button>
      {/if}
      <Button color="alternative" disabled={blocked} onclick={embed}>Intégrer au schéma</Button>
    {/if}
  {/snippet}
</Modal>

<style>
  .edit-element { height: 70vh; min-height: 0; }
  .edit-wait {
    display: flex;
    height: 100%;
    align-items: center;
    justify-content: center;
    border-radius: var(--radius-base);
    background: #166534;
    color: #fff;
  }
  .variant-name {
    flex: 1 1 auto;
    min-width: 12rem;
    border: 1px solid var(--color-default-medium);
    border-radius: var(--radius-base);
    background: var(--color-neutral-primary);
    padding: 0.35rem 0.55rem;
    color: var(--color-heading);
    font-size: 0.875rem;
  }
</style>
