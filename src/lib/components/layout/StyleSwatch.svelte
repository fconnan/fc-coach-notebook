<script lang="ts">
  import { dashCss, type ShapeStyle } from '$lib/schema/shapeStyle';

  let { style, large = false }: { style: ShapeStyle; large?: boolean } = $props();

  function edge(width: number): string {
    const px = large
      ? Math.min(12, Math.max(2, width > 3 ? width : width * 10))
      : Math.min(4, Math.max(1, width > 3 ? width / 2 : width * 8));
    return `${px}px`;
  }
</script>

<span
  class="swatch"
  class:large
  style:border-color={style.stroke ?? 'transparent'}
  style:border-width={style.stroke ? edge(style.strokeWidth) : '0px'}
  style:border-style={dashCss(style.dash)}
>
  <span class="fill" style:background={style.fill ?? 'transparent'} style:opacity={style.fill ? style.fillOpacity : 1}></span>
</span>

<style>
  .swatch {
    display: inline-flex;
    flex-shrink: 0;
    box-sizing: border-box;
    width: 1.2rem;
    height: 1.05rem;
    background: transparent;
  }
  .large {
    width: 7.5rem;
    height: 4.5rem;
    border-radius: 0.35rem;
    background: #166534;
  }
  .fill {
    flex: 1 1 auto;
  }
</style>
