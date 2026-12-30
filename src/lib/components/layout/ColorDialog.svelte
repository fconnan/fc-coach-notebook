<script lang="ts">
  import { Button } from 'flowbite-svelte';
  import { CheckOutline, ClipboardOutline, CloseOutline, FileCopyOutline } from 'flowbite-svelte-icons';
  import { hexForInput, isColorValue } from '$lib/schema/params';
  import { joinColor, parseColorText, splitColor } from '$lib/schema/color';
  import ColorSwatches from './ColorSwatches.svelte';

  let {
    open = false,
    value = '',
    label = 'Couleur',
    onpick,
    oncancel,
    onconfirm
  }: {
    open?: boolean;
    value?: string;
    label?: string;
    onpick: (color: string, live: boolean) => void;
    oncancel: () => void;
    onconfirm: () => void;
  } = $props();

  let hexFocus = $state(false);
  let hexText = $state('');
  const shown = $derived(value && value !== 'none' ? value : '');
  const parts = $derived(splitColor(shown || '#000000'));
  const transparency = $derived(Math.round((1 - parts.alpha) * 100));
  const paint = $derived(shown || parts.hex);

  $effect(() => {
    const next = shown || parts.hex;
    if (!hexFocus) hexText = next;
  });

  function pickHex(event: Event) {
    const node = event.currentTarget;
    if (!(node instanceof HTMLInputElement)) return;
    onpick(joinColor(node.value, parts.alpha), true);
  }

  function typedHex(raw: string) {
    hexText = raw;
    const text = raw.trim();
    const next = text.startsWith('#') ? text : `#${text}`;
    if (!isColorValue(next)) return;
    const split = splitColor(next);
    onpick(joinColor(split.hex, split.alpha), true);
  }

  function pickTransparency(raw: string, live: boolean) {
    const text = raw.replace(',', '.').trim();
    if (text !== '' && !/^\d+(?:\.\d+)?$/.test(text)) return;
    const pct = text === '' ? 0 : Math.max(0, Math.min(100, Number(text)));
    onpick(joinColor(parts.hex, 1 - pct / 100), live);
  }

  async function copyHex() {
    const color = parseColorText(hexText) || parseColorText(shown || parts.hex);
    if (!color) return;
    try { await navigator.clipboard.writeText(color); } catch { /* presse-papiers indisponible */ }
  }

  async function pasteHex() {
    let raw = '';
    try { raw = await navigator.clipboard.readText(); } catch { return; }
    const color = parseColorText(raw);
    if (!color) return;
    hexFocus = false;
    hexText = color;
    onpick(color, true);
  }

  function onKey(event: KeyboardEvent) {
    if (open && event.key === 'Escape') oncancel();
  }
</script>

<svelte:window onkeydown={onKey} />

{#if open}
  <div class="backdrop" data-color-dialog="1">
    <button type="button" class="scrim" aria-label="Fermer" onclick={oncancel}></button>
    <div class="dialog" role="dialog" aria-labelledby="color-dialog-title" tabindex="-1">
      <p class="title" id="color-dialog-title">{label}</p>
      <div class="body">
        <label class="row">
          <span>Couleur</span>
          <span class="preview" title="Saisie graphique" style:--paint={paint}>
            <input type="color" value={hexForInput(parts.hex)} aria-label="Saisie graphique" oninput={pickHex} />
          </span>
        </label>
        <label class="row">
          <span>Transparence</span>
          <span class="alpha">
            <input
              type="range"
              min="0"
              max="100"
              step="1"
              value={String(transparency)}
              aria-label="Transparence"
              oninput={(event) => pickTransparency(event.currentTarget.value, true)}
            />
            <input
              type="text"
              inputmode="numeric"
              value={String(transparency)}
              aria-label="Transparence en pourcentage"
              oninput={(event) => pickTransparency(event.currentTarget.value, true)}
            />
            <span class="unit">%</span>
          </span>
        </label>
        <div class="row">
          <span>Hexadécimal</span>
          <span class="hex">
            <input
              type="text"
              spellcheck="false"
              autocomplete="off"
              value={hexText}
              aria-label="Hexadécimal"
              onfocus={() => { hexFocus = true; }}
              onblur={() => { hexFocus = false; hexText = shown || parts.hex; }}
              oninput={(event) => typedHex(event.currentTarget.value)}
            />
            <button type="button" class="round" title="Copier" aria-label="Copier" onclick={() => void copyHex()}>
              <FileCopyOutline class="h-3.5 w-3.5" />
            </button>
            <button type="button" class="round" title="Coller" aria-label="Coller" onclick={() => void pasteHex()}>
              <ClipboardOutline class="h-3.5 w-3.5" />
            </button>
          </span>
        </div>
        <hr />
        <ColorSwatches value={shown} onpick={(color) => onpick(color, true)} />
      </div>
      <div class="actions">
        <Button class="bar-icon" color="alternative" title="Fermer" aria-label="Fermer" onclick={oncancel}>
          <CloseOutline class="h-4 w-4" />
        </Button>
        <Button class="bar-icon" title="OK" aria-label="OK" onclick={onconfirm}>
          <CheckOutline class="h-4 w-4" />
        </Button>
      </div>
    </div>
  </div>
{/if}

<style>
  .backdrop {
    position: fixed;
    inset: 0;
    z-index: 80;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .scrim {
    position: absolute;
    inset: 0;
    border: 0;
    padding: 0;
    background: rgba(15, 23, 42, 0.28);
    cursor: default;
  }
  .dialog {
    position: relative;
    display: flex;
    flex-direction: column;
    width: min(23.5rem, calc(100vw - 2rem));
    overflow: hidden;
    border: 1px solid var(--color-default-medium);
    border-radius: 0.7rem;
    background: var(--color-neutral-primary);
    color: var(--color-heading);
    box-shadow: 0 12px 32px rgba(15, 23, 42, 0.18);
  }
  .title {
    margin: 0;
    padding: 0.85rem 0.95rem 0.7rem;
    border-bottom: 1px solid var(--color-default);
    font-size: 0.95rem;
    font-weight: 650;
  }
  .body {
    display: flex;
    flex-direction: column;
    gap: 0.55rem;
    padding: 0.75rem 0.95rem;
  }
  .row {
    display: grid;
    grid-template-columns: 6.6rem minmax(0, 1fr);
    align-items: center;
    gap: 0.55rem;
    font-size: 0.78rem;
  }
  .row > span:first-child { color: var(--color-body); }
  .preview {
    position: relative;
    display: block;
    width: 2.1rem;
    height: 1.55rem;
    overflow: hidden;
    border: 1px solid var(--color-default-medium);
    border-radius: 3px;
    cursor: pointer;
    background:
      linear-gradient(var(--paint), var(--paint)),
      linear-gradient(45deg, #d1d5db 25%, transparent 25%) 0 0 / 8px 8px,
      linear-gradient(-45deg, #d1d5db 25%, transparent 25%) 0 4px / 8px 8px,
      linear-gradient(45deg, transparent 75%, #d1d5db 75%) 4px -4px / 8px 8px,
      linear-gradient(-45deg, transparent 75%, #d1d5db 75%) -4px 0 / 8px 8px,
      #fff;
  }
  .preview input {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    padding: 0;
    border: 0;
    opacity: 0;
    cursor: pointer;
  }
  .row input[type='text'] {
    width: 7.4rem;
    height: 1.55rem;
    border: 1px solid var(--color-default-medium);
    border-radius: 3px;
    background: var(--color-neutral-primary);
    color: var(--color-heading);
    padding: 0 0.35rem;
    font: inherit;
  }
  .hex {
    display: flex;
    align-items: center;
    gap: 0.3rem;
    min-width: 0;
  }
  .round {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 1.55rem;
    height: 1.55rem;
    padding: 0;
    border: 1px solid var(--color-default-medium);
    border-radius: 9999px;
    background: var(--color-neutral-primary);
    color: var(--color-heading);
    cursor: pointer;
  }
  .alpha {
    display: flex;
    align-items: center;
    gap: 0.4rem;
    min-width: 0;
  }
  .alpha input[type='range'] {
    flex: 1;
    min-width: 0;
    height: 1.55rem;
    margin: 0;
    accent-color: var(--color-brand);
  }
  .alpha input[type='text'] { width: 3.2rem; flex: none; }
  .unit { color: var(--color-body); }
  hr {
    margin: 0.2rem 0 0;
    border: 0;
    border-top: 1px solid var(--color-default);
  }
  .actions {
    display: flex;
    justify-content: flex-end;
    gap: 0.4rem;
    padding: 0.7rem 0.95rem 0.8rem;
    border-top: 1px solid var(--color-default);
  }
</style>
