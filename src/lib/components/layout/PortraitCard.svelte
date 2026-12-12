<script lang="ts">
import { Alert, Button, Card, Heading, Input, Label, Modal } from 'flowbite-svelte';
import { PenOutline } from 'flowbite-svelte-icons';
import ActionMenu from './ActionMenu.svelte';

  let {
    photo = '',
    name = '',
    editable = true,
    onphoto,
    onname,
    onerror,
    menuInText = false,
    heading = '',
    class: className = ''
  } = $props<{
    photo?: string;
    name?: string;
    editable?: boolean;
    onphoto?: (file: File) => void | Promise<void>;
    onname?: (name: string) => void | Promise<string | null | void>;
    onerror?: (message: string) => void;
    menuInText?: boolean;
    heading?: string;
    class?: string;
  }>();

  let nameOpen = $state(false);
  let nameDraft = $state('');
  let nameError = $state('');
  let savingName = $state(false);
let fileInput = $state<HTMLInputElement | null>(null);

  function openEdit() {
    nameDraft = name;
    nameError = '';
    nameOpen = true;
  }

  async function saveName() {
    const next = nameDraft.trim();
    if (!next) {
      nameError = 'Indique un nom.';
      return;
    }
    if (next === name.trim()) {
      nameOpen = false;
      return;
    }
    savingName = true;
    try {
      const error = await onname?.(next);
      if (error) {
        nameError = error;
        return;
      }
      nameOpen = false;
    } catch {
      nameError = 'Enregistrement impossible.';
    } finally {
      savingName = false;
    }
  }

  function pickPhoto() {
    fileInput?.click();
  }

  function choose(event: Event) {
    const input = event.currentTarget;
    if (!(input instanceof HTMLInputElement)) return;
    const file = input.files?.[0];
    input.value = '';
    if (file) void onphoto?.(file);
  }

  const CLIPBOARD_BLOCKED = 'Le navigateur refuse la lecture du presse-papiers : fais Ctrl+V sur la page.';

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
    if (!onphoto) return;
    const file = clipboardFile(event.clipboardData);
    if (!file) return;
    const target = event.target;
    const inField = target instanceof HTMLElement && (target.isContentEditable || Boolean(target.closest('input, textarea, select')));
    if (inField && !nameOpen) return;
    event.preventDefault();
    void onphoto(new File([file], 'photo', { type: file.type || 'image/png' }));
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
      return new File([blob], 'photo', { type: blob.type || type });
    }
    return null;
  }

  async function pastePhoto() {
    try {
      const file = await clipboardImage();
      if (file) {
        await onphoto?.(file);
        return;
      }
      onerror?.(document.hasFocus() ? 'Aucune image à coller.' : CLIPBOARD_BLOCKED);
    } catch {
      onerror?.(CLIPBOARD_BLOCKED);
    }
  }

  $effect(() => {
    if (!nameOpen) return;
    const timer = setTimeout(() => {
      document.querySelector<HTMLInputElement>('#portrait-name input')?.focus();
      document.querySelector<HTMLInputElement>('#portrait-name input')?.select();
    }, 0);
    return () => clearTimeout(timer);
  });
</script>

<svelte:window onpaste={pastedImage} />

{#snippet editMenu()}
  <ActionMenu>
    <button type="button" role="menuitem" onclick={openEdit}>
      <PenOutline class="h-4 w-4 shrink-0" />
      Modifier
    </button>
  </ActionMenu>
{/snippet}

{#if heading}
  <div class="mb-3 flex items-center justify-between gap-2">
    <Heading tag="h2" class="text-xl">{heading}</Heading>
    {#if editable}
      {@render editMenu()}
    {/if}
  </div>
{/if}
<Card size="xl" class="overflow-hidden p-0 {className}">
  <div class="panel relative flex flex-col sm:flex-row sm:items-stretch">
    {#if editable && !heading && !menuInText}
      <div class="absolute end-3 top-3 z-10">
        {@render editMenu()}
      </div>
    {/if}
    <div class="relative flex min-w-0 flex-1 items-center gap-2 px-4 py-4 sm:px-6" class:pe-16={editable && !heading}>
      {#if editable && !heading && menuInText}
        <div class="absolute end-3 top-3 z-10">
          {@render editMenu()}
        </div>
      {/if}
      <p class="min-w-0 text-2xl font-semibold break-words text-heading">{name}</p>
    </div>
    <div class="shot relative aspect-square w-full shrink-0 sm:aspect-auto sm:h-44 sm:w-44">
      {#if photo}
        <img src={photo} alt="" class="absolute inset-0 h-full w-full object-cover" />
      {:else}
        <span class="absolute inset-0 flex items-center justify-center bg-gray-100 text-sm dark:bg-gray-700">Photo</span>
      {/if}
    </div>
  </div>
</Card>
<input bind:this={fileInput} class="hidden" type="file" accept="image/*" onchange={choose} />

<Modal title="Modifier" bind:open={nameOpen} size="md">
  <form id="portrait-name" onsubmit={(event) => { event.preventDefault(); void saveName(); }}>
    <Label>Nom
      <Input class="mt-1" bind:value={nameDraft} />
    </Label>
    <div class="mt-4 flex items-center gap-3">
      {#if photo}
        <img src={photo} alt="" class="h-16 w-16 shrink-0 rounded object-cover" />
      {/if}
      <div class="flex flex-wrap gap-2">
        <Button color="alternative" type="button" onclick={pickPhoto}>Importer</Button>
        <Button color="alternative" type="button" onpointerdown={() => window.focus()} onclick={() => { void pastePhoto(); }}>Coller</Button>
      </div>
    </div>
    {#if nameError}<Alert color="red" class="mt-3">{nameError}</Alert>{/if}
  </form>
  {#snippet footer()}
    <Button color="alternative" onclick={() => { nameOpen = false; }}>Annuler</Button>
    <Button color="brand" type="submit" form="portrait-name" disabled={savingName}>OK</Button>
  {/snippet}
</Modal>

