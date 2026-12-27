<script lang="ts">
  import { onMount } from 'svelte';
  import { addressPath } from '$lib/workspace/address';
  import { folderSlug } from '$lib/workspace/exerciseFile';
  import { findCategory } from '$lib/workspace/catalog';
  import { navArea, navChild, navCoach, navItem, navLeaf, seanceHeader, seasons, sessionTheme, themes, saveSlotBilan, updateSlot } from '$lib/workspace/state';
  import { canEdit } from '$lib/workspace/profiles';
  import { fillTemplate, readTemplate } from '$lib/workspace/templates';
  import { longFrenchDate } from '$lib/workspace/calendar';
  import { renderMarkdown } from '$lib/workspace/markdownHtml';
  import { bilanMarkdown } from '$lib/workspace/sheetFields';
  import { Alert, Button, Card, Heading, Input, Label, Modal, Select } from 'flowbite-svelte';
  import { CalendarMonthOutline, FileExportOutline, FlagOutline, PenOutline } from 'flowbite-svelte-icons';
  import ActionMenu from './ActionMenu.svelte';
  import MarkdownDialog from './MarkdownDialog.svelte';
  import type { ExportMenuControl } from './ExportMenu.svelte';

  let { exportControl = null }: { exportControl?: ExportMenuControl | null } = $props();

  let textOpen = $state(false);
  let dateOpen = $state(false);
  let principleOpen = $state(false);
  let slotDate = $state('');
  let slotSession = $state('');
  let slotError = $state('');
  let template = $state('');

  const planning = $derived($navArea === 'seasons');
  const principles = $derived($themes.flatMap(theme => theme.sessions.map(session => ({ value: session.id, name: `${theme.name} · ${session.name}` }))));
  const season = $derived($seasons.find(item => item.id === $navItem) ?? null);
  const category = $derived(findCategory(season, $navChild));
  const slot = $derived(category?.slots.find(item => item.date === $navLeaf) ?? null);
  const slots = $derived(planning ? (season?.categories.flatMap(item => item.slots).filter(item => item.session === $seanceHeader.id) ?? []) : []);
  const themeMarkdown = $derived($sessionTheme.markdown.trim() || ($sessionTheme.name ? `# ${$sessionTheme.name}` : ''));
  const shown = $derived.by(() => {
    const saved = ($seanceHeader.markdown || '').trim();
    if (saved) return $seanceHeader.markdown || '';
    const text = fillTemplate(template, {
      name: $seanceHeader.name,
      date: slots.map(item => item.date).filter(Boolean).join(', ') || $seanceHeader.date,
      trainer: '',
      sheet: $seanceHeader.sheet
    });
    return text.split('\n').filter(line => !/:\s*$/.test(line)).join('\n');
  });

  const phaseLabel = $derived($sessionTheme.name || $seanceHeader.phase);
  const principleLabel = $derived(headingOf($seanceHeader.markdown || '') || $seanceHeader.name);
  const caption = $derived([phaseLabel, principleLabel].filter(Boolean).join(' - '));
  const libraryPath = $derived.by(() => {
    const id = $seanceHeader.id;
    const theme = $themes.find(item => item.sessions.some(session => session.id === id));
    const session = theme?.sessions.find(item => item.id === id);
    if (!theme || !session) return '';
    return addressPath({
      door: 'repertoire',
      area: 'themes',
      item: folderSlug(theme.name) || theme.id,
      child: folderSlug(session.name) || session.id,
      exercise: '',
      coach: $navCoach
    });
  });
  const bilanText = $derived(bilanMarkdown(slot?.bilan || ''));
  const sectionText = $derived.by(() => {
    const saved = planning ? bilanText : ($seanceHeader.markdown || '');
    const index = saved.search(/^##\s+/m);
    return index < 0 ? '' : saved.slice(index).trim();
  });
  const editorText = $derived(bilanMarkdown(slot?.bilan || ''));
  const menuVisible = $derived($canEdit || (exportControl?.items?.length ?? 0) > 0);

  function headingOf(markdown: string): string {
    return /(?:^|\n)#\s+(.+)/.exec(markdown)?.[1].trim() || '';
  }

  onMount(() => {
    void readTemplate('principle').then(text => { template = text; });
  });

  function startEdit() {
    textOpen = true;
  }

  async function saveText(markdown: string): Promise<string | void> {
    const error = await saveSlotBilan(markdown);
    return error || undefined;
  }

  function openDate() {
    slotDate = $navLeaf;
    slotSession = $seanceHeader.id;
    slotError = '';
    dateOpen = true;
  }

  function openPrinciple() {
    slotDate = $navLeaf;
    slotSession = $seanceHeader.id;
    slotError = '';
    principleOpen = true;
  }

  async function saveDate() {
    slotError = (await updateSlot(slotDate, $seanceHeader.id)) || '';
    if (!slotError) dateOpen = false;
  }

  async function savePrinciple() {
    slotError = (await updateSlot($navLeaf, slotSession)) || '';
    if (!slotError) principleOpen = false;
  }
</script>

{#if planning && $navLeaf}
  <Card size="xl" class="p-6">
    <div class="mb-3 flex items-start justify-between gap-2">
      <Heading tag="h2" class="text-xl">{longFrenchDate($navLeaf)}</Heading>
      {#if menuVisible}
        <ActionMenu>
          {#if $canEdit}
            <button type="button" role="menuitem" onclick={openDate}>
              <CalendarMonthOutline class="h-4 w-4 shrink-0" />
              Modifier la date
            </button>
            <button type="button" role="menuitem" onclick={openPrinciple}>
              <FlagOutline class="h-4 w-4 shrink-0" />
              Modifier le principe de référence
            </button>
            <button type="button" role="menuitem" onclick={startEdit}>
              <PenOutline class="h-4 w-4 shrink-0" />
              Modifier le bilan
            </button>
          {/if}
          {#each exportControl?.items ?? [] as item (item.key)}
            <button type="button" role="menuitem" onclick={() => exportControl?.run(item.name, item.format, item.orientation)}>
              <FileExportOutline class="h-4 w-4 shrink-0" />
              {item.label}
            </button>
          {/each}
        </ActionMenu>
      {/if}
    </div>
    {#if caption}
      {#if libraryPath}
        <a href={libraryPath} class="caption-link mb-4 inline-block text-base font-normal">{caption}</a>
      {:else}
        <p class="mb-4 text-base font-normal">{caption}</p>
      {/if}
    {/if}
    {#if sectionText}
      <div class="session-md">{@html renderMarkdown(sectionText)}</div>
    {/if}
  </Card>
{:else}
  <div class="flex items-center justify-between gap-2">
    <Heading tag="h2" class="text-xl">Phase</Heading>
  </div>
  <Card size="xl" class="mb-4 p-6">
    <div class="session-md">{@html renderMarkdown(themeMarkdown)}</div>
  </Card>

  <Heading tag="h2" class="text-xl">Principe</Heading>
  <Card size="xl" class="p-6">
    <div class="session-md">{@html renderMarkdown(shown)}</div>
  </Card>
{/if}

<MarkdownDialog title="Modifier le bilan" value={editorText} bind:open={textOpen} onsave={saveText} />

<Modal title="Modifier la date" bind:open={dateOpen} size="md">
  <form id="slot-date-form" class="space-y-3" onsubmit={(event) => { event.preventDefault(); void saveDate(); }}>
    <Label>Date <Input class="mt-1" type="date" bind:value={slotDate} /></Label>
    {#if slotError}<Alert color="red">{slotError}</Alert>{/if}
  </form>
  {#snippet footer()}
    <Button color="alternative" onclick={() => { dateOpen = false; }}>Annuler</Button>
    <Button color="brand" type="submit" form="slot-date-form">Sauver</Button>
  {/snippet}
</Modal>

<Modal title="Modifier le principe de référence" bind:open={principleOpen} size="md">
  <form id="slot-principle-form" class="space-y-3" onsubmit={(event) => { event.preventDefault(); void savePrinciple(); }}>
    <Label>Principe
      <Select class="mt-1" bind:value={slotSession} items={principles} />
    </Label>
    {#if slotError}<Alert color="red">{slotError}</Alert>{/if}
  </form>
  {#snippet footer()}
    <Button color="alternative" onclick={() => { principleOpen = false; }}>Annuler</Button>
    <Button color="brand" type="submit" form="slot-principle-form">Sauver</Button>
  {/snippet}
</Modal>

<style>
  .caption-link { color: inherit; }
  .caption-link:hover { color: var(--color-fg-brand); }
  .session-md { font-size: 0.975rem; line-height: 1.5; }
  .session-md :global(h1) { margin: 0 0 0.75rem; font-size: 1.15rem; font-weight: 700; }
  .session-md :global(h2) { margin: 0.9rem 0 0.3rem; font-size: 1rem; font-weight: 650; }
  .session-md :global(p) { margin: 0.35rem 0; }
  .session-md :global(ul) { margin: 0.25rem 0 0.6rem; padding-left: 1.15rem; list-style: disc; }
  .session-md :global(li) { margin: 0.12rem 0; }
</style>
