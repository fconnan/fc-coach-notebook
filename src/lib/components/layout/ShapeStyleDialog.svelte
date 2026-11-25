<script lang="ts">
  import { Button, Modal } from 'flowbite-svelte';
  import type { LineDash, ShapeStyle } from '$lib/schema/shapeStyle';
  import StyleSwatch from './StyleSwatch.svelte';

  let {
    open = $bindable(false),
    style = null,
    styles = [],
    onok,
    onstore
  }: {
    open?: boolean;
    style?: ShapeStyle | null;
    styles?: ShapeStyle[];
    onok: (style: ShapeStyle) => void;
    onstore: (styles: ShapeStyle[]) => Promise<boolean>;
  } = $props();

  const dashes: { id: LineDash; label: string }[] = [
    { id: 'plein', label: 'Plein' },
    { id: 'pointille', label: 'Pointillé' },
    { id: 'tirets', label: 'Tirets' },
    { id: 'tiret-point', label: 'Tiret-point' }
  ];

  let draft = $state<ShapeStyle>({ fill: '#ffffff', fillOpacity: 1, stroke: '#111827', strokeWidth: 0.16, dash: 'plein' });
  let fillColor = $state('#ffffff');
  let strokeColor = $state('#111827');
  let fault = $state('');
  let saving = $state(false);
  let wasOpen = false;
  let menu = $state<{ x: number; y: number; index: number } | null>(null);

  $effect(() => {
    if (open && !wasOpen && style) {
      draft = { ...style };
      if (style.fill) fillColor = style.fill;
      if (style.stroke) strokeColor = style.stroke;
      fault = '';
      menu = null;
    }
    wasOpen = open;
  });

  function same(a: ShapeStyle, b: ShapeStyle): boolean {
    return a.fill === b.fill
      && a.fillOpacity === b.fillOpacity
      && a.stroke === b.stroke
      && a.strokeWidth === b.strokeWidth
      && a.dash === b.dash;
  }

  function setFillOn(on: boolean) {
    draft = { ...draft, fill: on ? fillColor : null };
  }

  function setFill(value: string) {
    fillColor = value;
    draft = { ...draft, fill: value };
  }

  function setOpacity(percent: number) {
    if (!Number.isFinite(percent)) return;
    draft = { ...draft, fillOpacity: Math.min(1, Math.max(0, Math.round(percent) / 100)) };
  }

  function setStrokeOn(on: boolean) {
    draft = { ...draft, stroke: on ? strokeColor : null };
  }

  function setStroke(value: string) {
    strokeColor = value;
    draft = { ...draft, stroke: value };
  }

  function setWidth(value: number) {
    if (!Number.isFinite(value) || value < 0) return;
    draft = { ...draft, strokeWidth: Math.round(value * 100) / 100 };
  }

  function setDash(value: string) {
    const dash = dashes.find(item => item.id === value)?.id;
    if (!dash) return;
    draft = { ...draft, dash };
  }

  function remember(item: ShapeStyle) {
    draft = { ...item };
    if (item.fill) fillColor = item.fill;
    if (item.stroke) strokeColor = item.stroke;
  }

  async function store(next: ShapeStyle[]) {
    if (saving) return;
    saving = true;
    fault = '';
    const stored = await onstore(next);
    saving = false;
    if (!stored) fault = 'Enregistrement impossible.';
  }

  function promote(item: ShapeStyle) {
    return [item, ...styles.filter(entry => !same(entry, item))];
  }

  function add() {
    void store(promote({ ...draft }));
  }

  function use(index: number) {
    const item = styles[index];
    if (!item) return;
    remember(item);
    if (index !== 0) void store(promote(item));
  }

  function openMenu(event: MouseEvent, index: number) {
    event.preventDefault();
    const host = event.currentTarget instanceof Element ? event.currentTarget.closest('dialog') : null;
    const box = host?.getBoundingClientRect();
    menu = {
      x: box ? event.clientX - box.left : event.clientX,
      y: box ? event.clientY - box.top : event.clientY,
      index
    };
  }

  function remove(index: number) {
    menu = null;
    void store(styles.filter((_, at) => at !== index));
  }

  function hideMenu(event: PointerEvent) {
    const target = event.target;
    if (target instanceof Element && target.closest('.style-menu')) return;
    menu = null;
  }

  function accept() {
    onok(draft);
    open = false;
  }

  const percent = $derived(Math.round(draft.fillOpacity * 100));
</script>

<svelte:window onpointerdown={hideMenu} />

<Modal class="style-dialog" title="Style" bind:open size="xl">
  <div class="layout">
    <div class="form">
      <section class="block fond">
        <h3>Fond</h3>
        <div class="body">
        <div class="line">
          <input type="checkbox" aria-label="Fond" checked={draft.fill !== null} onchange={(event) => setFillOn(event.currentTarget.checked)} />
          <input type="color" aria-label="Couleur de fond" value={fillColor} disabled={draft.fill === null} oninput={(event) => setFill(event.currentTarget.value)} />
        </div>
        <label class="metric"><span class="name">Opacité</span>
          <span class="pair">
            <button type="button" class="step" aria-label="Diminuer l'opacité" disabled={percent <= 0} onclick={() => setOpacity(percent - 1)}>−</button>
            <input type="number" min="0" max="100" step="1" value={percent} aria-label="Opacité du fond, en pour cent" oninput={(event) => setOpacity(Number(event.currentTarget.value))} />
            <button type="button" class="step" aria-label="Augmenter l'opacité" disabled={percent >= 100} onclick={() => setOpacity(percent + 1)}>+</button>
          </span>
        </label>
        </div>
      </section>
      <section class="block bord">
        <h3>Bord</h3>
        <div class="body">
        <div class="line">
          <input type="checkbox" aria-label="Bord" checked={draft.stroke !== null} onchange={(event) => setStrokeOn(event.currentTarget.checked)} />
          <input type="color" aria-label="Couleur du bord" value={strokeColor} disabled={draft.stroke === null} oninput={(event) => setStroke(event.currentTarget.value)} />
        </div>
        <label class="metric"><span class="name">Largeur</span>
          <span class="pair">
            <button type="button" class="step" aria-label="Diminuer la largeur" disabled={draft.stroke === null || draft.strokeWidth <= 0} onclick={() => setWidth(draft.strokeWidth - 0.01)}>−</button>
            <input type="number" min="0" step="0.01" value={draft.strokeWidth} aria-label="Largeur" disabled={draft.stroke === null} oninput={(event) => setWidth(Number(event.currentTarget.value))} />
            <button type="button" class="step" aria-label="Augmenter la largeur" disabled={draft.stroke === null} onclick={() => setWidth(draft.strokeWidth + 0.01)}>+</button>
          </span>
        </label>
        <label class="metric"><span class="name">Trait</span>
          <select aria-label="Trait" value={draft.dash} disabled={draft.stroke === null} onchange={(event) => setDash(event.currentTarget.value)}>
            {#each dashes as item (item.id)}
              <option value={item.id}>{item.label}</option>
            {/each}
          </select>
        </label>
        </div>
      </section>
      {#if fault}<p class="fault">{fault}</p>{/if}
    </div>
    <div class="board">
      <div class="saved" aria-label="Styles enregistrés">
        <button type="button" class="add" disabled={saving} title="Ajoute le style défini à gauche" onclick={add}>
          <span class="mark" aria-hidden="true">+</span>
          <span class="add-text">
            <span class="add-title">Ajouter le style</span>
            <span class="add-hint">défini à gauche</span>
          </span>
        </button>
        {#each styles as item, index (index)}
          <button
            type="button"
            class="chip"
            class:current={same(item, draft)}
            aria-label="Style {index + 1}"
            onclick={() => use(index)}
            oncontextmenu={(event) => openMenu(event, index)}
          >
            <StyleSwatch style={item} />
          </button>
        {/each}
      </div>
      <div class="stage">
        <StyleSwatch style={draft} large />
      </div>
    </div>
  </div>
  {#snippet footer()}
    <Button color="alternative" onclick={() => open = false}>Annuler</Button>
    <Button color="brand" onclick={accept}>OK</Button>
  {/snippet}
  {#if menu}
    <div class="style-menu" style:left="{menu.x}px" style:top="{menu.y}px" role="menu">
      <button type="button" role="menuitem" onclick={() => remove(menu?.index ?? -1)}>Supprimer</button>
    </div>
  {/if}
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
  .form {
    display: flex;
    flex-direction: column;
    gap: 0.8rem;
    min-width: 0;
  }
  .block {
    display: flex;
    flex-direction: column;
    overflow: hidden;
    border: 1px solid color-mix(in srgb, #166534 24%, var(--color-default-medium));
    border-radius: 0.85rem;
    background: var(--color-neutral-primary);
    box-shadow: 0 1px 2px rgba(15, 23, 42, 0.06);
  }
  .body {
    display: flex;
    flex-direction: column;
    gap: 0.6rem;
    padding: 0.75rem 0.85rem 0.9rem;
  }
  h3 {
    margin: 0;
    padding: 0.5rem 0.85rem;
    border-bottom: 1px solid transparent;
    color: var(--color-heading);
    font-size: 0.95rem;
    font-weight: 700;
    letter-spacing: 0.01em;
  }
  .fond h3 {
    background: color-mix(in srgb, #166534 14%, var(--color-neutral-primary));
    border-bottom-color: color-mix(in srgb, #166534 28%, transparent);
  }
  .bord {
    border-color: color-mix(in srgb, #b45309 28%, var(--color-default-medium));
  }
  .bord h3 {
    background: color-mix(in srgb, #b45309 12%, var(--color-neutral-primary));
    border-bottom-color: color-mix(in srgb, #b45309 28%, transparent);
  }
  .line, .metric {
    display: grid;
    grid-template-columns: 1.35rem minmax(0, 1fr);
    gap: 0.55rem;
    align-items: center;
  }
  .metric {
    color: var(--color-heading);
    font-size: 0.8rem;
  }
  .metric .name, .metric .pair, .metric select { grid-column: 2; }
  .pair {
    display: flex;
    align-items: center;
    gap: 0.45rem;
    min-width: 0;
  }
  .pair input[type='number'] { width: 4.2rem; text-align: center; }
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
  input[type='checkbox'] {
    width: 1rem;
    height: 1rem;
    margin: 0;
    accent-color: #166534;
  }
  input[type='color'] {
    width: 3rem;
    height: 1.9rem;
    padding: 0;
    border: 1px solid var(--color-default-medium);
    border-radius: 0.35rem;
    background: transparent;
  }
  input[type='number'], select {
    border: 1px solid var(--color-default-medium);
    border-radius: 0.35rem;
    background: var(--bg-subtle);
    color: var(--color-heading);
    padding: 0.25rem 0.4rem;
  }
  input:disabled, select:disabled { opacity: 0.4; }
  .add {
    display: inline-flex;
    align-items: center;
    gap: 0.45rem;
    height: 4.5rem;
    border: 1px dashed color-mix(in srgb, #166534 55%, var(--color-default-medium));
    border-radius: 0.55rem;
    background: color-mix(in srgb, #166534 8%, var(--color-neutral-primary));
    padding: 0 0.7rem;
    color: #14532d;
    text-align: left;
    cursor: pointer;
  }
  .add:hover:not(:disabled) { border-style: solid; }
  .add:disabled { opacity: 0.5; cursor: default; }
  .mark {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 1.45rem;
    height: 1.45rem;
    border-radius: 999px;
    background: #166534;
    color: #fff;
    font-size: 1.05rem;
    font-weight: 650;
    line-height: 1;
  }
  .add-text { display: flex; flex-direction: column; line-height: 1.15; }
  .add-title { font-size: 0.78rem; font-weight: 700; }
  .add-hint { font-size: 0.68rem; font-weight: 500; opacity: 0.8; }
  .board {
    display: flex;
    flex-direction: column;
    gap: 0.65rem;
    min-width: 0;
    min-height: 0;
    margin-bottom: -1.25rem;
  }
  .saved {
    display: flex;
    flex-wrap: wrap;
    align-content: flex-start;
    gap: 0.4rem;
    max-height: calc(2 * 4.5rem + 0.4rem);
    overflow: auto;
  }
  .chip {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    height: 4.5rem;
    border: 2px solid transparent;
    border-radius: 0.55rem;
    background: #166534;
    padding: 0.4rem;
    cursor: pointer;
  }
  .chip :global(.swatch) {
    width: 2.4rem;
    height: 2.1rem;
  }
  .chip.current { border-color: #f8fafc; }
  .stage {
    display: flex;
    flex: 1 1 auto;
    align-items: center;
    justify-content: center;
    min-height: 0;
    border: 1px solid rgba(255, 255, 255, 0.28);
    border-radius: 0.7rem 0.7rem 0 0;
    background: #166534;
    padding: 1.4rem;
  }
  .stage :global(.swatch.large) {
    width: 100%;
    height: 100%;
  }
  .fault { margin: 0; color: #b91c1c; font-size: 0.8rem; }
  .style-menu {
    position: absolute;
    z-index: 80;
    min-width: 8rem;
    padding: 0.25rem;
    border: 1px solid var(--color-default-medium);
    border-radius: 0.5rem;
    background: var(--color-neutral-primary);
    box-shadow: 0 8px 20px rgba(15, 23, 42, 0.16);
  }
  .style-menu button {
    display: block;
    width: 100%;
    border: 0;
    border-radius: 0.35rem;
    background: transparent;
    padding: 0.4rem 0.55rem;
    color: var(--color-heading);
    font-size: 0.875rem;
    text-align: left;
    cursor: pointer;
  }
  .style-menu button:hover { background: var(--color-neutral-secondary-medium); }
</style>
