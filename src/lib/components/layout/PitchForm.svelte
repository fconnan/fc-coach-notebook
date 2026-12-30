<script lang="ts">
  import { RefreshOutline } from 'flowbite-svelte-icons';
  import ColorPick from './ColorPick.svelte';
  import type { PitchFormHeld, PitchFormKey, PitchFormModel } from './pitchForm';

  let {
    inherit = false,
    value,
    bands = true,
    held = {},
    onchange,
    onbands,
    onhold
  }: {
    inherit?: boolean;
    value: PitchFormModel;
    bands?: boolean;
    held?: PitchFormHeld;
    onchange: (patch: Partial<PitchFormModel>) => void;
    onbands?: (on: boolean) => void;
    onhold?: (key: PitchFormKey, hold: boolean) => void;
  } = $props();

  function locked(key: PitchFormKey): boolean {
    return inherit && held[key] === true;
  }

  function toggleHold(key: PitchFormKey) {
    onhold?.(key, !locked(key));
  }
</script>

{#snippet hold(key: PitchFormKey)}
  {#if inherit}
    <button
      type="button"
      class="hold"
      class:on={!locked(key)}
      aria-pressed={!locked(key)}
      title="Défaut"
      aria-label="Défaut"
      onclick={() => toggleHold(key)}
    >
      <RefreshOutline class="h-4 w-4" />
    </button>
  {/if}
{/snippet}

<div class="pitch-form">
  <div class="pitch-row" class:held={locked('stripe')}>
    {@render hold('stripe')}
    <span>Fond</span>
    <span class="grow"></span>
    <span class="edit" inert={locked('stripe')}>
      <ColorPick value={value.stripe} label="Fond" onpick={(color) => onchange({ stripe: color })} />
    </span>
  </div>
  <div class="pitch-row" class:held={locked('around')}>
    {@render hold('around')}
    <span>Pourtour</span>
    <span class="grow"></span>
    <span class="edit" inert={locked('around')}>
      <ColorPick value={value.around} label="Pourtour" onpick={(color) => onchange({ around: color })} />
    </span>
  </div>
  <div class="pitch-row" class:held={locked('ink')}>
    {@render hold('ink')}
    <span>Lignes</span>
    <span class="grow"></span>
    <span class="edit" inert={locked('ink')}>
      <ColorPick value={value.ink} label="Lignes" onpick={(color) => onchange({ ink: color })} />
    </span>
  </div>

  <div class="pitch-check" class:held={locked('lines')}>
    {@render hold('lines')}
    <label>
      <input
        type="checkbox"
        checked={bands}
        disabled={locked('lines')}
        onchange={(event) => onbands?.(event.currentTarget.checked)}
      />
      Bandes
    </label>
  </div>
  {#if bands}
    <div class="pitch-group">
      <div class="pitch-row" class:held={locked('lines')}>
        {@render hold('lines')}
        <span>Nombre</span>
        <span class="grow"></span>
        <input
          class="pitch-count"
          type="text"
          inputmode="numeric"
          value={String(value.lines > 0 ? value.lines : 12)}
          disabled={locked('lines')}
          aria-label="Nombre"
          onchange={(event) => {
            const next = Number(event.currentTarget.value);
            if (Number.isInteger(next) && next > 0) onchange({ lines: next });
          }}
        />
      </div>
      <div class="pitch-row" class:held={locked('shade')}>
        {@render hold('shade')}
        <span>Bande</span>
        <span class="grow"></span>
        <span class="edit" inert={locked('shade')}>
          <ColorPick value={value.shade} label="Bande" onpick={(color) => onchange({ shade: color })} />
        </span>
      </div>
    </div>
  {/if}

  <div class="pitch-check" class:held={locked('buts')}>
    {@render hold('buts')}
    <label>
      <input
        type="checkbox"
        checked={value.buts}
        disabled={locked('buts')}
        onchange={(event) => onchange({ buts: event.currentTarget.checked })}
      />
      Buts
    </label>
  </div>
  {#if value.buts}
    <div class="pitch-group">
      <div class="pitch-row" class:held={locked('goal')}>
        {@render hold('goal')}
        <span>Buts</span>
        <span class="grow"></span>
        <span class="edit" inert={locked('goal')}>
          <ColorPick value={value.goal} label="Buts" onpick={(color) => onchange({ goal: color })} />
        </span>
      </div>
    </div>
  {/if}

  <div class="pitch-check" class:held={locked('foot8')}>
    {@render hold('foot8')}
    <label>
      <input
        type="checkbox"
        checked={value.foot8}
        disabled={locked('foot8')}
        onchange={(event) => onchange({ foot8: event.currentTarget.checked })}
      />
      Lignes foot à 8
    </label>
  </div>
  {#if value.foot8}
    <div class="pitch-group">
      <div class="pitch-row" class:held={locked('trace')}>
        {@render hold('trace')}
        <span>Couleur du tracé</span>
        <span class="grow"></span>
        <span class="edit" inert={locked('trace')}>
          <ColorPick value={value.trace} label="Couleur du tracé" onpick={(color) => onchange({ trace: color })} />
        </span>
      </div>
    </div>
  {/if}
</div>

<style>
  .pitch-form { min-width: 0; }
  .pitch-row, .pitch-check {
    display: flex;
    align-items: center;
    gap: 0.45rem;
    margin-top: 0.5rem;
    font-size: 0.85rem;
  }
  .pitch-check {
    margin-top: 0.9rem;
  }
  .pitch-check label {
    display: inline-flex;
    align-items: center;
    gap: 0.45rem;
  }
  .grow { flex: 1 1 auto; }
  .pitch-count {
    width: 4.2rem;
    height: 1.55rem;
    border: 1px solid var(--color-default-medium);
    border-radius: 3px;
    background: var(--color-neutral-primary);
    color: var(--color-heading);
    padding: 0 0.35rem;
    font: inherit;
  }
  .pitch-group {
    margin: 0.3rem 0 0.15rem 0.7rem;
    padding: 0.15rem 0.55rem 0.45rem;
    border: 1px solid var(--color-default);
    border-radius: 8px;
    background: var(--color-neutral-primary-soft);
  }
  .hold {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 1.35rem;
    height: 1.35rem;
    padding: 0;
    border: 1px solid var(--color-default-medium);
    border-radius: 9999px;
    background: var(--color-neutral-primary);
    color: var(--color-body);
    cursor: pointer;
    flex: none;
  }
  .hold.on {
    border-color: var(--color-brand);
    color: var(--color-heading);
    background: color-mix(in srgb, var(--color-brand) 16%, var(--color-neutral-primary));
  }
  .held {
    opacity: 0.48;
  }
  .edit { display: inline-flex; }
</style>
