<script lang="ts">
  import type { Snippet } from 'svelte';
  import InspectorGroup from './InspectorGroup.svelte';
  import LogoPane from './LogoPane.svelte';
  import StyleList from './StyleList.svelte';
  import PitchBoard from './PitchBoard.svelte';
  import PitchForm from './PitchForm.svelte';
  import StylePane from './StylePane.svelte';
  import type { InspectorTab, InspectorTabId } from './inspector';
  import type { ShapeStyle } from '$lib/schema/shapeStyle';

  let {
    title = 'Fond',
    tabs = [],
    focus = '',
    onfield,
    onaction,
    onswatch,
    onstyles,
    onlogo,
    onlogofile,
    onpitch,
    onpitchedit,
    onpitchadd,
    onpitchremove,
    toolbar
  }: {
    title?: string;
    tabs?: InspectorTab[];
    /** Change avec la sélection. Un objet qui a un style ouvre cet onglet. */
    focus?: string;
    onfield?: (id: string, value: string, live: boolean) => void;
    onaction?: (id: string) => void;
    onswatch?: (style: ShapeStyle) => void;
    onstyles?: (styles: ShapeStyle[]) => void;
    onlogo?: (value: string) => void;
    onlogofile?: (file: File) => void | Promise<void>;
    onpitch?: (name: string) => void;
    onpitchedit?: (name: string) => void;
    onpitchadd?: () => void;
    onpitchremove?: (name: string) => void;
    toolbar?: Snippet;
  } = $props();

  let tab = $state<InspectorTabId>('params');
  let seen = $state<string | null>(null);
  const current = $derived(tabs.find(item => item.id === tab) || tabs[0] || null);

  $effect(() => {
    const key = focus;
    const ids = tabs.map(item => item.id);
    if (seen !== key) {
      seen = key;
      if (ids.includes('style')) tab = 'style';
    }
    if (!ids.includes(tab)) tab = ids[0] || 'params';
  });

  function send(id: string, value: string, live: boolean) {
    onfield?.(id, value, live);
  }
</script>

<aside class="inspector">
  <div class="bar">
    {#if title}<p class="title">{title}</p>{/if}
    {#if tabs.length > 1}
      <div class="tabs" role="tablist">
        {#each tabs as item (item.id)}
          <button type="button" role="tab" aria-selected={current?.id === item.id} class:on={current?.id === item.id} onclick={() => tab = item.id}>{item.label}</button>
        {/each}
      </div>
    {:else if tabs[0]}
      <p class="only">{tabs[0].label}</p>
    {/if}
  </div>
  <div class="body">
    {#if current?.id === 'toolbar' && toolbar}
      {@render toolbar()}
    {:else if current}
      {#each current.groups as group (group.id)}
        {#if group.pane === 'style' && group.style}
          <StylePane
            style={group.style}
            styles={group.styles || []}
            onfield={send}
            onapply={(style) => onswatch?.(style)}
            onchange={(styles) => onstyles?.(styles)}
          />
        {:else if group.pane === 'styles'}
          <StyleList styles={group.styles || []} onchange={(styles) => onstyles?.(styles)} />
        {:else if group.pane === 'logo'}
          <LogoPane logo={group.logo || ''} onlogo={(value) => onlogo?.(value)} onfile={(file) => onlogofile?.(file)} />
        {:else if group.pane === 'pitch' && group.pitchLook}
          <PitchForm
            inherit
            value={group.pitchLook.value}
            bands={group.pitchLook.bands}
            held={group.pitchLook.held}
            onchange={(patch) => {
              for (const [key, next] of Object.entries(patch)) send(`pitch:${key}`, String(next), false);
            }}
            onbands={(on) => send('pitch:bands', on ? '1' : '0', false)}
            onhold={(key, hold) => send(`pitch:hold:${key}`, hold ? '1' : '0', false)}
          />
        {:else if group.pane === 'pitches'}
          <PitchBoard
            styles={group.pitches || []}
            current={group.pitch || ''}
            previews={group.pitchPreviews || {}}
            onselect={(name) => onpitch?.(name)}
            onadd={() => onpitchadd?.()}
            onedit={(name) => onpitchedit?.(name)}
            onremove={(name) => onpitchremove?.(name)}
          />
        {:else}
          <InspectorGroup {group} onfield={send} onaction={(id) => onaction?.(id)} />
        {/if}
      {/each}
      {#if !current.groups.length}
        <p class="empty">Rien à régler ici.</p>
      {/if}
    {/if}
  </div>
</aside>

<style>
  .inspector {
    display: flex;
    flex: 1 1 auto;
    flex-direction: column;
    min-width: 0;
    height: 100%;
    overflow: hidden;
    background: var(--color-neutral-primary);
    color: var(--color-heading);
    container: inspector / inline-size;
    font-size: 0.8rem;
  }
  .bar {
    display: flex;
    flex-direction: column;
    align-items: stretch;
    gap: 0.55rem;
    padding: 0.7rem 0.7rem 0;
    border-bottom: 1px solid var(--color-default);
    background: var(--color-neutral-primary);
  }
  .title {
    margin: 0;
    font-size: 0.95rem;
    font-weight: 650;
  }
  .tabs {
    display: flex;
    width: 100%;
    flex-wrap: wrap;
    align-items: flex-end;
    gap: 0.2rem 0.15rem;
    margin-bottom: -1px;
  }
  .tabs button,
  .only {
    margin: 0;
    border: 1px solid transparent;
    border-radius: 7px 7px 0 0;
    background: transparent;
    color: var(--color-body);
    padding: 0.4rem 0.72rem 0.46rem;
    font: inherit;
    font-size: 0.75rem;
    font-weight: 600;
    line-height: 1.2;
  }
  .tabs button {
    margin-bottom: -1px;
  }
  .tabs button:hover {
    background: color-mix(in srgb, var(--color-heading) 6%, transparent);
    color: var(--color-heading);
  }
  .tabs button.on,
  .only {
    border-color: var(--color-default);
    border-bottom-color: var(--color-neutral-secondary-soft);
    background: var(--color-neutral-secondary-soft);
    color: var(--color-heading);
    box-shadow: inset 0 2px 0 var(--color-brand);
  }
  .only {
    width: fit-content;
    margin-bottom: -1px;
  }
  .body {
    flex: 1 1 auto;
    min-height: 0;
    overflow: auto;
    padding: 0.2rem 0.7rem 0.85rem;
    background: var(--color-neutral-secondary-soft);
  }
  .empty {
    color: var(--color-body);
    font-size: 0.85rem;
  }
</style>
