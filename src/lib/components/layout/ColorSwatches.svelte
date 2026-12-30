<script lang="ts">
  import { uniqueColors, uniqueSwatches } from '$lib/schema/swatches';
  import { settings, storeSettings } from '$lib/schema/viewStyles';
  import { isColorValue } from '$lib/schema/params';

  let {
    value = '',
    onpick
  }: {
    value?: string;
    onpick: (color: string) => void;
  } = $props();

  let editing = $state(false);
  const swatches = $derived(uniqueSwatches($settings.colors || [], $settings.hiddenColors || []));

  function same(a: string, b: string) {
    return a.trim().toLowerCase() === b.trim().toLowerCase();
  }

  async function addCurrent() {
    const color = value.trim();
    if (!isColorValue(color)) return;
    const hiddenColors = ($settings.hiddenColors || []).filter(item => !same(item, color));
    const next = uniqueSwatches([...($settings.colors || []), color], hiddenColors);
    const custom = next.filter(item => !uniqueSwatches([], hiddenColors).some(base => same(base, item)));
    await storeSettings({ ...$settings, colors: custom, hiddenColors });
  }

  async function remove(color: string) {
    const custom = ($settings.colors || []).filter(item => !same(item, color));
    const hiddenColors = uniqueSwatches().some(base => same(base, color))
      ? uniqueColors([...($settings.hiddenColors || []), color])
      : ($settings.hiddenColors || []);
    await storeSettings({ ...$settings, colors: custom, hiddenColors });
  }
</script>

<div class="palette">
  <div class="head">
    <span>Palette</span>
    <button type="button" class="switch" class:on={editing} aria-pressed={editing} onclick={() => editing = !editing}>Modifier</button>
  </div>
  <div class="swatches">
    {#each swatches as color (color)}
      <span class="item">
        <button
          type="button"
          class="swatch"
          class:on={value.toLowerCase() === color.toLowerCase()}
          style:--paint={color}
          aria-label={color}
          title={color}
          onclick={() => onpick(color)}
        ></button>
        {#if editing}
          <button type="button" class="drop" title={`Supprimer ${color}`} aria-label={`Supprimer ${color}`} onclick={() => void remove(color)}>×</button>
        {/if}
      </span>
    {/each}
    <button type="button" class="add" title="Ajouter dans la palette" aria-label="Ajouter dans la palette" onclick={() => void addCurrent()}>+</button>
  </div>
</div>

<style>
  .palette { display: flex; flex-direction: column; gap: 0.45rem; }
  .head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    color: var(--color-body);
    font-size: 0.75rem;
  }
  .switch {
    border: 1px solid var(--color-default-medium);
    border-radius: 9999px;
    background: var(--color-neutral-primary);
    color: var(--color-heading);
    padding: 0.12rem 0.55rem;
    font: inherit;
    font-size: 0.72rem;
    cursor: pointer;
  }
  .switch.on {
    border-color: var(--color-brand);
    background: color-mix(in srgb, var(--color-brand) 12%, transparent);
  }
  .swatches {
    display: flex;
    flex-wrap: wrap;
    gap: 0.38rem;
  }
  .item { position: relative; }
  .swatch, .add {
    width: 1.55rem;
    height: 1.55rem;
    padding: 0;
    border: 1px solid var(--color-default-medium);
    border-radius: 3px;
    cursor: pointer;
  }
  .swatch {
    background:
      linear-gradient(var(--paint), var(--paint)),
      linear-gradient(45deg, #d1d5db 25%, transparent 25%) 0 0 / 8px 8px,
      linear-gradient(-45deg, #d1d5db 25%, transparent 25%) 0 4px / 8px 8px,
      linear-gradient(45deg, transparent 75%, #d1d5db 75%) 4px -4px / 8px 8px,
      linear-gradient(-45deg, transparent 75%, #d1d5db 75%) -4px 0 / 8px 8px,
      #fff;
  }
  .swatch.on {
    outline: 2px solid var(--color-brand);
    outline-offset: 1px;
  }
  .add {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    background: var(--color-neutral-primary);
    color: var(--color-heading);
    font-size: 1rem;
    line-height: 1;
  }
  .drop {
    position: absolute;
    top: -0.35rem;
    right: -0.35rem;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 0.9rem;
    height: 0.9rem;
    padding: 0;
    border: 1px solid var(--color-default-medium);
    border-radius: 9999px;
    background: var(--color-neutral-primary);
    color: var(--color-heading);
    font-size: 0.65rem;
    line-height: 1;
    cursor: pointer;
  }
</style>
