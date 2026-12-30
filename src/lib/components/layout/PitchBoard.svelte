<script lang="ts">
  import { Button } from 'flowbite-svelte';
  import { PlusOutline } from 'flowbite-svelte-icons';
  import { crisp } from '$lib/schema/crisp';
  import type { PitchStyle } from '$lib/schema/viewStyles';
  import ActionMenu from './ActionMenu.svelte';

  let {
    styles = [],
    current = '',
    previews = {},
    onselect,
    onadd,
    onedit,
    onremove
  }: {
    styles?: PitchStyle[];
    current?: string;
    previews?: Record<string, string>;
    onselect?: (name: string) => void;
    onadd?: () => void;
    onedit?: (name: string) => void;
    onremove?: (name: string) => void;
  } = $props();
</script>

<section class="board">
  <div class="head">
    <h3>Style</h3>
    <Button class="bar-icon" color="alternative" title="Ajouter" aria-label="Ajouter" onclick={() => onadd?.()}>
      <PlusOutline class="h-4 w-4" />
    </Button>
  </div>
  {#if styles.length}
    <div class="tiles">
      {#each styles as style (style.name)}
        <article class="tile" class:on={style.name === current}>
          <div class="menu">
            <ActionMenu label={`Actions ${style.name}`}>
              <button type="button" role="menuitem" onclick={() => onedit?.(style.name)}>Modifier</button>
              <button type="button" role="menuitem" data-danger onclick={() => onremove?.(style.name)}>Supprimer</button>
            </ActionMenu>
          </div>
          <button type="button" class="preview" use:crisp aria-label={`Aperçu ${style.name}`} style:background={style.around} onclick={() => onselect?.(style.name)}>
            {#if previews[style.name]}
              {@html previews[style.name]}
            {/if}
          </button>
          <button type="button" class="name" onclick={() => onselect?.(style.name)}>{style.name}</button>
        </article>
      {/each}
    </div>
  {:else}
    <p class="empty">Aucun style de terrain.</p>
  {/if}
</section>

<style>
  .board { margin-top: 0.65rem; }
  .head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    margin-bottom: 0.55rem;
  }
  h3 {
    margin: 0;
    font-size: 0.95rem;
    font-weight: 650;
  }
  .tiles {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(7.6rem, 1fr));
    gap: 0.65rem;
  }
  .tile {
    position: relative;
    display: flex;
    flex-direction: column;
    gap: 0.35rem;
    padding: 0.4rem;
    border: 1px solid var(--color-default);
    border-radius: 8px;
    background: var(--color-neutral-primary);
  }
  .tile.on {
    border-color: var(--color-brand);
    box-shadow: inset 0 0 0 1px var(--color-brand);
  }
  .menu {
    position: absolute;
    top: 0.28rem;
    right: 0.28rem;
    z-index: 1;
  }
  .menu :global(.bar-icon) {
    width: 1.55rem;
    height: 1.55rem;
    min-width: 1.55rem;
    min-height: 1.55rem;
  }
  .preview {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 100%;
    height: 9.4rem;
    padding: 0.55rem 0.45rem;
    border: 0;
    border-radius: 6px;
    background: var(--color-neutral-primary-soft);
    overflow: hidden;
    cursor: pointer;
  }
  .preview :global(svg) {
    display: block;
    width: auto;
    height: 100%;
    max-width: 100%;
  }
  .name {
    border: 0;
    background: transparent;
    color: inherit;
    font: inherit;
    font-size: 0.78rem;
    font-weight: 650;
    padding: 0 0.15rem 0.1rem;
    text-align: left;
    cursor: pointer;
  }
  .empty { margin: 0; color: var(--color-body); font-size: 0.8rem; }
</style>
