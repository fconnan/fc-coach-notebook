<script lang="ts">
  import { Button, Modal } from 'flowbite-svelte';
  import { CloseOutline, CodeOutline, ExpandOutline, FileCopyOutline, FloppyDiskOutline, MinimizeOutline, RedoOutline, UndoOutline } from 'flowbite-svelte-icons';
  import { readSchema } from '$lib/schema/layout';
  import { svgFiles } from '$lib/schema/items';
  import type { LibraryEntry } from '$lib/schema/types';
  import { accountAdmin } from '$lib/workspace/profiles';
  import { registerEditorGate } from '$lib/workspace/editorLeave';
  import ActionMenu from './ActionMenu.svelte';
  import SchemaEditor, { type SchemaViewControl } from './SchemaEditor.svelte';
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
    onlibrary,
    schemaActions = true,
    pitchDoc = null
  }: {
    open?: boolean;
    id: string;
    file: string;
    /** `group` : le schéma est déjà en mémoire. Sauver l’applique au schéma ouvert. */
    kind?: 'file' | 'group';
    draft?: string;
    library: LibraryEntry[];
    onoriginal: (text: string) => Promise<string | null>;
    onvariant?: (name: string, text: string) => Promise<string | null>;
    onembed?: (text: string) => void;
    onapply?: (text: string) => void;
    onlibrary?: () => void | Promise<void>;
    /** Hors schéma : masquer variante, intégration et appliquer. */
    schemaActions?: boolean;
    /** Schéma hôte, pour le fond du pitch pendant l’édition. */
    pitchDoc?: import('$lib/schema/types').SchemaDoc | null;
  } = $props();

  let clone = $state('');
  let disk = $state('');
  let fault = $state('');
  let ready = $state(false);
  let busy = $state(false);
  let note = $state('');
  let variantAsk = $state(false);
  let variantName = $state('');
  let tab = $state('yaml');
  type SchemaView = 'raw' | 'schema' | 'both';
  let view = $state<SchemaView>('schema');

  function showPane(next: SchemaView) {
    view = next;
  }

  function canon(text: string): string {
    return text.replace(/\r\n/g, '\n').replace(/\n+$/, '');
  }

  const dirty = $derived(ready && canon(clone) !== canon(disk));
  let svgEditor = $state<{ leave(): Promise<boolean> } | null>(null);
  let schemaView = $state<SchemaViewControl | null>(null);
  let closing = false;
  const caption = $derived(kind === 'group' ? 'Groupe' : (file.split('/').pop() || id));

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
    view = 'schema';
    variantAsk = false;
    variantName = '';
    clone = '';
    disk = '';
    tab = 'yaml';
    if (mode === 'group') {
      clone = disk = seed;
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
        clone = disk = body.source;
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
  const canWrite = $derived(kind === 'group' ? !blocked : dirty && !blocked && $accountAdmin);

  const drawings = $derived.by(() => {
    if (!ready || kind === 'group' || !file || !clone) return [];
    try { return svgFiles(readSchema(clone).items, file); }
    catch { return []; }
  });

  $effect(() => {
    if (tab !== 'yaml' && !drawings.includes(tab)) tab = 'yaml';
  });

  $effect(() => {
    if (!open) return;
    return registerEditorGate({
      dirty: () => dirty,
      save,
      discard: () => { clone = disk; }
    });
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

  async function original(): Promise<boolean> {
    if (blocked) return false;
    busy = true;
    note = '';
    try {
      note = await onoriginal(stored(clone)) || '';
      if (note) return false;
      disk = clone;
      return true;
    } finally {
      busy = false;
    }
  }

  async function save(): Promise<boolean> {
    if (kind === 'group') {
      if (blocked) return false;
      apply();
      return true;
    }
    if (!dirty) return true;
    return original();
  }

  function askVariant() {
    if (blocked) return;
    variantName = `${id}-variante`;
    note = '';
    variantAsk = true;
  }

  async function confirmVariant() {
    if (blocked || !variantName.trim()) return;
    busy = true;
    note = '';
    try { note = await onvariant?.(variantName.trim(), stored(clone)) || ''; }
    finally { busy = false; }
  }

  function embed() {
    if (blocked) return;
    onembed?.(stored(clone));
  }

  function apply() {
    if (blocked || kind !== 'group') return;
    onapply?.(stored(clone));
  }
</script>

<Modal bind:open size="xl" class="edit-dialog" classes={{ body: 'edit-dialog-body', close: 'hidden' }} oncancel={(event: Event) => {
  if (tab === 'yaml' || closing) return;
  event.preventDefault();
  void setOpen(false);
}}>
  <div class="edit-element">
    {#if tab === 'yaml'}
      <div class="edit-bar">
        <div class="file-tabs" role="tablist" aria-label="Fichiers">
          <button type="button" role="tab" aria-selected="true">{caption}</button>
          {#each drawings as path (path)}
            <button type="button" role="tab" aria-selected="false" title={path} onclick={() => { void pickTab(path); }}>{path.split('/').pop()}</button>
          {/each}
        </div>
        <p class="edit-status">{yamlFault || note}</p>
        <div class="edit-actions">
          <Button class="bar-icon" color="brand" disabled={!canWrite} aria-label="Sauver" title={kind === 'group' ? 'Appliquer au schéma' : `Sauver. Écrire le fichier d’origine change tous les schémas qui utilisent ${id}.`} onclick={() => { void save(); }}>
            <FloppyDiskOutline class="h-4 w-4" />
          </Button>
          <ActionMenu>
            {#if schemaView}
              <button type="button" role="menuitem" disabled={!schemaView.canUndo} onclick={() => schemaView?.undo()}>
                <UndoOutline class="h-4 w-4 shrink-0" />
                Annuler
              </button>
              <button type="button" role="menuitem" disabled={!schemaView.canRedo} onclick={() => schemaView?.redo()}>
                <RedoOutline class="h-4 w-4 shrink-0" />
                Rétablir
              </button>
              <button type="button" role="menuitem" onclick={() => schemaView?.toggleYaml()}>
                <CodeOutline class="h-4 w-4 shrink-0" />
                {schemaView.yaml ? 'Masquer le YAML' : 'Afficher le YAML'}
              </button>
              <button type="button" role="menuitem" onclick={() => schemaView?.toggleFill()}>
                {#if schemaView.filled}
                  <MinimizeOutline class="h-4 w-4 shrink-0" />
                  Réduire
                {:else}
                  <ExpandOutline class="h-4 w-4 shrink-0" />
                  Agrandi
                {/if}
              </button>
            {/if}
            {#if schemaActions && kind !== 'group' && $accountAdmin}
              <button type="button" role="menuitem" disabled={blocked} onclick={askVariant}>
                <FileCopyOutline class="h-4 w-4 shrink-0" />
                Enregistrer une variante…
              </button>
            {/if}
            {#if schemaActions && kind !== 'group'}
              <button type="button" role="menuitem" disabled={blocked} onclick={embed}>Intégrer au schéma</button>
            {/if}
          </ActionMenu>
          <Button class="bar-icon" color="alternative" disabled={busy} aria-label="Fermer" title="Fermer" onclick={() => { void setOpen(false); }}>
            <CloseOutline class="h-4 w-4" />
          </Button>
        </div>
      </div>
    {:else}
      <div class="file-tabs" role="tablist" aria-label="Fichiers">
        <button type="button" role="tab" aria-selected="false" onclick={() => { void pickTab('yaml'); }}>{caption}</button>
        {#each drawings as path (path)}
          <button type="button" role="tab" aria-selected={tab === path} title={path} onclick={() => { void pickTab(path); }}>{path.split('/').pop()}</button>
        {/each}
      </div>
    {/if}
    {#if variantAsk}
      <div class="variant-row">
        <input class="variant-name" bind:value={variantName} aria-label="Nom du fichier" onkeydown={(event) => { if (event.key === 'Enter') void confirmVariant(); }} />
        <Button class="bar-icon" color="alternative" aria-label="Annuler" title="Annuler" onclick={() => variantAsk = false}><CloseOutline class="h-4 w-4" /></Button>
        <Button class="bar-icon" color="brand" disabled={blocked || !variantName.trim()} aria-label="Créer" title="Créer" onclick={() => void confirmVariant()}><FloppyDiskOutline class="h-4 w-4" /></Button>
      </div>
    {/if}
    <div class="edit-body">
      {#if tab !== 'yaml'}
        {#key tab}
          <SvgEditor file={tab} bind:this={svgEditor} onclose={() => { tab = 'yaml'; }} onsaved={onlibrary} />
        {/key}
      {:else if fault && !ready}
        <p class="edit-fault">{fault}</p>
      {:else}
        <SchemaEditor
          source={clone}
          {library}
          loaded={ready}
          element
          elementId={kind === 'group' ? '' : id}
          hosted
          {pitchDoc}
          bar={false}
          bind:control={schemaView}
          pane={view}
          onpane={showPane}
          onchange={(text) => clone = text}
        />
      {/if}
    </div>
  </div>
</Modal>

<style>
  .edit-element {
    display: flex;
    flex-direction: column;
    height: 78vh;
    min-height: 0;
  }
  .edit-bar,
  .variant-row,
  .edit-actions {
    display: flex;
    align-items: center;
    gap: 0.5rem;
  }
  .edit-bar { gap: 0.75rem; margin-bottom: 0.75rem; }
  .edit-actions { margin-left: auto; }
  .file-tabs {
    display: flex;
    align-items: flex-end;
    gap: 1.25rem;
    margin-bottom: 0.75rem;
  }
  .edit-bar .file-tabs { margin-bottom: 0; }
  .file-tabs button {
    border: 0;
    border-bottom: 2px solid transparent;
    background: transparent;
    padding: 0.45rem 0.1rem 0.35rem;
    color: var(--color-body);
    font-size: 0.875rem;
    line-height: 1.25rem;
    cursor: pointer;
  }
  .file-tabs button[aria-selected="true"] {
    border-bottom-color: var(--color-brand);
    color: var(--color-brand);
  }
  .edit-status {
    min-width: 0;
    overflow: hidden;
    color: #b91c1c;
    font-size: 0.875rem;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .variant-row { margin-bottom: 0.75rem; }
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
  .edit-fault {
    margin: 0.75rem;
    color: var(--color-red-700, #b91c1c);
    font-size: 0.875rem;
  }
  :global(.edit-dialog) {
    width: min(96vw, 90rem);
    max-width: min(96vw, 90rem);
  }
  :global(.edit-dialog-body) {
    padding: 0.35rem 1rem 1rem;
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
