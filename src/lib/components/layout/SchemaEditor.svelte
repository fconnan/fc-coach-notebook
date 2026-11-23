<script lang="ts">
  import { onDestroy, untrack, type Snippet } from 'svelte';
  import { parse } from 'yaml';
  import { readSchema } from '$lib/schema/layout';
  import { insertElement, insertShape, pitchOfSource } from '$lib/schema/assist';
  import { addVia, clearArg, cloneItem, groupChildRefs, groupItems, itemAt, itemOffset, moveKnot, movePoint, paintShape, relocate, removeItems, removeVia, retagShape, setAngle, setArg, setSize, setTravel, ungroupItems, writeShape, type KnotRole } from '$lib/schema/edit';
  import { DRAW_SHAPES } from '$lib/editor/drawShapes';
  import { callDefaults, documentChoices, paramChoices, writeDefaults } from '$lib/schema/parameters';
  import type { LibraryEntry } from '$lib/schema/types';
  import { toolbarTiles } from '$lib/schema/toolbar';
  import { clearSettings, publishSettings, settings, settingsAsk } from '$lib/schema/viewStyles';
  import { behaviorOf } from '$lib/schema/behavior';
  import { libraryFor, paramChoicePreview } from '$lib/schema/scene';
  import ChoiceDialog, { type ChoiceTile } from './ChoiceDialog.svelte';
  import DrawTools from './DrawTools.svelte';
  import ObjectBar, { type ObjectTools } from './ObjectBar.svelte';
  import StyleDialog from './StyleDialog.svelte';
  import DrawingStage from './DrawingStage.svelte';
  import LoadingIcon from './LoadingIcon.svelte';
  import RawWait from './RawWait.svelte';
  import SchemaPreview from './SchemaPreview.svelte';
  import SplitPane from './SplitPane.svelte';

  let {
    source,
    library,
    loaded = false,
    at = '',
    exerciseId = '',
    element = false,
    elementId = '',
    onchange
  }: {
    source: string;
    library: LibraryEntry[];
    loaded?: boolean;
    at?: string;
    exerciseId?: string;
    element?: boolean;
    elementId?: string;
    onchange: (text: string) => void;
  } = $props();

  let host = $state<HTMLDivElement | null>(null);
  let editorReady = $state(false);
  let fault = $state('');
  let picked = $state('');
  let picker = $state<number | null>(null);
  let paramKey = $state<string | null>(null);
  let look = $state<{ x: number; y: number; span?: number } | null>(null);
  let fitHome = $state(true);
  let fitZoom = $state<(() => void) | undefined>(undefined);
  let animation = $state<Snippet | undefined>();
  let fileStylesOpen = $state(false);
  let objectTools = $state<ObjectTools | null>(null);

  type YamlEditor = {
    setValue(value: string): void;
    getValue(): string;
    dispose(): void;
    focus(): void;
    getModel(): {
      dispose(): void;
      getOffsetAt(position: { lineNumber: number; column: number }): number;
      getPositionAt(offset: number): { lineNumber: number; column: number };
      getFullModelRange(): { startLineNumber: number; startColumn: number; endLineNumber: number; endColumn: number };
    } | null;
    getPosition(): { lineNumber: number; column: number } | null;
    onDidChangeCursorPosition(listener: () => void): { dispose(): void };
    setPosition(position: { lineNumber: number; column: number }): void;
    revealPositionInCenter(position: { lineNumber: number; column: number }): void;
    pushUndoStop(): void;
    trigger(source: string, handlerId: string, payload: null): void;
    executeEdits(source: string, edits: { range: { startLineNumber: number; startColumn: number; endLineNumber: number; endColumn: number }; text: string }[]): void;
  };
  let yamlEditor: YamlEditor | null = null;
  let emit: (text: string) => void = (text) => onchange(text);

  $effect(() => {
    emit = onchange;
  });

  const currentPitch = $derived(pitchOfSource(source));
  const pickerCategory = $derived(picker === null ? null : $settings.toolbar[picker] || null);
  const pickerTiles = $derived(pickerCategory ? toolbarTiles(pickerCategory, library).filter(tile => tile.entry) : []);
  const pickerTitle = $derived(pickerCategory?.name || 'Éléments');
  const elementChoices = $derived<ChoiceTile[]>(pickerTiles.map((tile, index) => ({
    id: String(index),
    label: tile.label,
    preview: tile.preview,
    current: Boolean(tile.entry && behaviorOf(tile.entry.doc, new Map(library.map(item => [item.id, item]))).frame && tile.entry.id === currentPitch)
  })));
  const curves: { id: 'smooth' | 'line' | 'free'; label: string }[] = [
    { id: 'smooth', label: 'Courbe' },
    { id: 'line', label: 'Segments' },
    { id: 'free', label: 'Bézier' }
  ];
  const paramTiles = $derived.by((): ChoiceTile[] => {
    const key = paramKey;
    if (!key || !picked || !objectTools) return [];
    const map = libraryFor('', library);
    if (key === 'fill' || key === 'stroke') return [];
    if (key === 'curve' && objectTools.shape?.kind) {
      const kind = objectTools.shape.kind;
      return curves.map(item => ({
        id: item.id,
        label: item.label,
        current: kind === item.id,
        preview: paramChoicePreview(source, map, picked, 'curve', item.id)
      }));
    }
    const section = objectTools.sections.find(item => item.key === key);
    if (!section) return [];
    const names = section.current && !section.names.includes(section.current) ? [section.current, ...section.names] : section.names;
    return [
      { id: '', label: 'Défaut', current: !section.current, preview: paramChoicePreview(source, map, picked, section.key, '') },
      ...names.map(name => ({
        id: name,
        label: name,
        current: section.current === name,
        preview: paramChoicePreview(source, map, picked, section.key, name)
      }))
    ];
  });
  const parsedDoc = $derived.by(() => {
    try {
      const doc = readSchema(source);
      return doc && typeof doc === 'object' ? doc : null;
    } catch {
      return null;
    }
  });
  const fileChoices = $derived(parsedDoc ? documentChoices(parsedDoc, library, elementId) : []);
  const fileSelected = $derived(callDefaults(parsedDoc));

  const defaultChoices = $derived(library.flatMap(entry => {
    const own = (entry.doc.parameters || []).some(item => item && typeof item === 'object' && !Array.isArray(item) && Object.keys(item).length > 0);
    if (!own) return [];
    return paramChoices(entry, library).map(choice => ({ element: entry.id, key: choice.key, names: choice.names }));
  }));
  $effect(() => {
    publishSettings(defaultChoices, library);
  });

  onDestroy(() => clearSettings());

  function pickFileStyle(element: string, key: string, value: string) {
    if ((fileSelected[element]?.[key] || '') === value) return;
    writeYaml(writeDefaults(source, element, key, value));
  }

  function choicesOf(element: string) {
    const entry = library.find(item => item.id === element);
    return entry ? paramChoices(entry, library) : [];
  }

  function takeAnimation(bar: Snippet | undefined) {
    animation = bar;
  }

  /** Une action du dessin = un pas d’annulation Monaco. Sans arrêt, Ctrl+Z revient au début. */
  function commitYaml(next: string) {
    const editor = yamlEditor;
    const model = editor?.getModel();
    if (!editor || !model) {
      emit(next);
      return;
    }
    if (next === editor.getValue()) return;
    editor.pushUndoStop();
    editor.executeEdits('schema', [{ range: model.getFullModelRange(), text: next }]);
    editor.pushUndoStop();
  }

  function writeYaml(next: string) {
    commitYaml(next);
  }

  function revealItem(ref: string, focus: boolean) {
    const editor = yamlEditor;
    const model = editor?.getModel();
    if (!editor || !model) return;
    const offset = itemOffset(editor.getValue(), ref);
    if (offset == null) return;
    const position = model.getPositionAt(offset);
    editor.setPosition(position);
    editor.revealPositionInCenter(position);
    if (focus) editor.focus();
  }

  function pickItem(ref: string, focus = false) {
    picked = ref;
    if (ref) revealItem(ref, focus);
  }

  function followYaml() {
    const editor = yamlEditor;
    const model = editor?.getModel();
    const position = editor?.getPosition();
    if (!editor || !model || !position) return;
    const ref = itemAt(editor.getValue(), model.getOffsetAt(position));
    if (ref !== picked) picked = ref;
  }

  function paramItem(ref: string, key: string, value: string) {
    const editor = yamlEditor;
    if (!editor) return;
    const current = editor.getValue();
    writeItem(ref, value ? setArg(current, ref, key, value) : clearArg(current, ref, key), false);
  }

  function turnItem(ref: string, angle: number) {
    const editor = yamlEditor;
    const model = editor?.getModel();
    if (!editor || !model) return;
    const current = editor.getValue();
    const next = setAngle(current, ref, angle);
    if (next !== current) commitYaml(next);
    revealItem(ref, true);
  }

  function groupDrawn(refs: string[]) {
    const editor = yamlEditor;
    if (!editor) return;
    const grouped = groupItems(editor.getValue(), refs);
    if (!grouped) return;
    commitYaml(grouped.source);
    picked = grouped.ref;
    revealItem(grouped.ref, true);
  }

  function ungroupDrawn(ref: string, frame: { group: { x: number; y: number; w: number; h: number }; parent: { x: number; y: number; w: number; h: number } }) {
    const editor = yamlEditor;
    if (!editor) return;
    const current = editor.getValue();
    const children = groupChildRefs(current, ref);
    const next = ungroupItems(current, ref, frame);
    if (!next) return;
    commitYaml(next);
    picked = children[0] || '';
  }

  function moveItemAt(ref: string, x: number, y: number) {
    writeMove(movePoint(yamlEditor?.getValue() || '', ref, x, y), ref);
  }

  function moveMany(
    moves: { ref: string; x: number; y: number }[],
    slides: { ref: string; dx: number; dy: number }[],
    shapes: { ref: string; attrs: Record<string, string> }[] = []
  ) {
    const editor = yamlEditor;
    if (!editor) return;
    let next = relocate(editor.getValue(), moves, slides);
    for (const shape of shapes) next = writeShape(next, shape.ref, shape.attrs);
    const ref = moves[0]?.ref || slides[0]?.ref || shapes[0]?.ref || '';
    writeMove(next, ref);
  }

  function writeMove(next: string, ref: string) {
    const editor = yamlEditor;
    const model = editor?.getModel();
    if (!editor || !model) return;
    const current = editor.getValue();
    if (next !== current) commitYaml(next);
    if (ref) revealItem(ref, true);
  }

  function writeItem(ref: string, next: string, focus = true) {
    const editor = yamlEditor;
    const model = editor?.getModel();
    if (!editor || !model) return;
    if (next !== editor.getValue()) commitYaml(next);
    revealItem(ref, focus);
  }

  function knotItem(ref: string, role: KnotRole, index: number, x: number, y: number) {
    const editor = yamlEditor;
    if (!editor) return;
    writeItem(ref, moveKnot(editor.getValue(), ref, role, index, x, y));
  }

  function viaItem(ref: string, action: 'add' | 'remove', index: number, x = 0, y = 0) {
    const editor = yamlEditor;
    if (!editor) return;
    const current = editor.getValue();
    writeItem(ref, action === 'add' ? addVia(current, ref, index, x, y) : removeVia(current, ref, index));
  }

  function tuneItem(ref: string, key: 'wave' | 'amp', value: number) {
    const editor = yamlEditor;
    if (!editor) return;
    writeItem(ref, setTravel(editor.getValue(), ref, key, value), false);
  }

  function resizeItem(ref: string, w: number | null, h: number | null, x?: number | null, y?: number | null) {
    const editor = yamlEditor;
    const model = editor?.getModel();
    if (!editor || !model) return;
    const current = editor.getValue();
    const next = setSize(current, ref, w, h, x, y);
    if (next !== current) commitYaml(next);
    revealItem(ref, true);
  }

  function assist(change: () => string) {
    try {
      writeYaml(change());
      fault = '';
    } catch (err) {
      fault = err instanceof Error ? err.message : 'YAML illisible';
    }
  }

  function openPicker(index: number) {
    picker = index;
  }

  function pickElement(id: string) {
    const tile = pickerTiles[Number(id)];
    const entry = tile?.entry;
    if (!tile || !entry) return;
    picker = null;
    if (behaviorOf(entry.doc, new Map(library.map(item => [item.id, item]))).frame && entry.id === currentPitch) return;
    assist(() => insertElement(source, entry, library, look, tile.args));
  }

  let draftColor = $state('#f59e0b');

  function colorHex(key: string, value: string): string {
    if (/^#[0-9a-fA-F]{6}$/.test(value)) return value;
    return key === 'stroke' ? '#b45309' : '#f59e0b';
  }

  function openParam(key: string) {
    if (key === 'fill' || key === 'stroke') draftColor = colorHex(key, objectTools?.shape?.[key] || '');
    paramKey = key;
  }

  const colorPreview = $derived.by(() => {
    if ((paramKey !== 'fill' && paramKey !== 'stroke') || !picked) return '';
    return paramChoicePreview(source, libraryFor('', library), picked, paramKey, draftColor);
  });

  function confirmColor() {
    const key = paramKey;
    paramKey = null;
    if (key !== 'fill' && key !== 'stroke') return;
    const current = objectTools?.shape?.[key] || '';
    if (current.toLowerCase() !== draftColor.toLowerCase()) objectTools?.paint(key, draftColor);
  }

  function pickParam(value: string) {
    const key = paramKey;
    const tools = objectTools;
    paramKey = null;
    if (!key || !tools) return;
    if (key === 'curve' && (value === 'smooth' || value === 'line' || value === 'free')) {
      tools.setKind(value);
      return;
    }
    tools.setParam(key, value);
  }

  function drawShape(kind: string) {
    try {
      const next = insertShape(source, kind, library, look);
      const doc = parse(next) as { items?: unknown[] };
      const index = Math.max(0, (doc.items?.length || 1) - 1);
      const ref = `items/${index}/${kind}`;
      fault = '';
      writeYaml(next);
      picked = ref;
      revealItem(ref, false);
    } catch (err) {
      fault = err instanceof Error ? err.message : 'YAML illisible';
    }
  }

  function paintDrawn(ref: string, name: 'fill' | 'stroke', value: string) {
    const current = yamlEditor?.getValue() || source;
    writeItem(ref, paintShape(current, ref, name, value), false);
  }

  function cloneDrawn(ref: string) {
    const current = yamlEditor?.getValue() || source;
    const cloned = cloneItem(current, ref);
    if (!cloned) return;
    fault = '';
    writeYaml(cloned.source);
    picked = cloned.ref;
    revealItem(cloned.ref, false);
  }

  function forgetDrawn(ref: string | string[]) {
    const refs = (Array.isArray(ref) ? ref : [ref]).filter(Boolean);
    if (!refs.length) return;
    const current = yamlEditor?.getValue() || source;
    writeYaml(removeItems(current, refs));
    if (refs.includes(picked)) picked = '';
  }

  function reshape(ref: string, attrs: Record<string, string>, tag?: string) {
    const current = yamlEditor?.getValue() || source;
    const tagged = retagShape(current, ref, tag || ref.split('/').pop() || '', attrs);
    if (tagged.ref !== ref && picked === ref) picked = tagged.ref;
    writeItem(tagged.ref, tagged.source, false);
  }

  function onPickerKey(event: KeyboardEvent) {
    if (event.key === 'Escape') {
      picker = null;
      paramKey = null;
    }
    const target = event.target;
    if (!(target instanceof Element) || !yamlEditor) return;
    if (target.closest('input, textarea, select, [contenteditable="true"], .monaco-editor')) return;
    const mod = event.ctrlKey || event.metaKey;
    if (!mod) return;
    const key = event.key.toLowerCase();
    const undo = key === 'z' && !event.shiftKey;
    const redo = key === 'y' || (key === 'z' && event.shiftKey);
    if (!undo && !redo) return;
    event.preventDefault();
    yamlEditor.trigger('keyboard', undo ? 'undo' : 'redo', null);
  }

  $effect(() => {
    const key = paramKey;
    if (!key) return;
    const tools = objectTools;
    const known = key === 'fill' || key === 'stroke'
      ? Boolean(tools?.shape)
      : key === 'curve'
        ? Boolean(tools?.shape?.kind)
        : Boolean(tools?.sections.some(section => section.key === key));
    if (!known) paramKey = null;
  });

  $effect(() => {
    if (!loaded) return;
    const node = host;
    if (!node) return;
    const initial = untrack(() => source);
    const entries = untrack(() => library);
    let cancel = false;
    let cursor: { dispose(): void } | null = null;
    let editor: YamlEditor | null = null;
    void (async () => {
      try {
        const monaco = await import('$lib/schema/monaco');
        if (cancel) return;
        editor = monaco.mountYaml(node, initial, entries, (text) => emit(text));
        yamlEditor = editor;
        cursor = editor.onDidChangeCursorPosition(followYaml);
        followYaml();
      } catch (err) {
        fault = err instanceof Error ? err.message : 'Éditeur indisponible';
      }
      if (!cancel) editorReady = true;
    })();
    return () => {
      cancel = true;
      cursor?.dispose();
      editor?.getModel()?.dispose();
      editor?.dispose();
      if (yamlEditor === editor) yamlEditor = null;
      editorReady = false;
    };
  });
</script>

<svelte:window onkeydown={onPickerKey} />

<div class="flex h-full min-h-0 flex-col">
{#if fault}<p class="fault">{fault}</p>{/if}
<SplitPane view={element ? 'element-yaml' : 'exercise-schema'} class="min-h-0 flex-1">
  {#snippet left()}
  <div class="panel editor">
    <RawWait ready={editorReady} error={fault}>
      <div class="monaco" bind:this={host}></div>
    </RawWait>
  </div>
  {/snippet}
  {#snippet right()}
  <DrawingStage class="schema-stage">
    {#snippet top()}
      {#if loaded}
        {#if $settings.toolbar.length}
          {#each $settings.toolbar as category, index (`${category.name}:${index}`)}
            <button type="button" class="tool" onclick={() => openPicker(index)}>{category.name}</button>
          {/each}
        {:else}
          <button type="button" class="tool" onclick={() => settingsAsk.set(true)}>Réglages</button>
        {/if}
      {:else}
        <LoadingIcon />
      {/if}
    {/snippet}
    {#snippet draw()}
      <DrawTools part="draw" shapes={DRAW_SHAPES} oninsert={drawShape} />
    {/snippet}
    {#snippet context()}
      {#if objectTools}<ObjectBar tools={objectTools} onopen={openParam} />{/if}
    {/snippet}
    {#snippet page()}
      <DrawTools part="page" {fitHome} onzoom={fitZoom} onstyles={() => fileStylesOpen = true} />
    {/snippet}
    {#snippet bottom()}
      {#if animation}{@render animation()}{/if}
    {/snippet}
    {#if loaded}
      <SchemaPreview {at} {exerciseId} {element} {elementId} {source} editable selected={picked} bind:fitHome bind:fitZoom bind:objectTools {choicesOf} onpick={pickItem} onmove={moveItemAt} onmoves={moveMany} onknot={knotItem} onvia={viaItem} ontune={tuneItem} onrotate={turnItem} onresize={resizeItem} onlook={(point) => look = point} onfooter={takeAnimation} onshape={reshape} onpaint={paintDrawn} onforget={forgetDrawn} onclone={cloneDrawn} onparam={paramItem} ongroup={groupDrawn} onungroup={ungroupDrawn} />
    {:else}
      <div class="flex h-full items-center justify-center text-body"><LoadingIcon /></div>
    {/if}
  </DrawingStage>
  {/snippet}
</SplitPane>
</div>
<ChoiceDialog
  open={picker !== null}
  title={pickerTitle}
  choices={elementChoices}
  onchoose={pickElement}
  oncancel={() => picker = null}
/>
<ChoiceDialog
  open={paramKey !== null}
  title={paramKey === 'fill' ? 'Remplissage' : paramKey === 'stroke' ? 'Contour' : paramKey || ''}
  choices={paramTiles}
  color={paramKey === 'fill' || paramKey === 'stroke' ? draftColor : undefined}
  preview={colorPreview}
  oncolor={paramKey === 'fill' || paramKey === 'stroke' ? (value) => draftColor = value : undefined}
  onconfirm={paramKey === 'fill' || paramKey === 'stroke' ? confirmColor : undefined}
  onchoose={pickParam}
  oncancel={() => paramKey = null}
/>

<StyleDialog
  bind:open={fileStylesOpen}
  title="Styles"
  choices={fileChoices}
  selected={fileSelected}
  onpick={pickFileStyle}
/>

<style>
  .editor { overflow: hidden; }
  .editor {
    display: flex;
    min-height: 0;
    padding: 0.75rem;
  }
  .monaco {
    flex: 1 1 auto;
    min-width: 0;
    min-height: 0;
    border: 1px solid var(--color-gray-200);
  }
  .panel {
    min-height: 0;
    border: 1px solid var(--color-default-medium);
    border-radius: var(--radius-base);
    background: var(--color-neutral-primary);
  }
  .tool {
    border: 1px solid var(--color-default-medium);
    border-radius: 0.3rem;
    background: var(--bg-subtle);
    padding: 0 0.45rem;
    min-height: 1.35rem;
    font-size: 0.75rem;
    line-height: 1.2;
    color: var(--color-heading);
  }
  .tool:hover { border-color: var(--color-default-strong); background: var(--hover-bg); }
  :global(.schema-stage .schema) {
    display: flex;
    flex-direction: column;
    height: 100%;
    border: 0;
    background: transparent;
  }
  :global(.schema-stage .pitch) {
    flex: 1 1 auto;
    min-height: 0;
    display: flex;
  }
  :global(.schema-stage .lens) {
    flex: 1 1 auto;
    min-height: 0;
    min-width: 0;
  }
  :global(.schema-stage .sheet) {
    flex: none;
    min-height: 0;
  }
  :global(.schema-stage .sheet svg) {
    width: 100%;
    height: 100%;
  }
  .fault {
    margin: 0.35rem 0 0;
    font-size: 0.875rem;
    color: var(--color-red-700, #b91c1c);
  }
</style>
