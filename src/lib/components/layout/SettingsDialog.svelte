<script lang="ts">
  import { Button, Label, Modal, Select } from 'flowbite-svelte';
  import { childFolders, folderEntries, libraryIcon } from '$lib/schema/assist';
  import { paramChoices, type ParamChoice, type ParamSession } from '$lib/schema/parameters';
  import { toolbarTiles } from '$lib/schema/toolbar';
  import type { LibraryEntry } from '$lib/schema/types';
  import type { ShapeStyle } from '$lib/schema/shapeStyle';
  import type { AppSettings, ToolbarCall, ToolbarCategory } from '$lib/schema/viewStyles';
  import StyleSwatch from './StyleSwatch.svelte';

  let {
    open = $bindable(false),
    choices,
    selected,
    toolbar,
    styles,
    library,
    onapply,
    onsave
  }: {
    open?: boolean;
    choices: ParamChoice[];
    selected: ParamSession;
    toolbar: ToolbarCategory[];
    styles: ShapeStyle[];
    onsave: (next: AppSettings) => Promise<boolean>;
  } = $props();

  let paramBase = $state<string | null>(null);
  let categoryIndex = $state<number | null>(null);
  let categoryDraft = $state<ToolbarCategory | null>(null);
  let categoryNew = $state(false);
  let browse = $state(false);
  let browseDir = $state('elements');
  let pending = $state<LibraryEntry | null>(null);
  let pendingArgs = $state<Record<string, string>>({});
  let varyText = $state('');
  let draft = $state<AppSettings>({ params: {}, toolbar: [], styles: [] });
  let draftParams = $state<ParamSession>({});
  let saving = $state(false);
  let fault = $state('');
  let openedOnce = false;

  function copyCategory(category: ToolbarCategory): ToolbarCategory {
    return {
      name: category.name,
      ...(category.prefix ? { prefix: category.prefix } : {}),
      ...(category.vary?.length ? { vary: [...category.vary] } : {}),
      items: category.items.map(item => {
        const key = Object.keys(item)[0];
        return { [key]: { ...item[key] } };
      })
    };
  }

  function copySettings(params: ParamSession, categories: readonly ToolbarCategory[], named: readonly ShapeStyle[]): AppSettings {
    const next: ParamSession = {};
    for (const [element, bag] of Object.entries(params)) next[element] = { ...bag };
    return { params: next, toolbar: categories.map(copyCategory), styles: named.map(style => ({ ...style })) };
  }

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
      items: category.items.map(item => {
        const key = Object.keys(item)[0];
        const body = { ...item[key] };
        if (typeof body.name === 'string') {
          const label = body.name.trim().slice(0, 80);
          if (label) body.name = label;
          else delete body.name;
        }
        return { [key]: body };
      })
    };
  }

  const bases = $derived([...new Set(choices.map(choice => choice.element.split('.')[0]))].sort((a, b) => a.localeCompare(b, 'fr')));
  const asked = $derived(paramBase ? choices.filter(choice => choice.element.split('.')[0] === paramBase) : []);
  const askedElements = $derived(new Set(asked.map(choice => choice.element)));
  const categoryTiles = $derived(categoryDraft ? toolbarTiles(categoryDraft, library) : []);
  const browseFolders = $derived(browse ? childFolders(library, browseDir) : []);
  const browseEntries = $derived(browse ? folderEntries(library, browseDir) : []);
  const pendingChoices = $derived(pending ? paramChoices(pending, library) : []);

  function openParams(base: string) {
    const next: ParamSession = {};
    for (const choice of choices) {
      if (choice.element.split('.')[0] !== base) continue;
      const value = draft.params[choice.element]?.[choice.key];
      if (!value) continue;
      next[choice.element] = { ...next[choice.element], [choice.key]: value };
    }
    draftParams = next;
    paramBase = base;
  }

  function draftValue(element: string, key: string, event: Event) {
    const value = event.currentTarget instanceof HTMLSelectElement ? event.currentTarget.value : '';
    const bag = { ...draftParams[element] };
    if (value) bag[key] = value;
    else delete bag[key];
    const next = { ...draftParams };
    if (Object.keys(bag).length) next[element] = bag;
    else delete next[element];
    draftParams = next;
  }

  function acceptParams() {
    const params: ParamSession = { ...draft.params };
    for (const choice of asked) {
      const bag = { ...params[choice.element] };
      const value = draftParams[choice.element]?.[choice.key] || '';
      if (value) bag[choice.key] = value;
      else delete bag[choice.key];
      if (Object.keys(bag).length) params[choice.element] = bag;
      else delete params[choice.element];
    }
    draft = { ...draft, params };
    paramBase = null;
  }

  function openCategory(index: number) {
    categoryNew = false;
    categoryIndex = index;
    categoryDraft = copyCategory(draft.toolbar[index]);
    varyText = (categoryDraft.vary || []).join(', ');
    browse = false;
    pending = null;
  }

  function addCategory() {
    const created: ToolbarCategory = { name: 'Catégorie', items: [] };
    const next = [...draft.toolbar, created];
    draft = { ...draft, toolbar: next };
    categoryNew = true;
    categoryIndex = next.length - 1;
    categoryDraft = copyCategory(created);
    varyText = '';
    browse = false;
    pending = null;
  }

  function moveCategory(index: number, delta: number) {
    const target = index + delta;
    if (target < 0 || target >= draft.toolbar.length) return;
    const next = [...draft.toolbar];
    const [item] = next.splice(index, 1);
    next.splice(target, 0, item);
    draft = { ...draft, toolbar: next };
  }

  function removeCategory(index: number) {
    draft = { ...draft, toolbar: draft.toolbar.filter((_, at) => at !== index) };
  }

  function renameCategory(value: string) {
    if (!categoryDraft) return;
    categoryDraft = { ...categoryDraft, name: value };
  }

  function setPrefix(value: string) {
    if (!categoryDraft) return;
    const prefix = value.trim();
    const next = { ...categoryDraft };
    if (prefix) next.prefix = prefix;
    else delete next.prefix;
    categoryDraft = next;
  }

  function setVary(value: string) {
    if (!categoryDraft) return;
    varyText = value;
    const vary = varyNames(value.split(',').map(name => name.trim()).filter(Boolean));
    const next = { ...categoryDraft };
    if (vary.length) next.vary = vary;
    else delete next.vary;
    categoryDraft = next;
  }

  function writeItems(items: ToolbarCall[]) {
    if (!categoryDraft) return;
    categoryDraft = { ...categoryDraft, items };
  }

  /** La liste éditée. Vide avec un préfixe, elle reprend d'abord tous les `prefix.*`. */
  function listedItems(): ToolbarCall[] {
    if (!categoryDraft) return [];
    if (categoryDraft.items.length && categoryTiles.length === categoryDraft.items.length) return categoryDraft.items;
    if (!categoryTiles.length) return categoryDraft.items;
    return categoryTiles.map(tile => {
      const body: Record<string, string | number> = { ...tile.args };
      if (tile.name) body.name = tile.name;
      return { [tile.element]: body };
    });
  }

  function moveItem(index: number, delta: number) {
    if (!categoryDraft) return;
    const target = index + delta;
    const items = [...listedItems()];
    if (target < 0 || target >= items.length) return;
    const [item] = items.splice(index, 1);
    items.splice(target, 0, item);
    writeItems(items);
  }

  function removeItem(index: number) {
    if (!categoryDraft) return;
    writeItems(listedItems().filter((_, at) => at !== index));
  }

  function setItemName(index: number, value: string) {
    if (!categoryDraft) return;
    writeItems(listedItems().map((item, at) => {
      if (at !== index) return item;
      const key = Object.keys(item)[0];
      const body = { ...item[key] };
      if (value.trim()) body.name = value;
      else delete body.name;
      return { [key]: body };
    }));
  }

  function openBrowse() {
    browseDir = 'elements';
    pending = null;
    browse = true;
  }

  function backBrowse() {
    if (pending) {
      pending = null;
      return;
    }
    if (browseDir === 'elements') {
      browse = false;
      return;
    }
    browseDir = browseDir.split('/').slice(0, -1).join('/');
  }

  function addItem(entry: LibraryEntry, args: Record<string, string>) {
    if (!categoryDraft) return;
    const body: Record<string, string | number> = {};
    for (const [key, value] of Object.entries(args)) if (value) body[key] = value;
    writeItems([...listedItems(), { [entry.id]: body }]);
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

  function acceptCategory() {
    if (categoryIndex === null || !categoryDraft) return;
    const next = draft.toolbar.map((category, index) => index === categoryIndex ? tidy(categoryDraft!) : category);
    draft = { ...draft, toolbar: next };
    categoryIndex = null;
    categoryDraft = null;
    categoryNew = false;
  }

  function cancelCategory() {
    if (categoryNew && categoryIndex !== null) {
      draft = { ...draft, toolbar: draft.toolbar.filter((_, index) => index !== categoryIndex) };
    }
    categoryIndex = null;
    categoryDraft = null;
    categoryNew = false;
    browse = false;
    pending = null;
  }

  function removeStyle(index: number) {
    draft = { ...draft, styles: draft.styles.filter((_, at) => at !== index) };
  }

  function snapshot(): AppSettings {
    return copySettings(draft.params, draft.toolbar, draft.styles);
  }

  function confirm() {
    onapply(snapshot());
    open = false;
  }

  async function save() {
    if (saving) return;
    saving = true;
    fault = '';
    const next = snapshot();
    const stored = await onsave(next);
    saving = false;
    if (!stored) {
      fault = 'Enregistrement impossible.';
      return;
    }
    onapply(next);
    open = false;
  }

  function labelOf(choice: ParamChoice) {
    return askedElements.size > 1 || choice.element !== paramBase ? `${choice.element} · ${choice.key}` : choice.key;
  }

  function entryLabel(entry: LibraryEntry) {
    return (typeof entry.doc.name === 'string' && entry.doc.name) || entry.name || entry.type;
  }

  $effect(() => {
    if (open && !openedOnce) draft = copySettings(selected, toolbar, styles);
    openedOnce = open;
    categoryIndex = null;
    categoryDraft = null;
    categoryNew = false;
    browse = false;
    pending = null;
    paramBase = null;
    fault = '';
  });
</script>

<Modal title="Réglages" bind:open size="md">
  <div class="flex max-h-[70vh] flex-col gap-5 overflow-auto">
    <section class="flex flex-col gap-2">
      <h4 class="text-sm font-semibold">Paramètres par défaut</h4>
      {#if bases.length}
        <div class="bar">
          {#each bases as base (base)}
            <button type="button" class="tool" onclick={() => openParams(base)}>{base}</button>
          {/each}
        </div>
      {:else}
        <p class="text-sm">Aucun paramètre déclaré.</p>
      {/if}
    </section>
    <section class="flex flex-col gap-2">
      <h4 class="text-sm font-semibold">Barre d'éléments</h4>
      {#if draft.toolbar.length}
        <div class="cats">
          {#each draft.toolbar as category, index (`${index}:${category.name}`)}
            <div class="cat">
              <button type="button" class="tool name" onclick={() => openCategory(index)}>{category.name}</button>
              <button type="button" class="tool" aria-label="Monter" disabled={index === 0} onclick={() => moveCategory(index, -1)}>↑</button>
              <button type="button" class="tool" aria-label="Descendre" disabled={index === draft.toolbar.length - 1} onclick={() => moveCategory(index, 1)}>↓</button>
              <button type="button" class="tool" aria-label="Supprimer" onclick={() => removeCategory(index)}>×</button>
            </div>
          {/each}
        </div>
      {:else}
        <p class="text-sm">Aucune catégorie. La barre du schéma est vide.</p>
      {/if}
      <div class="bar">
        <button type="button" class="tool" onclick={addCategory}>Ajouter</button>
      </div>
    </section>
    {#if fault}<p class="text-sm text-red-700">{fault}</p>{/if}
  </div>
    <section class="flex flex-col gap-2">
      <h4 class="text-sm font-semibold">Styles</h4>
      {#if draft.styles.length}
        <div class="cats">
          {#each draft.styles as style, index (index)}
            <div class="cat">
              <StyleSwatch {style} />
              <button type="button" class="tool" aria-label="Supprimer" onclick={() => removeStyle(index)}>×</button>
            </div>
          {/each}
        </div>
      {:else}
        <p class="text-sm">Aucun style enregistré.</p>
      {/if}
    </section>
  {#snippet footer()}
    <Button color="alternative" disabled={saving} onclick={() => open = false}>Annuler</Button>
    <Button color="brand" disabled={saving} onclick={confirm}>OK</Button>
    <Button color="brand" disabled={saving} onclick={() => { void save(); }}>Sauver</Button>
  {/snippet}
</Modal>

<Modal
  title={categoryDraft?.name || 'Catégorie'}
  bind:open={() => categoryIndex !== null, (next) => { if (!next) cancelCategory(); }}
  size="md"
>
  {#if categoryDraft}
    <div class="flex max-h-[70vh] flex-col gap-3 overflow-auto">
      <Label>Nom
        <input class="field mt-1" value={categoryDraft.name} oninput={(event) => renameCategory(event.currentTarget instanceof HTMLInputElement ? event.currentTarget.value : '')} />
      </Label>
      <Label>Préfixe
        <input class="field mt-1" value={categoryDraft.prefix || ''} placeholder="arrow" oninput={(event) => setPrefix(event.currentTarget instanceof HTMLInputElement ? event.currentTarget.value : '')} />
      </Label>
      <Label>Varier
        <input class="field mt-1" value={varyText} placeholder="team, shape" oninput={(event) => setVary(event.currentTarget instanceof HTMLInputElement ? event.currentTarget.value : '')} />
      </Label>
      <div class="bar">
        <button type="button" class="tool" onclick={openBrowse}>Ajouter un élément</button>
        {#if categoryDraft.prefix && categoryDraft.items.length}
          <button type="button" class="tool" onclick={() => writeItems([])}>Tous les {categoryDraft.prefix}.*</button>
        {/if}
      </div>
      {#if !categoryDraft.items.length && (categoryDraft.prefix || categoryDraft.vary?.length)}
        <p class="text-sm">Liste vide{#if categoryDraft.prefix}: tous les {categoryDraft.prefix}.*{/if}{#if categoryDraft.vary?.length}, pour chaque {categoryDraft.vary.join(' × ')}{/if}.</p>
      {/if}
      {#if categoryTiles.length}
        <div class="icons">
          {#each categoryTiles as tile, index (`${tile.element}:${index}`)}
            <div class="icon">
              <span class="glyph" aria-hidden="true">{#if tile.preview}{@html tile.preview}{/if}</span>
              <input
                class="caption"
                aria-label="Libellé"
                placeholder={tile.fallback}
                value={tile.name}
                oninput={(event) => setItemName(index, event.currentTarget instanceof HTMLInputElement ? event.currentTarget.value : '')}
              />
              <div class="bar">
                <button type="button" class="tool" aria-label="Monter" disabled={index === 0} onclick={() => moveItem(index, -1)}>↑</button>
                <button type="button" class="tool" aria-label="Descendre" disabled={index === categoryTiles.length - 1} onclick={() => moveItem(index, 1)}>↓</button>
                <button type="button" class="tool" aria-label="Retirer" onclick={() => removeItem(index)}>×</button>
              </div>
              {#if !tile.entry}<span class="missing">Introuvable</span>{/if}
            </div>
          {/each}
        </div>
      {:else}
        <p class="text-sm">Aucun élément dans cette catégorie.</p>
      {/if}
    </div>
  {/if}
  {#snippet footer()}
    <Button color="alternative" onclick={cancelCategory}>Annuler</Button>
    <Button color="brand" onclick={acceptCategory}>OK</Button>
  {/snippet}
</Modal>

<Modal
  title={pending ? entryLabel(pending) : 'Ajouter un élément'}
  bind:open={() => browse, (next) => { if (!next) { browse = false; pending = null; } }}
  size="md"
>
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
    <div class="flex max-h-[70vh] flex-col gap-3 overflow-auto">
      {#if browseDir !== 'elements'}
        <div class="bar">
          <button type="button" class="tool" onclick={backBrowse}>Retour</button>
        </div>
      {/if}
      {#if browseFolders.length}
        <div class="bar">
          {#each browseFolders as folder (folder)}
            <button type="button" class="tool" onclick={() => browseDir = `${browseDir}/${folder}`}>{folder}</button>
          {/each}
        </div>
      {/if}
      {#if browseEntries.length}
        <div class="icons">
          {#each browseEntries as entry (entry.id)}
            <button type="button" class="icon pick" onclick={() => pickEntry(entry)}>
              <span class="glyph" aria-hidden="true">{#if libraryIcon(entry)}{@html libraryIcon(entry)}{/if}</span>
              <span class="caption">{entryLabel(entry)}</span>
            </button>
          {/each}
        </div>
      {:else if !browseFolders.length}
        <p class="text-sm">Aucun élément.</p>
      {/if}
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

<Modal
  title={paramBase || ''}
  bind:open={() => paramBase !== null, (next) => { if (!next) paramBase = null; }}
  size="sm"
>
  {#if paramBase}
    <div class="flex flex-col gap-3">
      {#each asked as choice (`${choice.element}/${choice.key}`)}
        <Label>{labelOf(choice)}
          <Select
            class="mt-1"
            placeholder=""
            value={draftParams[choice.element]?.[choice.key] || ''}
            items={[{ value: '', name: 'Défaut' }, ...choice.names.map(name => ({ value: name, name }))]}
            onchange={(event) => draftValue(choice.element, choice.key, event)}
          />
        </Label>
      {/each}
    </div>
  {/if}
  {#snippet footer()}
    <Button color="alternative" onclick={() => paramBase = null}>Annuler</Button>
    <Button color="brand" onclick={acceptParams}>OK</Button>
  {/snippet}
</Modal>

<style>
  .bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.12rem 0.28rem;
  }
  .cats {
    display: flex;
    flex-direction: column;
    gap: 0.28rem;
  }
  .cat {
    display: flex;
    align-items: center;
    gap: 0.28rem;
  }
  .tool {
    border: 1px solid var(--color-default-medium);
    border-radius: 0.3rem;
    background: var(--bg-subtle);
    padding: 0 0.45rem;
    min-height: 1.35rem;
    font-size: 0.75rem;
    line-height: 1.2;
    color: var(--color-heading);
  }
  .tool:hover { border-color: var(--color-default-strong); background: var(--hover-bg); }
  .tool:disabled { opacity: 0.4; }
  .tool.name { flex: 1 1 auto; text-align: left; }
  .field {
    width: 100%;
    border: 1px solid var(--color-default-medium);
    border-radius: 0.3rem;
    background: var(--bg-subtle);
    padding: 0.2rem 0.45rem;
    font-size: 0.85rem;
    color: var(--color-heading);
  }
  .icons {
    display: flex;
    flex-wrap: wrap;
    gap: 0.25rem;
    max-height: 60vh;
    overflow: auto;
  }
  .icon {
    position: relative;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.15rem;
    width: 6.4rem;
    border: 1px solid transparent;
    border-radius: 0;
    background: transparent;
    padding: 0.2rem;
    color: var(--color-heading);
  }
  .icon.pick { cursor: pointer; }
  .icon.pick:hover { border-color: var(--color-default-medium); }
  .glyph {
    position: relative;
    display: flex;
    width: 100%;
    height: 4rem;
    align-items: center;
    justify-content: center;
    overflow: hidden;
    background: #166534;
  }
  .glyph :global(svg) {
    position: absolute;
    inset: 0.45rem;
    display: block;
    width: calc(100% - 0.9rem);
    height: calc(100% - 0.9rem);
  }
  .caption {
    width: 100%;
    border: 0;
    background: transparent;
    font-size: 0.7rem;
    line-height: 1.1;
    text-align: center;
    color: var(--color-heading);
  }
  .missing { font-size: 0.65rem; color: var(--color-red-700, #b91c1c); }
</style>
