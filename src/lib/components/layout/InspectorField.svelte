<script lang="ts">
  import { onMount } from 'svelte';
  import { crisp } from '$lib/schema/crisp';
  import { DISPLAY_FACTORS } from '$lib/schema/parameters';
  import { groundColor, libraryFor, previewBox, previewDraw, previewTheme } from '$lib/schema/scene';
  import { settings, styledSession } from '$lib/schema/viewStyles';
  import { listToken, parseNumbers } from '$lib/schema/parameters';
  import type { InspectorField } from './inspector';
  import ColorPick from './ColorPick.svelte';

  let {
    field,
    onfield
  }: {
    field: InspectorField;
    onfield: (id: string, value: string, live: boolean) => void;
  } = $props();

  const wide = $derived(field.wide || field.kind === 'tiles' || field.kind === 'factor' || field.kind === 'numbers');
  const chosenNumbers = $derived(new Set(parseNumbers(field.value)));
  const numberCells = $derived.by(() => {
    const columns = field.columns && field.columns > 0 ? field.columns : 0;
    const rows = field.rows && field.rows > 0 ? field.rows : 0;
    if (!columns || !rows) return [] as number[];
    const out: number[] = [];
    for (let row = rows - 1; row >= 0; row -= 1) {
      for (let col = 0; col < columns; col += 1) out.push(row * columns + col + 1);
    }
    return out;
  });
  const chosenFactor = $derived.by(() => {
    const n = Number(field.value);
    return DISPLAY_FACTORS.find(step => Math.abs(step - (field.value ? n : 1)) < 0.001) ?? 1;
  });

  let card = $state<{ label: string; html: string; left: number; top: number; width: number; height: number } | null>(null);
  const thumbFill = $derived(previewDraw(styledSession($settings), previewTheme(undefined, libraryFor('', []), null)).fill);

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

  const whole = $derived(field.kind === 'number' && field.step === 1 && (field.id === 'param:lines' || field.id === 'look:lines'));

  function commit(event: Event) {
    const node = event.currentTarget;
    if (!(node instanceof HTMLInputElement) && !(node instanceof HTMLSelectElement)) return;
    const value = field.kind === 'number' ? node.value.replace(',', '.') : node.value;
    if (field.kind === 'number' && value !== '' && !(whole ? /^-?\d+$/ : /^-?\d+(?:\.\d+)?$/).test(value)) return;
    onfield(field.id, value, false);
  }

  function blockComma(event: KeyboardEvent) {
    if (field.kind !== 'number') return;
    if (event.key === ',' || event.key === 'Decimal') event.preventDefault();
    if (whole && (event.key === '.' || event.key === 'Decimal')) event.preventDefault();
  }

  function blockCommaInput(event: InputEvent) {
    if (field.kind !== 'number') return;
    if (event.data?.includes(',')) event.preventDefault();
    if (whole && event.data?.includes('.')) event.preventDefault();
  }

  function blockCommaPaste(event: ClipboardEvent) {
    if (field.kind !== 'number') return;
    const text = event.clipboardData?.getData('text') || '';
    if (text.includes(',')) event.preventDefault();
    if (whole && text.includes('.')) event.preventDefault();
  }

  function clearColor(event: MouseEvent) {
    event.preventDefault();
    event.stopPropagation();
    onfield(field.id, '', false);
  }

  function toggle(event: Event) {
    const node = event.currentTarget;
    if (!(node instanceof HTMLSelectElement) && !(node instanceof HTMLInputElement)) return;
    onfield(field.id, node.value, false);
  }

  function toggleNumber(number: number) {
    const next = new Set(chosenNumbers);
    if (next.has(number)) next.delete(number);
    else next.add(number);
    onfield(field.id, listToken([...next]), false);
  }
</script>

<!-- La couleur n’est pas dans un label : un label referme le sélecteur natif dans le même clic. -->
{#if field.kind === 'factor'}
  <div class="field factor">
    <span class="name">{field.label}</span>
    <span class="factors" role="radiogroup" aria-label={field.label}>
      {#each DISPLAY_FACTORS as step, index (step)}
        <button
          type="button"
          class:on={step === chosenFactor}
          style:width="{7 + index * 1.5}px"
          style:height="{7 + index * 1.5}px"
          aria-label={String(step)}
          aria-pressed={step === chosenFactor}
          title={String(step)}
          onclick={() => onfield(field.id, step === 1 ? '' : String(step), false)}
        ></button>
      {/each}
    </span>
  </div>
{:else if field.kind === 'numbers'}
  <div class="field numbers">
    <span class="name">{field.label}</span>
    <span class="cells" style:grid-template-columns="repeat({field.columns || 1}, 1.6rem)" role="group" aria-label={field.label}>
      {#each numberCells as number (number)}
        <button
          type="button"
          class:on={chosenNumbers.has(number)}
          aria-pressed={chosenNumbers.has(number)}
          aria-label={String(number)}
          onclick={() => toggleNumber(number)}
        >{number}</button>
      {/each}
    </span>
  </div>
{:else if field.kind === 'color'}
  <div class="field color-field">
    <span class="name">{field.label}</span>
    <span class="color">
      <ColorPick value={field.value} label={field.label} onpick={(color, live) => onfield(field.id, color, live)} />
      <button type="button" class:on={!field.value || field.inherited} onclick={clearColor}>Défaut</button>
    </span>
  </div>
{:else}
<label class="field" class:wide class:bool={field.kind === 'bool'} class:tiles={field.kind === 'tiles'}>
  {#if field.kind === 'bool'}
    {#if field.clear !== false}
      <select value={field.inherited || field.value === '' ? '' : field.value} onchange={toggle} aria-label={field.label}>
        <option value="">Défaut</option>
        <option value="true">Oui</option>
        <option value="false">Non</option>
      </select>
    {:else}
      <input type="checkbox" checked={field.value === 'true'} onchange={(event) => onfield(field.id, event.currentTarget.checked ? 'true' : 'false', false)} aria-label={field.label} />
    {/if}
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
            {#if option.preview}<span class="mini" use:crisp style:background={groundColor(option.preview) || thumbFill}>{@html option.preview}</span>{/if}
            <span class="caption">{option.label || 'Défaut'}</span>
          </button>
        {/each}
      </span>
    {:else}
      <input
        type="text"
        min={field.min}
        max={field.max}
        step={field.step}
        value={field.value}
        placeholder={field.placeholder || undefined}
        aria-label={field.label}
        inputmode={field.kind === 'number' ? (whole ? 'numeric' : 'decimal') : undefined}
        onchange={commit}
        onkeydown={(event) => { blockComma(event); if (event.key === 'Enter') commit(event); }}
        onbeforeinput={blockCommaInput}
        onpaste={blockCommaPaste}
      />
    {/if}
  {/if}
</label>
{/if}
{#if card}
  <div class="card" style:left="{card.left}px" style:top="{card.top}px" style:width="{card.width}px">
    <div class="card-preview" use:crisp style:height="{card.height}px" style:background={groundColor(card.html) || thumbFill}>{@html card.html}</div>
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
  .factor,
  .numbers {
    flex-direction: column;
    align-items: stretch;
    gap: 0.45rem;
  }
  .numbers .name {
    flex: none;
    width: 100%;
  }
  .cells {
    display: grid;
    gap: 0.2rem;
    justify-content: start;
  }
  .cells button {
    width: 1.6rem;
    height: 1.6rem;
    padding: 0;
    border: 1px solid var(--color-default-medium);
    border-radius: 2px;
    background: var(--color-neutral-primary);
    color: var(--color-heading);
    font: inherit;
    font-size: 0.68rem;
    cursor: pointer;
  }
  .cells button.on {
    border-color: var(--color-brand);
    background: #facc15;
    color: #111827;
  }
  .factor .name {
    flex: none;
    width: 100%;
  }
  .factors {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.15rem;
    width: 100%;
    min-height: 1.6rem;
  }
  .factors button {
    flex: 0 0 auto;
    padding: 0;
    border: 1.5px solid var(--color-heading);
    border-radius: 999px;
    background: transparent;
    cursor: pointer;
  }
  .factors button.on {
    background: var(--color-heading);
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
  .color {
    display: flex;
    flex: 1 1 auto;
    align-items: center;
    gap: 0.25rem;
    min-width: 0;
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
