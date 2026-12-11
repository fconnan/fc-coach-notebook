<script lang="ts">
  import { Button, Dropdown, DropdownItem } from 'flowbite-svelte';
  import { DotsHorizontalOutline, PenOutline, TrashBinOutline } from 'flowbite-svelte-icons';

  let { name, canDelete, onEdit, onDelete }: {
    name: string;
    canDelete: boolean;
    onEdit: () => void;
    onDelete: () => void;
  } = $props();

  let open = $state(false);
</script>

<Button class="bar-icon" color="alternative" aria-label={`Actions pour ${name}`} title={`Actions pour ${name}`}>
  <DotsHorizontalOutline class="h-4 w-4" />
</Button>
<Dropdown simple placement="bottom-end" strategy="fixed" bind:isOpen={open}>
  <DropdownItem onclick={() => { open = false; onEdit(); }}><PenOutline class="me-2 h-4 w-4" />Modifier</DropdownItem>
  <DropdownItem disabled={!canDelete} onclick={() => { if (!canDelete) return; open = false; onDelete(); }}><TrashBinOutline class="me-2 h-4 w-4" />Supprimer</DropdownItem>
</Dropdown>
