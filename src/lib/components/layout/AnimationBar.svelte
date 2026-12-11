<script lang="ts">
  import { Button } from 'flowbite-svelte';
  import { BackwardStepOutline, PauseOutline, PlayOutline } from 'flowbite-svelte-icons';

  let {
    time,
    duration,
    playing,
    onseek,
    onreset,
    ontoggle
  }: {
    time: number;
    duration: number;
    playing: boolean;
    onseek: (time: number) => void;
    onreset: () => void;
    ontoggle: () => void;
  } = $props();

  const canPlay = $derived(duration > 0);
  const clock = $derived(`${time.toFixed(1)} s`);

  function fieldValue(event: Event): string {
    const target = event.currentTarget;
    return target instanceof HTMLSelectElement || target instanceof HTMLInputElement ? target.value : '';
  }
</script>

<div class="schema-bar">
  <Button class="bar-icon" color="alternative" disabled={!canPlay} aria-label={playing ? 'Pause' : 'Lire'} title={canPlay ? (playing ? 'Pause' : 'Lire') : 'Ce schéma n’a pas d’animation'} onclick={ontoggle}>
    {#if playing}
      <PauseOutline class="h-4 w-4" />
    {:else}
      <PlayOutline class="h-4 w-4" />
    {/if}
  </Button>
  <Button class="bar-icon" color="alternative" disabled={!canPlay} aria-label="Début" title="Début" onclick={onreset}>
    <BackwardStepOutline class="h-4 w-4" />
  </Button>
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
    gap: 0.5rem;
    background: #f3f4f6;
    color: #1f2937;
    padding: 0.35rem 0.5rem;
  }
  :global(html.dark) .schema-bar {
    background: #1f2937;
    color: #f3f4f6;
  }
  .bar-range {
    flex: 1 1 auto;
    min-width: 3rem;
    accent-color: currentColor;
  }
  .clock {
    flex: none;
    min-width: 2.8rem;
    font-size: 0.75rem;
    font-variant-numeric: tabular-nums;
  }
</style>
