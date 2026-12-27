<script lang="ts">
  import { browser } from '$app/environment';
  import { onMount } from 'svelte';
  import { Button, TabItem, Tabs } from 'flowbite-svelte';
  import { pages, type Page } from '$lib/stores/workspace';
  import { confirmLeaveEditors, registerEditorGate } from '$lib/workspace/editorLeave';
  import { applyExerciseDocument } from '$lib/workspace/exerciseFile';
  import { EXERCISE_PART_KEY, registerExerciseSaver } from '$lib/workspace/exerciseDraft';
  import { consumeReturn, exercisePaths, persistCursor, practiceAnchor, screen, seanceHeader, showPractice } from '$lib/workspace/state';
  import { canCopy, canEdit } from '$lib/workspace/profiles';
  import { followAddress } from '$lib/workspace/address';
  import type { LibraryEntry } from '$lib/schema/types';
  import { readPracticeSchema } from '$lib/workspace/templates';
  import RawWait from './RawWait.svelte';
  import SchemaEditor, { type SchemaViewControl } from './SchemaEditor.svelte';
  import ExportMenu, { type ExportMenuControl } from './ExportMenu.svelte';
import ActionMenu from './ActionMenu.svelte';
import DuplicatePracticeDialog from './DuplicatePracticeDialog.svelte';
import MovePracticeDialog from './MovePracticeDialog.svelte';
import { ArrowRightOutline, CloseOutline, CodeOutline, ExpandOutline, FileCopyOutline, FileExportOutline, FloppyDiskOutline, MinimizeOutline, RedoOutline, UndoOutline } from 'flowbite-svelte-icons';
import { schemaFill } from '$lib/schema/chrome';

  let { at, exerciseId = '', onclose }: { at: string; exerciseId?: string; onclose?: () => void } = $props();
  let exportControl = $state<ExportMenuControl | null>(null);
  let schemaView = $state<SchemaViewControl | null>(null);
  let moveOpen = $state(false);
  let duplicateOpen = $state(false);

  let markdown = $state('');
  let yaml = $state('');
  let markdownDisk = $state('');
  let yamlDisk = $state('');
  let markdownTouched = false;
  let yamlTouched = false;
  let library = $state<LibraryEntry[]>([]);
  let error = $state('');
  let status = $state('');
  let loaded = $state(false);
  let editorReady = $state(false);
  let saving = $state(false);
  let markdownHost: HTMLDivElement | null = $state(null);
  let part = $state(browser && sessionStorage.getItem(EXERCISE_PART_KEY) === 'schema' ? 'schema' : 'description');

  function canon(text: string): string {
    return text.replace(/\r\n/g, '\n').replace(/\n+$/, '');
  }

  function same(a: string, b: string): boolean {
    return canon(a) === canon(b);
  }

  function withNewline(text: string, previous: string): string {
    const lf = text.replace(/\r\n/g, '\n').replace(/\n+$/, '') + '\n';
    return previous.includes('\r\n') ? lf.replace(/\n/g, '\r\n') : lf;
  }

  const dirty = $derived(loaded && (!same(markdown, markdownDisk) || !same(yaml, yamlDisk)));

  function onMarkdown(text: string) {
    markdown = text;
    if (!markdownTouched && same(text, markdownDisk)) markdownDisk = text;
    else markdownTouched = true;
  }

  function onYaml(text: string) {
    yaml = text;
    if (!yamlTouched && same(text, yamlDisk)) yamlDisk = text;
    else yamlTouched = true;
  }

  $effect(() => {
    try { sessionStorage.setItem(EXERCISE_PART_KEY, part); } catch { /* quota */ }
  });

  async function load() {
    loaded = false;
    error = '';
    if (!at && !exerciseId) {
      error = 'Ce dossier d’exercice est introuvable.';
      return;
    }
    const query = new URLSearchParams();
    if (at) query.set('at', at);
    if (exerciseId) query.set('id', exerciseId);
    const response = await fetch(`/api/schema?${query}`);
    const body = await response.json() as { source?: string; markdown?: string; library?: LibraryEntry[]; error?: string };
    if (!response.ok) {
      error = body.error || 'Lecture impossible';
      return;
    }
    library = body.library || [];
    markdown = markdownDisk = body.markdown || '';
    yaml = yamlDisk = body.source || await readPracticeSchema();
    markdownTouched = false;
    yamlTouched = false;
    loaded = true;
    status = '';
  }

  async function save(): Promise<boolean> {
    if (saving || !loaded || (!at && !exerciseId)) return false;
    const next: { at: string; id: string; source?: string; markdown?: string } = { at, id: exerciseId };
    if (!same(markdown, markdownDisk)) next.markdown = withNewline(markdown, markdownDisk);
    if (!same(yaml, yamlDisk)) next.source = withNewline(yaml, yamlDisk);
    if (!next.markdown && !next.source) {
      status = 'Enregistré';
      return true;
    }
    saving = true;
    status = 'Enregistrement…';
    try {
      const response = await fetch('/api/schema', {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(next)
      });
      if (!response.ok) {
        status = 'Échec de l’enregistrement';
        return false;
      }
      if (next.markdown) {
        markdownDisk = markdown;
        const written = next.markdown;
        pages.update(list => list.map(page => (
          page.id === exerciseId ? applyExerciseDocument({ ...page }, written) as unknown as Page : page
        )));
      }
      if (next.source) yamlDisk = yaml;
      const { warning, path } = await response.json() as { warning?: string; path?: string };
      if (path && exerciseId) exercisePaths.update(map => ({ ...map, [exerciseId]: path }));
      status = warning ? `Enregistré (${warning})` : 'Enregistré';
      return true;
    } catch {
      status = 'Échec de l’enregistrement';
      return false;
    } finally {
      saving = false;
    }
  }

  function showSeance() {
    screen.set('seance');
    persistCursor();
  }

  async function closeEditor() {
    if (!(await confirmLeaveEditors())) return;
    if (exerciseId) practiceAnchor.set(exerciseId);
    const back = consumeReturn();
    if (back) {
      await followAddress(back, 'disk');
      return;
    }
    if (onclose) onclose();
    else if (exerciseId) void showPractice(exerciseId);
    else showSeance();
  }

  onMount(() => {
    const stop = registerExerciseSaver(save);
    const stopLeave = registerEditorGate({
      dirty: () => dirty,
      save,
      discard: () => {}
    });
    const editors: Array<{ dispose: () => void; getModel: () => { dispose: () => void } | null }> = [];
    let cancelled = false;
    void (async () => {
      await load();
      if (cancelled || !markdownHost) return;
      try {
        const monaco = await import('$lib/schema/monaco');
        if (cancelled || !markdownHost) return;
        editors.push(monaco.mountMarkdown(markdownHost, markdown, onMarkdown));
      } catch (err) {
        error = err instanceof Error ? err.message : 'Éditeur indisponible';
      }
      if (!cancelled) editorReady = true;
    })();
    return () => {
      cancelled = true;
      stop();
      stopLeave();
      for (const editor of editors) {
        editor.getModel()?.dispose();
        editor.dispose();
      }
    };
  });
</script>

<div class="flex h-full min-h-0 flex-col gap-3" class:px-2={$schemaFill} class:py-2={$schemaFill}>
  <div class="flex shrink-0 items-center gap-3">
    <div class="part-tabs">
      <Tabs tabStyle="underline" bind:selected={part} classes={{ content: 'hidden' }} aria-label="Partie de l’exercice">
        <TabItem key="description" title="Description" />
        <TabItem key="schema" title="Schéma" />
      </Tabs>
    </div>
    <p class="min-w-0 truncate text-sm text-body">{status}</p>
    <div class="ms-auto flex items-center gap-2">
      {#if $canEdit}
      <Button class="bar-icon" color="brand" disabled={!dirty || saving} aria-label="Sauver" title="Sauver" onclick={() => { void save(); }}>
        <FloppyDiskOutline class="h-4 w-4" />
      </Button>
      {/if}
      <ActionMenu>
        {#if part === 'schema' && schemaView}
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
        {#if $canCopy}
          <button type="button" role="menuitem" onclick={() => { duplicateOpen = true; }}>
            <FileCopyOutline class="h-4 w-4 shrink-0" />
            Dupliquer
          </button>
        {/if}
        {#if $canEdit}
        <button type="button" role="menuitem" onclick={() => { moveOpen = true; }}>
          <ArrowRightOutline class="h-4 w-4 shrink-0" />
          Déplacer vers…
        </button>
        {/if}
        {#each exportControl?.items ?? [] as item (item.key)}
          <button type="button" role="menuitem" onclick={() => exportControl?.run(item.name, item.format, item.orientation)}>
            <FileExportOutline class="h-4 w-4 shrink-0" />
            {item.label}
          </button>
        {/each}
      </ActionMenu>
      <Button class="bar-icon" color="alternative" disabled={saving} aria-label="Fermer" title="Fermer" onclick={() => { void closeEditor(); }}>
        <CloseOutline class="h-4 w-4" />
      </Button>
      <ExportMenu only={exerciseId ? [exerciseId] : []} bind:control={exportControl} />
      <MovePracticeDialog bind:open={moveOpen} {exerciseId} fromId={$seanceHeader.id} blocked={dirty} follow />
      <DuplicatePracticeDialog bind:open={duplicateOpen} {exerciseId} fromId={$seanceHeader.id} />
    </div>
  </div>
  {#if error}<p class="text-sm text-red-700">{error}</p>{/if}
  <div class={part === 'description' ? 'panel editor min-h-0 flex-1' : 'hidden'}>
    <RawWait ready={editorReady} {error}>
      <div class="monaco" bind:this={markdownHost}></div>
    </RawWait>
  </div>
  <div class={part === 'schema' ? 'min-h-0 flex-1' : 'hidden'}>
    <SchemaEditor source={yaml} {library} {loaded} {at} {exerciseId} pane="schema" bar={false} bind:control={schemaView} chrome={`exercise:${at || exerciseId}`} caption={at.split('/').pop() || ''} unsaved={dirty} onchange={onYaml} />
  </div>
</div>

<style>
  .editor {
    display: flex;
    min-height: 0;
    padding: 0.75rem;
  }
  .monaco {
    flex: 1 1 auto;
    min-width: 0;
    min-height: 0;
    border: 1px solid var(--color-gray-200);
  }
  .panel {
    min-height: 0;
    border: 1px solid var(--color-default-medium);
    border-radius: var(--radius-base);
    background: var(--color-neutral-primary);
  }
  .editor { overflow: hidden; }
  .part-tabs {
    display: flex;
    flex-direction: column;
    align-self: stretch;
    justify-content: flex-end;
  }
</style>
