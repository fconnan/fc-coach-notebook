<script lang="ts">
  import InspectorGroup from './InspectorGroup.svelte';
  import type { InspectorTab, InspectorTabId } from './inspector';
  import type { ShapeStyle } from '$lib/schema/shapeStyle';

  let {
    title = 'Fond',
    tabs = [],
    onfield,
    onaction,
    onswatch
  }: {
    title?: string;
    tabs?: InspectorTab[];
    onfield?: (id: string, value: string, live: boolean) => void;
    onaction?: (id: string) => void;
    onswatch?: (style: ShapeStyle) => void;
  } = $props();

  let tab = $state<InspectorTabId>('params');
  const current = $derived(tabs.find(item => item.id === tab) || tabs[0] || null);

  function send(id: string, value: string, live: boolean) {
    onfield?.(id, value, live);
  }
</script>

<aside class="inspector">
  <div class="bar">
    <p class="title">{title}</p>
    {#if tabs.length > 1}
      <div class="tabs" role="tablist">
        {#each tabs as item (item.id)}
          <button type="button" role="tab" aria-selected={current?.id === item.id} class:on={current?.id === item.id} onclick={() => tab = item.id}>{item.label}</button>
        {/each}
      </div>
    {:else if tabs[0]}
      <p class="only">{tabs[0].label}</p>
    {/if}
  </div>
  <div class="body">
    {#if current}
      {#each current.groups as group (group.id)}
        <InspectorGroup
          {group}
          onfield={send}
          onaction={(id) => onaction?.(id)}
          onswatch={(style) => onswatch?.(style)}
        />
      {/each}
      {#if !current.groups.length}
        <p class="empty">Rien à régler ici.</p>
      {/if}
    {/if}
  </div>
</aside>

<style>
  .inspector {
    display: flex;
    flex: 1 1 auto;
    flex-direction: column;
    min-width: 0;
    height: 100%;
    overflow: hidden;
    background: var(--color-neutral-primary);
    color: var(--color-heading);
    container: inspector / inline-size;
    font-size: 0.8rem;
  }
  .bar {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 0.05rem;
    padding: 0.3rem 0.5rem 0.1rem;
  }
  .title {
    margin: 0;
    font-size: 0.85rem;
    font-weight: 650;
  }
  .tabs {
    display: flex;
    width: 100%;
    gap: 0.05rem;
  }
  .tabs button,
  .only {
    border: 0;
    background: transparent;
    color: var(--color-body);
    padding: 0.12rem 0.3rem;
    font: inherit;
    font-size: 0.78rem;
  }
  .tabs button.on {
    color: var(--color-heading);
    box-shadow: inset 0 -2px 0 var(--color-brand);
  }
  .only {
    margin: 0;
  }
  .body {
    flex: 1 1 auto;
    min-height: 0;
    overflow: auto;
    padding: 0 0.5rem 0.45rem;
  }
  .empty {
    color: var(--color-body);
    font-size: 0.85rem;
  }
</style>
