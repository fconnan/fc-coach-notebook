<script lang="ts">
  import { uniqueSwatches } from '$lib/schema/swatches';
  import { settings, storeSettings } from '$lib/schema/viewStyles';

  let {
    value = '',
    onpick
  }: {
    value?: string;
    onpick: (color: string) => void;
  } = $props();

  const swatches = $derived(uniqueSwatches($settings.colors || []));

  async function addCurrent() {
    const color = value.trim();
    if (!/^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.test(color)) return;
    const next = uniqueSwatches([...($settings.colors || []), color]);
    const custom = next.filter(item => !uniqueSwatches().some(base => base.toLowerCase() === item.toLowerCase()));
    await storeSettings({ ...$settings, colors: custom });
  }
</script>

<div class="swatches">
  {#each swatches as color (color)}
    <button
      type="button"
      class="swatch"
      class:on={value.toLowerCase() === color.toLowerCase()}
      style:background={color}
      aria-label={color}
      title={color}
      onclick={() => onpick(color)}
    ></button>
  {/each}
  <button type="button" class="add" title="Ajouter la couleur" aria-label="Ajouter la couleur" onclick={() => void addCurrent()}>+</button>
</div>

<style>
  .swatches {
    display: flex;
    flex-wrap: wrap;
    gap: 0.18rem;
    margin-top: 0.22rem;
  }
  .swatch, .add {
    width: 0.95rem;
    height: 0.95rem;
    padding: 0;
    border: 1px solid var(--color-default-medium);
    border-radius: 2px;
    cursor: pointer;
  }
  .swatch.on {
    outline: 2px solid var(--color-brand);
    outline-offset: 1px;
  }
  .add {
    background: var(--color-neutral-primary);
    color: var(--color-heading);
    font-size: 0.75rem;
    line-height: 1;
  }
</style>
