<script lang="ts">
  import type { Snippet } from 'svelte';
import { ArrowDownOutline, ArrowUpOutline, PenOutline, TrashBinOutline } from 'flowbite-svelte-icons';
import ActionMenu from './ActionMenu.svelte';

let { ondelete, onedit, onup, ondown, children }: {
  ondelete?: () => void;
  onedit?: () => void;
  onup?: () => void;
  ondown?: () => void;
  children?: Snippet;
} = $props();
</script>

{#if onedit || ondelete || onup || ondown || children}
  <ActionMenu label="Actions">
    {#if onedit}
      <button type="button" role="menuitem" onclick={onedit}>
        <PenOutline class="h-4 w-4 shrink-0" />
        Modifier
      </button>
    {/if}
    {#if onup}
      <button type="button" role="menuitem" onclick={onup}>
        <ArrowUpOutline class="h-4 w-4 shrink-0" />
        Monter
      </button>
    {/if}
    {#if ondown}
      <button type="button" role="menuitem" onclick={ondown}>
        <ArrowDownOutline class="h-4 w-4 shrink-0" />
        Descendre
      </button>
    {/if}
    {#if children}{@render children()}{/if}
    {#if ondelete}
      <button type="button" role="menuitem" data-danger onclick={ondelete}>
        <TrashBinOutline class="h-4 w-4 shrink-0" />
        Supprimer
      </button>
    {/if}
  </ActionMenu>
{/if}
