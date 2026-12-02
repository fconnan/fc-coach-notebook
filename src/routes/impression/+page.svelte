<script lang="ts">
  import { onMount } from 'svelte';

  let waiting = $state(true);

  onMount(() => {
    let shown = false;
    const channel = new BroadcastChannel('fccn-print');
    const show = (html: string, id: string) => {
      if (shown) return;
      shown = true;
      waiting = false;
      channel.postMessage({ type: 'ack', id });
      channel.close();
      document.open();
      document.write(html);
      document.close();
    };
    channel.onmessage = (event: MessageEvent) => {
      const data = event.data as { id?: string; html?: string } | null;
      if (!data || typeof data.html !== 'string' || typeof data.id !== 'string') return;
      show(data.html, data.id);
    };
    return () => {
      if (!shown) channel.close();
    };
  });
</script>

{#if waiting}
  <p class="wait">Préparation du document…</p>
{/if}

<style>
  .wait { margin: 2rem; font: 11pt/1.45 system-ui, sans-serif; }
</style>
