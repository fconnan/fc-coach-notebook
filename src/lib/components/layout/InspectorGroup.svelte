<script lang="ts">
  import { browser } from '$app/environment';
  import StyleSwatch from './StyleSwatch.svelte';
  import InspectorField from './InspectorField.svelte';
  import type { InspectorGroup } from './inspector';
  import type { ShapeStyle } from '$lib/schema/shapeStyle';

  let {
    group,
    onfield,
    onaction,
    onswatch
  }: {
    group: InspectorGroup;
    onfield: (id: string, value: string, live: boolean) => void;
    onaction: (id: string) => void;
    onswatch: (style: ShapeStyle) => void;
  } = $props();

  const storage = `fctactics.inspector.${group.id}`;
  let shut = $state(browser && sessionStorage.getItem(`fctactics.inspector.${group.id}`) === '1');

  function toggle() {
    shut = !shut;
    if (browser) sessionStorage.setItem(storage, shut ? '1' : '0');
  }
</script>

<section>
  <button type="button" class="head" aria-expanded={!shut} onclick={toggle}>
    <span>{shut ? '▸' : '▾'}</span> {group.title}
  </button>
  {#if !shut}
    {#if group.swatches?.length}
      <div class="swatches">
        {#each group.swatches as swatch, index (`${swatch.label}-${index}`)}
          <button type="button" title={swatch.label} aria-label={swatch.label} onclick={() => onswatch(swatch.style)}>
            <StyleSwatch style={swatch.style} />
          </button>
        {/each}
      </div>
    {/if}
    {#if group.fields.length}
      <div class="fields">
        {#each group.fields as field (field.id)}
          <InspectorField {field} {onfield} />
        {/each}
      </div>
    {/if}
    {#if group.actions?.length}
      <div class="actions">
        {#each group.actions as action (action.id)}
          <button type="button" disabled={action.disabled} title={action.title || action.label} onclick={() => onaction(action.id)}>{action.label}</button>
        {/each}
      </div>
    {/if}
  {/if}
</section>

<style>
  section {
    border-bottom: 1px solid var(--color-default-medium);
    padding: 0 0 0.3rem;
  }
  .head {
    display: flex;
    gap: 0.3rem;
    width: 100%;
    border: 0;
    background: transparent;
    color: var(--color-heading);
    font-size: 0.78rem;
    font-weight: 650;
    text-align: left;
    padding: 0.28rem 0 0.15rem;
  }
  .fields {
    display: grid;
    grid-template-columns: 1fr;
    gap: 0.22rem 0.7rem;
    align-items: center;
  }
  @container inspector (min-width: 20rem) {
    .fields {
      grid-template-columns: 1fr 1fr;
    }
    .fields :global(.wide) {
      grid-column: 1 / -1;
    }
  }
  .swatches {
    display: flex;
    flex-wrap: wrap;
    gap: 0.25rem;
    margin: 0 0 0.3rem;
  }
  .swatches button {
    border: 1px solid var(--color-default-medium);
    border-radius: var(--radius-base);
    background: var(--color-neutral-primary);
    padding: 0.1rem;
  }
  .actions {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 0.25rem;
    margin-top: 0.3rem;
  }
  .actions button {
    border: 1px solid var(--color-default-medium);
    border-radius: var(--radius-base);
    background: var(--color-neutral-primary);
    color: var(--color-heading);
    padding: 0.18rem 0.3rem;
    font-size: 0.72rem;
  }
  .actions button:disabled {
    opacity: 0.45;
  }
</style>
