<script lang="ts">
  import type { LineDash, ShapeStyle } from '$lib/schema/shapeStyle';
  import StyleList from './StyleList.svelte';
  import ColorPick from './ColorPick.svelte';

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

  function number(event: Event): string {
    return event.currentTarget instanceof HTMLInputElement ? event.currentTarget.value.replace(',', '.') : '';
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
      <ColorPick value={style.fill || ''} label="Fond" onpick={(next, live) => onfield('style.fill', next, live)} />
    </div>
    <label class="slider">
      <span>Opacité</span>
      <input type="text" inputmode="decimal" value={style.fillOpacity} aria-label="Opacité" onchange={(event) => onfield('style.fillOpacity', number(event), false)} />
    </label>
  </section>
  <section>
    <h3>Ligne</h3>
    <div class="row">
      <label>
        <input type="checkbox" checked={style.stroke != null} onchange={() => onfield('style.stroke', style.stroke ? '' : '#111827', false)} />
        Ligne
      </label>
      <ColorPick value={style.stroke || ''} label="Ligne" onpick={(next, live) => onfield('style.stroke', next, live)} />
    </div>
    <div class="row">
      <select aria-label="Trait" value={style.dash} onchange={(event) => onfield('style.dash', event.currentTarget.value, false)}>
        {#each dashes as item (item.value)}
          <option value={item.value}>{item.label}</option>
        {/each}
      </select>
      <input type="text" inputmode="decimal" value={style.strokeWidth} aria-label="Épaisseur" onchange={(event) => onfield('style.strokeWidth', number(event), false)} />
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
  .slider input, select {
    flex: 1 1 auto;
    min-width: 0;
  }
  .slider input, .row input[type='text'] {
    height: 1.45rem;
    border: 1px solid var(--color-default-medium);
    border-radius: 2px;
    background: var(--color-neutral-primary);
    color: var(--color-heading);
    padding: 0 0.3rem;
    font: inherit;
    font-size: 0.75rem;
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
  input[type='checkbox'] { margin: 0; }
</style>
