<script lang="ts">
  import {
    CircleMinusOutline,
    CirclePlusOutline,
    CompressOutline,
    ExpandOutline,
    FileCloneOutline,
    LockOpenOutline,
    LockOutline,
    MinimizeOutline,
    PaletteOutline,
    TrashBinOutline
  } from 'flowbite-svelte-icons';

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
    onstyles,
    onrecenter
  }: {
    x: number;
    y: number;
    canAdd?: boolean;
    canRemove?: boolean;
    canGroup?: boolean;
    canUngroup?: boolean;
    ungroupTitle?: string;
    lockLabel?: string;
    /** Clic sur le fond : styles du schéma et recentrage. */
    background?: boolean;
    onadd: () => void;
    onremove: () => void;
    ondelete: () => void;
    onclone: () => void;
    ongroup: () => void;
    onungroup: () => void;
    onlock?: () => void;
    onstyles?: () => void;
    onrecenter?: () => void;
  } = $props();

  let node = $state<HTMLDivElement | null>(null);
  let left = $state<number | null>(null);
  let top = $state<number | null>(null);

  const own = $derived(canAdd || canRemove);
  const unlocking = $derived(lockLabel.startsWith('Débloquer'));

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
    {#if onrecenter}
      <button type="button" role="menuitem" onclick={onrecenter}>
        <MinimizeOutline />
        <span class="label">Recentrer</span>
      </button>
    {/if}
    {#if onstyles}
      <button type="button" role="menuitem" onclick={onstyles}>
        <PaletteOutline />
        <span class="label">Styles du schéma…</span>
      </button>
    {/if}
  {:else}
    {#if own}
      <div class="group" role="group" aria-label="Objet">
        {#if canAdd}
          <button type="button" role="menuitem" onclick={onadd}>
            <CirclePlusOutline />
            <span class="label">Ajouter un point</span>
          </button>
        {/if}
        {#if canRemove}
          <button type="button" role="menuitem" onclick={onremove}>
            <CircleMinusOutline />
            <span class="label">Enlever un point</span>
          </button>
        {/if}
      </div>
      <div class="rule" role="separator"></div>
    {/if}
    <div class="group" role="group" aria-label="Page">
      {#if lockLabel}
        <button type="button" role="menuitem" onclick={onlock}>
          {#if unlocking}<LockOpenOutline />{:else}<LockOutline />{/if}
          <span class="label">{lockLabel}</span>
        </button>
      {/if}
      <button type="button" role="menuitem" onclick={ondelete} aria-keyshortcuts="Delete">
        <TrashBinOutline />
        <span class="label">Supprimer</span>
        <span class="kbd">Suppr</span>
      </button>
      <button type="button" role="menuitem" onclick={onclone} aria-keyshortcuts="c">
        <FileCloneOutline />
        <span class="label">Clone</span>
        <span class="kbd">C</span>
      </button>
      {#if canGroup}
        <button type="button" role="menuitem" onclick={ongroup}>
          <CompressOutline />
          <span class="label">Grouper</span>
        </button>
      {/if}
      {#if canUngroup}
        <button type="button" role="menuitem" onclick={onungroup} title={ungroupTitle || undefined} disabled={Boolean(ungroupTitle)}>
          <ExpandOutline />
          <span class="label">Dégrouper</span>
        </button>
      {/if}
    </div>
  {/if}
</div>

<style>
  .menu {
    position: fixed;
    z-index: 80;
    min-width: 14rem;
    padding: 0.25rem;
    border: 1px solid var(--color-default-medium);
    border-radius: 0.5rem;
    background: var(--color-neutral-primary);
    box-shadow: 0 8px 20px rgba(15, 23, 42, 0.16);
  }
  .group { display: flex; flex-direction: column; }
  .rule {
    height: 1px;
    margin: 0.2rem 0.35rem;
    background: var(--color-default-medium);
  }
  button {
    display: flex;
    width: 100%;
    align-items: center;
    gap: 0.5rem;
    border: 0;
    border-radius: 0.35rem;
    background: transparent;
    padding: 0.4rem 0.55rem;
    color: var(--color-heading);
    font-size: 0.875rem;
    text-align: left;
    cursor: pointer;
  }
  button :global(svg) { width: 1rem; height: 1rem; flex: none; }
  .label { flex: 1 1 auto; }
  .kbd {
    flex: none;
    color: var(--color-body);
    font-size: 0.75rem;
  }
  button:hover:not(:disabled) { background: var(--color-neutral-secondary-medium); }
  button:disabled { color: var(--color-body); cursor: default; }
</style>
