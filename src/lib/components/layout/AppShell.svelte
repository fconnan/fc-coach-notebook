<script lang="ts">
  import type { Snippet } from 'svelte';
  import logo from '$lib/assets/logo.png';
  import { Alert, Button, Input, Label, Modal, Navbar, NavBrand } from 'flowbite-svelte';
  import { ArrowLeftToBracketOutline, ArrowRightToBracketOutline, CogOutline, DotsHorizontalOutline, ExpandOutline, MinimizeOutline, MoonOutline, SunOutline } from 'flowbite-svelte-icons';
  import { onMount } from 'svelte';
  import { loadPalette, readSettings, replaceSettings, settingsAsk } from '$lib/schema/viewStyles';
  import { refreshWorkspace, showHome, showSettings, workspaceOpen } from '$lib/workspace/state';
  import {
    account,
    avatarInk,
    canEdit,
    coachInitial,
    connectProfile,
    DEFAULT_AVATAR_COLOR,
    directory,
    disconnectProfile
  } from '$lib/workspace/profiles';
  import PrintRoot from '$lib/print/PrintRoot.svelte';
  import QuickAdd from './QuickAdd.svelte';
  import { pageWide, schemaFill, uiDark } from '$lib/schema/chrome';

  let { children, fill = false, bar }: { children?: Snippet; fill?: boolean; bar?: Snippet } = $props();

  const DARK = 'fctactics_ui_dark';
  let full = $state(false);
  let toolsMenu = $state(false);
  let toolsRoot = $state<HTMLDivElement | null>(null);
  let accountMenu = $state(false);
  let accountRoot = $state<HTMLDivElement | null>(null);
  let loginOpen = $state(false);
  let loginProfile = $state('');
  let loginPassword = $state('');
  let loginError = $state('');
  let loginBusy = $state(false);

  const accountCard = $derived($directory.find(item => item.id === $account));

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

  function openLogin() {
    accountMenu = false;
    loginProfile = '';
    loginPassword = '';
    loginError = '';
    loginOpen = true;
  }

  async function submitLogin() {
    loginBusy = true;
    loginError = '';
    try {
      const error = await connectProfile(loginProfile.trim(), loginPassword);
      if (error) {
        loginError = error;
        return;
      }
      loginPassword = '';
      loginOpen = false;
      await refreshWorkspace();
      await showHome();
    } finally {
      loginBusy = false;
    }
  }

  async function logout() {
    accountMenu = false;
    await disconnectProfile();
    await refreshWorkspace();
  }

  onMount(() => {
    let stop = false;
    void loadPalette();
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
    showSettings();
    settingsAsk.set(false);
  });

</script>

<svelte:document onclick={(event) => {
  const target = event.target;
  if (!(target instanceof Node)) return;
  if (toolsMenu && !toolsRoot?.contains(target)) toolsMenu = false;
  if (accountMenu && !accountRoot?.contains(target)) accountMenu = false;
}} />

<div class={['app-shell flex h-full flex-col overflow-hidden bg-gray-100 text-gray-900 dark:bg-gray-950 dark:text-white', $schemaFill && 'schema-fill']}>
  {#if !$schemaFill}
  <Navbar fluid class="shrink-0">
    <NavBrand class="min-w-0" href="#marque" onclick={(e) => { e.preventDefault(); if ($workspaceOpen) void showHome(); }}>
      <img src={logo} alt="" class="me-2 h-7 w-auto shrink-0 object-contain sm:me-3 sm:h-10" />
      <span class="flex min-w-0 flex-col items-start text-left">
        <span class="truncate text-base font-semibold sm:text-lg">FC Coach Notebook</span>
        <span class="hidden text-sm font-normal text-gray-500 sm:block dark:text-gray-400">Préparer la saison d’entraînement</span>
      </span>
    </NavBrand>
    <div class="ms-auto flex shrink-0 items-center gap-2">
      {#if $workspaceOpen && $canEdit}<QuickAdd />{/if}
      <div class="relative sm:hidden" bind:this={toolsRoot}>
        <Button class="bar-icon" color="alternative" aria-label="Outils" title="Outils" aria-expanded={toolsMenu} aria-haspopup="menu" onclick={(event) => { event.stopPropagation(); toolsMenu = !toolsMenu; accountMenu = false; }}>
          <DotsHorizontalOutline class="h-4 w-4" />
        </Button>
        {#if toolsMenu}
          <div class="absolute end-0 top-full z-30 mt-1 min-w-52 rounded-lg border border-gray-200 bg-white py-1 shadow-lg dark:border-gray-700 dark:bg-gray-900" role="menu">
            <button type="button" class="flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-gray-100 dark:hover:bg-gray-800" role="menuitem" onclick={() => { toolsMenu = false; showSettings(); }}>
              <CogOutline class="h-4 w-4 shrink-0" />
              Paramètres
            </button>
            <button type="button" class="flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-gray-100 dark:hover:bg-gray-800" role="menuitem" onclick={() => { toolsMenu = false; toggleFull(); }}>
              {#if full}
                <MinimizeOutline class="h-4 w-4 shrink-0" />
                Quitter le plein écran
              {:else}
                <ExpandOutline class="h-4 w-4 shrink-0" />
                Plein écran
              {/if}
            </button>
            <button type="button" class="flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-gray-100 dark:hover:bg-gray-800" role="menuitem" onclick={() => { toolsMenu = false; toggleDark(); }}>
              <SunOutline class="hidden h-4 w-4 shrink-0 dark:block" />
              <MoonOutline class="h-4 w-4 shrink-0 dark:hidden" />
              <span class="dark:hidden">Thème sombre</span>
              <span class="hidden dark:inline">Thème clair</span>
            </button>
          </div>
        {/if}
      </div>
      <div class="hidden items-center gap-2 sm:flex">
        <Button class="bar-icon" color="alternative" aria-label="Paramètres" title="Paramètres" onclick={() => showSettings()}>
          <CogOutline class="h-4 w-4" />
        </Button>
        <Button class="bar-icon" color="alternative" aria-pressed={full} aria-label={full ? 'Quitter le plein écran' : 'Plein écran'} title={full ? 'Quitter le plein écran' : 'Plein écran'} onclick={toggleFull}>
          {#if full}
            <MinimizeOutline class="h-4 w-4" />
          {:else}
            <ExpandOutline class="h-4 w-4" />
          {/if}
        </Button>
        <Button class="bar-icon" color="alternative" aria-label={$uiDark ? 'Thème clair' : 'Thème sombre'} title={$uiDark ? 'Thème clair' : 'Thème sombre'} onclick={toggleDark}>
          <SunOutline class="hidden h-4 w-4 dark:block" />
          <MoonOutline class="block h-4 w-4 dark:hidden" />
        </Button>
      </div>
      {#if $account}
        <div class="relative" bind:this={accountRoot}>
          <Button class="bar-icon avatar-btn" color="alternative" aria-label={$account} title={accountCard?.name || $account} aria-expanded={accountMenu} aria-haspopup="menu" onclick={(event) => { event.stopPropagation(); accountMenu = !accountMenu; toolsMenu = false; }}>
            {@render face(accountCard?.name || $account, accountCard?.color, 'h-full w-full text-xs')}
          </Button>
          {#if accountMenu}
            <div class="absolute end-0 top-full z-30 mt-1 min-w-52 rounded-lg border border-gray-200 bg-white py-1 shadow-lg dark:border-gray-700 dark:bg-gray-900" role="menu">
              <p class="flex items-center gap-2 px-3 py-2 text-sm font-medium">
                {@render face(accountCard?.name || $account, accountCard?.color, 'h-7 w-7 text-xs')}
                {accountCard?.name || $account}
              </p>
              <button type="button" class="flex w-full items-center gap-2 border-t border-gray-100 px-3 py-2 text-left text-sm hover:bg-gray-100 dark:border-gray-800 dark:hover:bg-gray-800" role="menuitem" onclick={() => { void logout(); }}>
                <ArrowLeftToBracketOutline class="h-4 w-4 shrink-0" />
                Déconnexion
              </button>
            </div>
          {/if}
        </div>
      {:else}
        <Button class="bar-icon" color="alternative" aria-label="Connexion" title="Connexion" onclick={openLogin}>
          <ArrowRightToBracketOutline class="h-4 w-4" />
        </Button>
      {/if}
    </div>
  </Navbar>
  {/if}
  {#if bar && !$schemaFill}
    <div class="flex min-w-0 shrink-0 items-start px-2 py-1.5 sm:px-4" data-scope="app-path">
      {@render bar()}
    </div>
  {/if}
  <div class={$schemaFill || fill ? 'flex min-h-0 flex-1 flex-col overflow-hidden' : 'min-h-0 flex-1 overflow-y-auto'}>
    <main class={$schemaFill ? 'flex h-full min-h-0 flex-col p-0' : fill ? 'flex h-full min-h-0 flex-col px-2 py-3 sm:px-4 sm:py-4' : $pageWide ? 'is-wide w-full px-2 py-4 sm:px-4 sm:py-6' : 'mx-auto w-full max-w-6xl px-2 py-4 sm:px-4 sm:py-6'}>
      {#if children}{@render children()}{/if}
    </main>
  </div>
</div>
<PrintRoot />

{#snippet face(name: string, color: string | undefined, size: string)}
  {@const background = color || DEFAULT_AVATAR_COLOR}
  <span class="inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full font-semibold {size}" style:background-color={background} style:color={avatarInk(background)}>
    {coachInitial(name)}
  </span>
{/snippet}

<Modal bind:open={loginOpen} title="Connexion" size="sm">
  <Label>Coach
    <Input class="mt-1" autocomplete="username" bind:value={loginProfile} />
  </Label>
  <Label class="mt-3">Mot de passe
    <Input class="mt-1" type="password" autocomplete="current-password" bind:value={loginPassword} onkeydown={(event) => { if (event.key === 'Enter') void submitLogin(); }} />
  </Label>
  {#if loginError}<Alert color="red" class="mt-3">{loginError}</Alert>{/if}
  <div class="mt-4 flex justify-end gap-2">
    <Button color="alternative" onclick={() => (loginOpen = false)}>Annuler</Button>
    <Button color="brand" disabled={loginBusy || !loginProfile.trim()} onclick={() => { void submitLogin(); }}>Connexion</Button>
  </div>
</Modal>
