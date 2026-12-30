<script lang="ts">
  import { DRAW_SHAPES, TEXT_SHAPE } from '$lib/editor/drawShapes';
  import { crisp } from '$lib/schema/crisp';
  import { callPreview, groundColor, libraryFor, previewBox, previewDraw, previewTheme } from '$lib/schema/scene';
  import { toolbarTiles, type ToolbarTile } from '$lib/schema/toolbar';
  import { palette, settings, styledSession } from '$lib/schema/viewStyles';
  import { accountAdmin } from '$lib/workspace/profiles';
  import type { ParamSession } from '$lib/schema/parameters';
  import type { LibraryEntry, SchemaDoc } from '$lib/schema/types';

  let {
    library = [],
    oninsert = () => {},
    ondraw,
    onsettings = () => {},
    onedit,
    drawOnly = false,
    session = undefined as ParamSession | undefined,
    host = null as SchemaDoc | null
  }: {
    library?: LibraryEntry[];
    oninsert?: (tile: ToolbarTile) => void;
    ondraw: (kind: string) => void;
    onsettings?: () => void;
    onedit?: (tile: ToolbarTile) => void;
    /** Seulement les formes SVG : rectangle, cercle, ellipse, ligne, polygone, chemin, texte. */
    drawOnly?: boolean;
    session?: ParamSession;
    /** Schéma ouvert, pour le thème des vignettes. */
    host?: SchemaDoc | null;
  } = $props();

  const look = $derived(session || styledSession($settings));
  const drawLook = $derived(previewDraw(look, previewTheme(undefined, libraryFor('', library), host)));

  const shapes = $derived(drawOnly ? [...DRAW_SHAPES, TEXT_SHAPE] : DRAW_SHAPES);
  const toolbar = $derived($palette);

  let closed = $state<Record<string, boolean>>({});
  let card = $state<{ label: string; html: string; left: number; top: number; width: number; height: number } | null>(null);
  let menu = $state<{
    x: number;
    y: number;
    label: string;
    html: string;
    tile?: ToolbarTile;
    node: HTMLElement;
  } | null>(null);

  function shut(key: string): boolean {
    return closed[key] === true;
  }

  function toggle(key: string) {
    closed = { ...closed, [key]: !shut(key) };
  }

  function shapeHtml(d: string): string {
    return `<svg viewBox="0 0 24 24" fill="none" stroke="${drawLook.ink}" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></svg>`;
  }

  function canEdit(tile: ToolbarTile | undefined): boolean {
    return Boolean($accountAdmin && onedit && tile?.entry?.file && tile.entry.doc.items?.length);
  }

  function hideCard() {
    card = null;
  }

  function hideMenu() {
    menu = null;
  }

  function hideAll() {
    hideMenu();
    hideCard();
  }

  function openMenu(event: MouseEvent, label: string, html: string, tile?: ToolbarTile) {
    event.preventDefault();
    event.stopPropagation();
    const node = event.currentTarget;
    if (!(node instanceof HTMLElement) || !html) return;
    hideCard();
    menu = { x: event.clientX, y: event.clientY, label, html, tile, node };
  }

  function showCard(node: HTMLElement, label: string, html: string, tile?: ToolbarTile) {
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
      const fresh = callPreview(tile.element, { x: 0, y: 0, ...tile.args }, libraryFor('', library), 'dark', $settings.display, true, look, host);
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

  function preview() {
    if (!menu) return;
    const current = menu;
    hideMenu();
    showCard(current.node, current.label, current.html, current.tile);
  }

  function edit() {
    const tile = menu?.tile;
    hideAll();
    if (tile && canEdit(tile)) onedit?.(tile);
  }

  function placeMenu(node: HTMLDivElement) {
    if (!menu) return;
    const width = node.offsetWidth;
    const height = node.offsetHeight;
    const left = Math.max(8, Math.min(menu.x, window.innerWidth - width - 8));
    const top = Math.max(8, Math.min(menu.y, window.innerHeight - height - 8));
    node.style.left = `${left}px`;
    node.style.top = `${top}px`;
  }
</script>

<svelte:window
  onclick={hideAll}
  onkeydown={(event) => { if (event.key === 'Escape') hideAll(); }}
  onscroll={hideAll}
/>

<aside class="palette">
    <div class="head">
      <span>Composants</span>
    </div>
  <div class="body" onscroll={hideAll}>
    {#if !drawOnly && toolbar.length}
      {#each toolbar as category, index (`${category.name}:${index}`)}
        {@const tiles = toolbarTiles(category, library, 'dark', $settings.display, look, host).filter(tile => tile.entry)}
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
                  aria-label={tile.label}
                  title={tile.label}
                  oncontextmenu={(event) => openMenu(event, tile.label, tile.preview, tile)}
                  onclick={() => oninsert(tile)}
                >
                  <span class="preview" use:crisp style:background={groundColor(tile.preview) || drawLook.fill}>{@html tile.preview}</span>
                  <span class="name">{tile.label}</span>
                </button>
              {/each}
            </div>
          {/if}
        </section>
      {/each}
    {:else if !drawOnly}
      <button type="button" class="settings" onclick={onsettings}>Paramètres</button>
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
              title={shape.label}
              oncontextmenu={(event) => openMenu(event, shape.label, shapeHtml(shape.d))}
              onclick={() => ondraw(shape.kind)}
            >
              <span class="preview" use:crisp style:background={drawLook.fill}>{@html shapeHtml(shape.d)}</span>
              <span class="name">{shape.label}</span>
            </button>
          {/each}
        </div>
      {/if}
    </section>
  </div>
  {#if menu}
    <div
      class="menu"
      style:left="{menu.x}px"
      style:top="{menu.y}px"
      role="menu"
      tabindex="-1"
      use:placeMenu
      onpointerdown={(event) => event.stopPropagation()}
      onclick={(event) => event.stopPropagation()}
      oncontextmenu={(event) => event.preventDefault()}
    >
      <button type="button" role="menuitem" onclick={preview}>Aperçu</button>
      {#if canEdit(menu.tile)}
        <button type="button" role="menuitem" onclick={edit}>Modifier</button>
      {/if}
    </div>
  {/if}
  {#if card}
    <div class="card" style:left="{card.left}px" style:top="{card.top}px" style:width="{card.width}px">
      <div class="card-preview" use:crisp style:height="{card.height}px" style:background={groundColor(card.html) || drawLook.fill}>{@html card.html}</div>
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
    justify-content: space-between;
    gap: 0.4rem;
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
  .group:hover, .settings:hover { background: var(--hover-bg); }
  .tiles {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(4.5rem, 1fr));
    gap: 0.35rem 0.28rem;
    padding: 0.1rem 0.15rem 0.45rem;
  }
  .tile {
    display: flex;
    min-width: 0;
    flex-direction: column;
    align-items: stretch;
    gap: 0.15rem;
    border: 0;
    background: transparent;
    color: var(--color-heading);
    cursor: pointer;
    padding: 0;
  }
  .preview {
    display: flex;
    aspect-ratio: 1;
    width: 100%;
    align-items: center;
    justify-content: center;
    overflow: hidden;
    border: 0;
    border-radius: 0.35rem;
    background: #72a653;
    padding: 4%;
  }
  .tile:hover .preview, .tile:focus-visible .preview { outline: 1px solid var(--color-brand); }
  .preview :global(svg) { width: 100%; height: 100%; }
  .name {
    display: -webkit-box;
    overflow: hidden;
    color: var(--color-heading);
    font-size: 0.65rem;
    line-height: 1.15;
    text-align: center;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
  }
  .settings {
    width: 100%;
    border: 1px solid var(--color-default-medium);
    border-radius: 0.35rem;
    padding: 0.35rem;
    font-size: 0.75rem;
  }
  .menu {
    position: fixed;
    z-index: 50;
    min-width: 8.5rem;
    border: 1px solid #e5e7eb;
    border-radius: 0.45rem;
    background: #fff;
    box-shadow: 0 8px 24px rgba(15, 23, 42, 0.12);
    padding: 0.2rem 0;
  }
  .menu button {
    display: block;
    width: 100%;
    border: 0;
    background: transparent;
    color: var(--color-heading);
    padding: 0.4rem 0.75rem;
    font: inherit;
    font-size: 0.8rem;
    text-align: left;
    cursor: pointer;
  }
  .menu button:hover { background: var(--hover-bg); }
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
  :global(html.dark) .card,
  :global(html.dark) .menu {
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
