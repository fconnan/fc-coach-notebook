<script lang="ts">
  import { MinimizeOutline, PaletteOutline } from 'flowbite-svelte-icons';
  import ActionIcon from './ActionIcon.svelte';

  let {
    x,
    y,
    canAdd = false,
    canRemove = false,
    canGroup = false,
    canUngroup = false,
    canClone = true,
    ungroupTitle = '',
    lockLabel = '',
    background = false,
    player = null as { owns: boolean; ball: boolean } | null,
    action = false,
    kind = '' as '' | 'run' | 'dribble' | 'pass' | 'shoot',
    playerTarget = false,
    meet = null as boolean | null,
    unbind = false,
    onunbind,
    onmeet,
    onball,
    onact,
    onrekind,
    onadd,
    onremove,
    ondelete,
    onclone,
    ongroup,
    onungroup,
    onlock,
    onstyles,
    onrecenter
  }: {
    x: number;
    y: number;
    canAdd?: boolean;
    canRemove?: boolean;
    canGroup?: boolean;
    canUngroup?: boolean;
    /** Une action ne se duplique pas. */
    canClone?: boolean;
    ungroupTitle?: string;
    lockLabel?: string;
    /** Clic sur le fond : styles du schéma et recentrage. */
    background?: boolean;
    /** Joueur du fichier. `owns` dit s'il a le ballon à la fin de sa séquence. */
    player?: { owns: boolean; ball: boolean } | null;
    /** Clic sur une flèche d'action : enchaîner depuis son extrémité. */
    action?: boolean;
    /** Type du geste cliqué. */
    kind?: '' | 'run' | 'dribble' | 'pass' | 'shoot';
    /** La cible est un joueur : seul une passe peut la garder. */
    playerTarget?: boolean;
    /** Course ou conduite qui reçoit une passe à son arrivée. Vrai si `meet: hold` est écrit. */
    meet?: boolean | null;
    /** Clic sur le cercle rouge d'une extrémité liée. */
    unbind?: boolean;
    onunbind?: () => void;
    onmeet?: (hold: boolean) => void;
    onball?: (give: boolean) => void;
    onact?: (kind: 'run' | 'dribble' | 'pass' | 'shoot') => void;
    onrekind?: (kind: 'run' | 'dribble' | 'pass' | 'shoot') => void;
    onadd: () => void;
    onremove: () => void;
    ondelete: () => void;
    onclone: () => void;
    ongroup: () => void;
    onungroup: () => void;
    onlock?: () => void;
    onstyles?: () => void;
    onrecenter?: () => void;
  } = $props();

  let node = $state<HTMLDivElement | null>(null);
  let left = $state<number | null>(null);
  let top = $state<number | null>(null);

  const own = $derived(canAdd || canRemove);
  const unlocking = $derived(lockLabel.startsWith('Débloquer'));
  const lockId = $derived(unlocking ? 'unlock' : 'lock');
  const changes = [
    { id: 'run' as const, label: 'Course' },
    { id: 'dribble' as const, label: 'Conduite' },
    { id: 'pass' as const, label: 'Passe' },
    { id: 'shoot' as const, label: 'Tir' }
  ];

  $effect(() => {
    x;
    y;
    const box = node?.getBoundingClientRect();
    if (!box) return;
    left = Math.max(8, Math.min(x, window.innerWidth - box.width - 8));
    top = Math.max(8, Math.min(y, window.innerHeight - box.height - 8));
  });
</script>

<div class="menu" style:left="{(left ?? x)}px" style:top="{(top ?? y)}px" bind:this={node} role="menu" tabindex="-1" onpointerdown={(event) => event.stopPropagation()} oncontextmenu={(event) => event.preventDefault()}>
  {#if background}
    {#if onrecenter}
      <button type="button" role="menuitem" onclick={onrecenter}>
        <MinimizeOutline />
        <span class="label">Recentrer</span>
      </button>
    {/if}
    {#if onstyles}
      <button type="button" role="menuitem" onclick={onstyles}>
        <PaletteOutline />
        <span class="label">Styles du schéma…</span>
      </button>
    {/if}
  {:else}
    {#if player}
      <div class="group" role="group" aria-label="Action">
        <button type="button" role="menuitem" onclick={() => onball?.(!player.ball)}>
          <ActionIcon id={player.ball ? 'ball-off' : 'ball'} />
          <span class="label">{player.ball ? 'Retirer le ballon' : 'Donner le ballon'}</span>
        </button>
        <button type="button" role="menuitem" onclick={() => onact?.('run')} disabled={player.owns} title={player.owns ? 'a le ballon' : undefined}>
          <ActionIcon id="run" />
          <span class="label">Course</span>
        </button>
        <button type="button" role="menuitem" onclick={() => onact?.('dribble')} disabled={!player.owns} title={player.owns ? undefined : "n'a pas le ballon"}>
          <ActionIcon id="dribble" />
          <span class="label">Conduite</span>
        </button>
        <button type="button" role="menuitem" onclick={() => onact?.('pass')} disabled={!player.owns} title={player.owns ? undefined : "n'a pas le ballon"}>
          <ActionIcon id="pass" />
          <span class="label">Passe</span>
        </button>
        <button type="button" role="menuitem" onclick={() => onact?.('shoot')} disabled={!player.owns} title={player.owns ? undefined : "n'a pas le ballon"}>
          <ActionIcon id="shoot" />
          <span class="label">Tir</span>
        </button>
      </div>
      <div class="rule" role="separator"></div>
    {/if}
    {#if unbind}
      <button type="button" role="menuitem" onclick={() => onunbind?.()}>
        <ActionIcon id="unbind" />
        <span class="label">Enlever la liaison</span>
      </button>
      <div class="rule" role="separator"></div>
    {/if}
    {#if action && kind}
      <div class="group" role="group" aria-label="Changer en">
        {#each changes as item (item.id)}
          {#if item.id !== kind}
            <button type="button" role="menuitem" disabled={playerTarget && item.id !== 'pass'} onclick={() => onrekind?.(item.id)}>
              <ActionIcon id="rekind-{item.id}" />
              <span class="label">{item.label}</span>
            </button>
          {/if}
        {/each}
      </div>
      <div class="rule" role="separator"></div>
    {/if}
    {#if meet != null}
      <button type="button" role="menuitem" onclick={() => onmeet?.(!meet)}>
        <ActionIcon id={meet ? 'meet-off' : 'meet'} />
        <span class="label">{meet ? 'La passe attend la course' : 'Arriver avec le ballon'}</span>
      </button>
      <div class="rule" role="separator"></div>
    {/if}
    {#if action}
      <div class="group" role="group" aria-label="Enchaîner">
        <button type="button" role="menuitem" onclick={() => onact?.('run')}><ActionIcon id="chain-run" /><span class="label">Enchaîner une course</span></button>
        <button type="button" role="menuitem" onclick={() => onact?.('dribble')}><ActionIcon id="chain-dribble" /><span class="label">Enchaîner une conduite</span></button>
        <button type="button" role="menuitem" onclick={() => onact?.('pass')}><ActionIcon id="chain-pass" /><span class="label">Enchaîner une passe</span></button>
        <button type="button" role="menuitem" onclick={() => onact?.('shoot')}><ActionIcon id="chain-shoot" /><span class="label">Enchaîner un tir</span></button>
      </div>
      <div class="rule" role="separator"></div>
    {/if}
    {#if own}
      <div class="group" role="group" aria-label="Objet">
        {#if canAdd}
          <button type="button" role="menuitem" onclick={onadd}>
            <ActionIcon id="add" />
            <span class="label">Ajouter un point</span>
          </button>
        {/if}
        {#if canRemove}
          <button type="button" role="menuitem" onclick={onremove}>
            <ActionIcon id="remove" />
            <span class="label">Enlever un point</span>
          </button>
        {/if}
      </div>
      <div class="rule" role="separator"></div>
    {/if}
    <div class="group" role="group" aria-label="Page">
      {#if lockLabel}
        <button type="button" role="menuitem" onclick={onlock}>
          <ActionIcon id={lockId} />
          <span class="label">{lockLabel}</span>
        </button>
      {/if}
      <button type="button" role="menuitem" onclick={ondelete} aria-keyshortcuts="Delete">
        <ActionIcon id="delete" />
        <span class="label">{action ? "Supprimer l'action" : 'Supprimer'}</span>
        <span class="kbd">Suppr</span>
      </button>
      {#if canClone}
        <button type="button" role="menuitem" onclick={onclone} aria-keyshortcuts="c Control+c">
          <ActionIcon id="clone" />
          <span class="label">Clone</span>
          <span class="kbd">C</span>
        </button>
      {/if}
      {#if canGroup}
        <button type="button" role="menuitem" onclick={ongroup}>
          <ActionIcon id="group" />
          <span class="label">Grouper</span>
        </button>
      {/if}
      {#if canUngroup}
        <button type="button" role="menuitem" onclick={onungroup} title={ungroupTitle || undefined} disabled={Boolean(ungroupTitle)}>
          <ActionIcon id="ungroup" />
          <span class="label">Dégrouper</span>
        </button>
      {/if}
    </div>
  {/if}
</div>

<style>
  .menu {
    position: fixed;
    z-index: 80;
    min-width: 14rem;
    padding: 0.25rem;
    border: 1px solid var(--color-default-medium);
    border-radius: 0.5rem;
    background: var(--color-neutral-primary);
    box-shadow: 0 8px 20px rgba(15, 23, 42, 0.16);
  }
  .group { display: flex; flex-direction: column; }
  .rule {
    height: 1px;
    margin: 0.2rem 0.35rem;
    background: var(--color-default-medium);
  }
  button {
    display: flex;
    width: 100%;
    align-items: center;
    gap: 0.5rem;
    border: 0;
    border-radius: 0.35rem;
    background: transparent;
    padding: 0.4rem 0.55rem;
    color: var(--color-heading);
    font-size: 0.875rem;
    text-align: left;
    cursor: pointer;
  }
  button > :global(svg) { width: 1rem; height: 1rem; flex: none; }
  .label { flex: 1 1 auto; }
  .kbd {
    flex: none;
    color: var(--color-body);
    font-size: 0.75rem;
  }
  button:hover:not(:disabled) { background: var(--color-neutral-secondary-medium); }
  button:disabled { color: var(--color-body); cursor: default; }
</style>
