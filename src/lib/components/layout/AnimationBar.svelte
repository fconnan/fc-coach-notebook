<script lang="ts">
  import { PauseOutline, PlayOutline, RefreshOutline } from 'flowbite-svelte-icons';

  let {
    phases,
    phase,
    playing,
    onphase,
    onreset,
    ontoggle
  }: {
    phases: { name: string }[];
    phase: number;
    playing: boolean;
    onphase: (index: number) => void;
    onreset: () => void;
    ontoggle: () => void;
  } = $props();

  function fieldValue(event: Event): string {
    const target = event.currentTarget;
    return target instanceof HTMLSelectElement ? target.value : '';
  }
</script>

<div class="schema-bar">
  {#if phases.length}
    <select class="bar-select" aria-label="Phase" value={String(phase)} onchange={(event) => onphase(Number(fieldValue(event)))}>
      {#each phases as item, index (item.name + index)}
        <option value={String(index)}>{item.name}</option>
      {/each}
    </select>
  {/if}
  <button type="button" class="bar-btn" disabled={!phases.length} onclick={onreset}>
    <RefreshOutline class="bar-icon" /> Reset
  </button>
  <button type="button" class="bar-btn" disabled={!phases.length} title={phases.length ? undefined : 'Ce schéma n’a pas d’animation'} onclick={ontoggle}>
    {#if playing}
      <PauseOutline class="bar-icon" /> Pause
    {:else}
      <PlayOutline class="bar-icon" /> Lire
    {/if}
  </button>
</div>

<style>
  .schema-bar {
    display: flex;
    flex-shrink: 0;
    align-items: center;
    gap: 0.4rem;
    background: var(--color-neutral-primary);
    border-top: 1px solid var(--color-default-medium);
    padding: 0.4rem 0.55rem;
  }
  .bar-select,
  .bar-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    height: 1.9rem;
    border: 1px solid color-mix(in srgb, var(--color-heading) 12%, transparent);
    border-radius: 999px;
    background: var(--color-neutral-primary);
    padding: 0 0.8rem;
    color: var(--color-heading);
    font-size: 0.75rem;
    font-weight: 600;
    letter-spacing: 0.01em;
    line-height: 1;
    box-shadow: 0 1px 2px rgba(15, 23, 42, 0.08);
    cursor: pointer;
    transition: transform 0.12s ease, box-shadow 0.12s ease, border-color 0.12s ease;
  }
  .bar-btn { gap: 0.35rem; }
  .bar-btn :global(.bar-icon) { width: 0.9rem; height: 0.9rem; }
  .bar-btn:disabled {
    color: var(--color-body);
    box-shadow: none;
    cursor: default;
  }
  .bar-select:hover,
  .bar-btn:hover:not(:disabled) {
    border-color: #166534;
    box-shadow: 0 4px 10px rgba(15, 23, 42, 0.12);
    transform: translateY(-1px);
  }
</style>
