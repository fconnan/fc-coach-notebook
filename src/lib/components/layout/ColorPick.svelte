<script lang="ts">
  import ColorDialog from './ColorDialog.svelte';

  let {
    value = '',
    label = 'Couleur',
    onpick
  }: {
    value?: string;
    label?: string;
    onpick: (color: string, live: boolean) => void;
  } = $props();

  let open = $state(false);
  let start = $state('');
  const shown = $derived(value && value !== 'none' ? value : '');

  function show() {
    start = value;
    open = true;
  }

  function cancel() {
    if (start !== value) onpick(start, false);
    open = false;
  }

  function confirm() {
    open = false;
  }
</script>

<button
  type="button"
  class="chip"
  class:empty={!shown}
  style:--paint={shown || 'transparent'}
  aria-label={label}
  title={shown || label}
  onclick={show}
></button>

<ColorDialog {open} {value} {label} {onpick} oncancel={cancel} onconfirm={confirm} />

<style>
  .chip {
    width: 1.45rem;
    height: 1.25rem;
    padding: 0;
    border: 1px solid var(--color-default-medium);
    border-radius: 2px;
    cursor: pointer;
    background:
      linear-gradient(var(--paint), var(--paint)),
      linear-gradient(45deg, #d1d5db 25%, transparent 25%) 0 0 / 8px 8px,
      linear-gradient(-45deg, #d1d5db 25%, transparent 25%) 0 4px / 8px 8px,
      linear-gradient(45deg, transparent 75%, #d1d5db 75%) 4px -4px / 8px 8px,
      linear-gradient(-45deg, transparent 75%, #d1d5db 75%) -4px 0 / 8px 8px,
      #fff;
  }
  .chip.empty {
    --paint: transparent;
  }
</style>
