<script lang="ts">
  import type { Snippet } from 'svelte';
  import { onMount } from 'svelte';
  import { navArea, navItem, navLeaf, seanceHeader, seasons, sessionTheme, themes, saveSessionMarkdown, updateSlot } from '$lib/workspace/state';
  import { fillTemplate, readTemplate } from '$lib/workspace/templates';
  import { longFrenchDate } from '$lib/workspace/calendar';
  import { renderMarkdown } from '$lib/workspace/markdownHtml';
import { Alert, Button, Card, Heading, Input, Label, Modal, Select } from 'flowbite-svelte';
import MarkdownDialog from './MarkdownDialog.svelte';

export type SessionActions = { edit: () => void; changeSlot: () => void };

let { registerActions, toolbar }: { registerActions?: (actions: SessionActions) => void; toolbar?: Snippet } = $props();

  let textOpen = $state(false);
  let slotOpen = $state(false);
  let slotDate = $state('');
  let slotSession = $state('');
  let slotError = $state('');
  let template = $state('');

  const planning = $derived($navArea === 'seasons');
  const principles = $derived($themes.flatMap(theme => theme.sessions.map(session => ({ value: session.id, name: `${theme.name} · ${session.name}` }))));
  const season = $derived($seasons.find(item => item.id === $navItem) ?? null);
  const slots = $derived(planning ? (season?.categories.flatMap(category => category.slots).filter(slot => slot.session === $seanceHeader.id) ?? []) : []);
  const themeMarkdown = $derived($sessionTheme.markdown.trim() || ($sessionTheme.name ? `# ${$sessionTheme.name}` : ''));
  const shown = $derived.by(() => {
    const saved = ($seanceHeader.markdown || '').trim();
    if (saved) return $seanceHeader.markdown || '';
    const text = fillTemplate(template, {
      name: $seanceHeader.name,
      phase: $seanceHeader.phase,
      principle: $seanceHeader.principle,
      means: $seanceHeader.means,
      date: slots.map(slot => slot.date).filter(Boolean).join(', ') || $seanceHeader.date,
      trainer: '',
      sheet: $seanceHeader.sheet
    });
    return text.split('\n').filter(line => !/:\s*$/.test(line)).join('\n');
  });

  onMount(() => {
    void readTemplate('principle').then(text => { template = text; });
  });

  function startEdit() {
    textOpen = true;
  }

  async function saveText(markdown: string): Promise<string | void> {
    const ok = await saveSessionMarkdown(markdown);
    return ok ? undefined : 'Enregistrement impossible.';
  }

  function openSlot() {
    slotDate = $navLeaf;
    slotSession = $seanceHeader.id;
    slotError = '';
    slotOpen = true;
  }

async function saveSlot() {
  slotError = (await updateSlot(slotDate, slotSession)) || '';
  if (!slotError) slotOpen = false;
}

$effect(() => {
  registerActions?.({ edit: startEdit, changeSlot: openSlot });
});
</script>

{#if planning && $navLeaf}
  <div class="mb-3 flex items-center justify-between gap-2">
    <Heading tag="h2" class="text-xl">{longFrenchDate($navLeaf)}</Heading>
    {#if toolbar}{@render toolbar()}{/if}
  </div>
  <Heading tag="h2" class="text-xl">Phase</Heading>
{:else}
  <div class="flex items-center justify-between gap-2">
    <Heading tag="h2" class="text-xl">Phase</Heading>
    {#if toolbar}{@render toolbar()}{/if}
  </div>
{/if}
<Card size="xl" class="mb-4 p-6">
  <div class="session-md">{@html renderMarkdown(themeMarkdown)}</div>
</Card>

<Heading tag="h2" class="text-xl">Principe</Heading>
<Card size="xl" class="p-6">
  <div class="session-md">{@html renderMarkdown(shown)}</div>
</Card>

<MarkdownDialog title="Modifier le principe" value={shown} bind:open={textOpen} onsave={saveText} />

<Modal title="Changer la date ou le principe" bind:open={slotOpen} size="md">
  <form id="slot-form" class="space-y-3" onsubmit={(event) => { event.preventDefault(); void saveSlot(); }}>
    <Label>Date <Input class="mt-1" type="date" bind:value={slotDate} /></Label>
    <Label>Principe
      <Select class="mt-1" bind:value={slotSession} items={principles} />
    </Label>
    {#if slotError}<Alert color="red">{slotError}</Alert>{/if}
  </form>
  {#snippet footer()}
    <Button color="alternative" onclick={() => { slotOpen = false; }}>Annuler</Button>
    <Button color="brand" type="submit" form="slot-form">Sauver</Button>
  {/snippet}
</Modal>

<style>
  .session-md { font-size: 0.975rem; line-height: 1.5; }
  .session-md :global(h1) { margin: 0 0 0.75rem; font-size: 1.15rem; font-weight: 700; }
  .session-md :global(h2) { margin: 0.9rem 0 0.3rem; font-size: 1rem; font-weight: 650; }
  .session-md :global(p) { margin: 0.35rem 0; }
  .session-md :global(ul) { margin: 0.25rem 0 0.6rem; padding-left: 1.15rem; list-style: disc; }
  .session-md :global(li) { margin: 0.12rem 0; }
</style>
