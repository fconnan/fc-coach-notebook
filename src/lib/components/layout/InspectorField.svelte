<script lang="ts">
  import { onMount } from 'svelte';
  import { groundColor, previewBox } from '$lib/schema/scene';
  import type { InspectorField } from './inspector';

  let {
    field,
    onfield
  }: {
    field: InspectorField;
    onfield: (id: string, value: string, live: boolean) => void;
  } = $props();

  const wide = $derived(field.wide || field.kind === 'tiles' || (field.kind === 'number' && field.live));

  let card = $state<{ label: string; html: string; left: number; top: number; width: number; height: number } | null>(null);

  function showCard(event: MouseEvent, label: string, html: string) {
    const node = event.currentTarget;
    if (!(node instanceof HTMLElement) || !html) return;
    const box = node.getBoundingClientRect();
    const fit = previewBox(html);
    const margin = 8;
    const labelHeight = 34;
    let width = fit.width * 16;
    let height = fit.height * 16;
    const roomW = window.innerWidth - margin * 2;
    const roomH = window.innerHeight - margin * 2 - labelHeight;
    const scale = Math.min(1, roomW / width, roomH / height);
    width *= scale;
    height *= scale;
    let left = box.right + margin;
    if (left + width > window.innerWidth - margin) left = Math.max(margin, box.left - width - margin);
    let top = box.top;
    if (top + height + labelHeight > window.innerHeight - margin) {
      top = Math.max(margin, window.innerHeight - height - labelHeight - margin);
    }
    card = { label, html, left, top, width, height };
  }

  function hideCard() {
    card = null;
  }

  onMount(() => {
    const hide = () => { card = null; };
    window.addEventListener('scroll', hide, true);
    return () => window.removeEventListener('scroll', hide, true);
  });

  function commit(event: Event) {
    const node = event.currentTarget;
    if (!(node instanceof HTMLInputElement) && !(node instanceof HTMLSelectElement)) return;
    onfield(field.id, node.value, false);
  }

  function live(event: Event) {
    const node = event.currentTarget;
    if (!(node instanceof HTMLInputElement)) return;
    onfield(field.id, node.value, true);
  }

  function toggle(event: Event) {
    const node = event.currentTarget;
    if (!(node instanceof HTMLInputElement)) return;
    onfield(field.id, node.checked ? 'true' : 'false', false);
  }
</script>

<label class="field" class:wide class:bool={field.kind === 'bool'} class:tiles={field.kind === 'tiles'}>
  {#if field.kind === 'bool'}
    <input type="checkbox" checked={field.value === 'true'} onchange={toggle} aria-label={field.label} />
    <span class="name">{field.label}</span>
  {:else}
    <span class="name">{field.label}</span>
    {#if field.kind === 'choice'}
      <select class:inherited={field.inherited} value={field.value} onchange={commit} aria-label={field.label}>
        {#if field.clear !== false}<option value="">—</option>{/if}
        {#each field.options || [] as option (option.value)}
          <option value={option.value}>{option.label}</option>
        {/each}
      </select>
    {:else if field.kind === 'tiles'}
      <span class="grid">
        {#each field.options || [] as option (option.value)}
          <button
            type="button"
            class:on={option.value === field.value}
            aria-pressed={option.value === field.value}
            title={option.label || 'Défaut'}
            onmouseenter={(event) => showCard(event, option.label || 'Défaut', option.preview || '')}
            onmouseleave={hideCard}
            onclick={() => onfield(field.id, option.value, false)}
          >
            {#if option.preview}<span class="mini">{@html option.preview}</span>{/if}
            <span class="caption">{option.label || 'Défaut'}</span>
          </button>
        {/each}
      </span>
    {:else if field.kind === 'color'}
      <span class="color">
        <input type="color" value={field.value || '#000000'} aria-label={field.label} oninput={live} />
        <button type="button" class:on={!field.value} onclick={() => onfield(field.id, '', false)}>Aucun</button>
      </span>
    {:else if field.kind === 'number' && field.live}
      <input
        type="range"
        min={field.min ?? 0}
        max={field.max ?? 1}
        step={field.step ?? 0.01}
        value={field.value || '0'}
        aria-label={field.label}
        oninput={live}
      />
    {:else}
      <input
        type={field.kind === 'number' ? 'number' : 'text'}
        min={field.min}
        max={field.max}
        step={field.step}
        value={field.value}
        placeholder={field.placeholder || undefined}
        aria-label={field.label}
        onchange={commit}
        onkeydown={(event) => { if (event.key === 'Enter') commit(event); }}
      />
    {/if}
  {/if}
</label>
{#if card}
  <div class="card" style:left="{card.left}px" style:top="{card.top}px" style:width="{card.width}px">
    <div class="card-preview" style:height="{card.height}px" style:background={groundColor(card.html) || undefined}>{@html card.html}</div>
    <div class="card-label">{card.label}</div>
  </div>
{/if}

<style>
  .field {
    display: flex;
    align-items: center;
    gap: 0.35rem;
    min-width: 0;
    margin: 0;
  }
  .name {
    flex: 0 0 5.6rem;
    min-width: 0;
    overflow: hidden;
    color: var(--color-body);
    font-size: 0.72rem;
    line-height: 1.2;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .bool .name {
    flex: 1 1 auto;
  }
  input[type='text'],
  input[type='number'],
  select {
    flex: 1 1 auto;
    width: 0;
    min-width: 0;
    box-sizing: border-box;
    height: 1.45rem;
    border: 1px solid var(--color-default-medium);
    border-radius: 2px;
    background: var(--color-neutral-primary);
    color: var(--color-heading);
    padding: 0 0.3rem;
    font: inherit;
    font-size: 0.75rem;
  }
  select.inherited {
    color: var(--color-body);
  }
  input[type='checkbox'] {
    margin: 0;
  }
  input[type='range'] {
    flex: 1 1 auto;
    width: 0;
    min-width: 0;
    margin: 0;
  }
  .color {
    display: flex;
    flex: 1 1 auto;
    align-items: center;
    gap: 0.25rem;
    min-width: 0;
  }
  input[type='color'] {
    width: 1.45rem;
    height: 1.25rem;
    padding: 0;
    border: 1px solid var(--color-default-medium);
    border-radius: 2px;
    background: transparent;
  }
  input[type='color']::-webkit-color-swatch-wrapper {
    padding: 1px;
  }
  input[type='color']::-webkit-color-swatch {
    border: 0;
    border-radius: 1px;
  }
  .color button {
    border: 1px solid var(--color-default-medium);
    border-radius: 2px;
    background: var(--color-neutral-primary);
    color: var(--color-heading);
    padding: 0 0.3rem;
    font-size: 0.68rem;
    line-height: 1.3rem;
  }
  .color button.on {
    border-color: var(--color-brand);
  }
  .grid button.on {
    border-color: var(--color-brand);
    border-width: 3px;
  }
  .tiles {
    flex-direction: column;
    align-items: stretch;
    gap: 0.15rem;
  }
  .tiles .name {
    flex: none;
    width: auto;
  }
  .grid {
    display: flex;
    flex: 1 1 auto;
    flex-wrap: wrap;
    gap: 0.3rem;
    min-width: 0;
  }
  .grid button {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.15rem;
    width: 4.2rem;
    border: 1px solid var(--color-default-medium);
    border-radius: 2px;
    background: var(--color-neutral-primary);
    color: var(--color-heading);
    padding: 0.2rem;
    font-size: 0.68rem;
    line-height: 1.15;
  }
  .caption {
    max-width: 100%;
    text-align: center;
    line-height: 1.15;
    overflow-wrap: anywhere;
  }
  .mini {
    display: block;
    width: 2.2rem;
    height: 2.2rem;
  }
  .mini :global(svg) {
    width: 100%;
    height: 100%;
  }
  .card {
    position: fixed;
    z-index: 40;
    border: 1px solid #e5e7eb;
    border-radius: 0.45rem;
    background: #f4f5f7;
    box-shadow: 0 8px 24px rgba(15, 23, 42, 0.12);
    pointer-events: none;
  }
  .card-preview {
    display: flex;
    align-items: center;
    justify-content: center;
    box-sizing: border-box;
    padding: 0.4rem;
  }
  .card-preview :global(svg) { width: 100%; height: 100%; }
  .card-label {
    border-top: 1px solid #e5e7eb;
    background: #fff;
    padding: 0.4rem 0.5rem;
    color: var(--color-heading);
    font-size: 0.75rem;
    text-align: center;
  }
  :global(html.dark) .card {
    border-color: #374151;
    background: #1f2937;
  }
  :global(html.dark) .card-label {
    border-top-color: #374151;
    background: #111827;
  }
</style>
