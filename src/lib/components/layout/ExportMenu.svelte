<script lang="ts">
  import { onMount } from 'svelte';
  import { Alert, Button, Modal } from 'flowbite-svelte';
  import { listExports, prepareExport, type ExportOffer, type PrintOrientation } from '$lib/export/run';

  let { only = [] }: { only?: string[] } = $props();

  let exportOpen = $state(false);
  let exportOffers = $state<ExportOffer[]>([]);
  let exportDialog = $state(false);
  let exportBusy = $state(false);
  let exportTitle = $state('Exporter');
  let exportLabel = $state('');
  let exportDone = $state(0);
  let exportTotal = $state(1);
  let exportError = $state('');
  let exportReady = $state<{ filename: string; warning: string } | null>(null);
  let exportTicket = 0;
  let exportUrl = $state('');
  let exportFormat = $state('');
  let exportFrame = $state<HTMLIFrameElement | null>(null);
  const exportPercent = $derived(exportTotal > 0 ? Math.min(100, Math.round((exportDone / exportTotal) * 100)) : 0);
  const exportHtml = $derived(exportFormat === 'html');
  const exportItems = $derived(exportOffers.flatMap(offer => offer.formats.map(format => ({
    name: offer.name,
    format,
    orientation: 'landscape' as const,
    label: `${offer.name.toUpperCase()} : ${format.toUpperCase()}`
  }))));

  function releaseExport() {
    if (exportUrl) URL.revokeObjectURL(exportUrl);
    exportUrl = '';
  }

  function closeExport() {
    exportTicket += 1;
    exportBusy = false;
    exportDialog = false;
    exportReady = null;
    exportFormat = '';
    releaseExport();
    exportError = '';
  }

  async function runExport(name: string, format: string, orientation: PrintOrientation = 'landscape') {
    const mine = ++exportTicket;
    const chosen = only;
    exportOpen = false;
    exportReady = null;
    exportFormat = format;
    releaseExport();
    exportError = '';
    exportLabel = 'Préparation';
    exportDone = 0;
    exportTotal = 1;
    exportBusy = true;
    exportTitle = `${name.toUpperCase()} : ${format.toUpperCase()}`;
    exportDialog = true;
    try {
      const file = await prepareExport(name, format, (done, total, label) => {
        if (mine !== exportTicket) return;
        exportDone = done;
        exportTotal = total;
        exportLabel = label;
      }, orientation, chosen);
      if (mine !== exportTicket) return;
      exportUrl = URL.createObjectURL(file.blob);
      exportReady = { filename: file.filename, warning: file.warning || '' };
      exportDone = exportTotal;
    } catch (error) {
      if (mine !== exportTicket) return;
      exportError = error instanceof Error ? error.message : 'Export impossible';
    } finally {
      if (mine === exportTicket) exportBusy = false;
    }
  }

  function downloadExport() {
    if (!exportReady || !exportUrl) return;
    const link = document.createElement('a');
    link.href = exportUrl;
    link.download = exportReady.filename;
    link.click();
  }

  function printExport() {
    const win = exportFrame?.contentWindow;
    if (!win) return;
    win.focus();
    win.print();
  }

  function onExportKey(event: KeyboardEvent) {
    if (!exportDialog || exportFormat !== 'html' || !exportReady) return;
    if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 'p') return;
    event.preventDefault();
    event.stopPropagation();
    printExport();
  }

  onMount(() => {
    void listExports().then(offers => { exportOffers = offers; }).catch(() => { exportOffers = []; });
    const close = (event: MouseEvent) => {
      const target = event.target;
      if (target instanceof Element && target.closest('.export-menu')) return;
      exportOpen = false;
    };
    document.addEventListener('click', close);
    return () => {
      document.removeEventListener('click', close);
      releaseExport();
    };
  });
</script>

<svelte:window onkeydowncapture={onExportKey} />

<div class="export-menu relative">
  <Button size="sm" color="alternative" disabled={exportDialog} aria-expanded={exportOpen} aria-haspopup="menu" onclick={() => { exportOpen = !exportOpen; }}>Exporter</Button>
  {#if exportOpen}
    <div class="export-list" role="menu">
      {#each exportItems as item (`${item.name}-${item.format}-${item.orientation}`)}
        <button type="button" role="menuitem" onclick={() => { void runExport(item.name, item.format, item.orientation); }}>{item.label}</button>
      {:else}
        <p>Aucun modèle</p>
      {/each}
    </div>
  {/if}
</div>

<Modal
  title={exportTitle}
  class={exportHtml ? 'export-preview-dialog' : ''}
  bind:open={() => exportDialog, (next) => {
    if (next === exportDialog) return;
    if (!next) closeExport();
    else exportDialog = true;
  }}
  size={exportHtml ? 'xl' : 'md'}
  dismissable={!exportBusy}
  outsideclose={!exportBusy}
>
  {#if exportBusy}
    <p class="mb-3 text-sm">{exportLabel}</p>
    <div class="export-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow={exportPercent} aria-label={exportLabel}>
      <span style:width="{exportPercent}%"></span>
    </div>
    <p class="mt-2 text-right text-sm">{exportPercent} %</p>
  {:else if exportError}
    <Alert color="red">{exportError}</Alert>
    <div class="mt-4 flex justify-end">
      <Button color="alternative" onclick={closeExport}>Fermer</Button>
    </div>
  {:else if exportReady && exportHtml}
    <div class="export-sheet">
      {#if exportReady.warning}<Alert color="yellow">{exportReady.warning}</Alert>{/if}
      <iframe class="export-preview" title={exportReady.filename} src={exportUrl} bind:this={exportFrame}></iframe>
      <div class="flex justify-end gap-2">
        <Button color="alternative" onclick={printExport}>Imprimer</Button>
        <Button color="alternative" onclick={downloadExport}>Sauvegarder</Button>
        <Button color="brand" href={exportUrl} target="_blank">Ouvrir</Button>
      </div>
    </div>
  {:else if exportReady}
    {#if exportReady.warning}<Alert color="yellow" class="mb-3">{exportReady.warning}</Alert>{/if}
    <p class="text-sm">{exportReady.filename}</p>
    <div class="mt-4 flex justify-end gap-2">
      <Button color="alternative" onclick={downloadExport}>Télécharger</Button>
      <Button color="brand" href={exportUrl} target="_blank">Ouvrir</Button>
    </div>
  {/if}
</Modal>

<style>
  .export-list {
    position: absolute;
    z-index: 20;
    right: 0;
    top: calc(100% + 0.35rem);
    min-width: 12.5rem;
    padding: 0.25rem;
    border: 1px solid var(--color-default);
    border-radius: 0.5rem;
    background: var(--color-neutral-primary-soft);
    box-shadow: 0 8px 24px rgb(0 0 0 / 0.12);
  }
  .export-list button, .export-list p {
    display: block;
    width: 100%;
    padding: 0.4rem 0.65rem;
    border: 0;
    border-radius: 0.35rem;
    background: transparent;
    color: var(--color-heading);
    text-align: left;
    font: inherit;
    font-size: 0.85rem;
    white-space: nowrap;
    cursor: pointer;
  }
  .export-list button:hover { background: var(--color-neutral-secondary-soft); }
  .export-list p { margin: 0; color: var(--color-body); cursor: default; }
  .export-bar {
    height: 0.5rem;
    overflow: hidden;
    border-radius: 999px;
    background: var(--color-neutral-secondary-soft);
  }
  .export-bar span {
    display: block;
    height: 100%;
    background: var(--color-brand);
    transition: width 0.2s ease;
  }
  .export-sheet {
    display: flex;
    flex: 1 1 auto;
    flex-direction: column;
    gap: 0.75rem;
    height: 100%;
    min-height: 0;
  }
  .export-preview {
    flex: 1 1 auto;
    width: 100%;
    min-height: 0;
    border: 1px solid var(--color-default-medium);
    border-radius: var(--radius-base);
    background: #fff;
  }
  :global(dialog.export-preview-dialog) {
    display: flex !important;
    flex-direction: column;
    overflow: hidden;
    width: min(96vw, 88rem);
    height: min(92vh, 56rem);
    max-width: none;
    max-height: min(92vh, 56rem);
  }
  :global(dialog.export-preview-dialog [data-part="body"]) {
    display: flex !important;
    flex: 1 1 auto;
    flex-direction: column;
    min-height: 0;
    overflow: hidden;
  }
</style>
