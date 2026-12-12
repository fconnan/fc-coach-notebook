<script lang="ts">
  import {
    ArrowUpOutline,
    CircleMinusOutline,
    CirclePlusOutline,
    ClockOutline,
    CompressOutline,
    ExpandOutline,
    FileCloneOutline,
    FlagOutline,
    ForwardOutline,
    LinkBreakOutline,
    LinkOutline,
    LockOpenOutline,
    LockOutline,
    PaperPlaneOutline,
    TrashBinOutline
  } from 'flowbite-svelte-icons';
  import type { Component } from 'svelte';

  let { id }: { id: string } = $props();

  const icons: Record<string, Component> = {
    run: ArrowUpOutline,
    dribble: ForwardOutline,
    pass: PaperPlaneOutline,
    shoot: FlagOutline,
    'rekind-run': ArrowUpOutline,
    'rekind-dribble': ForwardOutline,
    'rekind-pass': PaperPlaneOutline,
    'rekind-shoot': FlagOutline,
    'chain-run': ArrowUpOutline,
    'chain-dribble': ForwardOutline,
    'chain-pass': PaperPlaneOutline,
    'chain-shoot': FlagOutline,
    meet: LinkOutline,
    'meet-off': ClockOutline,
    unbind: LinkBreakOutline,
    add: CirclePlusOutline,
    remove: CircleMinusOutline,
    lock: LockOutline,
    unlock: LockOpenOutline,
    delete: TrashBinOutline,
    clone: FileCloneOutline,
    group: CompressOutline,
    ungroup: ExpandOutline
  };

  const Icon = $derived(icons[id]);
  const chain = $derived(id.startsWith('chain-'));
</script>

{#snippet ball(off: boolean)}
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <circle cx="12" cy="12" r="7.5" fill="none" stroke="currentColor" stroke-width="2" />
    <path d="M12 4.5v15M5.2 8.2l13.6 7.6M5.2 15.8l13.6-7.6" fill="none" stroke="currentColor" stroke-width="1.4" />
    {#if off}<path d="M5 19 19 5" fill="none" stroke="currentColor" stroke-width="2" />{/if}
  </svg>
{/snippet}

<span class="mark" class:chain>
  {#if id === 'ball' || id === 'ball-off'}
    {@render ball(id === 'ball-off')}
  {:else if Icon}
    <Icon />
  {/if}
  {#if chain}
    <span class="more" aria-hidden="true"><CirclePlusOutline /></span>
  {/if}
</span>

<style>
  .mark {
    position: relative;
    display: grid;
    width: 1.15rem;
    height: 1.15rem;
    flex: none;
    place-items: center;
  }
  .mark :global(> svg) { width: 1.15rem; height: 1.15rem; }
  .more {
    position: absolute;
    right: -0.32rem;
    bottom: -0.28rem;
    display: grid;
    width: 0.72rem;
    height: 0.72rem;
    place-items: center;
    border-radius: 999px;
    background: var(--color-neutral-primary);
  }
  .more :global(svg) { width: 0.72rem; height: 0.72rem; }
</style>
