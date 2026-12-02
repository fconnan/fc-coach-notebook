<script lang="ts">
  import logo from '$lib/assets/logo.png';
  import '../app.css';
  import { onMount } from 'svelte';
  import { refreshSession } from '$lib/storage/cloudClient';
  import { idbDel } from '$lib/storage/idb';
  import { startAutosave } from '$lib/storage/session';
  import { installDialogFrames } from '$lib/components/layout/dialogFrame';
  import { installAddress } from '$lib/workspace/address';
  import { restoreWorkspace, startWorkspaceAutosave } from '$lib/workspace/state';

  let { children } = $props();

  onMount(() => {
    if (location.pathname === '/impression') return;
    const stopFrames = installDialogFrames();
    const blockPageZoom = (event: WheelEvent) => {
      if (event.ctrlKey || event.metaKey) event.preventDefault();
    };
    window.addEventListener('wheel', blockPageZoom, { capture: true, passive: false });
    try {
      for (const key of ['fctactics_ws_cursor', 'fctactics_ws_snap', 'fctactics_session', 'fctactics_theme', 'THEME_PREFERENCE_KEY', 'fctactics.fullscreen', 'fctactics_left_w', 'fctactics_notes_w', 'fctactics_right_w', 'fctactics_show_left', 'fctactics_show_right', 'fctactics_destinations']) {
        localStorage.removeItem(key);
      }
      sessionStorage.removeItem('fctactics_ws_snap');
      sessionStorage.removeItem('fctactics_session');
      if (window.name.startsWith('fctactics:')) window.name = '';
    } catch { /* ignore */ }
    void idbDel('workspace_snapshot');
    installAddress();
    refreshSession();
    void (async () => {
      await restoreWorkspace();
      startAutosave();
      startWorkspaceAutosave();
    })();
    return () => stopFrames();
  });

</script>

<svelte:head>
  <link rel="icon" href={logo} />
  <link rel="stylesheet" href="/api/style" />
  <script>
    try {
      if (sessionStorage.getItem('fctactics_ui_dark') === '1') document.documentElement.classList.add('dark');
    } catch (e) { /* session indisponible */ }
  </script>
</svelte:head>

{@render children()}
