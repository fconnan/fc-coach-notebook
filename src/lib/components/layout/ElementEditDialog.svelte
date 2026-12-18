<script lang="ts">
  import { Button, Modal } from 'flowbite-svelte';
  import { readSchema } from '$lib/schema/layout';
  import { svgFiles } from '$lib/schema/items';
  import type { LibraryEntry } from '$lib/schema/types';
  import { accountAdmin } from '$lib/workspace/profiles';
  import LoadingIcon from './LoadingIcon.svelte';
  import SchemaEditor from './SchemaEditor.svelte';
  import SvgEditor from './SvgEditor.svelte';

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
    onapply,
    onlibrary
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
    onlibrary?: () => void | Promise<void>;
  } = $props();

  let clone = $state('');
  let fault = $state('');
  let ready = $state(false);
  let busy = $state(false);
  let note = $state('');
  let variantAsk = $state(false);
  let variantName = $state('');
  let tab = $state('yaml');
  let svgEditor = $state<{ leave(): Promise<boolean> } | null>(null);
  let closing = false;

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
    tab = 'yaml';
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

  const drawings = $derived.by(() => {
    if (!ready || kind === 'group' || !file || !clone) return [];
    try { return svgFiles(readSchema(clone).items, file); }
    catch { return []; }
  });

  const heading = $derived(tab === 'yaml' ? `Modifier · ${id}` : `Modifier · ${tab.split('/').pop() || 'SVG'}`);

  $effect(() => {
    if (tab !== 'yaml' && !drawings.includes(tab)) tab = 'yaml';
  });

  async function releaseSvg(): Promise<boolean> {
    if (tab === 'yaml') return true;
    return (await svgEditor?.leave()) ?? true;
  }

  async function pickTab(next: string) {
    if (next === tab) return;
    if (!(await releaseSvg())) return;
    tab = next;
  }

  async function setOpen(next: boolean) {
    if (next) {
      open = true;
      return;
    }
    if (closing) return;
    closing = true;
    try {
      if (!(await releaseSvg())) return;
      tab = 'yaml';
      open = false;
    } finally {
      closing = false;
    }
  }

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

<Modal title={heading} bind:open size="xl" classes={{ footer: tab === 'yaml' ? '' : 'hidden' }} oncancel={(event: Event) => {
  if (tab === 'yaml' || closing) return;
  event.preventDefault();
  void setOpen(false);
}}>
  <div class="edit-element">
    {#if kind !== 'group' && drawings.length}
      <div class="edit-tabs" role="tablist" aria-label="Fichiers">
        <button type="button" role="tab" aria-selected={tab === 'yaml'} onclick={() => { void pickTab('yaml'); }}>YAML</button>
        {#each drawings as path (path)}
          <button type="button" role="tab" aria-selected={tab === path} title={path} onclick={() => { void pickTab(path); }}>{path.split('/').pop()}</button>
        {/each}
      </div>
    {/if}
    <div class="edit-body">
      {#if tab !== 'yaml'}
        {#key tab}
          <SvgEditor file={tab} bind:this={svgEditor} onclose={() => { tab = 'yaml'; }} onsaved={onlibrary} />
        {/key}
      {:else if ready}
        <SchemaEditor source={clone} {library} loaded element elementId={kind === 'group' ? '' : id} bare onchange={(text) => clone = text} />
      {:else}
        <div class="edit-wait" role="status">
          {#if fault}<p class="text-sm">{fault}</p>{:else}<LoadingIcon />{/if}
        </div>
      {/if}
    </div>
  </div>
  {#if tab === 'yaml' && ready && kind !== 'group'}
    <p class="mt-3 text-sm">Écrire le fichier d’origine change tous les schémas qui utilisent {id}.</p>
  {/if}
  {#if tab === 'yaml' && yamlFault}
    <p class="mt-3 text-sm text-red-700">{yamlFault}</p>
  {/if}
  {#if note}
    <p class="mt-3 text-sm text-red-700">{note}</p>
  {/if}
  {#snippet footer()}
    {#if tab !== 'yaml'}
    {:else if kind === 'group'}
      <Button color="alternative" onclick={() => { void setOpen(false); }}>Annuler</Button>
      <Button color="brand" disabled={blocked} onclick={apply}>OK</Button>
    {:else if variantAsk}
      <input class="variant-name" bind:value={variantName} aria-label="Nom du fichier" onkeydown={(event) => { if (event.key === 'Enter') void confirmVariant(); }} />
      <Button color="alternative" onclick={() => variantAsk = false}>Annuler</Button>
      <Button color="brand" disabled={blocked || !variantName.trim()} onclick={() => void confirmVariant()}>Créer</Button>
    {:else}
      <Button color="alternative" onclick={() => { void setOpen(false); }}>Annuler</Button>
      {#if $accountAdmin}
        <Button color="brand" disabled={blocked} onclick={() => void original()}>Modifier l'original</Button>
        <Button color="alternative" disabled={blocked} onclick={askVariant}>Enregistrer une variante…</Button>
      {/if}
      <Button color="alternative" disabled={blocked} onclick={embed}>Intégrer au schéma</Button>
    {/if}
  {/snippet}
</Modal>

<style>
  .edit-element {
    display: flex;
    flex-direction: column;
    height: 70vh;
    min-height: 0;
  }
  .edit-body {
    display: flex;
    flex: 1 1 auto;
    flex-direction: column;
    min-height: 0;
  }
  .edit-body > :global(*) {
    flex: 1 1 auto;
    min-height: 0;
  }
  .edit-tabs {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
    margin-bottom: 0.6rem;
  }
  .edit-tabs button {
    border: 1px solid var(--color-default-medium);
    border-radius: 999px;
    background: var(--color-neutral-primary);
    padding: 0.2rem 0.7rem;
    color: var(--color-heading);
    font-size: 0.8rem;
    cursor: pointer;
  }
  .edit-tabs button[aria-selected="true"] {
    border-color: var(--color-brand);
    background: var(--color-brand);
    color: white;
  }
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
