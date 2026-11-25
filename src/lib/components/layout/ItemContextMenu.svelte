<script lang="ts">
  let {
    x,
    y,
    canAdd = false,
    canRemove = false,
    canGroup = false,
    canUngroup = false,
    ungroupTitle = '',
    lockLabel = '',
    background = false,
    onadd,
    onremove,
    ondelete,
    onclone,
    ongroup,
    onungroup,
    onlock,
    onstyles
  }: {
    x: number;
    y: number;
    canAdd?: boolean;
    canRemove?: boolean;
    canGroup?: boolean;
    canUngroup?: boolean;
    ungroupTitle?: string;
    lockLabel?: string;
    /** Clic sur le fond : seule l’entrée des styles du schéma. */
    background?: boolean;
    onadd: () => void;
    onremove: () => void;
    ondelete: () => void;
    onclone: () => void;
    ongroup: () => void;
    onungroup: () => void;
    onlock?: () => void;
    onstyles?: () => void;
  } = $props();

  let node = $state<HTMLDivElement | null>(null);
  let left = $state<number | null>(null);
  let top = $state<number | null>(null);

  $effect(() => {
    x;
    y;
    const box = node?.getBoundingClientRect();
    if (!box) return;
    left = Math.max(8, Math.min(x, window.innerWidth - box.width - 8));
    top = Math.max(8, Math.min(y, window.innerHeight - box.height - 8));
  });
</script>

<div class="menu" style:left="{(left ?? x)}px" style:top="{(top ?? y)}px" bind:this={node} role="menu" tabindex="-1" onpointerdown={(event) => event.stopPropagation()} oncontextmenu={(event) => event.preventDefault()}>
  {#if background}
    <button type="button" role="menuitem" onclick={onstyles}>Styles du schéma…</button>
  {:else}
  {#if canAdd}
    <button type="button" role="menuitem" onclick={onadd}>Ajouter un point</button>
  {/if}
  {#if canRemove}
    <button type="button" role="menuitem" onclick={onremove}>Enlever un point</button>
  {/if}
  {#if lockLabel}
    <button type="button" role="menuitem" onclick={onlock}>{lockLabel}</button>
  {/if}
  <button type="button" role="menuitem" onclick={ondelete}>Supprimer</button>
  <button type="button" role="menuitem" onclick={onclone}>Clone</button>
  {#if canGroup}
    <button type="button" role="menuitem" onclick={ongroup}>Grouper</button>
  {/if}
  {#if canUngroup}
    <button type="button" role="menuitem" onclick={onungroup} title={ungroupTitle || undefined} disabled={Boolean(ungroupTitle)}>Dégrouper</button>
  {/if}
  {/if}
</div>

<style>
  .menu {
    position: fixed;
    z-index: 80;
    min-width: 11rem;
    padding: 0.25rem;
    border: 1px solid var(--color-default-medium);
    border-radius: 0.5rem;
    background: var(--color-neutral-primary);
    box-shadow: 0 8px 20px rgba(15, 23, 42, 0.16);
  }
  button {
    display: block;
    width: 100%;
    border: 0;
    border-radius: 0.35rem;
    background: transparent;
    padding: 0.4rem 0.55rem;
    color: var(--color-heading);
    font-size: 0.875rem;
    text-align: left;
    cursor: pointer;
  }
  button:hover:not(:disabled) { background: var(--color-neutral-secondary-medium); }
  button:disabled { color: var(--color-body); cursor: default; }
</style>
