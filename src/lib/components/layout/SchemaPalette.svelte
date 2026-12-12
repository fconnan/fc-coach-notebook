<script lang="ts">
  import { DRAW_SHAPES, TEXT_SHAPE } from '$lib/editor/drawShapes';
  import { callPreview, groundColor, libraryFor, previewBox } from '$lib/schema/scene';
  import { toolbarTiles, type ToolbarTile } from '$lib/schema/toolbar';
  import { uiDark } from '$lib/schema/chrome';
  import { palette, settings } from '$lib/schema/viewStyles';
  import type { LibraryEntry } from '$lib/schema/types';

  let {
    library = [],
    oninsert = () => {},
    ondraw,
    onsettings = () => {},
    drawOnly = false
  }: {
    library?: LibraryEntry[];
    oninsert?: (tile: ToolbarTile) => void;
    ondraw: (kind: string) => void;
    onsettings?: () => void;
    /** Seulement les formes SVG : rectangle, cercle, ellipse, ligne, polygone, chemin, texte. */
    drawOnly?: boolean;
  } = $props();

  const shapes = $derived(drawOnly ? [...DRAW_SHAPES, TEXT_SHAPE] : DRAW_SHAPES);
  const toolbar = $derived($palette);

  let closed = $state<Record<string, boolean>>({});
  let card = $state<{ label: string; html: string; left: number; top: number; width: number; height: number } | null>(null);

  function shut(key: string): boolean {
    return closed[key] === true;
  }

  function toggle(key: string) {
    closed = { ...closed, [key]: !shut(key) };
  }

  function shapeHtml(d: string): string {
    return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></svg>`;
  }

  function showCard(event: MouseEvent, label: string, html: string, tile?: ToolbarTile) {
    const node = event.currentTarget;
    if (!(node instanceof HTMLElement) || !html) return;
    const box = node.getBoundingClientRect();
    const fit = previewBox(html);
    const margin = 8;
    const labelHeight = 34;
    let width = fit.width * 16;
    let height = fit.height * 16;
    const roomW = window.innerWidth - margin * 2;
    const roomH = window.innerHeight - margin * 2 - labelHeight;
    const scale = Math.min(1, roomW / width, roomH / height);
    width *= scale;
    height *= scale;
    let drawn = html;
    if (tile?.entry) {
      const px = Math.max(36, Math.min(width, height));
      const fresh = callPreview(tile.element, { x: 0, y: 0, ...tile.args }, libraryFor('', library), $uiDark ? 'dark' : 'light', {
        ppm: 0,
        pixels: px,
        rules: $settings.visibility.thumb
      });
      if (fresh) drawn = fresh;
    }
    let left = box.right + margin;
    if (left + width > window.innerWidth - margin) left = Math.max(margin, box.left - width - margin);
    let top = box.top;
    if (top + height + labelHeight > window.innerHeight - margin) {
      top = Math.max(margin, window.innerHeight - height - labelHeight - margin);
    }
    card = { label, html: drawn, left, top, width, height };
  }

  function hideCard() {
    card = null;
  }
</script>

<aside class="palette">
    <div class="head"><span>Composants</span></div>
  <div class="body" onscroll={hideCard}>
    {#if !drawOnly && toolbar.length}
      {#each toolbar as category, index (`${category.name}:${index}`)}
        {@const tiles = toolbarTiles(category, library, $uiDark ? 'dark' : 'light', { ppm: 0, pixels: 36, rules: $settings.visibility.thumb }).filter(tile => tile.entry)}
        <section>
          <button type="button" class="group" aria-expanded={!shut(category.name)} onclick={() => toggle(category.name)}>
            <span>{shut(category.name) ? '▸' : '▾'}</span> {category.name}
          </button>
          {#if !shut(category.name)}
            <div class="tiles">
              {#each tiles as tile (`${tile.element}:${tile.label}`)}
                <button
                  type="button"
                  class="tile"
                  style:background={groundColor(tile.preview) || undefined}
                  aria-label={tile.label}
                  onmouseenter={(event) => showCard(event, tile.label, tile.preview, tile)}
                  onmouseleave={hideCard}
                  onclick={() => oninsert(tile)}
                >
                  <span class="preview">{@html tile.preview}</span>
                </button>
              {/each}
            </div>
          {/if}
        </section>
      {/each}
    {:else if !drawOnly}
      <button type="button" class="settings" onclick={onsettings}>Réglages</button>
    {/if}
    <section>
      <button type="button" class="group" aria-expanded={!shut('dessin')} onclick={() => toggle('dessin')}>
        <span>{shut('dessin') ? '▸' : '▾'}</span> Dessin
      </button>
      {#if !shut('dessin')}
        <div class="tiles">
          {#each shapes as shape (shape.kind)}
            <button
              type="button"
              class="tile"
              aria-label={shape.label}
              onmouseenter={(event) => showCard(event, shape.label, shapeHtml(shape.d))}
              onmouseleave={hideCard}
              onclick={() => ondraw(shape.kind)}
            >
              <span class="preview">{@html shapeHtml(shape.d)}</span>
            </button>
          {/each}
        </div>
      {/if}
    </section>
  </div>
  {#if card}
    <div class="card" style:left="{card.left}px" style:top="{card.top}px" style:width="{card.width}px">
      <div class="card-preview" style:height="{card.height}px" style:background={groundColor(card.html) || undefined}>{@html card.html}</div>
      <div class="card-label">{card.label}</div>
    </div>
  {/if}
</aside>

<style>
  .palette {
    display: flex;
    flex-direction: column;
    width: 100%;
    min-width: 0;
    min-height: 0;
    height: 100%;
    background: var(--color-neutral-primary);
  }
  .head {
    display: flex;
    flex-shrink: 0;
    align-items: center;
    min-height: 2rem;
    border-bottom: 1px solid var(--color-default-medium);
    padding: 0.2rem 0.55rem;
    color: var(--color-heading);
    font-size: 0.75rem;
    font-weight: 700;
  }
  .body { flex: 1 1 auto; overflow: auto; padding: 0.25rem; }
  .group, .settings {
    border: 0;
    background: transparent;
    color: var(--color-heading);
    cursor: pointer;
  }
  .group {
    display: flex;
    width: 100%;
    align-items: center;
    gap: 0.3rem;
    padding: 0.28rem 0.2rem;
    font-size: 0.75rem;
    font-weight: 700;
    text-align: left;
  }
  .group:hover, .tile:hover, .settings:hover { background: var(--hover-bg); }
  .tiles {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(2.7rem, 1fr));
    gap: 0.28rem;
    padding: 0.1rem 0.15rem 0.45rem;
  }
  .tile {
    display: flex;
    align-items: center;
    justify-content: center;
    aspect-ratio: 1;
    border: 1px solid #e5e7eb;
    border-radius: 0.35rem;
    background: #f4f5f7;
    color: var(--color-heading);
    cursor: pointer;
    padding: 8%;
  }
  .preview {
    display: flex;
    width: 100%;
    height: 100%;
    align-items: center;
    justify-content: center;
    overflow: hidden;
  }
  .preview :global(svg) { width: 100%; height: 100%; }
  .settings {
    width: 100%;
    border: 1px solid var(--color-default-medium);
    border-radius: 0.35rem;
    padding: 0.35rem;
    font-size: 0.75rem;
  }
  .card {
    position: fixed;
    z-index: 40;
    border: 1px solid #e5e7eb;
    border-radius: 0.45rem;
    background: #f4f5f7;
    box-shadow: 0 8px 24px rgba(15, 23, 42, 0.12);
    pointer-events: none;
  }
  .card-preview {
    display: flex;
    align-items: center;
    justify-content: center;
    box-sizing: border-box;
    padding: 0.4rem;
  }
  .card-preview :global(svg) { width: 100%; height: 100%; }
  :global(html.dark) .tile,
  :global(html.dark) .card {
    border-color: #374151;
    background: #1f2937;
  }
  .card-label {
    border-top: 1px solid #e5e7eb;
    background: #fff;
    padding: 0.4rem 0.5rem;
    color: var(--color-heading);
    font-size: 0.75rem;
    text-align: center;
  }
  :global(html.dark) .card-label {
    border-top-color: #374151;
    background: #111827;
  }
</style>
