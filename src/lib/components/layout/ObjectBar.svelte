<script lang="ts">
  import type { PathKind } from '$lib/editor/pathEdit';
  import type { ArrowStyle, ShapeStyle } from '$lib/schema/shapeStyle';
  import StyleSwatch from './StyleSwatch.svelte';

  export type ObjectSection = { key: string; names: string[]; current: string };
  export type ObjectTools = {
    /** player, ball, rect, circle, … */
    kind: string;
    sections: ObjectSection[];
    shape: {
      kind: PathKind | null;
      canAdd: boolean;
      canRemove: boolean;
    } | null;
    style: ShapeStyle | null;
    arrowStyle: ArrowStyle | null;
    arrow: {
      wave: boolean;
      waveValue: number;
      ampValue: number;
      canAdd: boolean;
      canRemove: boolean;
    } | null;
    setParam: (key: string, value: string) => void;
    restyle: (style: ShapeStyle) => void;
    setKind: (kind: PathKind) => void;
    addPoint: () => void;
    removePoint: () => void;
    remove: () => void;
    tune: (key: 'wave' | 'amp', value: number) => void;
  };

  let {
    tools = null,
    page = null,
    editable = false,
    onopen,
    onedit
  }: {
    tools?: ObjectTools | null;
    /** Propriétés du document, quand aucun objet n’est sélectionné. */
    page?: { kind: string; facts: { key: string; value: string }[] } | null;
    editable?: boolean;
    onopen?: (key: string) => void;
    onedit?: () => void;
  } = $props();

  function label(section: ObjectSection): string {
    return `${section.key}: ${section.current || 'Défaut'}`;
  }

  function curveName(kind: PathKind): string {
    if (kind === 'line') return 'Segments';
    if (kind === 'free') return 'Bézier';
    return 'Courbe';
  }

</script>

<div class="object">
  {#if page && !tools}
    <span class="kind">{page.kind}</span>
    {#each page.facts as fact (fact.key)}
      <span class="fact">{fact.key}: {fact.value}</span>
    {/each}
  {:else if tools}
  {#if tools.kind}<span class="kind">{tools.kind}</span>{/if}
  {#if editable}
    <button type="button" onclick={onedit}>Modifier…</button>
  {/if}
  {#if tools.style || tools.arrowStyle}
    <button type="button" class="field" onclick={() => onopen?.('style')}>
      <span>Style</span>
      {#if tools.style}<StyleSwatch style={tools.style} />{/if}
    </button>
  {/if}
  {#if tools.shape}
    {#if tools.shape.kind}
      <button type="button" onclick={() => onopen?.('curve')}>curve: {curveName(tools.shape.kind)}</button>
    {/if}
  {/if}
  {#each tools.sections as section (section.key)}
    <button type="button" title={section.key} aria-label={label(section)} onclick={() => onopen?.(section.key)}>{label(section)}</button>
  {/each}
  {/if}
</div>

<style>
  .object {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.28rem;
    min-width: 0;
    max-width: 100%;
  }
  .kind {
    flex-shrink: 0;
    color: var(--color-heading);
    font-size: 0.75rem;
    font-weight: 700;
    line-height: 1.2;
  }
  button, .field {
    flex-shrink: 0;
    min-height: 1.35rem;
    border: 1px solid var(--color-default-medium);
    border-radius: 0.3rem;
    background: var(--bg-subtle);
    color: var(--color-heading);
    font-size: 0.75rem;
    line-height: 1.2;
  }
  button {
    padding: 0 0.45rem;
  }
  button:hover {
    border-color: var(--color-default-strong);
    background: var(--hover-bg);
  }
  .field {
    display: flex;
    align-items: center;
    gap: 0.3rem;
    padding: 0 0.35rem;
  }
  .fact {
    flex-shrink: 0;
    min-height: 1.35rem;
    border: 1px solid var(--color-default-medium);
    border-radius: 0.3rem;
    background: var(--bg-subtle);
    color: var(--color-heading);
    padding: 0.15rem 0.45rem;
    font-size: 0.75rem;
    line-height: 1.2;
  }
</style>
