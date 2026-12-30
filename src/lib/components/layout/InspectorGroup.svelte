<script lang="ts">
  import { browser } from '$app/environment';
  import InspectorField from './InspectorField.svelte';
  import type { InspectorGroup } from './inspector';

  let {
    group,
    onfield,
    onaction
  }: {
    group: InspectorGroup;
    onfield: (id: string, value: string, live: boolean) => void;
    onaction: (id: string) => void;
  } = $props();

  const storage = `fctactics.inspector.${group.id}`;
  let shut = $state(browser && sessionStorage.getItem(`fctactics.inspector.${group.id}`) === '1');

  function toggle() {
    shut = !shut;
    if (browser) sessionStorage.setItem(storage, shut ? '1' : '0');
  }
</script>

<section>
  {#if group.title}
    <button type="button" class="head" aria-expanded={!shut} onclick={toggle}>
      <span class="chev" class:shut aria-hidden="true"></span>
      <span>{group.title}</span>
    </button>
  {/if}
  {#if !group.title || !shut}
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
    margin-top: 0.65rem;
    border: 1px solid var(--color-default);
    border-radius: 8px;
    background: var(--color-neutral-primary);
    box-shadow: 0 1px 2px rgb(16 24 40 / 0.06);
    overflow: hidden;
  }
  .head {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    width: 100%;
    border: 0;
    background: var(--color-neutral-primary-soft);
    color: var(--color-heading);
    font-size: 0.78rem;
    font-weight: 650;
    text-align: left;
    padding: 0.5rem 0.75rem;
  }
  .head:hover { background: var(--color-neutral-secondary-soft); }
  section:has(.fields) .head,
  section:has(.actions) .head {
    border-bottom: 1px solid var(--color-default);
  }
  .chev {
    width: 0.4rem;
    height: 0.4rem;
    margin-top: -0.12rem;
    border-right: 2px solid currentColor;
    border-bottom: 2px solid currentColor;
    transform: rotate(45deg);
    flex: 0 0 auto;
  }
  .chev.shut {
    margin-top: 0;
    transform: rotate(-45deg);
  }
  .fields {
    display: grid;
    grid-template-columns: 1fr;
    gap: 0.5rem 0.75rem;
    align-items: center;
    padding: 0.7rem 0.75rem 0.75rem;
  }
  @container inspector (min-width: 20rem) {
    .fields {
      grid-template-columns: 1fr 1fr;
    }
    .fields :global(.wide) {
      grid-column: 1 / -1;
    }
  }
  .actions {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 0.4rem;
    padding: 0.15rem 0.75rem 0.75rem;
  }
  section:not(:has(.fields)) .actions { padding-top: 0.7rem; }
  section:has(.actions) .fields { padding-bottom: 0.2rem; }
  .actions button {
    border: 1px solid var(--color-default);
    border-radius: 6px;
    background: var(--color-neutral-primary);
    color: var(--color-heading);
    padding: 0.32rem 0.4rem;
    font-size: 0.72rem;
  }
  .actions button:disabled {
    opacity: 0.45;
  }
</style>
