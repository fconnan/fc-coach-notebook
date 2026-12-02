<script lang="ts">
  import type { InspectorField } from './inspector';

  let {
    field,
    onfield
  }: {
    field: InspectorField;
    onfield: (id: string, value: string, live: boolean) => void;
  } = $props();

  const wide = $derived(field.wide || field.kind === 'tiles' || (field.kind === 'number' && field.live));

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
        <option value="">—</option>
        {#each field.options || [] as option (option.value)}
          <option value={option.value}>{option.label}</option>
        {/each}
      </select>
    {:else if field.kind === 'tiles'}
      <span class="grid">
        {#each field.options || [] as option (option.value)}
          <button type="button" class:on={option.value === field.value} aria-pressed={option.value === field.value} title={option.label || 'Défaut'} onclick={() => onfield(field.id, option.value, false)}>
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
  .color button.on,
  .grid button.on {
    border-color: var(--color-brand);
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
</style>
