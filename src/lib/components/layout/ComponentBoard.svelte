<script lang="ts">
  import { onMount } from 'svelte';
  import { get } from 'svelte/store';
  import { Alert, Button, Card, Heading, Input, Label, Modal, TableBody, TableBodyCell, TableBodyRow, TableHead, TableHeadCell } from 'flowbite-svelte';
  import { ArrowDownOutline, ArrowRightOutline, ArrowUpOutline, EyeOutline, EyeSlashOutline, FileCopyOutline, PenOutline, PlusOutline, TrashBinOutline } from 'flowbite-svelte-icons';
  import { folderSlug } from '$lib/workspace/exerciseFile';
  import { elementRel, type LibraryItem } from '$lib/workspace/catalog';
  import {
    categoryEntries,
    categoryTitle,
    componentCategories,
    folderPrefix,
    paletteAppendId,
    paletteDropId,
    paletteReordered,
    paletteWithCategory,
    paletteWithName,
    paletteWithOrder,
    paletteWithout
  } from '$lib/workspace/componentCatalog';
  import { libraryItems, openNavItem, postComponent, refreshWorkspace } from '$lib/workspace/state';
  import { loadPalette, palette, storePalette } from '$lib/schema/viewStyles';
  import type { LibraryEntry } from '$lib/schema/types';
  import { refreshLibrary } from '$lib/schema/preview';
  import { RowDrag } from '$lib/utils/rowDrag.svelte';
  import ActionMenu from './ActionMenu.svelte';
  import ConfirmDelete, { plural, type DeleteRequest } from './ConfirmDelete.svelte';
  import ElementEditDialog from './ElementEditDialog.svelte';
  import ElementThumb from './ElementThumb.svelte';
  import MoveComponentDialog from './MoveComponentDialog.svelte';
  import QuietIconButton from './QuietIconButton.svelte';
  import RowActions from './RowActions.svelte';
  import SearchTable from './SearchTable.svelte';
  import SvgEditor from './SvgEditor.svelte';

  let { item = '' }: { item?: string } = $props();

  const folder = $derived(item.split('/').filter(Boolean)[0] || '');
  const leaf = $derived(item.split('/').filter(Boolean).slice(1).join('/'));
  const categories = $derived(componentCategories($libraryItems, $palette));
  const categoryIds = $derived(categories.filter(entry => entry.inPalette).map(entry => entry.folder));
  const opened = $derived(categories.find(entry => entry.folder === folder) ?? null);

  let library = $state<LibraryEntry[]>([]);
  let showSvg = $state(false);
  let error = $state('');
  let editOpen = $state(false);
  let editId = $state('');
  let editFile = $state('');
  let svgFile = $state('');
  let addOpen = $state(false);
  let addKind = $state<'category' | 'object' | 'rename'>('category');
  let addName = $state('');
  let addFolder = $state('');
  let addPrefix = $state('');
  let renameFolder = $state('');
  let deleteRequest = $state<DeleteRequest | null>(null);
  let moveOpen = $state(false);
  let movingFile = $state('');
  const drag = new RowDrag();
  const tileDrag = $state({ from: '', over: '' });
  let openedLeaf = $state('');

  const yamlEntries = $derived(folder ? categoryEntries(folder, library, $palette) : []);
  const shownYaml = $derived(showSvg ? yamlEntries : yamlEntries.filter(entry => entry.doc.hidden !== true));
  const svgItems = $derived($libraryItems.filter(entry => entry.kind === 'svg' && elementRel(entry.path).split('/').slice(0, -1).join('/') === folder));
  const moveChoices = $derived(categories.filter(entry => entry.folder !== folder).map(entry => ({ id: entry.folder, label: entry.name })));

  async function loadLibrary() {
    const response = await fetch('/api/schema?part=library', { cache: 'no-store' });
    if (!response.ok) return;
    const body = await response.json() as { library?: LibraryEntry[] };
    if (Array.isArray(body.library)) library = body.library;
  }

  async function reload() {
    refreshLibrary();
    await refreshWorkspace();
    await loadPalette();
    await loadLibrary();
  }

  onMount(() => {
    void loadPalette();
    void loadLibrary();
  });

  $effect(() => {
    const token = leaf;
    if (!token || !folder) {
      svgFile = '';
      openedLeaf = '';
      return;
    }
    const yaml = $libraryItems.find(entry => entry.kind === 'yaml' && matchLeaf(entry, token));
    const svg = $libraryItems.find(entry => entry.kind === 'svg' && matchLeaf(entry, token));
    if (svg) {
      svgFile = svg.path;
      return;
    }
    svgFile = '';
    if (yaml && openedLeaf !== token) {
      openedLeaf = token;
      openYaml(yaml.path);
    }
  });

  function matchLeaf(entry: LibraryItem, token: string): boolean {
    const rel = elementRel(entry.path);
    const name = rel.split('/').pop() || '';
    const stem = name.replace(/\.(ya?ml|svg)$/i, '');
    return rel === `${folder}/${token}` || name === token || stem === token.replace(/\.(ya?ml|svg)$/i, '');
  }

  function openYaml(file: string) {
    const entry = library.find(item => item.file === file);
    editFile = file;
    editId = entry?.id || file.split('/').pop()?.replace(/\.ya?ml$/i, '') || '';
    editOpen = true;
  }

  async function savePalette(next: typeof $palette): Promise<string | null> {
    const ok = await storePalette(next);
    return ok ? null : 'Enregistrement de la palette impossible.';
  }

  async function reorderCategories(ids: string[]): Promise<string | null> {
    const prefixes = ids.map(id => categories.find(entry => entry.folder === id)?.prefix || folderPrefix(id));
    return savePalette(paletteReordered(get(palette), prefixes));
  }

  async function moveCategory(id: string, dir: -1 | 1) {
    const ids = categoryIds.slice();
    const index = ids.indexOf(id);
    const target = index + dir;
    if (index < 0 || target < 0 || target >= ids.length) return;
    const next = ids.slice();
    const [moved] = next.splice(index, 1);
    next.splice(target, 0, moved);
    error = (await reorderCategories(next)) || '';
  }

  function askAddCategory() {
    addKind = 'category';
    addName = '';
    addFolder = '';
    addPrefix = '';
    error = '';
    addOpen = true;
  }

  function askRename(folderName: string, name: string) {
    addKind = 'rename';
    renameFolder = folderName;
    addName = name;
    error = '';
    addOpen = true;
  }

  function askAddObject() {
    addKind = 'object';
    addName = '';
    error = '';
    addOpen = true;
  }

  async function confirmAdd() {
    error = '';
    if (addKind === 'rename') {
      const current = categories.find(entry => entry.folder === renameFolder);
      if (!current) return;
      const name = addName.trim();
      if (!name) {
        error = 'Indique un nom.';
        return;
      }
      const next = current.inPalette
        ? paletteWithName(get(palette), current.prefix, name)
        : paletteWithCategory(get(palette), name, current.prefix);
      const failed = await savePalette(next);
      if (failed) {
        error = failed;
        return;
      }
      addOpen = false;
      return;
    }
    if (addKind === 'category') {
      const name = addName.trim();
      const dir = (addFolder.trim() || folderSlug(name)).trim();
      const prefix = (addPrefix.trim() || folderPrefix(dir)).trim();
      const sent = await postComponent({ type: 'component-category', folder: dir, name, prefix });
      if (sent.error) {
        error = sent.error;
        return;
      }
      addOpen = false;
      await loadPalette();
      return;
    }
    const sent = await postComponent({ type: 'component-object', folder, name: addName });
    if (sent.error) {
      error = sent.error;
      return;
    }
    addOpen = false;
    await reload();
    const created = String(sent.data?.file || '');
    const id = String(sent.data?.id || '');
    const current = get(palette);
    const prefix = folderPrefix(folder);
    if (id) await savePalette(paletteAppendId(current, prefix, id));
    if (created) openYaml(created);
  }

  function askDeleteCategory(folderName: string, name: string) {
    const inside = $libraryItems.filter(entry => entry.kind !== 'folder' && elementRel(entry.path).startsWith(`${folderName}/`)).length;
    deleteRequest = {
      title: 'Supprimer la catégorie',
      subject: 'La catégorie',
      name,
      deleted: 'supprimée',
      items: [plural(inside, 'fichier', 'fichiers')],
      run: async () => {
        const sent = await postComponent({ type: 'delete-component-category', folder: folderName });
        if (sent.error) return sent.error;
        await loadPalette();
        if (folder === folderName) await openNavItem('');
        return null;
      }
    };
  }

  function askDeleteObject(file: string, name: string, id: string) {
    deleteRequest = {
      title: 'Supprimer l’objet',
      subject: 'L’objet',
      name,
      deleted: 'supprimé',
      run: async () => {
        const sent = await postComponent({ type: 'delete-library', file });
        if (sent.error) return sent.error;
        await savePalette(paletteDropId(get(palette), folderPrefix(folder), id));
        await reload();
        return null;
      }
    };
  }

  function applyObjectOrder(ids: string[]) {
    const hiddenIds = yamlEntries.filter(entry => entry.doc.hidden === true).map(entry => entry.id);
    const nextIds = showSvg ? ids : [...ids, ...hiddenIds.filter(id => !ids.includes(id))];
    const next = paletteWithOrder(get(palette), folderPrefix(folder), nextIds);
    palette.set(next);
    void storePalette(next).then(ok => {
      if (ok) return;
      error = 'Enregistrement de la palette impossible.';
      void loadPalette();
    });
  }

  function dropSide(targetId: string): '' | 'before' | 'after' {
    if (!tileDrag.from || !tileDrag.over || tileDrag.over !== targetId || tileDrag.from === targetId) return '';
    const ids = shownYaml.map(entry => entry.id);
    const start = ids.indexOf(tileDrag.from);
    const end = ids.indexOf(targetId);
    if (start < 0 || end < 0) return '';
    return start < end ? 'after' : 'before';
  }

  function moveObject(id: string, dir: -1 | 1) {
    const ids = shownYaml.map(entry => entry.id);
    const index = ids.indexOf(id);
    const target = index + dir;
    if (index < 0 || target < 0 || target >= ids.length) return;
    const next = ids.slice();
    const [moved] = next.splice(index, 1);
    next.splice(target, 0, moved);
    applyObjectOrder(next);
  }

  function dropObject(targetId: string) {
    const from = tileDrag.from;
    tileDrag.from = '';
    tileDrag.over = '';
    if (!from || from === targetId) return;
    const ids = shownYaml.map(entry => entry.id);
    const start = ids.indexOf(from);
    const end = ids.indexOf(targetId);
    if (start < 0 || end < 0) return;
    const next = ids.slice();
    next.splice(start, 1);
    next.splice(end, 0, from);
    applyObjectOrder(next);
  }

  async function duplicateObject(file: string) {
    const sent = await postComponent({ type: 'duplicate-component', file });
    if (sent.error) {
      error = sent.error;
      return;
    }
    const id = String(sent.data?.id || '');
    if (id) await savePalette(paletteAppendId(get(palette), folderPrefix(folder), id));
    await reload();
  }

  async function moveObjectTo(nextFolder: string): Promise<string | null> {
    const current = library.find(entry => entry.file === movingFile);
    const sent = await postComponent({ type: 'move-component', file: movingFile, folder: nextFolder });
    if (sent.error) return sent.error;
    if (current) {
      let next = paletteDropId(get(palette), folderPrefix(folder), current.id);
      next = paletteAppendId(next, folderPrefix(nextFolder), String(sent.data?.id || current.id));
      await savePalette(next);
    }
    await reload();
    return null;
  }

  async function saveOriginal(text: string): Promise<string | null> {
    const response = await fetch('/api/elements', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ file: editFile, source: text })
    });
    if (!response.ok) {
      const body = await response.json().catch(() => ({})) as { error?: string };
      return body.error || 'Échec de l’enregistrement';
    }
    await reload();
    return null;
  }
</script>

{#if svgFile}
  <div class="element-editor">
    {#key svgFile}
      <SvgEditor file={svgFile} />
    {/key}
  </div>
{:else if !folder}
  <div class="mb-3 flex items-center justify-between gap-2">
    <Heading tag="h2" class="text-xl">Composants</Heading>
    <QuietIconButton label="Ajouter une catégorie" onclick={askAddCategory}>
      <PlusOutline class="h-4 w-4" />
    </QuietIconButton>
  </div>
  {#if error}<Alert color="red" class="mb-3">{error}</Alert>{/if}
  {#if drag.error}<Alert color="red" class="mb-3">{drag.error}</Alert>{/if}
  <Card size="xl" class="p-6">
    <SearchTable search={false}>
      <TableHead>
        <TableHeadCell>Nom</TableHeadCell>
        <TableHeadCell class="w-14"><span class="sr-only">Actions</span></TableHeadCell>
      </TableHead>
      <TableBody>
        {#each categories as category (category.folder)}
          <TableBodyRow
            class={category.inPalette ? drag.rowClass(categoryIds, category.folder) : 'cursor-pointer'}
            draggable={category.inPalette ? 'true' : 'false'}
            ondragstart={(e: DragEvent) => { if (category.inPalette) drag.start(e, category.folder); }}
            ondragover={(e: DragEvent) => { if (category.inPalette) drag.over(e, category.folder); }}
            ondrop={(e: DragEvent) => { if (category.inPalette) drag.drop(e, categoryIds, category.folder, reorderCategories); }}
            ondragend={drag.end}
            onclick={() => openNavItem(category.folder)}
          >
            <TableBodyCell>{category.name}</TableBodyCell>
            <TableBodyCell class="py-0">
              <RowActions
                onedit={() => askRename(category.folder, category.name)}
                onup={category.inPalette && categoryIds[0] !== category.folder ? () => { void moveCategory(category.folder, -1); } : undefined}
                ondown={category.inPalette && categoryIds.at(-1) !== category.folder ? () => { void moveCategory(category.folder, 1); } : undefined}
                ondelete={() => askDeleteCategory(category.folder, category.name)}
              />
            </TableBodyCell>
          </TableBodyRow>
        {:else}
          <TableBodyRow><TableBodyCell colspan={2}>Aucune catégorie</TableBodyCell></TableBodyRow>
        {/each}
      </TableBody>
    </SearchTable>
  </Card>
{:else}
  <div class="mb-3 flex items-center justify-between gap-2">
    <Heading tag="h2" class="text-xl">{opened?.name || categoryTitle(folder, $palette)}</Heading>
    <div class="flex items-center gap-2">
      <Button class="bar-icon" color="alternative" aria-label={showSvg ? 'Masquer les SVG et les fichiers masqués' : 'Afficher les SVG et les fichiers masqués'} title={showSvg ? 'Masquer les SVG et les fichiers masqués' : 'Afficher les SVG et les fichiers masqués'} onclick={() => { showSvg = !showSvg; }}>
        {#if showSvg}
          <EyeSlashOutline class="h-4 w-4" />
        {:else}
          <EyeOutline class="h-4 w-4" />
        {/if}
      </Button>
      <QuietIconButton label="Ajouter un objet" onclick={askAddObject}>
        <PlusOutline class="h-4 w-4" />
      </QuietIconButton>
    </div>
  </div>
  {#if error}<Alert color="red" class="mb-3">{error}</Alert>{/if}
  <Card size="xl" class="p-6">
    {#if shownYaml.length || (showSvg && svgItems.length)}
      <div class="thumbs" role="list">
        {#each shownYaml as entry (entry.file)}
          <div
            class="thumb-wrap"
            class:dragging={tileDrag.from === entry.id}
            class:mark-before={dropSide(entry.id) === 'before'}
            class:mark-after={dropSide(entry.id) === 'after'}
            role="listitem"
            draggable="true"
            ondragstart={(event: DragEvent) => { tileDrag.from = entry.id; event.dataTransfer?.setData('text/plain', entry.id); if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move'; }}
            ondragover={(event: DragEvent) => { event.preventDefault(); tileDrag.over = entry.id; if (event.dataTransfer) event.dataTransfer.dropEffect = 'move'; }}
            ondrop={(event: DragEvent) => { event.preventDefault(); dropObject(entry.id); }}
            ondragend={() => { tileDrag.from = ''; tileDrag.over = ''; }}
          >
            <button type="button" class="thumb" onclick={() => openYaml(entry.file)}>
              <span class="frame">
                <ElementThumb file={entry.file} kind="yaml" />
                {#if entry.doc.hidden === true}
                  <span class="svg-tag">hidden</span>
                {/if}
              </span>
              <span class="name">{entry.name}</span>
            </button>
            <div class="thumb-menu">
              <ActionMenu>
                <button type="button" role="menuitem" onclick={() => openYaml(entry.file)}>
                  <PenOutline class="h-4 w-4 shrink-0" />
                  Modifier
                </button>
                {#if shownYaml[0]?.id !== entry.id}
                  <button type="button" role="menuitem" onclick={() => { void moveObject(entry.id, -1); }}>
                    <ArrowUpOutline class="h-4 w-4 shrink-0" />
                    Monter
                  </button>
                {/if}
                {#if shownYaml.at(-1)?.id !== entry.id}
                  <button type="button" role="menuitem" onclick={() => { void moveObject(entry.id, 1); }}>
                    <ArrowDownOutline class="h-4 w-4 shrink-0" />
                    Descendre
                  </button>
                {/if}
                <button type="button" role="menuitem" onclick={() => { void duplicateObject(entry.file); }}>
                  <FileCopyOutline class="h-4 w-4 shrink-0" />
                  Dupliquer
                </button>
                {#if moveChoices.length}
                  <button type="button" role="menuitem" onclick={() => { movingFile = entry.file; moveOpen = true; }}>
                    <ArrowRightOutline class="h-4 w-4 shrink-0" />
                    Bouger
                  </button>
                {/if}
                <button type="button" role="menuitem" data-danger onclick={() => askDeleteObject(entry.file, entry.name, entry.id)}>
                  <TrashBinOutline class="h-4 w-4 shrink-0" />
                  Supprimer
                </button>
              </ActionMenu>
            </div>
          </div>
        {/each}
        {#if showSvg}
          {#each svgItems as item (item.path)}
            <div class="thumb-wrap">
              <button type="button" class="thumb" onclick={() => openNavItem(elementRel(item.path))}>
                <span class="frame">
                  <ElementThumb file={item.path} kind="svg" />
                  <span class="svg-tag">svg</span>
                </span>
                <span class="name">{item.name.replace(/\.svg$/i, '')}</span>
              </button>
            </div>
          {/each}
        {/if}
      </div>
    {:else}
      <p class="text-sm text-body">Aucun objet</p>
    {/if}
  </Card>
{/if}

<Modal title={addKind === 'rename' ? 'Modifier la catégorie' : addKind === 'object' ? 'Ajouter un objet' : 'Ajouter une catégorie'} bind:open={addOpen} size="md">
  <form id="component-add" class="space-y-3" onsubmit={(event) => { event.preventDefault(); void confirmAdd(); }}>
    <Label>Nom <Input class="mt-1" bind:value={addName} /></Label>
    {#if addKind === 'category'}
      <Label>Dossier <Input class="mt-1" bind:value={addFolder} placeholder="equipment" /></Label>
      <Label>Préfixe <Input class="mt-1" bind:value={addPrefix} placeholder="equipement" /></Label>
    {/if}
    {#if error}<Alert color="red">{error}</Alert>{/if}
  </form>
  {#snippet footer()}
    <Button color="alternative" onclick={() => { addOpen = false; }}>Annuler</Button>
    <Button color="brand" type="submit" form="component-add">OK</Button>
  {/snippet}
</Modal>

<ConfirmDelete bind:request={deleteRequest} />
<MoveComponentDialog bind:open={moveOpen} choices={moveChoices} onmove={moveObjectTo} />
<ElementEditDialog
  bind:open={editOpen}
  id={editId}
  file={editFile}
  {library}
  schemaActions={false}
  onoriginal={saveOriginal}
  onlibrary={reload}
/>

<style>
  .thumbs {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(9.75rem, 1fr));
    gap: 0.9rem;
  }
  .thumb-wrap { position: relative; min-width: 0; }
  .thumb-wrap.dragging { opacity: 0.45; }
  .thumb-wrap.mark-before::before,
  .thumb-wrap.mark-after::after {
    content: '';
    position: absolute;
    top: 0.2rem;
    bottom: 1.4rem;
    width: 3px;
    border-radius: 999px;
    background: var(--color-brand);
    z-index: 3;
  }
  .thumb-wrap.mark-before::before { left: -0.5rem; }
  .thumb-wrap.mark-after::after { right: -0.5rem; }
  .thumb-menu { position: absolute; top: 0.35rem; right: 0.35rem; z-index: 2; }
  .svg-tag {
    position: absolute;
    top: 0.4rem;
    left: 0.4rem;
    padding: 0.1rem 0.4rem;
    border-radius: 999px;
    background: #fff;
    color: #14532d;
    font-size: 0.7rem;
    font-weight: 700;
    letter-spacing: 0.02em;
    line-height: 1.2;
    box-shadow: 0 1px 2px rgba(0, 0, 0, 0.28);
  }
  .thumb {
    display: flex;
    min-width: 0;
    flex-direction: column;
    gap: 0.4rem;
    border: 0;
    background: transparent;
    padding: 0;
    color: inherit;
    cursor: pointer;
  }
  .frame {
    position: relative;
    display: flex;
    align-items: center;
    justify-content: center;
    aspect-ratio: 1;
    overflow: hidden;
    border: 1px solid #e5e7eb;
    border-radius: var(--radius-base);
    background: #72a653;
  }
  :global(html.dark) .frame {
    border-color: #374151;
  }
  .thumb:hover .frame,
  .thumb:focus-visible .frame { border-color: var(--color-brand); }
  .name {
    overflow: hidden;
    color: var(--color-heading);
    font-size: 0.8rem;
    text-align: center;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .element-editor {
    height: calc(var(--vvh, 100dvh) - 10.5rem - var(--safe-top) - var(--safe-bottom));
    min-height: 24rem;
  }
</style>
