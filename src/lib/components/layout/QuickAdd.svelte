<script lang="ts">
  import { untrack } from 'svelte';
  import { get } from 'svelte/store';
  import { Alert, Button, Modal } from 'flowbite-svelte';
  import { CalendarMonthOutline, PlusOutline } from 'flowbite-svelte-icons';
  import { THEMES_DIR } from '$lib/workspace/catalog';
  import { preferExerciseSchema } from '$lib/workspace/exerciseDraft';
  import { account, accountThemes, viewedProfile } from '$lib/workspace/profiles';
  import { createPracticeIn, createSlotIn, editSeasonOnOpen, lastPrinciple, loadFolderMarkdown, openCreatedPractice, saveSessionMarkdown, seasons, themes } from '$lib/workspace/state';
  import { fillTemplate, readTemplate } from '$lib/workspace/templates';
  import ActionMenu from './ActionMenu.svelte';

  let practiceOpen = $state(false);
  let sessionOpen = $state(false);
  let principleId = $state('');
  let categoryPath = $state('');
  let sessionDate = $state('');
  let sessionPrinciple = $state('');
  let practiceDraft = $state('');
  let practiceReady = $state(false);
  let practiceHost = $state<HTMLDivElement | null>(null);
  let sessionDraft = $state('');
  let sessionBaseline = $state('');
  let sessionStored = $state(false);
  let sessionReady = $state(false);
  let sessionHost = $state<HTMLDivElement | null>(null);
  let practiceError = $state('');
  let sessionError = $state('');
  let saving = $state(false);
  let practiceToken = 0;
  let sessionToken = 0;

  const principles = $derived($themes.flatMap(theme => theme.sessions.map(session => ({
    id: session.id,
    label: `${theme.name} · ${session.name}`
  }))));
  /** Bibliothèque du compte connecté, même si un administrateur consulte un autre coach. */
  const ownPrinciples = $derived(($account && $viewedProfile && $account !== $viewedProfile ? $accountThemes : $themes).flatMap(theme => theme.sessions.map(session => ({
    id: session.id,
    label: `${theme.name} · ${session.name}`
  }))));
  const categories = $derived($seasons.flatMap(season => season.categories.map(category => ({
    path: `${season.id}/${category.id}`,
    label: `${season.name} · ${category.name}`,
    dates: category.slots.map(slot => slot.date)
  }))));

  let practiceArmed = false;
  let sessionArmed = false;

  $effect(() => {
    if (!practiceOpen) {
      practiceArmed = false;
      practiceReady = false;
      practiceToken += 1;
      return;
    }
    if (!practiceArmed) {
      practiceArmed = true;
      practiceError = '';
      practiceReady = false;
      principleId = preferredOwnPrinciple();
      void loadPracticeTemplate();
    } else if (!ownPrinciples.some(item => item.id === principleId)) {
      principleId = preferredOwnPrinciple();
    }
  });

  $effect(() => {
    if (!sessionOpen) {
      sessionArmed = false;
      sessionReady = false;
      sessionToken += 1;
      return;
    }
    if (!sessionArmed) {
      sessionArmed = true;
      sessionError = '';
      sessionDate = today();
      categoryPath = categories[0]?.path || '';
      sessionPrinciple = preferredPrinciple();
    } else {
      if (!categories.some(item => item.path === categoryPath)) categoryPath = categories[0]?.path || '';
      if (!principles.some(item => item.id === sessionPrinciple)) sessionPrinciple = preferredPrinciple();
    }
  });

  $effect(() => {
    const id = sessionPrinciple;
    if (!sessionOpen || !id) return;
    void loadSessionSheet(id);
  });

  function preferredPrinciple(): string {
    const known = lastPrinciple();
    return principles.some(item => item.id === known) ? known : (principles[0]?.id || '');
  }

  function preferredOwnPrinciple(): string {
    const known = lastPrinciple();
    return ownPrinciples.some(item => item.id === known) ? known : (ownPrinciples[0]?.id || '');
  }

  function today(): string {
    const date = new Date();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${date.getFullYear()}-${month}-${day}`;
  }

  async function loadPracticeTemplate() {
    const token = ++practiceToken;
    const source = await readTemplate('practice');
    if (token !== practiceToken || !practiceOpen) return;
    const filled = fillTemplate(source, { name: '' }).replace(/\n+$/, '');
    practiceDraft = `${filled || '# '}\n`;
    practiceReady = true;
  }

  function mountSheet(node: HTMLDivElement, started: string, assign: (text: string) => void, uri: string, fail: () => void) {
    let dead = false;
    let editor: { dispose: () => void; getModel: () => { dispose: () => void } | null; setPosition: (position: { lineNumber: number; column: number }) => void; focus: () => void } | null = null;
    void import('$lib/schema/monaco').then(monaco => {
      if (dead) return;
      editor = monaco.mountMarkdown(node, started, assign, uri);
      editor.setPosition({ lineNumber: 1, column: (started.split('\n')[0] || '').length + 1 });
      editor.focus();
    }).catch(fail);
    return () => {
      dead = true;
      editor?.getModel()?.dispose();
      editor?.dispose();
    };
  }

  $effect(() => {
    const node = practiceHost;
    if (!practiceOpen || !node) return;
    const started = untrack(() => practiceDraft);
    return mountSheet(node, started, text => { practiceDraft = text; }, 'file:///quick-practice/content.md', () => { practiceError = 'Éditeur indisponible'; });
  });

  $effect(() => {
    const node = sessionHost;
    if (!sessionOpen || !node) return;
    const started = untrack(() => sessionDraft);
    return mountSheet(node, started, text => { sessionDraft = text; }, 'file:///quick-session/content.md', () => { sessionError = 'Éditeur indisponible'; });
  });

  async function loadSessionSheet(id: string) {
    const token = ++sessionToken;
    sessionReady = false;
    const theme = get(themes).find(item => item.sessions.some(session => session.id === id));
    const session = theme?.sessions.find(item => item.id === id);
    let text = '';
    let stored = false;
    if (theme && session) {
      text = (await loadFolderMarkdown(`${THEMES_DIR}/${theme.id}/${session.folder}`)).replace(/\n+$/, '');
      stored = Boolean(text.trim());
    }
    if (!stored) {
      const template = await readTemplate('principle');
      text = fillTemplate(template, {
        name: session?.name || '',
        phase: theme?.name || '',
        principle: session?.name || '',
        means: ''
      }).replace(/\n+$/, '');
    }
    if (token !== sessionToken || !sessionOpen || sessionPrinciple !== id) return;
    sessionDraft = `${text || '# '}\n`;
    sessionBaseline = sessionDraft;
    sessionStored = stored;
    sessionReady = true;
  }

  function sameText(a: string, b: string): boolean {
    return a.replace(/\r\n/g, '\n').replace(/\n+$/, '') === b.replace(/\r\n/g, '\n').replace(/\n+$/, '');
  }

  async function savePractice() {
    if (!principleId || !ownPrinciples.some(item => item.id === principleId)) {
      practiceError = ownPrinciples.length ? 'Choisis un principe.' : 'Aucun principe dans ta bibliothèque.';
      return;
    }
    saving = true;
    practiceError = '';
    const result = await createPracticeIn(principleId, practiceDraft);
    if (result.error || !result.id) {
      saving = false;
      practiceError = result.error || 'Enregistrement impossible.';
      return;
    }
    practiceOpen = false;
    saving = false;
    preferExerciseSchema();
    await openCreatedPractice(principleId, result.id);
  }

  async function saveSession() {
    if (!categoryPath) {
      sessionError = 'Choisis une catégorie.';
      return;
    }
    if (!sessionDate) {
      sessionError = 'Indique une date.';
      return;
    }
    if (!sessionPrinciple) {
      sessionError = 'Choisis un principe.';
      return;
    }
    if (!sessionReady) return;
    const category = categories.find(item => item.path === categoryPath);
    if (category?.dates.includes(sessionDate)) {
      sessionError = 'Cette date existe déjà.';
      return;
    }
    saving = true;
    sessionError = '';
    if (!sessionStored || !sameText(sessionDraft, sessionBaseline)) {
      const saved = await saveSessionMarkdown(sessionDraft, sessionPrinciple);
      if (!saved) {
        saving = false;
        sessionError = 'Enregistrement impossible.';
        return;
      }
      sessionStored = true;
      sessionBaseline = sessionDraft;
    }
    const error = await createSlotIn(categoryPath, sessionDate, sessionPrinciple);
    saving = false;
    if (error) {
      sessionError = error;
      return;
    }
    editSeasonOnOpen.set(true);
    sessionOpen = false;
  }
</script>

<ActionMenu label="Ajouter">
  {#snippet icon()}
    <PlusOutline class="h-4 w-4" />
  {/snippet}
  <button type="button" role="menuitem" onclick={() => { practiceOpen = true; }}>
    <PlusOutline class="h-4 w-4 shrink-0" />
    Procédé
  </button>
  <button type="button" role="menuitem" onclick={() => { sessionOpen = true; }}>
    <CalendarMonthOutline class="h-4 w-4 shrink-0" />
    Séance
  </button>
</ActionMenu>

<Modal title="Nouveau procédé" bind:open={practiceOpen}>
  {#if practiceOpen}
    <div class="quick-form">
      <label class="field">Principe
        <select bind:value={principleId}>
          {#each ownPrinciples as item (item.id)}
            <option value={item.id}>{item.label}</option>
          {/each}
        </select>
      </label>
      {#if practiceReady}
        <div class="editor"><div class="sheet" bind:this={practiceHost}></div></div>
      {/if}
      {#if practiceError}<Alert color="red">{practiceError}</Alert>{/if}
    </div>
  {/if}
  {#snippet footer()}
    <Button color="alternative" disabled={saving} onclick={() => { practiceOpen = false; }}>Annuler</Button>
    <Button color="brand" disabled={saving || !practiceReady} onclick={() => { void savePractice(); }}>OK</Button>
  {/snippet}
</Modal>

<Modal title="Nouvelle séance" bind:open={sessionOpen}>
  {#if sessionOpen}
    <div class="quick-form">
      <label class="field">Catégorie
        <select bind:value={categoryPath}>
          {#each categories as item (item.path)}
            <option value={item.path}>{item.label}</option>
          {/each}
        </select>
      </label>
      <label class="field">Date
        <input type="date" bind:value={sessionDate} />
      </label>
      <label class="field">Principe
        <select bind:value={sessionPrinciple}>
          {#each principles as item (item.id)}
            <option value={item.id}>{item.label}</option>
          {/each}
        </select>
      </label>
      {#if sessionReady}
        <div class="editor"><div class="sheet" bind:this={sessionHost}></div></div>
      {/if}
      {#if sessionError}<Alert color="red">{sessionError}</Alert>{/if}
    </div>
  {/if}
  {#snippet footer()}
    <Button color="alternative" disabled={saving} onclick={() => { sessionOpen = false; }}>Annuler</Button>
    <Button color="brand" disabled={saving || !sessionReady} onclick={() => { void saveSession(); }}>OK</Button>
  {/snippet}
</Modal>

<style>
  .quick-form {
    display: flex;
    min-height: 0;
    flex: 1 1 auto;
    flex-direction: column;
    gap: 0.75rem;
  }
  .field {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
    font-size: 0.875rem;
    font-weight: 600;
  }
  .field :global(select),
  .field :global(input) {
    width: 100%;
    border: 1px solid var(--color-default-medium);
    border-radius: 0.5rem;
    background: var(--color-neutral-primary-soft);
    color: var(--color-heading);
    font: inherit;
    font-weight: 400;
    padding: 0.5rem 0.65rem;
  }
  .editor {
    display: flex;
    flex: 1 1 auto;
    flex-direction: column;
    min-height: 22rem;
  }
  .sheet {
    flex: 1 1 auto;
    height: min(60vh, 32rem);
    min-height: 0;
    overflow: hidden;
    border: 1px solid var(--color-default-medium);
    border-radius: 0.5rem;
  }
  @media (max-width: 639px) {
    :global(dialog:has(.quick-form) [data-part="body"]) {
      display: flex;
      flex-direction: column;
    }
    .editor { min-height: 0; }
    .sheet { height: auto; }
  }
</style>
