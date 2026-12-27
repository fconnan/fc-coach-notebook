<script lang="ts">
  import { browser } from '$app/environment';
  import { onMount } from 'svelte';
  import { confirmLeaveEditors, registerEditorGate, type EditorGate } from '$lib/workspace/editorLeave';
  import { currentPage, currentPageId, pages, type Page } from '$lib/stores/workspace';
  import { deleteExercise, editSeasonOnOpen, exercisePaths, loadPracticesByIds, navArea, navLeaf, openLibraryPractice, plannedUses, practiceAnchor, screen, seanceHeader, seasonSelection, showExercise, showPractice, showSeanceScreen, reorderExercises, saveSeasonExercises, themes } from '$lib/workspace/state';
  import { THEMES_DIR } from '$lib/workspace/catalog';
  import { canCopy, canEdit } from '$lib/workspace/profiles';
  import { preferExerciseSchema } from '$lib/workspace/exerciseDraft';
  import { exerciseHtml } from '$lib/workspace/markdownHtml';
  import { RowDrag } from '$lib/utils/rowDrag.svelte';
  import { Alert, Button, Card, Heading, TableBody, TableBodyCell, TableBodyRow, TableHead, TableHeadCell } from 'flowbite-svelte';
import ExportMenu, { type ExportMenuControl } from './ExportMenu.svelte';
import { ArrowRightOutline, ChevronDownOutline, CloseOutline, FileCopyOutline, FileExportOutline, FloppyDiskOutline, PenOutline, PlusOutline, TableColumnOutline, TrashBinOutline } from 'flowbite-svelte-icons';
import ActionMenu from './ActionMenu.svelte';
import AddExerciseButton from './AddExerciseButton.svelte';
import QuietIconButton from './QuietIconButton.svelte';
import ConfirmDelete, { plural, type DeleteRequest } from './ConfirmDelete.svelte';
import DuplicatePracticeDialog from './DuplicatePracticeDialog.svelte';
import RowActions from './RowActions.svelte';
import SchemaPreview from './SchemaPreview.svelte';
import SearchTable from './SearchTable.svelte';
import SessionText from './SessionText.svelte';
  import MovePracticeDialog from './MovePracticeDialog.svelte';
  import BorrowPracticeDialog from './BorrowPracticeDialog.svelte';

  type View = 'table' | 'sheets';
  const VIEW_KEY = 'fctactics_session_view';
  const COLUMNS = [
    ['Méthode', 'method'],
    ['Durée', 'duration'],
    ['Aire', 'area'],
    ['Effectif', 'headcount'],
    ['Matériels', 'equipment']
  ] as const;
  const cell = 'px-3 py-3 whitespace-normal';

  let view = $state<View>(browser && sessionStorage.getItem(VIEW_KEY) === 'sheets' ? 'sheets' : 'table');
  let phone = $state(browser && window.matchMedia('(max-width: 639px)').matches);
  let query = $state('');
  let level = $state('');
  let editingPick = $state(false);
  let draft = $state<string[]>([]);
  let pickKeep = $state<string[]>([]);
  let pickError = $state('');
  const drag = new RowDrag();
  const planning = $derived($navArea === 'seasons');
  const reading = $derived(!planning && $screen === 'practice' && Boolean($currentPage));
  const shown = $derived<View>(phone || reading ? 'sheets' : view);
  const exerciseIds = $derived($pages.map(page => page.id));
  const seasonOrder = $derived($seasonSelection ?? []);
  const listed = $derived.by(() => {
    if (reading) return $pages.filter(page => page.id === $currentPageId);
    if (!planning) return $pages;
    if (editingPick) return $pages.filter(page => !isExternal(page) || pickKeep.includes(page.id) || draft.includes(page.id));
    const byId = new Map($pages.map(page => [page.id, page]));
    return seasonOrder.flatMap(id => {
      const page = byId.get(id);
      return page ? [page] : [];
    });
  });
  function difficultyLabel(value: string | undefined): string {
    const text = (value || '').trim();
    const rank = /^(\d+)\s*(?:\/\s*\d+)?$/.exec(text);
    return rank ? rank[1] : text;
  }
  const visiblePages = $derived(listed.filter(page => !(editingPick && level && difficultyLabel(page.drill?.difficulty) !== level)));
  const editable = $derived(!planning && shown === 'table' && $canEdit);
  const orderIds = $derived(planning && !editingPick ? seasonOrder : exerciseIds);
  const canReorder = $derived(shown === 'table' && !editingPick && $canEdit);
  const tableColspan = $derived(
    (editingPick ? 1 : 0) + 4 + (editingPick ? 0 : 1)
  );
  function drillFacts(page: Page): Array<[string, string]> {
    return COLUMNS.flatMap(([label, key]) => {
      const value = (page.drill?.[key] || '').trim();
      return value ? [[label, value] as [string, string]] : [];
    });
  }
  function practiceOwner(page: Page): { theme: string; session: string; id: string } | null {
    const parts = ($exercisePaths[page.id] || '').split('/').filter(Boolean);
    if (parts[0] !== THEMES_DIR || parts.length < 3) return null;
    const theme = $themes.find(item => item.id === parts[1] || item.uuid === parts[1]);
    const session = theme?.sessions.find(item => item.id === parts[2] || item.folder === parts[2]);
    if (!theme || !session) return null;
    return { theme: theme.name, session: session.name, id: session.id };
  }
  function isExternal(page: Page): boolean {
    const owner = practiceOwner(page);
    return Boolean(owner && owner.id !== $seanceHeader.id);
  }
  function practiceLines(page: Page): string[] {
    if (!planning || !isExternal(page)) return [page.name];
    const owner = practiceOwner(page);
    return owner ? [owner.theme, owner.session, page.name].filter(Boolean) : [page.name];
  }
  function practiceLabel(page: Page): string {
    return practiceLines(page).join(' - ');
  }

  $effect(() => {
    void $seanceHeader.id;
    void $navArea;
    query = '';
    level = '';
    editingPick = false;
    draft = [];
    pickKeep = [];
    pickError = '';
  });

  function startPick() {
    draft = [...($seasonSelection ?? [])];
    pickKeep = [...draft];
    pickError = '';
    editingPick = true;
  }

  $effect(() => {
    if (!$editSeasonOnOpen || $navArea !== 'seasons' || !$navLeaf) return;
    if (phone) {
      editSeasonOnOpen.set(false);
      return;
    }
    if (view !== 'table') {
      view = 'table';
      try { sessionStorage.setItem(VIEW_KEY, 'table'); } catch { /* quota */ }
    }
    editSeasonOnOpen.set(false);
    startPick();
  });

  function pickDirty(): boolean {
    if (!editingPick) return false;
    return draft.join('\0') !== ($seasonSelection ?? []).join('\0');
  }

  function revertPick() {
    editingPick = false;
    draft = [];
    pickKeep = [];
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
    const missing = draft.filter(id => !known.has(id));
    if (missing.length) {
      const loaded = await loadPracticesByIds(missing);
      if (loaded.pages.length) {
        pages.update(list => [...list, ...loaded.pages.filter(page => !list.some(item => item.id === page.id))]);
        exercisePaths.update(paths => ({ ...paths, ...loaded.paths }));
      }
    }
    const ready = new Set($pages.map(page => page.id).concat(missing));
    const error = await saveSeasonExercises(draft.filter(id => ready.has(id) || known.has(id)));
    if (error) {
      pickError = error;
      return false;
    }
    editingPick = false;
    pickKeep = [];
    return true;
  }

  async function showView(next: View) {
    if (next !== 'table' && !(await cancelPick())) return;
    view = next;
    try { sessionStorage.setItem(VIEW_KEY, next); } catch { /* quota */ }
  }

  $effect(() => {
    if (phone && editingPick) revertPick();
  });

  onMount(() => {
    const query = window.matchMedia('(max-width: 639px)');
    const apply = () => { phone = query.matches; };
    apply();
    query.addEventListener('change', apply);
    const stop = registerEditorGate(pickGate);
    return () => {
      query.removeEventListener('change', apply);
      stop();
    };
  });

  function schemaAt(id: string): string {
    return $exercisePaths[id] || '';
  }

  let deleteRequest = $state<DeleteRequest | null>(null);
let adding = $state(false);
let borrowing = $state(false);
let exportControl = $state<ExportMenuControl | null>(null);

function openPractice(id: string) {
  if (planning) void openLibraryPractice(id);
  else void showExercise(id);
}

function readPractice(id: string) {
  if (planning) void openLibraryPractice(id);
  else void showPractice(id);
}

function editPracticeSchema(id: string) {
  preferExerciseSchema();
  openPractice(id);
}

  let movingId = $state('');
  let moveOpen = $state(false);
  let duplicatingId = $state('');
  let duplicateOpen = $state(false);

  function startMove(id: string) {
    movingId = id;
    moveOpen = true;
  }

  function startDuplicate(id: string) {
    duplicatingId = id;
    duplicateOpen = true;
  }

  function addBorrowed(ids: string[], borrowed: Page[], paths: Record<string, string>) {
    if (borrowed.length) {
      pages.update(list => [...list, ...borrowed.filter(page => !list.some(item => item.id === page.id))]);
      exercisePaths.update(current => ({ ...current, ...paths }));
    }
    draft = [...draft, ...ids.filter(id => !draft.includes(id))];
    pickKeep = [...pickKeep, ...ids.filter(id => !pickKeep.includes(id))];
  }

  $effect(() => {
    const id = $practiceAnchor;
    if (!browser || !id) return;
    const reveal = () => document.querySelector(`[data-practice="${CSS.escape(id)}"]`);
    const frame = requestAnimationFrame(() => reveal()?.scrollIntoView({ block: 'start' }));
    const later = window.setTimeout(() => {
      reveal()?.scrollIntoView({ block: 'start' });
      practiceAnchor.set('');
    }, 200);
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(later);
    };
  });

  function askDeleteExercise(id: string, name: string) {
    const planned = plannedUses(id, $seanceHeader.id);
    deleteRequest = {
      title: 'Supprimer le procédé',
      subject: 'Le procédé',
      name,
      deleted: 'supprimé',
      items: ['sa fiche et son schéma'],
      note: planned ? `Il sera retiré de ${plural(planned, 'séance planifiée', 'séances planifiées')}.` : '',
      run: () => deleteExercise(id)
    };
  }
</script>

{#snippet boardToolbar()}
  <div class="flex shrink-0 items-center gap-2">
  {#if planning && shown === 'table' && editingPick}
    <Button class="bar-icon" color="brand" aria-label="Sauver" title="Sauver" onclick={() => { void savePick(); }}>
      <FloppyDiskOutline class="h-4 w-4" />
    </Button>
    <Button class="bar-icon" color="alternative" aria-label="Annuler" title="Annuler" onclick={() => { void cancelPick(); }}>
      <CloseOutline class="h-4 w-4" />
    </Button>
    <QuietIconButton label="Ajouter un procédé" onclick={() => { borrowing = true; }}>
      <PlusOutline class="h-4 w-4" />
    </QuietIconButton>
  {/if}
  <div class="hidden items-center gap-2 sm:flex" aria-label="Affichage des exercices">
    <Button class="bar-icon" color={view === 'table' ? 'brand' : 'alternative'} aria-label="Tableau" title="Tableau" aria-pressed={view === 'table'} onclick={() => { void showView(view === 'table' ? 'sheets' : 'table'); }}>
      <TableColumnOutline class="h-4 w-4" />
    </Button>
  </div>
  {#if !planning && $canEdit}
    <QuietIconButton label="Ajouter un procédé" onclick={() => { adding = true; }}>
      <PlusOutline class="h-4 w-4" />
    </QuietIconButton>
  {/if}
  {#if planning && shown === 'table' && !editingPick && $canEdit}
  <ActionMenu>
    <button type="button" role="menuitem" onclick={startPick}>
      <PenOutline class="h-4 w-4 shrink-0" />
      Modifier
    </button>
  </ActionMenu>
  {:else if !planning && (exportControl?.items?.length ?? 0) > 0}
  <ActionMenu>
    {#each exportControl?.items ?? [] as item (item.key)}
      <button type="button" role="menuitem" onclick={() => exportControl?.run(item.name, item.format, item.orientation)}>
        <FileExportOutline class="h-4 w-4 shrink-0" />
        {item.label}
      </button>
    {/each}
  </ActionMenu>
  {/if}
  </div>
{/snippet}

<div class="space-y-4">
  {#if planning}
    <SessionText {exportControl} />
  {/if}

  <div class="flex items-center justify-between gap-2">
    <Heading tag="h2" class="text-xl">{reading ? ($currentPage?.name || 'Procédé') : 'Procédés'}</Heading>
    {#if reading}
      <Button class="bar-icon" color="alternative" aria-label="Fermer" title="Fermer" onclick={() => { void showSeanceScreen(); }}>
        <CloseOutline class="h-4 w-4" />
      </Button>
    {:else}{@render boardToolbar()}{/if}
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

  {#if shown === 'table'}
    <Card size="xl" class="p-6">
      {#if drag.error}<Alert color="red" class="mb-3">{drag.error}</Alert>{/if}
      {#if pickError}<Alert color="red" class="mb-3">{pickError}</Alert>{/if}
      {#if planning && editingPick}
        <div class="mb-3 flex justify-end">
          <label class="level-filter">Difficulté
            <span class="level-select">
              <select aria-label="Difficulté" bind:value={level}>
                <option value="">Toutes</option>
                {#each ['1', '2', '3', '4', '5'] as rank (rank)}
                  <option value={rank}>{rank}</option>
                {/each}
              </select>
              <ChevronDownOutline />
            </span>
          </label>
        </div>
      {/if}
      <SearchTable bind:query placeholder="Rechercher un procédé" search={false}>
        <TableHead>
          {#if editingPick}<TableHeadCell class="w-12 px-3"></TableHeadCell>{/if}
          <TableHeadCell class="px-3">Nom</TableHeadCell>
          <TableHeadCell class="px-3">Difficulté</TableHeadCell>
          <TableHeadCell class="px-3"><span class="sr-only">Infos</span></TableHeadCell>
          <TableHeadCell class="w-48 px-3">Schéma</TableHeadCell>
          {#if !editingPick}<TableHeadCell class="w-px px-3"><span class="sr-only">Actions</span></TableHeadCell>{/if}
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
                readPractice(page.id);
              }}
            >
              {#if editingPick}<TableBodyCell class={cell}>{@render pickBox(page.id, practiceLabel(page))}</TableBodyCell>{/if}
              <TableBodyCell class={cell}>
                <span data-practice={page.id}>
                  {#each practiceLines(page) as line, index (index)}
                    <span class="block">{line}</span>
                  {/each}
                </span>
              </TableBodyCell>
              <TableBodyCell class={cell}>{difficultyLabel(page.drill?.difficulty)}</TableBodyCell>
              <TableBodyCell class="{cell} font-normal">
                <ul class="m-0 list-none space-y-0.5 p-0">
                  {#each drillFacts(page) as [label, value] (label)}
                    <li><span class="text-body">{label} :</span> {value}</li>
                  {/each}
                </ul>
              </TableBodyCell>
              <TableBodyCell class="w-48 px-3 py-2">
                <div class="w-44"><SchemaPreview at={schemaAt(page.id)} exerciseId={page.id} compact /></div>
              </TableBodyCell>
              {#if !editingPick}
                <TableBodyCell class="px-3 py-0">
                  <RowActions onedit={() => openPractice(page.id)} ondelete={editable ? () => askDeleteExercise(page.id, page.name) : undefined}>
                    {#if $canCopy}
                      <button type="button" role="menuitem" onclick={() => startDuplicate(page.id)}>
                        <FileCopyOutline class="h-4 w-4 shrink-0" />
                        Dupliquer
                      </button>
                    {/if}
                    {#if !planning && $canEdit}
                      <button type="button" role="menuitem" onclick={() => startMove(page.id)}>
                        <ArrowRightOutline class="h-4 w-4 shrink-0" />
                        Déplacer vers…
                      </button>
                    {/if}
                    {#each exportControl?.items ?? [] as item (item.key)}
                      <button type="button" role="menuitem" onclick={() => exportControl?.run(item.name, item.format, item.orientation, [page.id])}>
                        <FileExportOutline class="h-4 w-4 shrink-0" />
                        {item.label}
                      </button>
                    {/each}
                  </RowActions>
                </TableBodyCell>
              {/if}
            </TableBodyRow>
          {:else}
            <TableBodyRow><TableBodyCell colspan={tableColspan}>{planning ? 'Aucun procédé retenu' : 'Aucun procédé'}</TableBodyCell></TableBodyRow>
          {/each}
        </TableBody>
      </SearchTable>
    </Card>
  {:else}
    {#each listed as page (page.id)}
      <Card size="xl" class="relative p-6" data-practice={page.id}>
        {#if editingPick}<div class="mb-3">{@render pickBox(page.id, practiceLabel(page))}</div>{/if}
        <div class="sheet-menu">
          <ActionMenu>
            <button type="button" role="menuitem" onclick={() => openPractice(page.id)}>
              <PenOutline class="h-4 w-4 shrink-0" />
              Modifier
            </button>
            {#if $canCopy}
              <button type="button" role="menuitem" onclick={() => startDuplicate(page.id)}>
                <FileCopyOutline class="h-4 w-4 shrink-0" />
                Dupliquer
              </button>
            {/if}
            {#if !planning && $canEdit}
              <button type="button" role="menuitem" onclick={() => startMove(page.id)}>
                <ArrowRightOutline class="h-4 w-4 shrink-0" />
                Déplacer vers…
              </button>
              <button type="button" role="menuitem" data-danger onclick={() => askDeleteExercise(page.id, page.name)}>
                <TrashBinOutline class="h-4 w-4 shrink-0" />
                Supprimer
              </button>
            {/if}
            {#each exportControl?.items ?? [] as item (item.key)}
              <button type="button" role="menuitem" onclick={() => exportControl?.run(item.name, item.format, item.orientation, [page.id])}>
                <FileExportOutline class="h-4 w-4 shrink-0" />
                {item.label}
              </button>
            {/each}
          </ActionMenu>
        </div>
        <div class="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(20rem,26rem)]">
          <div class="exercise-frame">
            <h3 class="mb-3 pe-14 text-[1.05rem] font-semibold lg:pe-0">
              {#each practiceLines(page) as line, index (index)}
                <span class="block">{line}</span>
              {/each}
            </h3>
            <div class="exercise-md hide-title">
              {@html exerciseHtml(page)}
            </div>
          </div>
          <div class="sheet-schema min-w-0">
            <Button class="bar-icon schema-edit" color="alternative" aria-label="Modifier" title="Modifier" onclick={() => editPracticeSchema(page.id)}>
              <PenOutline class="h-4 w-4" />
            </Button>
            <SchemaPreview at={schemaAt(page.id)} exerciseId={page.id} />
          </div>
        </div>
      </Card>
    {:else}
      <Card size="xl" class="p-6">{planning && !editingPick ? 'Aucun procédé retenu' : 'Aucun procédé'}</Card>
    {/each}
  {/if}
</div>

{#if !planning && !reading && $canEdit}<AddExerciseButton bind:open={adding} />{/if}
<MovePracticeDialog bind:open={moveOpen} exerciseId={movingId} fromId={$seanceHeader.id} />
<BorrowPracticeDialog bind:open={borrowing} currentId={$seanceHeader.id} selected={draft} onadd={addBorrowed} />
<DuplicatePracticeDialog bind:open={duplicateOpen} exerciseId={duplicatingId} fromId={$seanceHeader.id} />
<ExportMenu bind:control={exportControl} />
<ConfirmDelete bind:request={deleteRequest} />

<style>
  .pick { accent-color: var(--color-brand); }
  :global([data-scope="table-search"] [data-part="inner"]:has(.level-filter)) { justify-content: flex-start; }
  .level-filter {
    display: inline-flex;
    align-items: center;
    gap: 0.5rem;
    font-size: 0.875rem;
    white-space: nowrap;
  }
  .level-select { position: relative; display: inline-flex; align-items: center; }
  .level-select select {
    appearance: none;
    -webkit-appearance: none;
    field-sizing: content;
    min-width: calc(6ch + 2.75rem);
    padding: 0.45rem 2.15rem 0.45rem 0.75rem;
    border: 1px solid var(--color-default-medium);
    border-radius: var(--radius-base);
    background: var(--color-neutral-primary-soft);
    color: var(--color-heading);
    font: inherit;
    font-size: 0.875rem;
    line-height: 1.25rem;
  }
  .level-select :global(svg) {
    position: absolute;
    right: 0.6rem;
    width: 0.85rem;
    height: 0.85rem;
    pointer-events: none;
    color: var(--color-body);
  }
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
  .sheet-schema { position: relative; }
  .sheet-schema :global(.schema) { border: none; }
  .sheet-schema :global(.schema-edit) {
    position: absolute;
    z-index: 21;
    top: 0.5rem;
    right: 0.5rem;
    box-shadow: 0 1px 4px rgb(15 23 42 / 0.28);
  }
  .sheet-menu { position: absolute; z-index: 20; top: 0.75rem; right: 0.75rem; }
  @media (min-width: 1024px) {
    .sheet-menu { top: 2rem; right: 2.25rem; }
    .sheet-schema :global(.schema-edit) { top: 0.35rem; right: 3.5rem; }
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
