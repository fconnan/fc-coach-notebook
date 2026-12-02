<script lang="ts">
  import { sameStyle, type ShapeStyle } from '$lib/schema/shapeStyle';
  import StyleSwatch from './StyleSwatch.svelte';

  let {
    styles,
    current = null,
    onapply,
    onchange
  }: {
    styles: ShapeStyle[];
    /** Style de l'objet sélectionné. Absent dans les réglages. */
    current?: ShapeStyle | null;
    onapply?: (style: ShapeStyle) => void;
    onchange: (styles: ShapeStyle[]) => void;
  } = $props();

  let marked = $state(-1);

  $effect(() => {
    if (marked >= styles.length) marked = styles.length - 1;
  });

  function pick(index: number, style: ShapeStyle) {
    marked = index;
    onapply?.(style);
  }

  function add() {
    if (!current) return;
    if (styles.some(item => sameStyle(item, current!))) {
      marked = styles.findIndex(item => sameStyle(item, current!));
      return;
    }
    marked = styles.length;
    onchange([...styles, { ...current }]);
  }

  function remove() {
    if (marked < 0) return;
    const next = styles.filter((_, index) => index !== marked);
    marked = Math.min(marked, next.length - 1);
    onchange(next);
  }

  function move(delta: number) {
    const target = marked + delta;
    if (marked < 0 || target < 0 || target >= styles.length) return;
    const next = [...styles];
    const [item] = next.splice(marked, 1);
    next.splice(target, 0, item);
    marked = target;
    onchange(next);
  }
</script>

<div class="list">
  {#if styles.length}
    <div class="tray">
      {#each styles as style, index (`${index}:${style.fill}:${style.stroke}:${style.dash}`)}
        <button type="button" class:on={index === marked} aria-label={`Style ${index + 1}`} aria-pressed={index === marked} onclick={() => pick(index, style)}>
          <StyleSwatch {style} />
        </button>
      {/each}
    </div>
  {:else}
    <p class="empty">Aucun style enregistré.</p>
  {/if}
  <div class="actions">
    {#if current}
      <button type="button" onclick={add}>Ajouter le style courant</button>
    {/if}
    <button type="button" disabled={marked < 0} onclick={remove}>Supprimer</button>
    <button type="button" disabled={marked <= 0} onclick={() => move(-1)}>Monter</button>
    <button type="button" disabled={marked < 0 || marked >= styles.length - 1} onclick={() => move(1)}>Descendre</button>
  </div>
</div>

<style>
  .list {
    display: flex;
    flex-direction: column;
    gap: 0.35rem;
  }
  .tray {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
    background: var(--bg-subtle);
    padding: 0.35rem;
  }
  .tray button {
    border: 0;
    padding: 0;
    background: transparent;
    line-height: 0;
  }
  .tray button.on {
    outline: 1px solid var(--color-brand);
    outline-offset: 1px;
  }
  .tray :global(.swatch) {
    width: 1.7rem;
    height: 1.35rem;
  }
  .empty {
    margin: 0;
    color: var(--color-body);
    font-size: 0.75rem;
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: 0.25rem;
  }
  .actions button {
    border: 1px solid var(--color-default-medium);
    border-radius: 2px;
    background: var(--color-neutral-primary);
    color: var(--color-heading);
    padding: 0.12rem 0.35rem;
    font-size: 0.72rem;
  }
  .actions button:disabled {
    opacity: 0.45;
  }
</style>
