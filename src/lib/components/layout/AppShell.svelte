<script lang="ts">
  import type { Snippet } from 'svelte';
  import logo from '$lib/assets/logo.png';
  import { Button, Navbar, NavBrand } from 'flowbite-svelte';
  import { onMount } from 'svelte';
  import { readSettings, replaceSettings, settingsOpen, settingsAsk, settingsPage } from '$lib/schema/viewStyles';
  import { folderLabel, needsPermission, pickWorkspace, refreshWorkspace, resumeWorkspace, showHome, workspaceOpen } from '$lib/workspace/state';
  import { confirmRefreshLoss, editorsDirty, permitUnload } from '$lib/workspace/editorLeave';
  import PrintRoot from '$lib/print/PrintRoot.svelte';
  import { pageWide, schemaFill, uiDark } from '$lib/schema/chrome';

  let { children, fill = false, bar }: { children?: Snippet; fill?: boolean; bar?: Snippet } = $props();

  const DARK = 'fctactics_ui_dark';
  let choosing = $state(false);
  let full = $state(false);

  function toggleDark() {
    const dark = document.documentElement.classList.toggle('dark');
    uiDark.set(dark);
    try { sessionStorage.setItem(DARK, dark ? '1' : '0'); } catch { /* ignore */ }
  }

  onMount(() => {
    uiDark.set(document.documentElement.classList.contains('dark'));
    const sync = () => { full = Boolean(document.fullscreenElement); };
    document.addEventListener('fullscreenchange', sync);
    return () => document.removeEventListener('fullscreenchange', sync);
  });

  function toggleFull() {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void document.documentElement.requestFullscreen();
  }

  async function refresh() {
    const dirty = editorsDirty();
    if (dirty && !(await confirmRefreshLoss())) return;
    if (dirty) {
      permitUnload();
      location.reload();
      return;
    }
    await refreshWorkspace();
  }

  async function changeFolder() {
    choosing = true;
    try {
      if ($needsPermission && !$workspaceOpen) await resumeWorkspace();
      else await pickWorkspace(false);
    } finally {
      choosing = false;
    }
  }

  onMount(() => {
    let stop = false;
    void (async () => {
      try {
        const response = await fetch('/api/settings');
        if (!response.ok || stop) return;
        const body = await response.json() as { settings?: unknown };
        const next = readSettings(body.settings);
        if (!next || stop) return;
        replaceSettings(next);
      } catch { /* la session reste */ }
    })();
    return () => { stop = true; };
  });

  $effect(() => {
    if (!$settingsAsk) return;
    settingsPage.set(true);
    settingsAsk.set(false);
  });

</script>

<div class={['app-shell flex h-screen flex-col overflow-hidden bg-gray-100 text-gray-900 dark:bg-gray-950 dark:text-white', $schemaFill && 'schema-fill']}>
  {#if !$schemaFill}
  <Navbar fluid class="shrink-0">
    <NavBrand href="#marque" onclick={(e) => { e.preventDefault(); if ($workspaceOpen) void showHome(); }}>
      <img src={logo} alt="" class="me-3 h-10 w-auto object-contain" />
      <span class="flex flex-col items-start text-left">
        <span class="text-lg font-semibold whitespace-nowrap">FC Coach Notebook</span>
        <span class="text-sm font-normal text-gray-500 dark:text-gray-400">Préparer la saison d’entraînement</span>
      </span>
    </NavBrand>
    <div class="ms-auto flex items-center gap-2">
      <Button color="alternative" onclick={() => settingsPage.set(true)}>Réglages</Button>
      <Button color="alternative" onclick={toggleFull}>{full ? 'Fenêtré' : 'Plein écran'}</Button>
      <Button color="alternative" onclick={toggleDark}>{$uiDark ? 'Mode clair' : 'Mode sombre'}</Button>
    </div>
  </Navbar>
  {/if}
  {#if bar && !$schemaFill}
    <div class="flex shrink-0 items-center px-2 py-1.5 sm:px-4" data-scope="app-path">
      {@render bar()}
    </div>
  {/if}
  <div class={$schemaFill || fill ? 'flex min-h-0 flex-1 flex-col overflow-hidden' : 'min-h-0 flex-1 overflow-y-auto'}>
    <main class={$schemaFill ? 'flex h-full min-h-0 flex-col p-0' : fill ? 'flex h-full min-h-0 flex-col px-4 py-4' : $pageWide ? 'is-wide w-full px-4 py-6' : 'mx-auto w-full max-w-6xl px-4 py-6'}>
      {#if children}{@render children()}{/if}
    </main>
  </div>
</div>
<PrintRoot />
