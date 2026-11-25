<script lang="ts">
  import { Button } from 'flowbite-svelte';
  import { chooseRefresh, refreshAsk } from '$lib/workspace/editorLeave';
</script>

{#if $refreshAsk}
  <div class="veil" role="presentation">
    <div class="dialog" role="dialog" aria-modal="true" aria-labelledby="refresh-title">
      <h2 id="refresh-title">Actualiser</h2>
      <p>Actualiser va perdre les modifications non enregistrées.</p>
      <div class="actions">
        <Button color="brand" onclick={() => chooseRefresh(true)}>Actualiser</Button>
        <Button color="alternative" onclick={() => chooseRefresh(false)}>Annuler</Button>
      </div>
    </div>
  </div>
{/if}

<style>
  .veil {
    position: fixed;
    z-index: 50;
    inset: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 1rem;
    background: rgba(15, 23, 42, 0.28);
  }
  .dialog {
    width: min(24rem, 100%);
    border: 1px solid var(--color-default-medium);
    border-radius: 0.6rem;
    background: var(--color-neutral-primary);
    box-shadow: 0 16px 40px rgba(15, 23, 42, 0.24);
    padding: 1rem 1.1rem 0.9rem;
  }
  h2 {
    margin: 0;
    color: var(--color-heading);
    font-size: 1rem;
    font-weight: 700;
  }
  p {
    margin: 0.7rem 0 0;
    color: var(--color-body);
    font-size: 0.875rem;
  }
  .actions {
    display: flex;
    justify-content: flex-end;
    gap: 0.5rem;
    margin-top: 1rem;
  }
</style>
