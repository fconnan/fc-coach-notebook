<script lang="ts">
  import { onMount } from 'svelte';
  import { DrawSquareOutline, PaletteOutline, PenOutline, SwatchbookOutline } from 'flowbite-svelte-icons';
  import type { Component } from 'svelte';
  import type { ShortcutPick } from '$lib/schema/inspectorBuild';
  import type { ShapeStyle } from '$lib/schema/shapeStyle';
  import { crisp } from '$lib/schema/crisp';
  import { groundColor, libraryFor, previewDraw, previewTheme } from '$lib/schema/scene';
  import { settings, styledSession } from '$lib/schema/viewStyles';
  import InspectorField from './InspectorField.svelte';
  import InspectorGroup from './InspectorGroup.svelte';
  import StyleList from './StyleList.svelte';
  import StylePane from './StylePane.svelte';

  let {
    picks,
    kind,
    edge = 'right',
    onfield,
    onaction,
    onswatch,
    onstyles
  }: {
    picks: ShortcutPick[];
    kind: string;
    /** `left` ouvre la bulle vers le schéma. */
    edge?: 'left' | 'right';
    onfield: (id: string, value: string, live: boolean) => void;
    onaction: (id: string) => void;
    onswatch: (style: ShapeStyle) => void;
    onstyles: (styles: ShapeStyle[]) => void;
  } = $props();

  let root = $state<HTMLDivElement | null>(null);
  let open = $state('');
  let mark = '';
  const thumbFill = $derived(previewDraw(styledSession($settings), previewTheme(undefined, libraryFor('', []), null)).fill);

  $effect(() => {
    const next = `${kind}\0${picks.map(item => item.id).join('\0')}`;
    if (mark && mark !== next) open = '';
    mark = next;
  });

  onMount(() => {
    const down = (event: PointerEvent) => {
      const node = event.target;
      if (node instanceof Node && root?.contains(node)) return;
      if (node instanceof Element && node.closest('[data-color-dialog]')) return;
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

  function iconOf(pick: ShortcutPick): Component | null {
    const id = pick.id;
    if (id === 'style') return SwatchbookOutline;
    const key = id.split(/[.:]/).pop() || '';
    if (key === 'ink') return PenOutline;
    if (key === 'fill') return DrawSquareOutline;
    if (key === 'color' || pick.field?.kind === 'color') return PaletteOutline;
    return null;
  }

  /** Encre lisible sur la pastille de couleur. */
  function inkOn(color: string): string {
    const hex = color.trim().replace(/^#/, '');
    const rgb = hex.length === 8 ? hex.slice(0, 6) : hex;
    const full = rgb.length === 3 ? rgb.split('').map(item => item + item).join('') : rgb;
    if (!/^[0-9a-f]{6}$/i.test(full)) return '#111827';
    const n = Number.parseInt(full, 16);
    const y = (((n >> 16) & 255) * 299 + ((n >> 8) & 255) * 587 + (n & 255) * 114) / 1000;
    return y > 160 ? '#111827' : '#fff';
  }

  function face(pick: ShortcutPick): { text: string; color: string; preview: string; off: boolean } {
    const field = pick.field;
    if (!field) {
      const letter = pick.title.trim().charAt(0);
      return { text: letter ? letter.toLocaleUpperCase() : '•', color: '', preview: '', off: false };
    }
    if (field.id === 'engine:display.numbers') return { text: '8', color: '', preview: '', off: field.value !== 'true' };
    if (field.kind === 'color') return { text: '', color: field.value || '', preview: '', off: false };
    if (field.kind === 'factor') return { text: field.value || '1', color: '', preview: '', off: false };
    if (field.kind === 'numbers') {
      const count = field.value.replace(/[\[\]]/g, '').split(/[\s,]+/).filter(Boolean).length;
      return { text: count ? String(count) : '·', color: '', preview: '', off: count === 0 };
    }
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
      {@const Icon = iconOf(pick)}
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
          {#if pick.id === 'engine:display.numbers'}
            <span class="glyph" class:off={shown.off}>
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <text x="12" y="17" text-anchor="middle" font-size="15" font-weight="700" fill="currentColor">8</text>
              </svg>
            </span>
          {:else if pick.id === '$orientation-0-90'}
            <svg class="pitch" viewBox="0 0 24 24" aria-hidden="true">
              {#if pick.field?.value === '90'}
                <rect x="3" y="7" width="18" height="10" rx="1.5" fill="none" stroke="currentColor" stroke-width="2" />
              {:else}
                <rect x="7" y="3" width="10" height="18" rx="1.5" fill="none" stroke="currentColor" stroke-width="2" />
              {/if}
            </svg>
          {:else if Icon}
            {#if shown.color}
              <span class="chip" class:off={shown.off} style:background={shown.color} style:color={inkOn(shown.color)}><Icon /></span>
            {:else}
              <span class="glyph" class:off={shown.off}><Icon /></span>
            {/if}
          {:else if shown.preview}
            <span class="preview" class:token={pick.id === 'param:team'} use:crisp style:background={groundColor(shown.preview) || thumbFill}>{@html shown.preview}</span>
          {:else}
            <span class="mark" class:off={shown.off}>{shown.text}</span>
          {/if}
        </button>
        {#if open === pick.id}
          <div class="bubble" class:fit={pick.field?.kind === 'bool'} class:out={edge === 'left'} role="dialog" aria-label={pick.title}>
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
    width: 1rem;
    height: 1rem;
  }
  .slot {
    position: relative;
  }
  button {
    display: grid;
    box-sizing: border-box;
    width: 2.25rem;
    height: 2.25rem;
    place-items: center;
    border: 1px solid var(--color-default-medium);
    border-radius: 999px;
    background: var(--color-neutral-primary);
    color: var(--color-heading);
    box-shadow: none;
    padding: 0;
    cursor: pointer;
  }
  button:hover,
  button[aria-expanded="true"] {
    background: var(--color-neutral-secondary-medium);
  }
  .glyph,
  .chip {
    display: grid;
    place-items: center;
  }
  .glyph :global(svg),
  .chip :global(svg) {
    width: 1rem;
    height: 1rem;
  }
  .chip {
    width: 1.35rem;
    height: 1.35rem;
    border-radius: 0.35rem;
  }
  .chip :global(svg) {
    width: 0.85rem;
    height: 0.85rem;
  }
  .preview {
    display: grid;
    width: 1rem;
    height: 1rem;
    place-items: center;
    overflow: hidden;
  }
  .preview :global(svg) {
    width: 1rem;
    height: 1rem;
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
  .mark.off,
  .glyph.off,
  .chip.off {
    opacity: 0.35;
  }
  .mark.off {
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
  .bubble.out {
    right: auto;
    left: calc(100% + 0.45rem);
  }
  .bubble.fit :global(.bool .name) {
    flex: 0 1 auto;
  }
</style>
