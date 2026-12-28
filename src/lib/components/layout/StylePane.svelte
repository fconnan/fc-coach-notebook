<script lang="ts">
  import type { LineDash, ShapeStyle } from '$lib/schema/shapeStyle';
  import StyleList from './StyleList.svelte';
  import ColorSwatches from './ColorSwatches.svelte';

  let {
    style,
    styles,
    onfield,
    onapply,
    onchange
  }: {
    style: ShapeStyle;
    styles: ShapeStyle[];
    onfield: (id: string, value: string, live: boolean) => void;
    onapply: (style: ShapeStyle) => void;
    onchange: (styles: ShapeStyle[]) => void;
  } = $props();

  const dashes: Array<{ value: LineDash; label: string }> = [
    { value: 'plein', label: 'Plein' },
    { value: 'pointille', label: 'Pointillé' },
    { value: 'tirets', label: 'Tirets' },
    { value: 'tiret-point', label: 'Tiret-point' }
  ];

  function color(event: Event): string {
    return event.currentTarget instanceof HTMLInputElement ? event.currentTarget.value : '';
  }

  function number(event: Event): string {
    return event.currentTarget instanceof HTMLInputElement ? event.currentTarget.value : '';
  }
</script>

<div class="pane">
  <StyleList {styles} current={style} {onapply} {onchange} />
  <section>
    <h3>Remplir</h3>
    <div class="row">
      <label>
        <input type="checkbox" checked={style.fill != null} onchange={() => onfield('style.fill', style.fill ? '' : '#ffffff', false)} />
        Remplir
      </label>
      <input type="color" value={style.fill || '#ffffff'} aria-label="Fond" oninput={(event) => onfield('style.fill', color(event), true)} />
    </div>
    <ColorSwatches value={style.fill || ''} onpick={(next) => onfield('style.fill', next, true)} />
    <label class="slider">
      <span>Opacité</span>
      <input type="range" min="0" max="1" step="0.01" value={style.fillOpacity} aria-label="Opacité" oninput={(event) => onfield('style.fillOpacity', number(event), true)} />
    </label>
  </section>
  <section>
    <h3>Ligne</h3>
    <div class="row">
      <label>
        <input type="checkbox" checked={style.stroke != null} onchange={() => onfield('style.stroke', style.stroke ? '' : '#111827', false)} />
        Ligne
      </label>
      <input type="color" value={style.stroke || '#111827'} aria-label="Ligne" oninput={(event) => onfield('style.stroke', color(event), true)} />
    </div>
    <ColorSwatches value={style.stroke || ''} onpick={(next) => onfield('style.stroke', next, true)} />
    <div class="row">
      <select aria-label="Trait" value={style.dash} onchange={(event) => onfield('style.dash', event.currentTarget.value, false)}>
        {#each dashes as item (item.value)}
          <option value={item.value}>{item.label}</option>
        {/each}
      </select>
      <input type="range" min="0.02" max="1.2" step="0.01" value={style.strokeWidth} aria-label="Épaisseur" oninput={(event) => onfield('style.strokeWidth', number(event), true)} />
    </div>
  </section>
</div>

<style>
  .pane {
    display: flex;
    flex-direction: column;
    gap: 0.45rem;
    padding-top: 0.2rem;
  }
  section {
    display: flex;
    flex-direction: column;
    gap: 0.28rem;
    border-top: 1px solid var(--color-default-medium);
    padding-top: 0.3rem;
  }
  h3 {
    margin: 0;
    font-size: 0.78rem;
    font-weight: 650;
  }
  .row, .slider, label {
    display: flex;
    align-items: center;
    gap: 0.35rem;
  }
  .slider span, label {
    color: var(--color-body);
    font-size: 0.72rem;
  }
  .slider span {
    flex: 0 0 5.6rem;
  }
  .slider input, .row input[type='range'], select {
    flex: 1 1 auto;
    min-width: 0;
  }
  select {
    height: 1.45rem;
    border: 1px solid var(--color-default-medium);
    border-radius: 2px;
    background: var(--color-neutral-primary);
    color: var(--color-heading);
    font: inherit;
    font-size: 0.75rem;
  }
  input[type='color'] {
    width: 1.45rem;
    height: 1.25rem;
    padding: 0;
    border: 1px solid var(--color-default-medium);
    border-radius: 2px;
    background: transparent;
  }
  input[type='color']::-webkit-color-swatch-wrapper { padding: 1px; }
  input[type='color']::-webkit-color-swatch { border: 0; border-radius: 1px; }
  input[type='checkbox'] { margin: 0; }
  input[type='range'] { margin: 0; }
</style>
