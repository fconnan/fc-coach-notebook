<script lang="ts">
  import { crisp } from '$lib/schema/crisp';
  import { hexForInput, isColorValue } from '$lib/schema/params';
  import { joinColor, splitColor } from '$lib/schema/color';
  import { groundColor, libraryFor, previewDraw, previewTheme } from '$lib/schema/scene';
  import { settings, styledSession } from '$lib/schema/viewStyles';

  export type ChoiceTile = {
    id: string;
    label: string;
    preview?: string;
    current?: boolean;
    folder?: boolean;
  };

  let {
    open = false,
    title,
    choices = [],
    color,
    preview = '',
    oncolor,
    onconfirm,
    onchoose,
    oncancel,
    onback
  }: {
    open?: boolean;
    title: string;
    choices?: ChoiceTile[];
    /** Sélecteur affiché dans le dialogue, à la place des vignettes. */
    color?: string;
    /** Copie de l’objet, déjà rendue, pour le sélecteur de couleur. */
    preview?: string;
    oncolor?: (value: string) => void;
    /** Applique la couleur à l’original et ferme. */
    onconfirm?: () => void;
    onchoose: (id: string) => void;
    oncancel: () => void;
    onback?: () => void;
  } = $props();

  let shiftX = $state(0);
  let shiftY = $state(0);
  let dragged = false;
  let picking = false;
  let hue = $state(38);
  let sat = $state(1);
  let val = $state(0.96);

  function hexToHsv(hex: string): { h: number; s: number; v: number } {
    const n = Number.parseInt(hexForInput(hex).slice(1), 16);
    const r = ((n >> 16) & 255) / 255;
    const g = ((n >> 8) & 255) / 255;
    const b = (n & 255) / 255;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const d = max - min;
    let h = 0;
    if (d) {
      if (max === r) h = ((g - b) / d) % 6;
      else if (max === g) h = (b - r) / d + 2;
      else h = (r - g) / d + 4;
      h *= 60;
      if (h < 0) h += 360;
    }
    return { h, s: max === 0 ? 0 : d / max, v: max };
  }

  function hsvToHex(h: number, s: number, v: number): string {
    const c = v * s;
    const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
    const m = v - c;
    let r = 0;
    let g = 0;
    let b = 0;
    if (h < 60) [r, g, b] = [c, x, 0];
    else if (h < 120) [r, g, b] = [x, c, 0];
    else if (h < 180) [r, g, b] = [0, c, x];
    else if (h < 240) [r, g, b] = [0, x, c];
    else if (h < 300) [r, g, b] = [x, 0, c];
    else [r, g, b] = [c, 0, x];
    const byte = (channel: number) => Math.round((channel + m) * 255).toString(16).padStart(2, '0');
    return `#${byte(r)}${byte(g)}${byte(b)}`;
  }

  $effect(() => {
    const next = color;
    if (!open || picking || !next || !isColorValue(next)) return;
    const hsv = hexToHsv(next);
    if (hsv.s > 0.01) hue = hsv.h;
    sat = hsv.s;
    val = hsv.v;
  });

  function paintColor() {
    oncolor?.(joinColor(hsvToHex(hue, sat, val), color ? splitColor(color).alpha : 1));
  }

  const thumbFill = $derived(previewDraw(styledSession($settings), previewTheme(undefined, libraryFor('', []), null)).fill);

  function clamp01(n: number): number {
    return Math.min(1, Math.max(0, n));
  }

  function dragColor(event: PointerEvent, kind: 'field' | 'hue') {
    if (event.button !== 0) return;
    const el = event.currentTarget;
    if (!(el instanceof HTMLElement)) return;
    event.preventDefault();
    picking = true;
    const originX = event.clientX;
    const originY = event.clientY;
    const apply = (ev: PointerEvent) => {
      const box = el.getBoundingClientRect();
      if (kind === 'hue') hue = clamp01((ev.clientX - box.left) / box.width) * 360;
      else {
        sat = clamp01((ev.clientX - box.left) / box.width);
        val = 1 - clamp01((ev.clientY - box.top) / box.height);
      }
      if (Math.hypot(ev.clientX - originX, ev.clientY - originY) > 3) dragged = true;
      paintColor();
    };
    apply(event);
    const move = (ev: PointerEvent) => apply(ev);
    const up = (ev: PointerEvent) => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      picking = false;
      const dialog = el.closest('.dialog');
      if (dialog && ev.target instanceof Node && dialog.contains(ev.target)) dragged = false;
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  }

  $effect(() => {
    if (!open) {
      shiftX = 0;
      shiftY = 0;
      dragged = false;
    }
  });

  function onKey(event: KeyboardEvent) {
    if (!open || event.key !== 'Escape') return;
    event.preventDefault();
    oncancel();
  }

  function onDialogKey(event: KeyboardEvent) {
    if (event.key === 'Escape') onKey(event);
    event.stopPropagation();
  }

  function onVeil() {
    if (dragged) {
      dragged = false;
      return;
    }
    oncancel();
  }

  function startDrag(event: PointerEvent) {
    if (event.button !== 0) return;
    const raw = event.target;
    const from = raw instanceof Element ? raw : raw instanceof Node ? raw.parentElement : null;
    if (from?.closest('button')) return;
    const handle = event.currentTarget instanceof HTMLElement ? event.currentTarget : from?.closest('.head');
    if (!(handle instanceof HTMLElement)) return;
    const startX = event.clientX;
    const startY = event.clientY;
    const originX = shiftX;
    const originY = shiftY;
    try { handle.setPointerCapture(event.pointerId); } catch { /* le pointeur synthétique n’a pas d’identifiant */ }
    const move = (ev: PointerEvent) => {
      const nextX = originX + ev.clientX - startX;
      const nextY = originY + ev.clientY - startY;
      if (Math.hypot(nextX - originX, nextY - originY) > 3) dragged = true;
      shiftX = nextX;
      shiftY = nextY;
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  }
</script>

<svelte:window onkeydown={onKey} />

{#if open}
  <div class="veil" role="presentation" onclick={onVeil}>
    <div class="dialog" role="dialog" aria-modal="true" aria-labelledby="choice-title" tabindex="-1" style:transform="translate({shiftX}px, {shiftY}px)" onclick={(event) => event.stopPropagation()} onkeydown={onDialogKey}>
      <header class="head" role="group" aria-label={title} onpointerdown={startDrag}>
        <h2 id="choice-title">{title}</h2>
        <button type="button" class="close" aria-label="Fermer" onpointerdown={(event) => event.stopPropagation()} onclick={oncancel}>×</button>
      </header>
      <div class="body">
        {#if onback}
          <button type="button" class="back" onclick={onback}>Retour</button>
        {/if}
        {#if oncolor}
          <div class="color">
            {#if preview}
              <div class="copy" use:crisp style:background={groundColor(preview) || thumbFill}>{@html preview}</div>
            {/if}
            <div class="picker">
              <div class="field" style:--hue={hue} role="group" aria-label={title} onpointerdown={(event) => dragColor(event, 'field')}>
                <span class="knob" style:left="{sat * 100}%" style:top="{(1 - val) * 100}%"></span>
              </div>
              <div class="hue" role="group" aria-label="Teinte" onpointerdown={(event) => dragColor(event, 'hue')}>
                <span class="knob" style:left="{hue / 360 * 100}%"></span>
              </div>
            </div>
            <button type="button" class="ok" onclick={() => onconfirm?.()}>OK</button>
          </div>
        {:else if choices.length}
          <div class="icons">
            {#each choices as choice (choice.id)}
              <button type="button" class="icon" class:current={choice.current} onclick={() => onchoose(choice.id)}>
                <span class="glyph" class:folder={choice.folder} style:background={choice.preview ? (groundColor(choice.preview) || thumbFill) : undefined}>
                  {#if choice.folder}
                    {choice.label.slice(0, 1).toUpperCase()}
                  {:else if choice.preview}
                    <span use:crisp>{@html choice.preview}</span>
                  {:else}
                    <span class="plain">{choice.label}</span>
                  {/if}
                </span>
                <span class="caption">{choice.label}</span>
              </button>
            {/each}
          </div>
        {:else}
          <p class="empty">Aucun choix.</p>
        {/if}
      </div>
    </div>
  </div>
{/if}

<style>
  .veil {
    position: fixed;
    z-index: 40;
    inset: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 1rem;
    background: rgba(15, 23, 42, 0.28);
  }
  .dialog {
    display: flex;
    flex-direction: column;
    width: max-content;
    max-width: min(32rem, 100%);
    max-height: 70vh;
    overflow: hidden;
    border: 1px solid var(--color-default-medium);
    border-radius: 0.6rem;
    background: var(--color-neutral-primary);
    box-shadow: 0 16px 40px rgba(15, 23, 42, 0.24);
  }
  .head {
    display: flex;
    flex: none;
    align-items: center;
    gap: 0.6rem;
    padding: 0.35rem 0.35rem 0.35rem 0.75rem;
    border-bottom: 1px solid var(--color-default-medium);
    background: var(--bg-subtle);
    cursor: grab;
    user-select: none;
    touch-action: none;
  }
  .head:active { cursor: grabbing; }
  h2 {
    margin: 0;
    color: var(--color-heading);
    font-size: 0.95rem;
    font-weight: 700;
    line-height: 1.2;
  }
  .close {
    margin-left: auto;
    width: 1.7rem;
    height: 1.7rem;
    border: 0;
    border-radius: 0.3rem;
    background: transparent;
    color: var(--color-heading);
    font-size: 1.15rem;
    line-height: 1;
    cursor: pointer;
  }
  .close:hover { background: var(--hover-bg); }
  .body {
    flex: 1 1 auto;
    overflow: auto;
    padding: 0.5rem;
  }
  .back {
    display: block;
    width: 100%;
    min-height: 1.6rem;
    margin-bottom: 0.35rem;
    border: 1px solid var(--color-default-medium);
    border-radius: 0.3rem;
    background: transparent;
    padding: 0.25rem 0.4rem;
    color: var(--color-heading);
    font-size: 0.75rem;
    text-align: left;
  }
  .back:hover { border-color: var(--color-default-strong); background: var(--hover-bg); }
  .icons {
    display: flex;
    flex-wrap: wrap;
    gap: 0.25rem;
    width: max-content;
    max-width: 26.5rem;
  }
  .icon {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.15rem;
    width: 6.4rem;
    border: 1px solid transparent;
    border-radius: 0.35rem;
    background: transparent;
    padding: 0.2rem;
    color: var(--color-heading);
  }
  .icon:hover, .icon.current { border-color: var(--color-default-strong); background: var(--hover-bg); }
  .glyph {
    position: relative;
    display: flex;
    width: 100%;
    aspect-ratio: 1;
    align-items: center;
    justify-content: center;
    overflow: hidden;
    background: #72a653;
    color: #fff;
    font-size: 0.8rem;
  }
  .glyph.folder { font-size: 1.4rem; }
  .glyph :global(svg) {
    position: absolute;
    inset: 0.45rem;
    display: block;
    width: calc(100% - 0.9rem);
    height: calc(100% - 0.9rem);
  }
  .plain { padding: 0.2rem; text-align: center; }
  .caption { font-size: 0.7rem; line-height: 1.1; text-align: center; }
  .color {
    display: flex;
    flex-direction: column;
    gap: 0.55rem;
    width: 14rem;
  }
  .copy {
    display: flex;
    width: 100%;
    aspect-ratio: 1;
    align-items: center;
    justify-content: center;
    overflow: hidden;
    background: #72a653;
  }
  .copy :global(svg) { display: block; width: 100%; height: 100%; }
  .picker {
    display: flex;
    flex-direction: column;
    gap: 0.55rem;
  }
  .ok {
    min-height: 1.8rem;
    border: 1px solid var(--color-default-medium);
    border-radius: 0.3rem;
    background: var(--bg-subtle);
    color: var(--color-heading);
    font-size: 0.8rem;
    font-weight: 700;
    cursor: pointer;
  }
  .ok:hover { border-color: var(--color-default-strong); background: var(--hover-bg); }
  .field, .hue {
    position: relative;
    border: 1px solid var(--color-default-medium);
    touch-action: none;
  }
  .field {
    height: 10rem;
    border-radius: 0.3rem;
    background-color: hsl(var(--hue), 100%, 50%);
    background-image:
      linear-gradient(to top, #000, transparent),
      linear-gradient(to right, #fff, transparent);
    cursor: crosshair;
  }
  .hue {
    height: 0.85rem;
    border-radius: 999px;
    background: linear-gradient(to right, #f00, #ff0, #0f0, #0ff, #00f, #f0f, #f00);
    cursor: pointer;
  }
  .knob {
    position: absolute;
    width: 0.85rem;
    height: 0.85rem;
    border: 2px solid #fff;
    border-radius: 50%;
    box-shadow: 0 0 0 1px rgba(15, 23, 42, 0.55);
    transform: translate(-50%, -50%);
    pointer-events: none;
  }
  .hue .knob { top: 50%; }
  .empty { margin: 0; padding: 0.4rem 0.55rem; font-size: 0.75rem; color: var(--color-body); }
</style>
