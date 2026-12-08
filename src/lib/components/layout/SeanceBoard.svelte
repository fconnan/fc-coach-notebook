<script lang="ts">
  import { browser } from '$app/environment';
  import { onMount } from 'svelte';
  import { confirmLeaveEditors, registerEditorGate, type EditorGate } from '$lib/workspace/editorLeave';
  import { pages } from '$lib/stores/workspace';
  import { deleteExercise, exercisePaths, navArea, seanceHeader, seasons, seasonSelection, showExercise, reorderExercises, saveSeasonExercises } from '$lib/workspace/state';
  import { listExports, prepareExport, type ExportOffer, type PrintOrientation } from '$lib/export/run';
  import { exerciseHtml } from '$lib/workspace/markdownHtml';
  import { RowDrag } from '$lib/utils/rowDrag.svelte';
  import { matches } from '$lib/utils/search';
  import { Alert, Button, ButtonGroup, Card, Heading, Modal, TableBody, TableBodyCell, TableBodyRow, TableHead, TableHeadCell } from 'flowbite-svelte';
  import { BarsOutline, PenOutline } from 'flowbite-svelte-icons';
  import AddExerciseButton from './AddExerciseButton.svelte';
  import ConfirmDelete, { plural, type DeleteRequest } from './ConfirmDelete.svelte';
  import RowActions from './RowActions.svelte';
  import QuietIconButton from './QuietIconButton.svelte';
  import ExerciseEditor from './ExerciseEditor.svelte';
  import SchemaPreview from './SchemaPreview.svelte';
  import SearchTable from './SearchTable.svelte';
  import SessionText from './SessionText.svelte';

  type View = 'table' | 'sheets';
  const VIEW_KEY = 'fctactics_session_view';
  const COLUMNS = [
    ['Procédé', 'kind'],
    ['Méthode', 'method'],
    ['Durée', 'duration'],
    ['Aire', 'area'],
    ['Effectif', 'headcount'],
    ['Matériels', 'equipment']
  ] as const;
  const cell = 'px-3 py-3 whitespace-normal';

  let view = $state<View>(browser && sessionStorage.getItem(VIEW_KEY) === 'sheets' ? 'sheets' : 'table');
  let query = $state('');
  let editingPick = $state(false);
  let draft = $state<string[]>([]);
  let pickError = $state('');
  const drag = new RowDrag();
  const planning = $derived($navArea === 'seasons');
  const exerciseIds = $derived($pages.map(page => page.id));
  const seasonOrder = $derived($seasonSelection ?? []);
  const listed = $derived.by(() => {
    if (!planning || editingPick) return $pages;
    const byId = new Map($pages.map(page => [page.id, page]));
    return seasonOrder.flatMap(id => {
      const page = byId.get(id);
      return page ? [page] : [];
    });
  });
  const visiblePages = $derived(listed.filter(page => matches(query, page.name, ...COLUMNS.map(([, key]) => page.drill?.[key]))));
  const editable = $derived(!planning && view === 'table');
  const orderIds = $derived(planning && !editingPick ? seasonOrder : exerciseIds);
  const canReorder = $derived(view === 'table' && !editingPick);

  $effect(() => {
    void $seanceHeader.id;
    void $navArea;
    query = '';
    editingPick = false;
    draft = [];
    pickError = '';
  });

  function startPick() {
    draft = [...($seasonSelection ?? [])];
    pickError = '';
    editingPick = true;
  }

  function pickDirty(): boolean {
    if (!editingPick) return false;
    return draft.join('\0') !== ($seasonSelection ?? []).join('\0');
  }

  function revertPick() {
    editingPick = false;
    draft = [];
    pickError = '';
  }

  const pickGate: EditorGate = {
    dirty: pickDirty,
    save: () => savePick(),
    discard: revertPick
  };

  async function cancelPick(): Promise<boolean> {
    if (!(await confirmLeaveEditors(pickGate))) return false;
    revertPick();
    return true;
  }

  function togglePick(id: string) {
    draft = draft.includes(id) ? draft.filter(item => item !== id) : [...draft, id];
  }

  async function reorderSeason(ids: string[]): Promise<string | null> {
    const previous = $seasonSelection;
    seasonSelection.set(ids);
    const error = await saveSeasonExercises(ids);
    if (error) seasonSelection.set(previous);
    return error;
  }

  async function savePick(): Promise<boolean> {
    pickError = '';
    const known = new Set($pages.map(page => page.id));
    const error = await saveSeasonExercises(draft.filter(id => known.has(id)));
    if (error) {
      pickError = error;
      return false;
    }
    editingPick = false;
    return true;
  }

  async function showView(next: View) {
    if (next !== 'table' && !(await cancelPick())) return;
    view = next;
    try { sessionStorage.setItem(VIEW_KEY, next); } catch { /* quota */ }
  }

  onMount(() => {
    const stop = registerEditorGate(pickGate);
    void listExports().then(offers => { exportOffers = offers; }).catch(() => { exportOffers = []; });
    const close = (event: MouseEvent) => {
      const target = event.target;
      if (target instanceof Element && target.closest('.export-menu')) return;
      exportOpen = false;
    };
    document.addEventListener('click', close);
    return () => {
      stop();
      document.removeEventListener('click', close);
      releaseExport();
    };
  });

  function releaseExport() {
    if (exportUrl) URL.revokeObjectURL(exportUrl);
    exportUrl = '';
  }

  function closeExport() {
    exportTicket += 1;
    exportBusy = false;
    exportDialog = false;
    exportReady = null;
    exportFormat = '';
    releaseExport();
    exportError = '';
  }

  function exportLabelOf(name: string, format: string): string {
    return `${name.toUpperCase()} : ${format.toUpperCase()}`;
  }

  async function runExport(name: string, format: string, orientation: PrintOrientation = 'landscape') {
    const mine = ++exportTicket;
    exportOpen = false;
    exportReady = null;
    exportFormat = format;
    releaseExport();
    exportError = '';
    exportLabel = 'Préparation';
    exportDone = 0;
    exportTotal = 1;
    exportBusy = true;
    exportTitle = exportLabelOf(name, format);
    exportDialog = true;
    try {
      const file = await prepareExport(name, format, (done, total, label) => {
        if (mine !== exportTicket) return;
        exportDone = done;
        exportTotal = total;
        exportLabel = label;
      }, orientation);
      if (mine !== exportTicket) return;
      exportUrl = URL.createObjectURL(file.blob);
      exportReady = { filename: file.filename, warning: file.warning || '' };
      exportDone = exportTotal;
    } catch (error) {
      if (mine !== exportTicket) return;
      exportError = error instanceof Error ? error.message : 'Export impossible';
    } finally {
      if (mine === exportTicket) exportBusy = false;
    }
  }

  function downloadExport() {
    if (!exportReady || !exportUrl) return;
    const link = document.createElement('a');
    link.href = exportUrl;
    link.download = exportReady.filename;
    link.click();
  }

  function printExport() {
    const win = exportFrame?.contentWindow;
    if (!win) return;
    win.focus();
    win.print();
  }

  function onExportKey(event: KeyboardEvent) {
    if (!exportDialog || exportFormat !== 'html' || !exportReady) return;
    if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 'p') return;
    event.preventDefault();
    event.stopPropagation();
    printExport();
  }


  function schemaAt(id: string): string {
    return $exercisePaths[id] || '';
  }

  let editId = $state('');
  let editOpen = $state(false);
  let editClosing = false;
  const editName = $derived($pages.find(page => page.id === editId)?.name || 'Exercice');
  let seenBoard = '';
  $effect(() => {
    const key = `${$navArea}\0${$seanceHeader.id}`;
    if (key === seenBoard) return;
    seenBoard = key;
    editOpen = false;
    editId = '';
  });

  function finishEdit() {
    editClosing = true;
    editOpen = false;
    editId = '';
  }

  async function openEdit(id: string) {
    if (editOpen && editId === id) return;
    if (editOpen && !(await confirmLeaveEditors())) return;
    editClosing = true;
    editId = id;
    editOpen = true;
    editClosing = false;
  }

  async function requestClose() {
    if (editClosing) {
      editClosing = false;
      return;
    }
    if (!(await confirmLeaveEditors())) {
      editOpen = true;
      return;
    }
    finishEdit();
  }

  let deleteRequest = $state<DeleteRequest | null>(null);
  let exportOpen = $state(false);
  let exportOffers = $state<ExportOffer[]>([]);
  let exportDialog = $state(false);
  let exportBusy = $state(false);
  let exportTitle = $state('Exporter');
  let exportLabel = $state('');
  let exportDone = $state(0);
  let exportTotal = $state(1);
  let exportError = $state('');
  let exportReady = $state<{ filename: string; warning: string } | null>(null);
  let exportTicket = 0;
  let exportUrl = $state('');
  let exportFormat = $state('');
  let exportFrame = $state<HTMLIFrameElement | null>(null);
  const exportPercent = $derived(exportTotal > 0 ? Math.min(100, Math.round((exportDone / exportTotal) * 100)) : 0);
  const exportHtml = $derived(exportFormat === 'html');

  const exportItems = $derived(exportOffers.flatMap(offer => offer.formats.map(format => ({
    name: offer.name,
    format,
    orientation: 'landscape' as const,
    label: exportLabelOf(offer.name, format)
  }))));

  function askDeleteExercise(id: string, name: string) {
    const planned = $seasons.reduce((sum, season) => sum + season.slots.filter(slot => slot.session === $seanceHeader.id && slot.exercises?.includes(id)).length, 0);
    deleteRequest = {
      title: 'Supprimer l’exercice',
      subject: 'L’exercice',
      name,
      deleted: 'supprimé',
      items: ['sa fiche et son schéma'],
      note: planned ? `Il sera retiré de ${plural(planned, 'séance planifiée', 'séances planifiées')}.` : '',
      run: () => deleteExercise(id)
    };
  }
</script>

{#snippet addExercise()}
  <AddExerciseButton />
{/snippet}

<div class="space-y-4">
  <SessionText {editable} />

  <div class="flex items-center justify-between gap-3">
    <div class="inline-flex items-center gap-1">
      <Heading tag="h2" class="text-xl">Exercices</Heading>
      {#if !planning && view === 'sheets'}
        <AddExerciseButton />
      {:else if planning && view === 'table' && !editingPick}
        <QuietIconButton label="Éditer" onclick={startPick}><PenOutline size="sm" /></QuietIconButton>
      {/if}
    </div>
    <div class="flex items-center gap-3">
      {#if planning && view === 'table' && editingPick}
        <Button size="sm" color="brand" onclick={() => { void savePick(); }}>Sauver</Button>
        <Button size="sm" color="alternative" onclick={() => { void cancelPick(); }}>Annuler</Button>
      {/if}
      <div class="export-menu relative">
        <Button size="sm" color="alternative" disabled={exportDialog} aria-expanded={exportOpen} aria-haspopup="menu" onclick={() => { exportOpen = !exportOpen; }}>Exporter</Button>
        {#if exportOpen}
          <div class="export-list" role="menu">
            {#each exportItems as item (`${item.name}-${item.format}-${item.orientation}`)}
              <button type="button" role="menuitem" onclick={() => { void runExport(item.name, item.format, item.orientation); }}>{item.label}</button>
            {:else}
              <p>Aucun modèle</p>
            {/each}
          </div>
        {/if}
      </div>
      <ButtonGroup size="sm" aria-label="Affichage des exercices">
        <Button size="sm" color={view === 'table' ? 'brand' : 'alternative'} onclick={() => { void showView('table'); }}>Tableau</Button>
        <Button size="sm" color={view === 'sheets' ? 'brand' : 'alternative'} onclick={() => { void showView('sheets'); }}>Fiches</Button>
      </ButtonGroup>
    </div>
  </div>

  {#snippet pickBox(id: string, name: string)}
    <input
      type="checkbox"
      class="pick size-4"
      checked={draft.includes(id)}
      aria-label={`Retenir ${name}`}
      onclick={(event) => event.stopPropagation()}
      onchange={() => togglePick(id)}
    />
  {/snippet}

  {#if view === 'table'}
    <Card size="xl" class="p-6">
      {#if drag.error}<Alert color="red" class="mb-3">{drag.error}</Alert>{/if}
      {#if pickError}<Alert color="red" class="mb-3">{pickError}</Alert>{/if}
      <SearchTable bind:query placeholder="Rechercher un exercice" actions={planning ? undefined : addExercise}>
        <TableHead>
          {#if editingPick}<TableHeadCell class="w-12 px-3"></TableHeadCell>{/if}
          <TableHeadCell class="w-20 px-3">Ordre</TableHeadCell>
          <TableHeadCell class="px-3">Nom</TableHeadCell>
          {#each COLUMNS as [label] (label)}
            <TableHeadCell class="px-3">{label}</TableHeadCell>
          {/each}
          <TableHeadCell class="w-48 px-3">Schéma</TableHeadCell>
          {#if editable}<TableHeadCell class="w-px px-3"><span class="sr-only">Actions</span></TableHeadCell>{/if}
        </TableHead>
        <TableBody>
          {#each visiblePages as page (page.id)}
            <TableBodyRow
              class={canReorder ? drag.rowClass(orderIds, page.id) : ''}
              draggable={canReorder ? 'true' : 'false'}
              ondragstart={(e: DragEvent) => { if (canReorder) drag.start(e, page.id); }}
              ondragover={(e: DragEvent) => { if (canReorder) drag.over(e, page.id); }}
              ondrop={(e: DragEvent) => { if (canReorder) void drag.drop(e, orderIds, page.id, planning ? reorderSeason : reorderExercises); }}
              ondragend={drag.end}
              onclick={(event) => {
                if (editingPick) return;
                if (event.target instanceof Element && event.target.closest('button, a, input, textarea, select')) return;
                if (planning) void openEdit(page.id);
                else void showExercise(page.id);
              }}
            >
              {#if editingPick}<TableBodyCell class={cell}>{@render pickBox(page.id, page.name)}</TableBodyCell>{/if}
              <TableBodyCell class={cell}>
                {#if canReorder}
                  <span class="inline-flex cursor-grab items-center gap-2"><BarsOutline class="h-4 w-4 text-gray-400" />{orderIds.indexOf(page.id) + 1}</span>
                {:else}
                  {orderIds.indexOf(page.id) + 1}
                {/if}
              </TableBodyCell>
              <TableBodyCell class={cell}>{page.name}</TableBodyCell>
              {#each COLUMNS as [label, key] (label)}
                <TableBodyCell class="{cell} font-normal {key === 'duration' ? 'whitespace-nowrap' : ''}">{page.drill?.[key] || ''}</TableBodyCell>
              {/each}
              <TableBodyCell class="w-48 px-3 py-2">
                <div class="w-44"><SchemaPreview at={schemaAt(page.id)} exerciseId={page.id} compact /></div>
              </TableBodyCell>
              {#if editable}<TableBodyCell class="px-3 py-0"><RowActions ondelete={() => askDeleteExercise(page.id, page.name)} /></TableBodyCell>{/if}
            </TableBodyRow>
          {:else}
            <TableBodyRow><TableBodyCell colspan={COLUMNS.length + (editingPick ? 4 : 3) + (editable ? 1 : 0)}>{query.trim() ? 'Aucun résultat' : planning ? 'Aucun exercice retenu' : 'Aucun exercice'}</TableBodyCell></TableBodyRow>
          {/each}
        </TableBody>
      </SearchTable>
    </Card>
  {:else}
    {#each listed as page (page.id)}
      <Card size="xl" class="p-6">
        {#if editingPick}<div class="mb-3">{@render pickBox(page.id, page.name)}</div>{/if}
        <div class="grid items-stretch gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(20rem,26rem)]">
          <div class="exercise-frame flex min-h-0 flex-col overflow-hidden lg:h-0 lg:min-h-full">
            <div class="mb-3 flex items-center gap-1">
              <h3 class="text-[1.05rem] font-semibold">{page.name}</h3>
              <QuietIconButton label="Modifier" onclick={() => { if (planning) void openEdit(page.id); else void showExercise(page.id); }}><PenOutline size="sm" /></QuietIconButton>
            </div>
            <div class="exercise-md min-h-0 flex-1 overflow-x-hidden overflow-y-auto hide-title">
              {@html exerciseHtml(page)}
            </div>
          </div>
          <SchemaPreview at={schemaAt(page.id)} exerciseId={page.id} />
        </div>
      </Card>
    {:else}
      <Card size="xl" class="p-6">{planning && !editingPick ? 'Aucun exercice retenu' : 'Aucun exercice'}</Card>
    {/each}
  {/if}
</div>

<ConfirmDelete bind:request={deleteRequest} />

<svelte:window onkeydowncapture={onExportKey} />

<Modal
  title={exportTitle}
  class={exportHtml ? 'export-preview-dialog' : ''}
  bind:open={() => exportDialog, (next) => {
    if (next === exportDialog) return;
    if (!next) closeExport();
    else exportDialog = true;
  }}
  size={exportHtml ? 'xl' : 'md'}
  dismissable={!exportBusy}
  outsideclose={!exportBusy}
>
  {#if exportBusy}
    <p class="mb-3 text-sm">{exportLabel}</p>
    <div class="export-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow={exportPercent} aria-label={exportLabel}>
      <span style:width="{exportPercent}%"></span>
    </div>
    <p class="mt-2 text-right text-sm">{exportPercent} %</p>
  {:else if exportError}
    <Alert color="red">{exportError}</Alert>
    <div class="mt-4 flex justify-end">
      <Button color="alternative" onclick={closeExport}>Fermer</Button>
    </div>
  {:else if exportReady && exportHtml}
    <div class="export-sheet">
      {#if exportReady.warning}<Alert color="yellow">{exportReady.warning}</Alert>{/if}
      <iframe class="export-preview" title={exportReady.filename} src={exportUrl} bind:this={exportFrame}></iframe>
      <div class="flex justify-end gap-2">
        <Button color="alternative" onclick={printExport}>Imprimer</Button>
        <Button color="alternative" onclick={downloadExport}>Sauvegarder</Button>
        <Button color="brand" href={exportUrl} target="_blank">Ouvrir</Button>
      </div>
    </div>
  {:else if exportReady}
    {#if exportReady.warning}<Alert color="yellow" class="mb-3">{exportReady.warning}</Alert>{/if}
    <p class="text-sm">{exportReady.filename}</p>
    <div class="mt-4 flex justify-end gap-2">
      <Button color="alternative" onclick={downloadExport}>Télécharger</Button>
      <Button color="brand" href={exportUrl} target="_blank">Ouvrir</Button>
    </div>
  {/if}
</Modal>

<Modal
  title={editName}
  class="exercise-dialog"
  bind:open={() => editOpen, (next) => {
    if (next === editOpen) return;
    if (!next) void requestClose();
    else editOpen = true;
  }}
  size="xl"
  dismissable
  outsideclose
>
  {#if editOpen && editId}
    {#key editId}
      <div class="exercise-edit">
        <ExerciseEditor at={schemaAt(editId)} exerciseId={editId} onclose={finishEdit} />
      </div>
    {/key}
  {/if}
</Modal>

<style>
  .pick { accent-color: var(--color-brand); }
  .export-list {
    position: absolute;
    z-index: 20;
    right: 0;
    top: calc(100% + 0.35rem);
    min-width: 12.5rem;
    padding: 0.25rem;
    border: 1px solid var(--color-default);
    border-radius: 0.5rem;
    background: var(--color-neutral-primary-soft);
    box-shadow: 0 8px 24px rgb(0 0 0 / 0.12);
  }
  .export-list button, .export-list p {
    display: block;
    width: 100%;
    padding: 0.4rem 0.65rem;
    border: 0;
    border-radius: 0.35rem;
    background: transparent;
    color: var(--color-heading);
    text-align: left;
    font: inherit;
    font-size: 0.85rem;
    white-space: nowrap;
    cursor: pointer;
  }
  .export-list button:hover { background: var(--color-neutral-secondary-soft); }
  .export-list p { margin: 0; color: var(--color-body); cursor: default; }
  .export-bar {
    height: 0.5rem;
    overflow: hidden;
    border-radius: 999px;
    background: var(--color-neutral-secondary-soft);
  }
  .export-bar span {
    display: block;
    height: 100%;
    background: var(--color-brand);
    transition: width 0.2s ease;
  }
  .hide-title :global(h1) { display: none; }
  .exercise-edit {
    display: flex;
    flex: 1 1 auto;
    height: 100%;
    min-width: 0;
    min-height: 0;
    overflow: hidden;
  }
  .exercise-edit :global(> *) {
    flex: 1 1 auto;
    min-width: 0;
    min-height: 0;
  }
  :global(dialog.exercise-dialog) {
    width: min(96vw, 88rem);
    height: min(92vh, 56rem);
    max-width: none;
    max-height: min(92vh, 56rem);
  }
  :global(dialog.exercise-dialog [data-part="body"]) {
    overflow: hidden;
  }
  .export-sheet {
    display: flex;
    flex: 1 1 auto;
    flex-direction: column;
    gap: 0.75rem;
    height: 100%;
    min-height: 0;
  }
  .export-preview {
    flex: 1 1 auto;
    width: 100%;
    min-height: 0;
    border: 1px solid var(--color-default-medium);
    border-radius: var(--radius-base);
    background: #fff;
  }
  :global(dialog.export-preview-dialog) {
    display: flex !important;
    flex-direction: column;
    overflow: hidden;
    width: min(96vw, 88rem);
    height: min(92vh, 56rem);
    max-width: none;
    max-height: min(92vh, 56rem);
  }
  :global(dialog.export-preview-dialog [data-part="body"]) {
    display: flex !important;
    flex: 1 1 auto;
    flex-direction: column;
    min-height: 0;
    overflow: hidden;
  }
</style>
