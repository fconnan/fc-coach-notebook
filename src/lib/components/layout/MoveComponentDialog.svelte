<script lang="ts">
  import { Alert, Button, Modal } from 'flowbite-svelte';

  let {
    open = $bindable(false),
    choices = [],
    onmove
  }: {
    open?: boolean;
    choices?: Array<{ id: string; label: string }>;
    onmove: (folder: string) => Promise<string | null>;
  } = $props();

  let target = $state('');
  let error = $state('');
  let saving = $state(false);

  $effect(() => {
    if (!open) return;
    error = '';
    target = choices[0]?.id || '';
  });

  async function confirm() {
    if (!target) {
      error = 'Choisis une catégorie.';
      return;
    }
    saving = true;
    error = '';
    const failed = await onmove(target);
    saving = false;
    if (failed) {
      error = failed;
      return;
    }
    open = false;
  }
</script>

<Modal title="Bouger" bind:open>
  {#if open}
    <div class="move-form">
      <label class="field">Catégorie
        <select bind:value={target}>
          {#each choices as item (item.id)}
            <option value={item.id}>{item.label}</option>
          {/each}
        </select>
      </label>
      {#if error}<Alert color="red">{error}</Alert>{/if}
    </div>
  {/if}
  {#snippet footer()}
    <Button color="alternative" disabled={saving} onclick={() => { open = false; }}>Annuler</Button>
    <Button color="brand" disabled={saving || !target} onclick={() => { void confirm(); }}>OK</Button>
  {/snippet}
</Modal>

<style>
  .move-form { display: flex; flex-direction: column; gap: 0.75rem; }
  .field { display: flex; flex-direction: column; gap: 0.25rem; font-size: 0.875rem; font-weight: 600; }
  .field :global(select) {
    width: 100%;
    border: 1px solid var(--color-default-medium);
    border-radius: 0.5rem;
    background: var(--color-neutral-primary-soft);
    color: var(--color-heading);
    font: inherit;
    font-weight: 400;
    padding: 0.5rem 0.65rem;
  }
</style>
