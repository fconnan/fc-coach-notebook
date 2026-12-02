<script lang="ts">
  import type { Snippet } from 'svelte';
  import { tick } from 'svelte';
  import { get } from 'svelte/store';
  import { pageWide, setPageWide, sideLock } from '$lib/schema/chrome';
  import SplitPane from './SplitPane.svelte';

  let {
    caption = '',
    unsaved = false,
    status = '',
    alarm = false,
    yaml = true,
    schema = true,
    schemaLabel = 'Schéma',
    onyaml,
    onschema,
    onsave,
    onclose,
    canSave = false,
    saving = false,
    filled = false,
    onfill,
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
    schemaLabel?: string;
    onyaml?: () => void;
    onschema?: () => void;
    onsave?: () => void;
    onclose?: () => void;
    canSave?: boolean;
    saving?: boolean;
    filled?: boolean;
    onfill?: () => void;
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

  function pressNormal() {
    if (!filled && !get(pageWide)) return;
    void redistribute(() => {
      if (filled) onfill?.();
      setPageWide(false);
    });
  }

  function pressWide() {
    if (!filled && get(pageWide)) return;
    void redistribute(() => {
      if (filled) onfill?.();
      setPageWide(true);
    });
  }

  function pressFill() {
    if (filled) return;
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
  <div class="toolbar">
    <button
      type="button"
      class="pane view"
      aria-pressed={yaml}
      aria-label={yaml ? (schema ? 'Masquer le YAML' : 'YAML') : 'Afficher le YAML'}
      title={yaml ? (schema ? 'Masquer le YAML' : 'YAML') : 'Afficher le YAML'}
      onclick={pressYaml}
    >
      <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
        <path d="M8.5 8 5 12l3.5 4M15.5 8 19 12l-3.5 4" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>
      </svg>
    </button>
    <button
      type="button"
      class="pane view"
      aria-pressed={schema}
      aria-label={schema ? (yaml ? `Masquer ${schemaLabel}` : schemaLabel) : `Afficher ${schemaLabel}`}
      title={schema ? (yaml ? `Masquer ${schemaLabel}` : schemaLabel) : `Afficher ${schemaLabel}`}
      onclick={pressSchema}
    >
      {#if schemaLabel === 'Propriétés'}
        <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
          <rect x="3.5" y="4.5" width="17" height="15" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.6"/>
          <path d="M15 4.5v15" stroke="currentColor" stroke-width="1.6"/>
          {#if schema}<rect x="15.7" y="5.3" width="4" height="13.4" fill="currentColor" opacity="0.28"/>{/if}
        </svg>
      {:else}
        <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
          <path d="M15.4 4.8 19.2 8.6 9.6 18.2 4 20 5.8 14.4Z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>
          <path d="M13.3 6.9 17.1 10.7" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>
        </svg>
      {/if}
    </button>
    <span class="caption">{caption}{#if unsaved && caption}*{/if}</span>
    {#if status}<span class="status" class:alarm>{status}</span>{/if}
    <div class="tools">
      {#if schema && palette}{@render palette()}{/if}
      {#if schema && properties}{@render properties()}{/if}
      <button type="button" class="pane" aria-pressed={!filled && !$pageWide} aria-label="Normal" title="Normal" onclick={pressNormal}>
        <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
          <path d="M3.5 12h4M10.2 12l-2.7-2.6M10.2 12l-2.7 2.6M20.5 12h-4M13.8 12l2.7-2.6M13.8 12l2.7 2.6" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>
        </svg>
      </button>
      <button type="button" class="pane" aria-pressed={!filled && $pageWide} aria-label="Élargi" title="Élargi" onclick={pressWide}>
        <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
          <path d="M9 12H3M3 12l3-3M3 12l3 3M15 12h6M21 12l-3-3M21 12l-3 3" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>
        </svg>
      </button>
      <button type="button" class="pane" aria-pressed={filled} aria-label="Agrandi" title="Agrandi" onclick={pressFill}>
        <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
          <path d="M9 4.5H4.5V9M15 4.5h4.5V9M9 19.5H4.5V15M15 19.5h4.5V15" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>
        </svg>
      </button>
      <span class="sep"></span>
      {#if schema && print}{@render print()}{/if}
      {#if onsave}
        <button type="button" class="pane" aria-label="Sauver" title="Sauver" disabled={!canSave || saving} onclick={() => onsave?.()}>
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
            <path d="M5 4.5h11.2L19.5 8v11.5H5v-15Z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>
            <path d="M8 4.5V9h7V4.5M8 19.5v-5h8v5" fill="none" stroke="currentColor" stroke-width="1.6"/>
          </svg>
        </button>
      {/if}
      {#if onclose}
        <button type="button" class="pane" aria-label="Fermer" title="Fermer" onclick={() => onclose?.()}>
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
            <path d="M6 6l12 12M18 6 6 18" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>
          </svg>
        </button>
      {/if}
    </div>
  </div>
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
    gap: 0.15rem;
    min-height: 2.25rem;
    border-bottom: 1px solid var(--color-default-medium);
    background: var(--color-neutral-primary);
    padding: 0.2rem 0.45rem;
  }
  .caption {
    flex: 1 1 auto;
    min-width: 0;
    overflow: hidden;
    padding: 0 0.45rem;
    color: var(--color-heading);
    font-size: 0.8rem;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .status {
    flex: 0 1 auto;
    min-width: 0;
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
    gap: 0.15rem;
    margin-left: auto;
  }
  .pane {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 1.85rem;
    height: 1.85rem;
    border: 0;
    border-radius: 0;
    background: transparent;
    padding: 0;
    color: var(--color-heading);
    cursor: pointer;
  }
  .pane:disabled {
    opacity: 0.35;
    cursor: default;
  }
  .pane[aria-pressed="true"] {
    background: transparent;
    box-shadow: inset 0 0 0 1.5px var(--color-brand);
  }
  .pane svg { width: 18px; height: 18px; flex: 0 0 auto; }
  .sep {
    width: 1px;
    height: 1.1rem;
    margin: 0 0.2rem;
    background: var(--color-default-medium);
  }
</style>
