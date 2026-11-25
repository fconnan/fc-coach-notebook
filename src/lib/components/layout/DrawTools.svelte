<script lang="ts">
  import type { DrawShape } from '$lib/editor/drawShapes';

  let {
    shapes = [],
    part = 'all' as 'all' | 'draw' | 'page',
    fittable = false,
    fitHome = true,
    oninsert,
    onfit,
    onzoom
  }: {
    shapes?: DrawShape[];
    /** `draw` : tracés. `page` : Fit Zoom. `all` : la barre unique de l’éditeur SVG. */
    part?: 'all' | 'draw' | 'page';
    /** Ajuster le viewBox. Réservé à l’éditeur de fichier SVG. */
    fittable?: boolean;
    /** Le cadrage montre déjà tous les objets : Fit Zoom reste masqué. */
    fitHome?: boolean;
    oninsert?: (kind: string) => void;
    onfit?: () => void;
    onzoom?: () => void;
  } = $props();

  const shapesOn = $derived(part !== 'page');
  const pageOn = $derived(part !== 'draw');
</script>

<div class="tools" class:bare={part !== 'all'}>
  {#if shapesOn}
    {#each shapes as shape (shape.kind)}
      <button type="button" title={shape.label} aria-label={shape.label} onclick={() => oninsert?.(shape.kind)}>
        {@render icon(shape.d)}
      </button>
    {/each}
    {#if fittable}
      <span class="sep"></span>
      <button type="button" title="Ajuster le viewBox" aria-label="Ajuster le viewBox" onclick={() => onfit?.()}>
        {@render icon('M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5M9 9h6v6H9z')}
      </button>
    {/if}
  {/if}
  {#if pageOn && onzoom && (part === 'page' || !fitHome)}
    <button type="button" class="zoom" title="Zoom pour voir tous les objets" onclick={() => onzoom?.()}>Fit Zoom</button>
  {/if}
</div>

{#snippet icon(d: string)}
  <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path {d} /></svg>
{/snippet}

<style>
  .tools {
    display: flex;
    flex-shrink: 0;
    align-items: center;
    gap: 0.35rem;
    overflow: auto;
    border-bottom: 1px solid var(--color-default-medium);
    background: var(--color-neutral-primary);
    padding: 0.12rem 0.3rem;
  }
  .tools button {
    position: relative;
    display: flex;
    flex-shrink: 0;
    align-items: center;
    justify-content: center;
    width: 1.9rem;
    height: 1.9rem;
    border: 1px solid color-mix(in srgb, var(--color-heading) 12%, transparent);
    border-radius: 0.6rem;
    background: var(--color-neutral-primary);
    padding: 0;
    color: var(--color-heading);
    box-shadow: 0 1px 2px rgba(15, 23, 42, 0.08);
    cursor: pointer;
    transition: transform 0.12s ease, box-shadow 0.12s ease, border-color 0.12s ease, color 0.12s ease;
  }
  .tools button:hover:not(:disabled) {
    border-color: #166534;
    color: #14532d;
    box-shadow: 0 4px 10px rgba(15, 23, 42, 0.12);
    transform: translateY(-1px);
  }
  .tools button.zoom {
    width: auto;
    height: 1.9rem;
    border-radius: 999px;
    margin-left: auto;
    padding: 0 0.8rem;
    font-size: 0.75rem;
    font-weight: 600;
    line-height: 1;
    white-space: nowrap;
  }
  .tools.bare {
    overflow: visible;
    border: 0;
    background: transparent;
    padding: 0;
  }
  .tools.bare button.zoom { margin-left: 0; }
  .sep {
    flex-shrink: 0;
    width: 1px;
    height: 1.2rem;
    margin: 0 0.15rem;
    background: var(--color-default-medium);
  }
</style>
