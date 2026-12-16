<script lang="ts">
  import { onMount } from 'svelte';
  import type { ShortcutPick } from '$lib/schema/inspectorBuild';
  import type { ShapeStyle } from '$lib/schema/shapeStyle';
  import InspectorField from './InspectorField.svelte';
  import InspectorGroup from './InspectorGroup.svelte';
  import StyleList from './StyleList.svelte';
  import StylePane from './StylePane.svelte';

  let {
    picks,
    kind,
    onfield,
    onaction,
    onswatch,
    onstyles
  }: {
    picks: ShortcutPick[];
    kind: string;
    onfield: (id: string, value: string, live: boolean) => void;
    onaction: (id: string) => void;
    onswatch: (style: ShapeStyle) => void;
    onstyles: (styles: ShapeStyle[]) => void;
  } = $props();

  let root = $state<HTMLDivElement | null>(null);
  let open = $state('');
  let mark = '';

  $effect(() => {
    const next = `${kind}\0${picks.map(item => item.id).join('\0')}`;
    if (mark && mark !== next) open = '';
    mark = next;
  });

  onMount(() => {
    const down = (event: PointerEvent) => {
      const node = event.target;
      if (node instanceof Node && root?.contains(node)) return;
      open = '';
    };
    const key = (event: KeyboardEvent) => {
      if (event.key === 'Escape') open = '';
    };
    window.addEventListener('pointerdown', down, true);
    window.addEventListener('keydown', key);
    return () => {
      window.removeEventListener('pointerdown', down, true);
      window.removeEventListener('keydown', key);
    };
  });

  function face(pick: ShortcutPick): { text: string; color: string; preview: string; off: boolean } {
    const field = pick.field;
    if (!field) {
      const letter = pick.title.trim().charAt(0);
      return { text: letter ? letter.toLocaleUpperCase() : '•', color: '', preview: '', off: false };
    }
    if (field.id === 'engine:display.numbers') return { text: '8', color: '', preview: '', off: field.value !== 'true' };
    if (field.kind === 'color') return { text: '', color: field.value || '', preview: '', off: false };
    if (field.kind === 'tiles' || field.kind === 'choice') {
      const option = (field.options || []).find(item => item.value === field.value);
      if (field.kind === 'tiles' && option?.preview) return { text: '', color: '', preview: option.preview, off: false };
      return { text: option?.label || field.value || pick.title, color: '', preview: '', off: false };
    }
    const letter = pick.title.trim().charAt(0);
    return { text: letter ? letter.toLocaleUpperCase() : '•', color: '', preview: '', off: false };
  }

  function toggle(id: string) {
    open = open === id ? '' : id;
  }

  function press(pick: ShortcutPick) {
    if (pick.flip && pick.id === '$orientation-0-90') {
      onfield(pick.id, pick.field?.value === '90' ? '0' : '90', false);
      return;
    }
    if (pick.flip && pick.field?.kind === 'bool') {
      onfield(pick.field.id, pick.field.value === 'true' ? 'false' : 'true', false);
      return;
    }
    toggle(pick.id);
  }

  const rows = $derived.by(() => {
    const out: ShortcutPick[][] = [];
    for (const pick of picks) {
      const last = out.at(-1);
      if (pick.bundle && last?.[0]?.bundle === pick.bundle) last.push(pick);
      else out.push([pick]);
    }
    return out;
  });
</script>

{#if picks.length}
  <div class="stack" data-act="1" bind:this={root} onpointerdown={(event) => event.stopPropagation()}>
    {#each rows as row, index (`${row[0]?.bundle || row[0]?.id || ''}-${index}`)}
      <div class="row" class:bundle={row.length > 1} data-act="1">
    {#each row as pick (pick.id)}
      {@const shown = face(pick)}
      <div class="slot">
        <button
          type="button"
          data-act="1"
          title={pick.title}
          aria-label={pick.title}
          aria-expanded={open === pick.id}
          aria-pressed={pick.flip ? pick.field?.value === 'true' || pick.field?.value === '90' : undefined}
          onclick={() => press(pick)}
        >
          {#if pick.id === '$orientation-0-90'}
            <svg class="pitch" viewBox="0 0 24 24" aria-hidden="true">
              {#if pick.field?.value === '90'}
                <rect x="3" y="7" width="18" height="10" rx="1.5" fill="none" stroke="currentColor" stroke-width="2" />
              {:else}
                <rect x="7" y="3" width="10" height="18" rx="1.5" fill="none" stroke="currentColor" stroke-width="2" />
              {/if}
            </svg>
          {:else if shown.color}
            <span class="swatch" style:background={shown.color}></span>
          {:else if shown.preview}
            <span class="preview" class:token={pick.id === 'param:team'}>{@html shown.preview}</span>
          {:else}
            <span class="mark" class:off={shown.off}>{shown.text}</span>
          {/if}
        </button>
        {#if open === pick.id}
          <div class="bubble" class:fit={pick.field?.kind === 'bool'} role="dialog" aria-label={pick.title}>
            {#if pick.field}
              <InspectorField field={pick.field} {onfield} />
            {:else if pick.group?.pane === 'style' && pick.group.style}
              <StylePane
                style={pick.group.style}
                styles={pick.group.styles || []}
                {onfield}
                onapply={onswatch}
                onchange={onstyles}
              />
            {:else if pick.group?.pane === 'styles'}
              <StyleList styles={pick.group.styles || []} onchange={onstyles} />
            {:else if pick.group}
              <InspectorGroup group={pick.group} {onfield} {onaction} />
            {/if}
          </div>
        {/if}
      </div>
    {/each}
      </div>
    {/each}
  </div>
{/if}

<style>
  .stack {
    position: absolute;
    top: calc(100% + 0.35rem);
    right: 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.35rem;
    pointer-events: auto;
  }
  .row {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.35rem;
  }
  .row.bundle {
    gap: 0.28rem;
    padding: 0.18rem;
    border: 5px solid color-mix(in srgb, var(--color-default-medium), solid);
    border-radius: 999px;
    background: color-mix(in srgb, var(--color-neutral-secondary-medium) 50%, transparent);
  }
  .pitch {
    width: 1.15rem;
    height: 1.15rem;
  }
  .slot {
    position: relative;
  }
  button {
    display: grid;
    width: 2.5rem;
    height: 2.5rem;
    place-items: center;
    border: 1px solid var(--color-default-medium);
    border-radius: 999px;
    background: var(--color-neutral-primary);
    color: var(--color-heading);
    box-shadow: 0 4px 12px rgba(15, 23, 42, 0.18);
    padding: 0;
    cursor: pointer;
  }
  button:hover,
  button[aria-expanded="true"] {
    background: var(--color-neutral-secondary-medium);
  }
  .swatch {
    width: 100%;
    height: 100%;
    border-radius: inherit;
  }
  button:has(.swatch) {
    overflow: hidden;
  }
  .preview {
    display: grid;
    width: 1.55rem;
    height: 1.55rem;
    place-items: center;
    overflow: hidden;
  }
  .preview.token {
    width: 100%;
    height: 100%;
    border-radius: inherit;
  }
  .preview :global(svg) {
    width: 1.55rem;
    height: 1.55rem;
  }
  .preview.token :global(svg) {
    width: 118%;
    height: 118%;
  }
  button:has(.token) {
    overflow: hidden;
  }
  .mark {
    max-width: 2.2rem;
    overflow: hidden;
    font-size: 0.68rem;
    font-weight: 700;
    line-height: 1;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .mark.off {
    opacity: 0.35;
    text-decoration: line-through;
  }
  .bubble {
    position: absolute;
    z-index: 8;
    top: 0;
    right: calc(100% + 0.45rem);
    width: 18rem;
    max-height: min(24rem, 70vh);
    overflow: auto;
    box-sizing: border-box;
    border: 1px solid var(--color-default-medium);
    border-radius: 12px;
    background: var(--color-neutral-primary);
    padding: 0.65rem;
    box-shadow: 0 8px 24px rgba(15, 23, 42, 0.18);
  }
  .bubble.fit {
    width: max-content;
    max-width: 18rem;
  }
  .bubble.fit :global(.bool .name) {
    flex: 0 1 auto;
  }
</style>
