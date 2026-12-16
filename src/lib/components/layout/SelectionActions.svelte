<script lang="ts">
  import ActionIcon from './ActionIcon.svelte';

  type Act = { id: string; label: string; group?: string; run: () => void };

  let { actions }: { actions: Act[] } = $props();

  const clusters = $derived.by(() => {
    const out: Act[][] = [];
    for (const action of actions) {
      const last = out.at(-1);
      const key = action.group || '';
      if (!last || (last[0]?.group || '') !== key) out.push([action]);
      else last.push(action);
    }
    return out;
  });
</script>

<div class="acts" data-act="1">
  {#each clusters as cluster, index (`${cluster[0]?.group || ''}-${index}`)}
    <div class="cluster" data-act="1">
      {#each cluster as action (action.id)}
        <button type="button" data-act="1" title={action.label} aria-label={action.label} onclick={() => action.run()}>
          <ActionIcon id={action.id} />
        </button>
      {/each}
    </div>
  {/each}
</div>

<style>
  .acts {
    position: absolute;
    z-index: 6;
    left: 50%;
    bottom: 0.55rem;
    display: flex;
    max-width: calc(100% - 0.8rem);
    align-items: center;
    gap: 0.45rem;
    transform: translateX(-50%);
    overflow-x: auto;
    pointer-events: auto;
  }
  .cluster {
    display: flex;
    flex: 0 0 auto;
    gap: 0.28rem;
    padding: 0.18rem;
    border: 5px solid color-mix(in srgb, var(--color-default-medium), solid);
    border-radius: 999px;
    background: color-mix(in srgb, var(--color-neutral-secondary-medium) 50%, transparent);
  }
  button {
    display: grid;
    width: 2.5rem;
    height: 2.5rem;
    flex: 0 0 auto;
    place-items: center;
    border: 1px solid var(--color-default-medium);
    border-radius: 999px;
    background: var(--color-neutral-primary);
    color: var(--color-heading);
    box-shadow: 0 4px 12px rgba(15, 23, 42, 0.18);
    cursor: pointer;
  }
  button:hover { background: var(--color-neutral-secondary-medium); }
</style>
