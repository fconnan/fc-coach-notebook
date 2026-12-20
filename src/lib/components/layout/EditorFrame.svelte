<script lang="ts">
  import type { Snippet } from 'svelte';
  import { tick } from 'svelte';
  import { Button } from 'flowbite-svelte';
  import { CloseOutline, CodeOutline, ExpandOutline, FloppyDiskOutline, MinimizeOutline, RedoOutline, UndoOutline } from 'flowbite-svelte-icons';
  import { sideLock } from '$lib/schema/chrome';
  import ActionMenu from './ActionMenu.svelte';
  import SplitPane from './SplitPane.svelte';

  let {
    caption = '',
    unsaved = false,
    status = '',
    alarm = false,
    yaml = true,
    schema = true,
    sourceLabel = 'YAML',
    schemaLabel = 'Schéma',
    onyaml,
    onschema,
    onsave,
    onclose,
    canSave = false,
    saving = false,
    filled = false,
    onfill,
    onundo,
    onredo,
    canUndo = false,
    canRedo = false,
    bar = true,
    split,
    class: className = '',
    palette,
    properties,
    print,
    left,
    right
  }: {
    caption?: string;
    unsaved?: boolean;
    status?: string;
    alarm?: boolean;
    yaml?: boolean;
    schema?: boolean;
    sourceLabel?: string;
    schemaLabel?: string;
    onyaml?: () => void;
    onschema?: () => void;
    onsave?: () => void;
    onclose?: () => void;
    canSave?: boolean;
    saving?: boolean;
    filled?: boolean;
    onfill?: () => void;
    onundo?: () => void;
    onredo?: () => void;
    canUndo?: boolean;
    canRedo?: boolean;
    /** Faux : pas de barre de titre, les actions sont ailleurs. */
    bar?: boolean;
    /** Clé de position du partage YAML / volet droit. */
    split: string;
    class?: string;
    palette?: Snippet;
    properties?: Snippet;
    print?: Snippet;
    left: Snippet;
    right: Snippet;
  } = $props();

  let frameEl = $state<HTMLDivElement | null>(null);
  let portion = $state<number | null>(null);
  let share = $state(0);

  const yamlCaption = $derived(yaml && schema ? `Masquer le ${sourceLabel}` : `Afficher le ${sourceLabel}`);
  const schemaNoun = $derived(schemaLabel === 'Propriétés' ? 'les propriétés' : `le ${schemaLabel.toLowerCase()}`);
  const schemaCaption = $derived(schema && yaml ? `Masquer ${schemaNoun}` : schema ? schemaLabel : `Afficher ${schemaNoun}`);

  function pressYaml() {
    if (yaml && !schema) return;
    sideLock.set(null);
    onyaml?.();
  }

  function pressSchema() {
    if (schema && !yaml) return;
    sideLock.set(null);
    onschema?.();
  }

  function pressFill() {
    void redistribute(() => onfill?.());
  }

  function slotWidth(label: string): number {
    const slot = frameEl?.querySelector(`[aria-label="${label}"]`)?.closest('.slot');
    return slot instanceof HTMLElement ? slot.getBoundingClientRect().width : 0;
  }

  async function redistribute(apply: () => void) {
    const root = frameEl?.querySelector('.split');
    if (!(root instanceof HTMLElement)) {
      apply();
      return;
    }
    const before = root.getBoundingClientRect().width;
    const panes = root.querySelectorAll(':scope > .side');
    const yamlPane = panes[0];
    const deskPane = panes[1];
    const yamlW = yaml && yamlPane instanceof HTMLElement ? yamlPane.getBoundingClientRect().width : 0;
    const deskW = schema && deskPane instanceof HTMLElement ? deskPane.getBoundingClientRect().width : 0;
    const stage = frameEl?.querySelector('.schema-stage');
    const drawing = schema && stage instanceof HTMLElement && stage.getBoundingClientRect().width > 0;
    sideLock.set({ left: slotWidth('Replier la palette'), right: slotWidth('Replier les propriétés') });
    apply();
    await tick();
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const delta = root.getBoundingClientRect().width - before;
    if (!delta) {
      sideLock.set(null);
      return;
    }
    if (!yaml || !schema || !drawing) return;
    const y = Math.max(0, yamlW + delta / 2);
    const desk = Math.max(0, deskW + delta / 2);
    if (y + desk <= 0) return;
    portion = y / (y + desk);
    share += 1;
  }
</script>

<div class="frame {className}" bind:this={frameEl}>
  {#if bar}
  <div class="toolbar">
    <p class="caption">{caption}{#if unsaved && caption}*{/if}</p>
    {#if status}<p class="status" class:alarm>{status}</p>{/if}
    <div class="tools">
      {#if onsave}
        <Button class="bar-icon" color="brand" disabled={!canSave || saving} aria-label="Sauver" title="Sauver" onclick={() => onsave?.()}>
          <FloppyDiskOutline class="h-4 w-4" />
        </Button>
      {/if}
      <ActionMenu>
        {#if onundo}
          <button type="button" role="menuitem" disabled={!canUndo} onclick={() => onundo?.()}>
            <UndoOutline class="h-4 w-4 shrink-0" />
            Annuler
          </button>
        {/if}
        {#if onredo}
          <button type="button" role="menuitem" disabled={!canRedo} onclick={() => onredo?.()}>
            <RedoOutline class="h-4 w-4 shrink-0" />
            Rétablir
          </button>
        {/if}
        {#if onyaml}
          <button type="button" role="menuitem" disabled={yaml && !schema} onclick={pressYaml}>
            <CodeOutline class="h-4 w-4 shrink-0" />
            {yamlCaption}
          </button>
        {/if}
        {#if onschema}
          <button type="button" role="menuitem" disabled={schema && !yaml} onclick={pressSchema}>
            {schemaCaption}
          </button>
        {/if}
        {#if schema && palette}{@render palette()}{/if}
        {#if schema && properties}{@render properties()}{/if}
        {#if print}{@render print()}{/if}
        {#if onfill}
          <button type="button" role="menuitem" onclick={pressFill}>
            {#if filled}
              <MinimizeOutline class="h-4 w-4 shrink-0" />
              Réduire
            {:else}
              <ExpandOutline class="h-4 w-4 shrink-0" />
              Agrandi
            {/if}
          </button>
        {/if}
      </ActionMenu>
      {#if onclose}
        <Button class="bar-icon" color="alternative" aria-label="Fermer" title="Fermer" onclick={() => onclose?.()}>
          <CloseOutline class="h-4 w-4" />
        </Button>
      {/if}
    </div>
  </div>
  {/if}
  <SplitPane view={split} {left} {right} {portion} {share} solo={yaml && schema ? null : yaml ? 'left' : 'right'} class="grow" />
</div>

<style>
  .frame {
    display: flex;
    flex-direction: column;
    min-width: 0;
    min-height: 0;
    height: 100%;
    overflow: hidden;
    border: 1px solid var(--color-default-medium);
    border-radius: var(--radius-base);
    background: var(--color-neutral-primary);
  }
  .frame :global(.grow) {
    flex: 1 1 auto;
    min-height: 0;
  }
  .toolbar {
    display: flex;
    flex-shrink: 0;
    align-items: center;
    gap: 0.75rem;
    min-height: 2.25rem;
    border-bottom: 1px solid var(--color-default-medium);
    background: var(--color-neutral-primary);
    padding: 0.35rem 0.5rem;
  }
  .caption {
    flex: 1 1 auto;
    min-width: 0;
    margin: 0;
    overflow: hidden;
    color: var(--color-heading);
    font-size: 0.875rem;
    font-weight: 500;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .status {
    flex: 0 1 auto;
    min-width: 0;
    margin: 0;
    overflow: hidden;
    color: var(--color-body);
    font-size: 0.75rem;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .status.alarm { color: #b91c1c; }
  .tools {
    display: flex;
    flex-shrink: 0;
    align-items: center;
    gap: 0.5rem;
    margin-left: auto;
  }
</style>
