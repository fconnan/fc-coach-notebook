<script lang="ts">
  import { Button, Label, Modal, Select } from 'flowbite-svelte';
  import { childFolders, folderEntries } from '$lib/schema/assist';
  import { paramChoices } from '$lib/schema/parameters';
  import { crisp } from '$lib/schema/crisp';
  import { callPreview, libraryFor, previewDraw, previewTheme } from '$lib/schema/scene';
  import { toolbarTiles } from '$lib/schema/toolbar';
  import type { LibraryEntry } from '$lib/schema/types';
  import { settings, styledSession, type ToolbarCall, type ToolbarCategory } from '$lib/schema/viewStyles';
  import { familyLabel } from '$lib/workspace/catalog';

  let {
    categories,
    library,
    onchange
  }: {
    categories: ToolbarCategory[];
    library: LibraryEntry[];
    onchange: (next: ToolbarCategory[]) => void;
  } = $props();

  let browse = $state(false);
  let browseAt = $state(0);
  let browseDir = $state('components');
  let pending = $state<LibraryEntry | null>(null);
  let pendingArgs = $state<Record<string, string>>({});

  const browseFolders = $derived(browse ? childFolders(library, browseDir) : []);
  const browseEntries = $derived(browse ? folderEntries(library, browseDir) : []);
  const thumbFill = $derived(previewDraw(styledSession($settings), previewTheme(undefined, libraryFor('', library))).fill);
  const pendingChoices = $derived(pending ? paramChoices(pending, library) : []);

  function varyNames(names: string[]): string[] {
    const seen = new Set<string>();
    const next: string[] = [];
    for (const name of names) {
      if (!/^[\w-]+$/.test(name) || seen.has(name)) continue;
      seen.add(name);
      next.push(name);
    }
    return next;
  }

  function tidy(category: ToolbarCategory): ToolbarCategory {
    const prefix = category.prefix?.trim() || '';
    const vary = varyNames(category.vary || []);
    return {
      name: category.name.trim() || 'Catégorie',
      ...(prefix ? { prefix } : {}),
      ...(vary.length ? { vary } : {}),
      items: category.items
    };
  }

  function write(next: ToolbarCategory[]) {
    onchange(next.map(tidy));
  }

  function patch(index: number, category: ToolbarCategory) {
    write(categories.map((item, at) => at === index ? category : item));
  }

  function setName(index: number, value: string) {
    patch(index, { ...categories[index], name: value });
  }

  function setPrefix(index: number, value: string) {
    const prefix = value.trim();
    const next = { ...categories[index] };
    if (prefix) next.prefix = prefix;
    else delete next.prefix;
    patch(index, next);
  }

  function setVary(index: number, value: string) {
    const vary = varyNames(value.split(',').map(name => name.trim()).filter(Boolean));
    const next = { ...categories[index] };
    if (vary.length) next.vary = vary;
    else delete next.vary;
    patch(index, next);
  }

  function move(index: number, delta: number) {
    const target = index + delta;
    if (target < 0 || target >= categories.length) return;
    const next = [...categories];
    const [item] = next.splice(index, 1);
    next.splice(target, 0, item);
    write(next);
  }

  function remove(index: number) {
    write(categories.filter((_, at) => at !== index));
  }

  function add() {
    write([...categories, { name: 'Catégorie', items: [] }]);
  }

  function clearItems(index: number) {
    patch(index, { ...categories[index], items: [] });
  }

  function tilesOf(category: ToolbarCategory) {
    if (!category.items.length) return [];
    return toolbarTiles(category, library, 'dark', $settings.display, styledSession($settings));
  }

  function writeItems(index: number, items: ToolbarCall[]) {
    patch(index, { ...categories[index], items });
  }

  function moveItem(index: number, item: number, delta: number) {
    const items = [...categories[index].items];
    const target = item + delta;
    if (target < 0 || target >= items.length) return;
    const [row] = items.splice(item, 1);
    items.splice(target, 0, row);
    writeItems(index, items);
  }

  function removeItem(index: number, item: number) {
    writeItems(index, categories[index].items.filter((_, at) => at !== item));
  }

  function setItemName(index: number, item: number, value: string) {
    const items = categories[index].items.map((row, at) => {
      if (at !== item) return row;
      const key = Object.keys(row)[0];
      const body = { ...row[key] };
      if (value.trim()) body.name = value;
      else delete body.name;
      return { [key]: body };
    });
    writeItems(index, items);
  }

  function openBrowse(index: number) {
    browseAt = index;
    browseDir = 'components';
    pending = null;
    pendingArgs = {};
    browse = true;
  }

  function backBrowse() {
    if (pending) {
      pending = null;
      return;
    }
    if (browseDir === 'components') {
      browse = false;
      return;
    }
    browseDir = browseDir.split('/').slice(0, -1).join('/');
  }

  function addItem(entry: LibraryEntry, args: Record<string, string>) {
    const body: Record<string, string | number> = {};
    for (const [key, value] of Object.entries(args)) if (value) body[key] = value;
    const items = [...(categories[browseAt]?.items || []), { [entry.id]: body }];
    writeItems(browseAt, items);
    pending = null;
    browse = false;
  }

  function pickEntry(entry: LibraryEntry) {
    if (!paramChoices(entry, library).length) {
      addItem(entry, {});
      return;
    }
    pending = entry;
    pendingArgs = {};
  }

  function pendingValue(key: string, event: Event) {
    const value = event.currentTarget instanceof HTMLSelectElement ? event.currentTarget.value : '';
    const next = { ...pendingArgs };
    if (value) next[key] = value;
    else delete next[key];
    pendingArgs = next;
  }

  function glyphOf(entry: LibraryEntry): string {
    return callPreview(entry.id, { x: 0, y: 0 }, libraryFor('', library), 'dark', $settings.display, true, styledSession($settings));
  }

  function entryLabel(entry: LibraryEntry) {
    return (typeof entry.doc.name === 'string' && entry.doc.name) || entry.name || entry.type;
  }
</script>

<div class="pane">
  {#each categories as category, index (`${index}:${category.name}`)}
    <section>
      <div class="row">
        <span>Nom</span>
        <input aria-label="Nom" value={category.name} onchange={(event) => setName(index, event.currentTarget.value)} />
      </div>
      <div class="row">
        <span>Préfixe</span>
        <input aria-label="Préfixe" value={category.prefix || ''} placeholder="player" onchange={(event) => setPrefix(index, event.currentTarget.value)} />
      </div>
      <div class="row">
        <span>Varier</span>
        <input aria-label="Varier" value={(category.vary || []).join(', ')} placeholder="team, shape" onchange={(event) => setVary(index, event.currentTarget.value)} />
      </div>
      {#if !category.items.length && (category.prefix || category.vary?.length)}
        <p class="note">Liste vide{#if category.prefix} : tous les {category.prefix}.*{/if}{#if category.vary?.length}, pour chaque {category.vary.join(' × ')}{/if}.</p>
      {/if}
      {#each tilesOf(category) as tile, item (`${tile.element}:${item}`)}
        <div class="item">
          <span class="glyph" use:crisp style:background={thumbFill}>{#if tile.preview}{@html tile.preview}{/if}</span>
          <input aria-label="Libellé" placeholder={tile.fallback} value={tile.name} onchange={(event) => setItemName(index, item, event.currentTarget.value)} />
          <button type="button" aria-label="Monter" disabled={item === 0} onclick={() => moveItem(index, item, -1)}>↑</button>
          <button type="button" aria-label="Descendre" disabled={item === category.items.length - 1} onclick={() => moveItem(index, item, 1)}>↓</button>
          <button type="button" aria-label="Retirer" onclick={() => removeItem(index, item)}>×</button>
        </div>
      {/each}
      <div class="actions">
        <button type="button" onclick={() => openBrowse(index)}>Ajouter un élément</button>
        {#if category.prefix && category.items.length}
          <button type="button" onclick={() => clearItems(index)}>Tous les {category.prefix}.*</button>
        {/if}
        <button type="button" aria-label="Monter la catégorie" disabled={index === 0} onclick={() => move(index, -1)}>↑</button>
        <button type="button" aria-label="Descendre la catégorie" disabled={index === categories.length - 1} onclick={() => move(index, 1)}>↓</button>
        <button type="button" aria-label="Supprimer la catégorie" onclick={() => remove(index)}>×</button>
      </div>
    </section>
  {:else}
    <p class="note">Aucune catégorie. La barre du schéma est vide.</p>
  {/each}
  <button type="button" class="add" onclick={add}>Ajouter</button>
</div>

<Modal title={pending ? entryLabel(pending) : 'Ajouter un élément'} bind:open={() => browse, (next) => { if (!next) { browse = false; pending = null; } }} size="md">
  {#if pending}
    <div class="flex flex-col gap-3">
      {#each pendingChoices as choice (choice.key)}
        <Label>{choice.key}
          <Select
            class="mt-1"
            placeholder=""
            value={pendingArgs[choice.key] || ''}
            items={[{ value: '', name: 'Défaut' }, ...choice.names.map(name => ({ value: name, name }))]}
            onchange={(event) => pendingValue(choice.key, event)}
          />
        </Label>
      {/each}
    </div>
  {:else}
    <div class="browse">
      {#if browseDir !== 'components'}
        <button type="button" onclick={backBrowse}>Retour</button>
      {/if}
      <div class="folders">
        {#each browseFolders as folder (folder)}
          <button type="button" onclick={() => browseDir = `${browseDir}/${folder}`}>{browseDir === 'components' ? familyLabel(folder) : folder}</button>
        {/each}
      </div>
      <div class="icons">
        {#each browseEntries as entry (entry.id)}
          <button type="button" class="icon" onclick={() => pickEntry(entry)}>
            <span class="glyph big" use:crisp style:background={thumbFill}>{#if glyphOf(entry)}{@html glyphOf(entry)}{/if}</span>
            <span>{entryLabel(entry)}</span>
          </button>
        {:else}
          {#if !browseFolders.length}<p class="note">Aucun élément.</p>{/if}
        {/each}
      </div>
    </div>
  {/if}
  {#snippet footer()}
    {#if pending}
      <Button color="alternative" onclick={() => pending = null}>Retour</Button>
      <Button color="brand" onclick={() => pending && addItem(pending, pendingArgs)}>Ajouter</Button>
    {:else}
      <Button color="alternative" onclick={() => browse = false}>Fermer</Button>
    {/if}
  {/snippet}
</Modal>

<style>
  .pane, section, .actions, .item, .row {
    display: flex;
    min-width: 0;
  }
  .pane, section {
    flex-direction: column;
    gap: 0.28rem;
  }
  section {
    border-bottom: 1px solid var(--color-default-medium);
    padding: 0.35rem 0 0.45rem;
  }
  .row { align-items: center; gap: 0.35rem; }
  .row span {
    flex: 0 0 5.6rem;
    color: var(--color-body);
    font-size: 0.72rem;
  }
  input {
    flex: 1 1 auto;
    width: 0;
    min-width: 0;
    height: 1.45rem;
    box-sizing: border-box;
    border: 1px solid var(--color-default-medium);
    border-radius: 2px;
    background: var(--color-neutral-primary);
    color: var(--color-heading);
    padding: 0 0.3rem;
    font: inherit;
    font-size: 0.75rem;
  }
  .item { align-items: center; gap: 0.2rem; }
  .glyph {
    display: block;
    flex: 0 0 1.6rem;
    width: 1.6rem;
    height: 1.6rem;
    overflow: hidden;
  }
  .glyph :global(svg) { width: 100%; height: 100%; }
  .actions { flex-wrap: wrap; gap: 0.25rem; }
  button {
    border: 1px solid var(--color-default-medium);
    border-radius: 2px;
    background: var(--color-neutral-primary);
    color: var(--color-heading);
    padding: 0.12rem 0.35rem;
    font-size: 0.72rem;
  }
  button:disabled { opacity: 0.45; }
  .add { align-self: flex-start; margin-top: 0.35rem; }
  .note { margin: 0; color: var(--color-body); font-size: 0.72rem; }
  .browse { display: flex; max-height: 70vh; flex-direction: column; gap: 0.4rem; overflow: auto; }
  .folders, .icons { display: flex; flex-wrap: wrap; gap: 0.3rem; }
  .icon { display: flex; width: 5.5rem; flex-direction: column; align-items: center; gap: 0.15rem; }
  .glyph.big { width: 100%; height: 3.2rem; }
</style>
