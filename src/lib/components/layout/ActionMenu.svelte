<script lang="ts">
  import type { Snippet } from 'svelte';
  import { Button } from 'flowbite-svelte';
  import { DotsHorizontalOutline } from 'flowbite-svelte-icons';

  let { children, label = 'Menu', icon }: { children: Snippet; label?: string; icon?: Snippet } = $props();

  let open = $state(false);
  let root = $state<HTMLDivElement | null>(null);
  let menuEl = $state<HTMLDivElement | null>(null);
  let box = $state({ top: 0, left: 0 });

  function place() {
    const button = root?.querySelector('button');
    const menu = menuEl;
    if (!button || !menu) return;
    const rect = button.getBoundingClientRect();
    const width = menu.offsetWidth;
    const height = menu.offsetHeight;
    const left = Math.max(8, Math.min(rect.right - width, window.innerWidth - width - 8));
    let top = rect.bottom + 4;
    if (top + height > window.innerHeight - 8) top = Math.max(8, rect.top - height - 4);
    box = { top, left };
  }

  function toggle(event: MouseEvent) {
    event.stopPropagation();
    if (open) {
      open = false;
      return;
    }
    window.dispatchEvent(new CustomEvent('fc-close-menus'));
    const rect = event.currentTarget instanceof HTMLElement ? event.currentTarget.getBoundingClientRect() : null;
    if (rect) box = { top: rect.bottom + 4, left: Math.max(8, rect.right - 208) };
    open = true;
  }

  function onMenuClick(event: MouseEvent) {
    event.stopPropagation();
    const target = event.target;
    if (target instanceof Element && target.closest('[role="menuitem"]')) open = false;
  }

  function away(event: MouseEvent) {
    const target = event.target;
    if (!(target instanceof Node) || root?.contains(target)) return;
    open = false;
  }

  $effect(() => {
    const closeOthers = () => { open = false; };
    window.addEventListener('fc-close-menus', closeOthers);
    return () => window.removeEventListener('fc-close-menus', closeOthers);
  });

  $effect(() => {
    if (!open) return;
    place();
    const frame = requestAnimationFrame(place);
    const close = () => { open = false; };
    window.addEventListener('scroll', close, true);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', close, true);
    };
  });
</script>

<svelte:window
  onclick={away}
  onkeydown={(event) => { if (event.key === 'Escape') open = false; }}
/>

<div class="relative" bind:this={root}>
  <Button class="bar-icon" color="alternative" aria-label={label} title={label} aria-expanded={open} aria-haspopup="menu" onclick={toggle}>
    {#if icon}{@render icon()}{:else}<DotsHorizontalOutline class="h-4 w-4" />{/if}
  </Button>
  {#if open}
    <div
      class="menu fixed z-50 min-w-52 rounded-lg border border-gray-200 bg-white py-1 shadow-lg dark:border-gray-700 dark:bg-gray-900"
      style:top="{box.top}px"
      style:left="{box.left}px"
      role="menu"
      bind:this={menuEl}
      onclick={onMenuClick}
    >
      {@render children()}
    </div>
  {/if}
</div>

<style>
  .menu :global([role="menuitem"]) {
    display: flex;
    width: 100%;
    align-items: center;
    gap: 0.5rem;
    padding: 0.5rem 0.75rem;
    border: 0;
    background: transparent;
    color: var(--color-heading);
    text-align: left;
    font: inherit;
    font-size: 0.875rem;
    line-height: 1.25rem;
    white-space: nowrap;
    cursor: pointer;
  }
  .menu :global([role="menuitem"]:disabled) {
    opacity: 0.45;
    cursor: default;
  }
  .menu :global([role="menuitem"]:hover:not(:disabled)) { background: #f3f4f6; }
  :global(.dark) .menu :global([role="menuitem"]:hover:not(:disabled)) { background: #1f2937; }
  .menu :global([role="menuitem"][data-danger]) { color: #dc2626; }
  :global(.dark) .menu :global([role="menuitem"][data-danger]) { color: #f87171; }
</style>
