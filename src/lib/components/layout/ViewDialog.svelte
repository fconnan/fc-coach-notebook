<script lang="ts">
  import { Button, Modal } from 'flowbite-svelte';
  import type { LibraryEntry } from '$lib/schema/types';
  import SchemaPreview from './SchemaPreview.svelte';

  let {
    open = $bindable(false),
    turn = 0,
    tilt = 0,
    source = '',
    library = [],
    element = false,
    elementId = '',
    exerciseId = '',
    at = '',
    onok
  }: {
    open?: boolean;
    turn?: number;
    tilt?: number;
    source?: string;
    library?: LibraryEntry[];
    element?: boolean;
    elementId?: string;
    exerciseId?: string;
    at?: string;
    onok: (pose: { turn: number; tilt: number }) => void;
  } = $props();

  let draftTurn = $state(0);
  let draftTilt = $state(0);
  let wasOpen = false;

  $effect(() => {
    if (open && !wasOpen) {
      draftTurn = turn;
      draftTilt = tilt;
    }
    wasOpen = open;
  });

  function stepTurn(delta: number) {
    draftTurn = (((draftTurn + delta) % 360) + 360) % 360;
  }

  function setTilt(value: number) {
    if (!Number.isFinite(value)) return;
    draftTilt = Math.min(60, Math.max(0, Math.round(value)));
  }

  function accept() {
    onok({ turn: draftTurn, tilt: draftTilt });
    open = false;
  }
</script>

<Modal class="style-dialog" title="Vue" bind:open size="xl">
  <div class="layout">
    <div class="form">
      <section class="block">
        <h3>Pivot</h3>
        <div class="body">
          <label class="metric">
            <span class="name">Angle</span>
            <span class="pair">
              <button type="button" class="step" aria-label="Quart de tour à gauche" onclick={() => stepTurn(-90)}>−</button>
              <input type="text" readonly value="{draftTurn}°" aria-label="Pivot" />
              <button type="button" class="step" aria-label="Quart de tour à droite" onclick={() => stepTurn(90)}>+</button>
            </span>
          </label>
        </div>
      </section>
      <section class="block">
        <h3>Perspective</h3>
        <div class="body">
          <label class="metric">
            <span class="name">Inclinaison</span>
            <span class="pair">
              <button type="button" class="step" aria-label="Diminuer la perspective" disabled={draftTilt <= 0} onclick={() => setTilt(draftTilt - 1)}>−</button>
              <input type="number" min="0" max="60" step="1" value={draftTilt} aria-label="Perspective" oninput={(event) => setTilt(Number(event.currentTarget.value))} />
              <button type="button" class="step" aria-label="Augmenter la perspective" disabled={draftTilt >= 60} onclick={() => setTilt(draftTilt + 1)}>+</button>
            </span>
          </label>
          <input class="range" type="range" min="0" max="60" step="1" value={draftTilt} aria-label="Perspective" oninput={(event) => setTilt(Number(event.currentTarget.value))} />
        </div>
      </section>
    </div>
    <div class="board">
      <section class="shelf">
        <h3>Aperçu</h3>
        <div class="stage">
          {#if open}
            <SchemaPreview {at} {exerciseId} {element} {elementId} {source} {library} fitted pageTurn={draftTurn} pageTilt={draftTilt} onfooter={() => {}} />
          {/if}
        </div>
      </section>
    </div>
  </div>
  {#snippet footer()}
    <Button color="alternative" onclick={() => open = false}>Annuler</Button>
    <Button color="brand" onclick={accept}>OK</Button>
  {/snippet}
</Modal>

<style>
  :global(dialog.style-dialog) {
    display: flex;
    flex-direction: column;
    height: min(44rem, calc(100vh - 2.5rem));
    max-height: calc(100vh - 2rem);
  }
  :global(dialog.style-dialog [data-part="body"]) {
    display: flex;
    flex: 1 1 auto;
    flex-direction: column;
    min-height: 0;
  }
  .layout {
    display: grid;
    grid-template-columns: minmax(16rem, 22rem) minmax(0, 1fr);
    gap: 0.85rem;
    flex: 1 1 auto;
    min-height: 0;
    height: 100%;
    align-items: stretch;
  }
  .form, .board, .shelf {
    display: flex;
    flex-direction: column;
    min-width: 0;
    min-height: 0;
  }
  .form, .board { gap: 0.8rem; }
  .shelf { flex: 1 1 auto; gap: 0.4rem; }
  .block {
    display: flex;
    flex-direction: column;
    overflow: hidden;
    border: 1px solid color-mix(in srgb, #166534 24%, var(--color-default-medium));
    border-radius: 0.85rem;
    background: var(--color-neutral-primary);
    box-shadow: 0 1px 2px rgba(15, 23, 42, 0.06);
  }
  .block h3, .shelf h3 {
    margin: 0;
    color: var(--color-heading);
    font-size: 0.95rem;
    font-weight: 700;
    letter-spacing: 0.01em;
  }
  .block h3 {
    padding: 0.5rem 0.85rem;
    border-bottom: 1px solid color-mix(in srgb, #166534 28%, transparent);
    background: color-mix(in srgb, #166534 14%, var(--color-neutral-primary));
  }
  .body {
    display: flex;
    flex-direction: column;
    gap: 0.7rem;
    padding: 0.75rem 0.85rem 0.9rem;
  }
  .metric {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.6rem;
    color: var(--color-heading);
    font-size: 0.8rem;
  }
  .pair {
    display: flex;
    align-items: center;
    gap: 0.45rem;
  }
  .pair input {
    width: 4.4rem;
    border: 1px solid var(--color-default-medium);
    border-radius: 0.35rem;
    background: var(--bg-subtle);
    color: var(--color-heading);
    padding: 0.25rem 0.4rem;
    text-align: center;
  }
  .step {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 1.7rem;
    height: 1.7rem;
    border: 1px solid var(--color-default-medium);
    border-radius: 0.4rem;
    background: var(--color-neutral-primary);
    color: var(--color-heading);
    font-size: 1rem;
    font-weight: 650;
    line-height: 1;
    cursor: pointer;
  }
  .step:hover:not(:disabled) { border-color: #166534; color: #14532d; }
  .step:disabled { opacity: 0.4; cursor: default; }
  .range {
    width: 100%;
    accent-color: #166534;
    cursor: pointer;
  }
  .stage {
    display: flex;
    flex: 1 1 auto;
    min-height: 16rem;
    overflow: hidden;
    border: 1px solid var(--color-default-medium);
    border-radius: 0.7rem;
    background: #166534;
  }
  .stage :global(.schema) {
    display: flex;
    flex: 1 1 auto;
    flex-direction: column;
    width: 100%;
    height: 100%;
    min-height: 0;
    border: 0;
    background: transparent;
  }
  .stage :global(.pitch),
  .stage :global(.board) {
    flex: 1 1 auto;
    min-width: 0;
    min-height: 0;
  }
  .stage :global(.pitch) { display: flex; }
  .stage :global(.lens) {
    min-width: 0;
    min-height: 0;
  }
</style>
