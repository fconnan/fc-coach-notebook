<script lang="ts">
  import type { PathKind } from '$lib/editor/pathEdit';

  export type ObjectSection = { key: string; names: string[]; current: string };
  export type ObjectTools = {
    /** player, ball, rect, circle, … */
    kind: string;
    sections: ObjectSection[];
    shape: {
      fill: string;
      stroke: string;
      kind: PathKind | null;
      canAdd: boolean;
      canRemove: boolean;
    } | null;
    arrow: {
      wave: boolean;
      waveValue: number;
      ampValue: number;
      canAdd: boolean;
      canRemove: boolean;
    } | null;
    setParam: (key: string, value: string) => void;
    paint: (name: 'fill' | 'stroke', value: string) => void;
    setKind: (kind: PathKind) => void;
    addPoint: () => void;
    removePoint: () => void;
    remove: () => void;
    tune: (key: 'wave' | 'amp', value: number) => void;
  };

  let { tools, onopen }: { tools: ObjectTools; onopen?: (key: string) => void } = $props();

  function label(section: ObjectSection): string {
    return `${section.key}: ${section.current || 'Défaut'}`;
  }

  function curveName(kind: PathKind): string {
    if (kind === 'line') return 'Segments';
    if (kind === 'free') return 'Bézier';
    return 'Courbe';
  }

  function swatch(value: string): string {
    return /^#[0-9a-fA-F]{6}$/.test(value) ? value : 'transparent';
  }
</script>

<div class="object">
  {#if tools.kind}<span class="kind">{tools.kind}</span>{/if}
  {#if tools.shape}
    <button type="button" class="field" onclick={() => onopen?.('fill')}>
      <span>Remplissage</span>
      <span class="swatch" style:background={swatch(tools.shape.fill)}></span>
    </button>
    <button type="button" class="field" onclick={() => onopen?.('stroke')}>
      <span>Contour</span>
      <span class="swatch" style:background={swatch(tools.shape.stroke)}></span>
    </button>
    {#if tools.shape.kind}
      <button type="button" onclick={() => onopen?.('curve')}>curve: {curveName(tools.shape.kind)}</button>
    {/if}
  {/if}
  {#if tools.arrow?.wave}
    <label class="field" title="Longueur d'onde">
      <span>Longueur d'onde</span>
      <input type="range" min="0.3" max="3" step="0.05" value={tools.arrow.waveValue} aria-label="Longueur d'onde" oninput={(event) => tools.tune('wave', Math.round(Number(event.currentTarget.value) * 100) / 100)} />
    </label>
    <label class="field" title="Amplitude">
      <span>Amplitude</span>
      <input type="range" min="0" max="1.5" step="0.05" value={tools.arrow.ampValue} aria-label="Amplitude" oninput={(event) => tools.tune('amp', Math.round(Number(event.currentTarget.value) * 100) / 100)} />
    </label>
  {/if}
  {#each tools.sections as section (section.key)}
    <button type="button" title={section.key} aria-label={label(section)} onclick={() => onopen?.(section.key)}>{label(section)}</button>
  {/each}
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
  .swatch {
    width: 1.2rem;
    height: 1.05rem;
    border: 1px solid var(--color-default-medium);
    background: transparent;
  }
  input[type='range'] {
    width: 5.5rem;
    accent-color: #ca8a04;
  }
</style>
