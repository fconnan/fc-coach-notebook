<script lang="ts">
  import { PauseOutline, PlayOutline, RefreshOutline } from 'flowbite-svelte-icons';

  let {
    steps,
    time,
    duration,
    playing,
    onstep,
    onseek,
    onreset,
    ontoggle
  }: {
    steps: { name: string; at: number }[];
    time: number;
    duration: number;
    playing: boolean;
    onstep: (index: number) => void;
    onseek: (time: number) => void;
    onreset: () => void;
    ontoggle: () => void;
  } = $props();

  const canPlay = $derived(duration > 0);
  const clock = $derived(`${time.toFixed(1)} s`);
  const stepIndex = $derived.by(() => {
    let index = -1;
    steps.forEach((item, i) => {
      if (item.at <= time + 1e-6) index = i;
    });
    return index;
  });

  function fieldValue(event: Event): string {
    const target = event.currentTarget;
    return target instanceof HTMLSelectElement || target instanceof HTMLInputElement ? target.value : '';
  }
</script>

<div class="schema-bar">
  <button type="button" class="bar-btn" disabled={!canPlay} title={canPlay ? undefined : 'Ce schéma n’a pas d’animation'} onclick={ontoggle}>
    {#if playing}
      <PauseOutline class="bar-icon" /> Pause
    {:else}
      <PlayOutline class="bar-icon" /> Lire
    {/if}
  </button>
  <button type="button" class="bar-btn" disabled={!canPlay && !steps.length} onclick={onreset}>
    <RefreshOutline class="bar-icon" /> Début
  </button>
  {#if steps.length}
    <select class="bar-select" aria-label="Temps" value={String(stepIndex)} onchange={(event) => onstep(Number(fieldValue(event)))}>
      {#each steps as item, index (item.name + index)}
        <option value={String(index)}>{item.name}</option>
      {/each}
    </select>
  {/if}
  <input
    class="bar-range"
    type="range"
    min="0"
    max={duration || 0}
    step="0.01"
    aria-label="Curseur de temps"
    value={time}
    disabled={!canPlay}
    oninput={(event) => onseek(Number(fieldValue(event)))}
  />
  <span class="clock">{clock}</span>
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
  .bar-range {
    flex: 1 1 auto;
    min-width: 4rem;
    accent-color: #166534;
  }
  .clock {
    flex: none;
    min-width: 3.2rem;
    color: var(--color-body);
    font-size: 0.75rem;
    font-variant-numeric: tabular-nums;
  }
</style>
