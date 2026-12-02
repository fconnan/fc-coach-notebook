<script lang="ts">
  import type { Snippet } from 'svelte';

  let {
    class: className = '',
    top,
    draw,
    context,
    page,
    zoom,
    tools,
    extra,
    bottom,
    children
  }: {
    class?: string;
    /** Gauche de la première barre. Dans le schéma, les dossiers d’éléments. */
    top?: Snippet;
    /** Droite de la première barre. Dans le schéma, les boutons de tracé. */
    draw?: Snippet;
    /** Gauche de la deuxième barre. Propriétés de l’objet sélectionné. */
    context?: Snippet;
    /** Droite de la deuxième barre. */
    page?: Snippet;
    /** Bouton posé en haut à droite de la zone dessinée. */
    zoom?: Snippet;
    /** Barre unique. L’éditeur de fichier SVG s’en sert. */
    tools?: Snippet;
    /** Réglages sous les outils : paramètres SVG, étirement. */
    extra?: Snippet;
    /** Barre basse. Dans le schéma, la lecture de l’animation. */
    bottom?: Snippet;
    children?: Snippet;
  } = $props();
</script>

<div class="stage {className}">
  {#if top || draw}
    <div class="bar">
      <div class="zone lead">{#if top}{@render top()}{/if}</div>
      <div class="zone end">{#if draw}{@render draw()}{/if}</div>
    </div>
  {/if}
  {#if context || page}
    <div class="bar">
      <div class="zone scroll">{#if context}{@render context()}{/if}</div>
      <div class="zone end">{#if page}{@render page()}{/if}</div>
    </div>
  {/if}
  {#if tools}{@render tools()}{/if}
  {#if extra}{@render extra()}{/if}
  <div class="canvas">
    {#if children}{@render children()}{/if}
    {#if zoom}<div class="zoom">{@render zoom()}</div>{/if}
  </div>
  {#if bottom}{@render bottom()}{/if}
</div>

<style>
  .stage {
    display: flex;
    flex-direction: column;
    min-width: 0;
    min-height: 0;
    height: 100%;
    overflow: hidden;
    border: 1px solid var(--color-default-medium);
    border-radius: var(--radius-base);
    background: #f4f5f7;
  }
  :global(html.dark) .stage { background: #1f2937; }
  .bar {
    display: flex;
    flex-shrink: 0;
    align-items: center;
    gap: 0.4rem;
    min-width: 0;
    border-bottom: 1px solid var(--color-default-medium);
    background: var(--color-neutral-primary);
    padding: 0.4rem 0.55rem;
  }
  .zone {
    display: flex;
    align-items: center;
    gap: 0.12rem 0.28rem;
    min-width: 0;
  }
  .lead {
    flex: 1 1 auto;
    flex-wrap: wrap;
  }
  .scroll {
    flex: 1 1 auto;
    flex-wrap: wrap;
    align-content: flex-start;
  }
  .end {
    flex: 0 0 auto;
    margin-left: auto;
  }
  .canvas {
    position: relative;
    display: flex;
    flex: 1 1 auto;
    flex-direction: column;
    min-width: 0;
    min-height: 0;
  }
  .zoom {
    position: absolute;
    z-index: 5;
    top: calc(1.35rem + 0.45rem);
    right: 0.55rem;
    pointer-events: none;
  }
  .zoom :global(button) { pointer-events: auto; }
</style>
