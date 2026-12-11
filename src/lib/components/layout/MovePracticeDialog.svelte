<script lang="ts">
  import { Alert, Button, Modal } from 'flowbite-svelte';
  import { moveExercise, openPrinciple, plannedUses, themes } from '$lib/workspace/state';

  let {
    open = $bindable(false),
    exerciseId = '',
    fromId = '',
    blocked = false,
    follow = false
  }: {
    open?: boolean;
    exerciseId?: string;
    fromId?: string;
    blocked?: boolean;
    follow?: boolean;
  } = $props();

  let target = $state('');
  let error = $state('');
  let saving = $state(false);

  const choices = $derived($themes.flatMap(theme => theme.sessions
    .filter(session => session.id !== fromId)
    .map(session => ({ id: session.id, label: `${theme.name} · ${session.name}` }))));
  const uses = $derived(open ? plannedUses(exerciseId, fromId) : 0);

  $effect(() => {
    if (!open) return;
    error = '';
    target = choices[0]?.id || '';
  });

  async function confirm() {
    if (blocked) return;
    if (!target) {
      error = 'Choisis un principe.';
      return;
    }
    saving = true;
    error = '';
    const failed = await moveExercise(exerciseId, target);
    saving = false;
    if (failed) {
      error = failed;
      return;
    }
    const next = target;
    open = false;
    if (follow) await openPrinciple(next);
  }
</script>

<Modal title="Déplacer vers…" bind:open>
  {#if open}
    <div class="move-form">
      {#if blocked}
        <Alert color="red">Sauve le procédé avant de le déplacer.</Alert>
      {:else}
        <label class="field">Principe
          <select bind:value={target}>
            {#each choices as item (item.id)}
              <option value={item.id}>{item.label}</option>
            {/each}
          </select>
        </label>
        {#if uses}
          <p class="note">Il sera retiré de {uses} séance{uses > 1 ? 's' : ''} planifiée{uses > 1 ? 's' : ''}.</p>
        {/if}
        {#if error}<Alert color="red">{error}</Alert>{/if}
      {/if}
    </div>
  {/if}
  {#snippet footer()}
    <Button color="alternative" disabled={saving} onclick={() => { open = false; }}>Annuler</Button>
    <Button color="brand" disabled={saving || blocked || !target} onclick={() => { void confirm(); }}>OK</Button>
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
  .note { margin: 0; font-size: 0.875rem; }
</style>
