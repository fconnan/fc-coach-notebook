<script lang="ts">
  let {
    logo = '',
    editable = true,
    onlogo,
    onfile,
    onerror
  }: {
    logo?: string;
    editable?: boolean;
    onlogo?: (value: string) => void;
    onfile?: (file: File) => void | Promise<void>;
    onerror?: (message: string) => void;
  } = $props();

  let fileInput = $state<HTMLInputElement | null>(null);
  const src = $derived.by(() => {
    if (!logo) return '';
    if (/^https?:\/\//i.test(logo)) return logo;
    return `/api/settings/logo?v=${encodeURIComponent(logo)}`;
  });

  const CLIPBOARD_BLOCKED = 'Le navigateur refuse la lecture du presse-papiers : fais Ctrl+V sur la page.';

  function pick() {
    fileInput?.click();
  }

  function choose(event: Event) {
    const input = event.currentTarget;
    if (!(input instanceof HTMLInputElement)) return;
    const file = input.files?.[0];
    input.value = '';
    if (file) void onfile?.(file);
  }

  function clipboardFile(data: DataTransfer | null): File | null {
    if (!data) return null;
    for (const entry of data.items) {
      if (entry.kind !== 'file') continue;
      const file = entry.getAsFile();
      if (file && (file.type.startsWith('image/') || entry.type.startsWith('image/'))) return file;
    }
    for (const file of data.files) {
      if (file.type.startsWith('image/')) return file;
    }
    return null;
  }

  function pastedImage(event: ClipboardEvent) {
    if (!editable || !onfile) return;
    const file = clipboardFile(event.clipboardData);
    if (!file) return;
    const target = event.target;
    const inField = target instanceof HTMLElement && (target.isContentEditable || Boolean(target.closest('input, textarea, select')));
    if (inField) return;
    event.preventDefault();
    void onfile(new File([file], 'logo', { type: file.type || 'image/png' }));
  }

  async function clipboardImage(): Promise<File | null> {
    if (!navigator.clipboard?.read) return null;
    window.focus();
    if (!document.hasFocus()) {
      await new Promise(resolve => setTimeout(resolve, 50));
      window.focus();
    }
    if (!document.hasFocus()) return null;
    const items = await navigator.clipboard.read();
    for (const item of items) {
      const type = item.types.find(entry => entry.startsWith('image/'));
      if (!type) continue;
      const blob = await item.getType(type);
      return new File([blob], 'logo', { type: blob.type || type });
    }
    return null;
  }

  async function paste() {
    try {
      const file = await clipboardImage();
      if (file) {
        await onfile?.(file);
        return;
      }
      onerror?.(document.hasFocus() ? 'Aucune image à coller.' : CLIPBOARD_BLOCKED);
    } catch {
      onerror?.(CLIPBOARD_BLOCKED);
    }
  }
</script>

<svelte:window onpaste={pastedImage} />

<div class="logo">
  <div class="preview">
    {#if src}
      <img {src} alt="" />
    {:else}
      <span>Logo</span>
    {/if}
  </div>
  {#if editable}
    <div class="actions">
      <button type="button" onclick={pick}>Importer</button>
      <button type="button" onpointerdown={() => window.focus()} onclick={() => { void paste(); }}>Coller</button>
      {#if logo}
        <button type="button" onclick={() => onlogo?.('')}>Retirer</button>
      {/if}
    </div>
  {/if}
  <input bind:this={fileInput} class="hidden" type="file" accept="image/*" onchange={choose} />
</div>

<style>
  .logo {
    display: flex;
    flex-direction: column;
    gap: 0.55rem;
  }
  .preview {
    position: relative;
    width: 7.5rem;
    height: 7.5rem;
    border: 1px solid var(--color-default-medium);
    border-radius: 0.35rem;
    overflow: hidden;
    background: var(--color-neutral-secondary-medium, #f3f4f6);
  }
  .preview img {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    object-fit: contain;
  }
  .preview span {
    position: absolute;
    inset: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 0.75rem;
    color: var(--color-body);
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
  }
  .actions button {
    border: 1px solid var(--color-default-medium);
    border-radius: 2px;
    background: var(--color-neutral-primary);
    color: var(--color-heading);
    padding: 0.15rem 0.5rem;
    font: inherit;
    font-size: 0.75rem;
  }
  .hidden { display: none; }
</style>
