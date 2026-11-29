<script lang="ts">
  import { onDestroy, tick, untrack, type Snippet } from 'svelte';
  import { get } from 'svelte/store';
  import { parse } from 'yaml';
  import { readSchema } from '$lib/schema/layout';
  import { insertElement, insertLine, insertShape, pitchOfSource } from '$lib/schema/assist';
  import { addVia, clearArg, cloneItem, ensureId, groupChildRefs, groupItems, groupSchema, inlineGroup, itemAt, itemOffset, moveKnot, movePoint, readArg, readShape, recenter, relocate, removeItems, removeVia, renameCall, replaceGroup, resizeJoined, retagShape, setAngle, setArg, setSize, setTravel, ungroupItems, writeArrowStyle, writeSetting, writeShape, writeStyle, type KnotRole } from '$lib/schema/edit';
  import { refreshLibrary } from '$lib/schema/preview';
  import { directoryNameIssue } from '$lib/workspace/model';
  import { rememberLibraryFile } from '$lib/workspace/state';
  import type ElementEditDialogComponent from './ElementEditDialog.svelte';
  import { DRAW_SHAPES } from '$lib/editor/drawShapes';
  import { callDefaults, documentChoices, paramChoices, writeDefaults } from '$lib/schema/parameters';
  import type { LibraryEntry } from '$lib/schema/types';
  import { toolbarTiles } from '$lib/schema/toolbar';
  import { arrowWrites, styleKind, styleWrites, type ArrowStyle, type ShapeStyle } from '$lib/schema/shapeStyle';
  import { clearSettings, publishSettings, settings, settingsAsk, storeSettings } from '$lib/schema/viewStyles';
  import { behaviorOf } from '$lib/schema/behavior';
  import { genreOf } from '$lib/schema/items';
  import { libraryFor, paramChoicePreview, recenterFrame, seatedPitchBoxes } from '$lib/schema/scene';
  import ChoiceDialog, { type ChoiceTile } from './ChoiceDialog.svelte';
  import ShapeStyleDialog from './ShapeStyleDialog.svelte';
  import DrawTools from './DrawTools.svelte';
  import ObjectBar, { type ObjectTools } from './ObjectBar.svelte';
  import StyleDialog from './StyleDialog.svelte';
  import ViewDialog from './ViewDialog.svelte';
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
    bare = false,
    onchange
  }: {
    source: string;
    library: LibraryEntry[];
    loaded?: boolean;
    at?: string;
    exerciseId?: string;
    element?: boolean;
    elementId?: string;
    /** Édition d’un élément dans une boîte : Monaco et l’aperçu, sans les barres d’éléments, de propriétés et d’animation. */
    bare?: boolean;
    onchange: (text: string) => void;
  } = $props();

  let root = $state<HTMLDivElement | null>(null);
  let host = $state<HTMLDivElement | null>(null);
  let editorReady = $state(false);
  let fault = $state('');
  let picked = $state('');
  let picker = $state<number | null>(null);
  let paramKey = $state<string | null>(null);
  let look = $state<{ x: number; y: number; span?: number } | null>(null);
  let fitHome = $state(true);
  let fitZoom = $state<(() => void) | undefined>(undefined);
  let objectCenter = $state<(() => { x: number; y: number } | null) | undefined>(undefined);
  let animation = $state<Snippet | undefined>();
  let fileStylesOpen = $state(false);
  let styleOpen = $state(false);
  let viewOpen = $state(false);
  let boardPhase = $state(0);
  let styleRef = $state('');
  const styleShape = $derived(styleRef ? readShape(source, styleRef) : null);
  let objectTools = $state<ObjectTools | null>(null);
  const propertyTools = $derived(objectTools?.kind ? objectTools : null);
  const canModify = $derived.by(() => {
    source;
    return Boolean(picked && canEdit(picked));
  });
  let pinnedLibrary = $state<LibraryEntry[] | null>(null);
  let libraryOverride = $state<LibraryEntry[] | null>(null);
  const shownLibrary = $derived(pinnedLibrary === library && libraryOverride ? libraryOverride : library);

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
  const pickerTiles = $derived(pickerCategory ? toolbarTiles(pickerCategory, shownLibrary).filter(tile => tile.entry) : []);
  const pickerTitle = $derived(pickerCategory?.name || 'Éléments');
  const elementChoices = $derived<ChoiceTile[]>(pickerTiles.map((tile, index) => ({
    id: String(index),
    label: tile.label,
    preview: tile.preview,
    current: Boolean(tile.entry && behaviorOf(tile.entry.doc, new Map(shownLibrary.map(item => [item.id, item]))).frame && tile.entry.id === currentPitch)
  })));
  const curves: { id: 'smooth' | 'line' | 'free'; label: string }[] = [
    { id: 'smooth', label: 'Courbe' },
    { id: 'line', label: 'Segments' },
    { id: 'free', label: 'Bézier' }
  ];
  const paramTiles = $derived.by((): ChoiceTile[] => {
    const key = paramKey;
    if (!key || !picked || !objectTools) return [];
    const map = libraryFor('', shownLibrary);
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
  const pageTurn = $derived.by(() => {
    const turn = typeof parsedDoc?.pivot === 'number' && Number.isFinite(parsedDoc.pivot) ? parsedDoc.pivot : 0;
    return ((turn % 360) + 360) % 360;
  });
  const pageTilt = $derived.by(() => {
    const tilt = typeof parsedDoc?.perspective === 'number' && Number.isFinite(parsedDoc.perspective) ? parsedDoc.perspective : 0;
    return Math.min(60, Math.max(0, tilt));
  });
  const fileChoices = $derived(parsedDoc ? documentChoices(parsedDoc, shownLibrary, elementId) : []);
  const fileSelected = $derived(callDefaults(parsedDoc));

  const defaultChoices = $derived(shownLibrary.flatMap(entry => {
    const own = (entry.doc.parameters || []).some(item => item && typeof item === 'object' && !Array.isArray(item) && Object.keys(item).length > 0);
    if (!own) return [];
    return paramChoices(entry, shownLibrary).map(choice => ({ element: entry.id, key: choice.key, names: choice.names }));
  }));
  $effect(() => {
    if (bare) return;
    publishSettings(defaultChoices, shownLibrary);
  });

  onDestroy(() => {
    if (!bare) clearSettings();
  });

  function pickFileStyle(element: string, key: string, value: string) {
    if ((fileSelected[element]?.[key] || '') === value) return;
    writeYaml(writeDefaults(source, element, key, value));
  }

  function choicesOf(element: string) {
    const entry = shownLibrary.find(item => item.id === element);
    return entry ? paramChoices(entry, shownLibrary) : [];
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

  function acceptView(pose: { turn: number; tilt: number }) {
    const current = yamlEditor?.getValue() || source;
    const next = writeSetting(writeSetting(current, 'pivot', pose.turn || null), 'perspective', pose.tilt || null);
    writeYaml(next);
  }

  /** Centre le terrain, ou l’emprise des objets, puis cadre le dessin à 100 %. */
  async function recenterPage() {
    const current = yamlEditor?.getValue() || source;
    let aim: { x: number; y: number } | null = null;
    let frameOrigin: { x: number; y: number } | null = null;
    try {
      const doc = readSchema(current);
      const library = libraryFor('', shownLibrary);
      const frame = recenterFrame(doc, library);
      if (frame) {
        aim = { x: frame.x + frame.width / 2, y: frame.y + frame.length / 2 };
        frameOrigin = { x: frame.width / 2, y: frame.length / 2 };
      } else {
        const seats = seatedPitchBoxes(doc, library);
        if (seats.length) {
          let minX = Infinity;
          let minY = Infinity;
          let maxX = -Infinity;
          let maxY = -Infinity;
          for (const seat of seats) {
            minX = Math.min(minX, seat.x);
            minY = Math.min(minY, seat.y);
            maxX = Math.max(maxX, seat.x + seat.width);
            maxY = Math.max(maxY, seat.y + seat.length);
          }
          aim = { x: (minX + maxX) / 2, y: (minY + maxY) / 2 };
        } else {
          aim = objectCenter?.() ?? null;
        }
      }
    } catch { /* le fichier reste recentré sur ses objets */ }
    writeYaml(recenter(current, aim, frameOrigin));
    await tick();
    requestAnimationFrame(() => fitZoom?.());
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

  function near(value: number, target: number): boolean {
    return Math.abs(value - target) < 0.0005;
  }

  function zoneRef(ref: string): boolean {
    return genreOf(ref.split('/').pop() || '') === 'zone';
  }

  /** Une zone qui recouvre son parent omet le centre (0,5) et la taille (1). */
  function tidyZone(source: string, ref: string, values: { x?: number | null; y?: number | null; w?: number | null; h?: number | null }): string {
    if (!zoneRef(ref) || readArg(source, ref, 'unit') === 'meters') return source;
    const width = values.w ?? readNumArg(source, ref, 'w') ?? 1;
    const height = values.h ?? readNumArg(source, ref, 'h') ?? 1;
    let next = source;
    if (values.x != null && near(width, 1) && near(values.x, 0.5)) next = clearArg(next, ref, 'x');
    if (values.y != null && near(height, 1) && near(values.y, 0.5)) next = clearArg(next, ref, 'y');
    if (values.w != null && near(values.w, 1)) next = clearArg(next, ref, 'w');
    if (values.h != null && near(values.h, 1)) next = clearArg(next, ref, 'h');
    return next;
  }

  function readNumArg(source: string, ref: string, key: string): number | null {
    const raw = readArg(source, ref, key);
    if (raw == null || raw === '') return null;
    const value = Number(raw);
    return Number.isFinite(value) ? value : null;
  }

  let ElementEditDialog = $state<typeof ElementEditDialogComponent | null>(null);
  let editOpen = $state(false);
  let editRef = $state('');
  let editId = $state('');
  let editFile = $state('');
  let editKind = $state<'file' | 'group'>('file');
  let editDraft = $state('');

  function canEdit(ref: string): boolean {
    const id = ref.split('/').filter(Boolean).pop() || '';
    if (!id) return false;
    if (id === 'group') return groupSchema(yamlEditor?.getValue() || '', ref) != null;
    const entry = shownLibrary.find(item => item.id === id);
    return Boolean(entry?.doc.items?.length);
  }

  function openEdit(ref: string) {
    const id = ref.split('/').filter(Boolean).pop() || '';
    if (id === 'group') {
      const text = groupSchema(yamlEditor?.getValue() || '', ref);
      if (!text) return;
      editKind = 'group';
      editRef = ref;
      editId = 'groupe';
      editFile = '';
      editDraft = text;
      editOpen = true;
      if (!ElementEditDialog) void import('./ElementEditDialog.svelte').then(mod => ElementEditDialog = mod.default);
      return;
    }
    const entry = shownLibrary.find(item => item.id === id);
    if (!entry?.doc.items?.length) return;
    editKind = 'file';
    editRef = ref;
    editId = id;
    editFile = entry.file;
    editDraft = '';
    editOpen = true;
    if (!ElementEditDialog) void import('./ElementEditDialog.svelte').then(mod => ElementEditDialog = mod.default);
  }

  function applyGroup(text: string) {
    const editor = yamlEditor;
    const ref = editRef;
    if (!editor || !ref) return;
    editOpen = false;
    commitYaml(replaceGroup(editor.getValue(), ref, text));
    revealItem(ref, false);
  }

  async function reloadLibrary() {
    refreshLibrary();
    const response = await fetch('/api/schema?part=library');
    if (!response.ok) return;
    const body = await response.json() as { library?: LibraryEntry[] };
    if (!Array.isArray(body.library)) return;
    pinnedLibrary = library;
    libraryOverride = body.library;
  }

  function variantFile(current: string, stem: string): string {
    const slash = current.lastIndexOf('/');
    const dir = slash < 0 ? '' : current.slice(0, slash);
    return [dir, `${stem}.yaml`].filter(Boolean).join('/');
  }

  function variantIssue(stem: string, nextFile: string): string | null {
    const issue = directoryNameIssue(stem, 'fichier');
    if (issue) return issue;
    if (!stem.includes('.')) return 'Le nom est un chemin pointé, par exemple zone.columns-3-large.';
    if (shownLibrary.some(item => item.id === stem || item.file === nextFile)) return 'Ce fichier existe déjà.';
    return null;
  }

  async function saveOriginal(text: string): Promise<string | null> {
    const response = await fetch('/api/elements', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ file: editFile, source: text })
    });
    if (!response.ok) {
      const body = await response.json().catch(() => ({})) as { error?: string };
      return body.error || 'Échec de l’enregistrement';
    }
    await reloadLibrary();
    editOpen = false;
    return null;
  }

  async function saveVariant(name: string, text: string): Promise<string | null> {
    const stem = name.trim().replace(/\.ya?ml$/i, '');
    const nextFile = variantFile(editFile, stem);
    const issue = variantIssue(stem, nextFile);
    if (issue) return issue;
    const response = await fetch('/api/elements', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ file: nextFile, source: text, create: true })
    });
    if (!response.ok) {
      const body = await response.json().catch(() => ({})) as { error?: string };
      return response.status === 409 ? 'Ce fichier existe déjà.' : (body.error || 'Échec de l’enregistrement');
    }
    rememberLibraryFile(nextFile);
    await reloadLibrary();
    const editor = yamlEditor;
    const ref = editRef;
    if (editor && ref) {
      editOpen = false;
      commitYaml(renameCall(editor.getValue(), ref, stem));
      revealItem(ref.replace(/[^/]+$/, stem), false);
    }
    return null;
  }

  function embedEdited(text: string) {
    const editor = yamlEditor;
    const ref = editRef;
    if (!editor || !ref) return;
    editOpen = false;
    commitYaml(inlineGroup(editor.getValue(), ref, text));
    revealItem(ref.replace(/[^/]+$/, 'group'), false);
  }

  function lockItem(ref: string, locked: boolean) {
    const editor = yamlEditor;
    if (!editor || !ref) return;
    const pitch = genreOf(ref.split('/').pop() || '') === 'pitch';
    const current = editor.getValue();
    const next = pitch
      ? (locked ? clearArg(current, ref, 'locked') : setArg(current, ref, 'locked', 'false'))
      : (locked ? setArg(current, ref, 'locked', 'true') : clearArg(current, ref, 'locked'));
    writeItem(ref, next, false);
  }

  function moveItemAt(ref: string, x: number, y: number) {
    const editor = yamlEditor;
    const next = tidyZone(movePoint(editor?.getValue() || '', ref, x, y), ref, { x, y });
    writeMove(next, ref);
  }

  function moveMany(
    moves: { ref: string; x: number; y: number }[],
    slides: { ref: string; dx: number; dy: number }[],
    shapes: { ref: string; attrs: Record<string, string> }[] = []
  ) {
    const editor = yamlEditor;
    if (!editor) return;
    let next = relocate(editor.getValue(), moves, slides);
    for (const move of moves) next = tidyZone(next, move.ref, { x: move.x, y: move.y });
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

  function knotItem(ref: string, role: KnotRole, index: number, x: number, y: number, bind?: { link?: string; at?: string; owner?: string } | null) {
    const editor = yamlEditor;
    if (!editor) return;
    let current = editor.getValue();
    let link = bind?.link || '';
    if (bind && !link && bind.owner) {
      const made = ensureId(current, bind.owner);
      current = made.source;
      link = made.id;
    }
    const tied = bind && link ? { link, at: bind.at || 'c' } : bind === undefined ? undefined : null;
    writeItem(ref, moveKnot(current, ref, role, index, x, y, tied));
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
    let next = setSize(current, ref, w, h, x, y);
    if (zoneRef(ref) && readArg(next, ref, 'unit') !== 'meters') next = setArg(next, ref, 'unit', 'relative');
    next = resizeJoined(current, ref, next);
    next = tidyZone(next, ref, { w, h, x, y });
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
    if (behaviorOf(entry.doc, new Map(shownLibrary.map(item => [item.id, item]))).frame && entry.id === currentPitch) return;
    assist(() => insertElement(source, entry, shownLibrary, look, tile.args));
  }

  function openParam(key: string, ref = picked) {
    if (key === 'style') {
      styleRef = ref || picked;
      styleOpen = true;
      return;
    }
    paramKey = key;
  }

  function applyStyle(ref: string, next: ShapeStyle) {
    const kind = styleKind(ref);
    if (!kind) return;
    const current = yamlEditor?.getValue() || source;
    commitYaml(writeStyle(current, ref, styleWrites(kind, next)));
  }

  function applyArrow(ref: string, next: ArrowStyle) {
    const current = yamlEditor?.getValue() || source;
    commitYaml(writeArrowStyle(current, ref, arrowWrites(next)));
  }

  function storeNamed(next: ShapeStyle[]): Promise<boolean> {
    return storeSettings({ ...get(settings), styles: next });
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
      const next = kind === 'line' || kind === 'path'
        ? insertLine(source, shownLibrary, look, kind === 'path' ? 'smooth' : 'line')
        : insertShape(source, kind, shownLibrary, look);
      const doc = parse(next) as { items?: unknown[] };
      const index = Math.max(0, (doc.items?.length || 1) - 1);
      const placed = kind === 'line' || kind === 'path' ? 'arrow.line' : kind;
      const ref = `items/${index}/${placed}`;
      fault = '';
      writeYaml(next);
      picked = ref;
      revealItem(ref, false);
    } catch (err) {
      fault = err instanceof Error ? err.message : 'YAML illisible';
    }
  }

  function listIndex(ref: string): number {
    const index = Number(ref.split('/').at(-2));
    return Number.isInteger(index) ? index : -1;
  }

  function listKey(ref: string): string {
    return ref.split('/').slice(0, -2).join('/');
  }

  /** Décale une copie déjà créée quand un item est inséré devant elle, dans la même liste. */
  function bumpClone(ref: string, at: number): string {
    const index = listIndex(ref);
    if (index <= at) return ref;
    const parts = ref.split('/');
    parts[parts.length - 2] = String(index + 1);
    return parts.join('/');
  }

  function cloneRefs(refs: string[]): string[] {
    const editor = yamlEditor;
    let current = editor?.getValue() || source;
    const ordered = [...new Set(refs)].filter(Boolean).sort((a, b) => listIndex(b) - listIndex(a));
    const created: string[] = [];
    for (const ref of ordered) {
      const cloned = cloneItem(current, ref);
      if (!cloned) continue;
      current = cloned.source;
      const key = listKey(ref);
      const at = listIndex(ref);
      for (let i = 0; i < created.length; i++) {
        if (listKey(created[i]) === key) created[i] = bumpClone(created[i], at);
      }
      created.push(cloned.ref);
    }
    if (!created.length) return [];
    fault = '';
    writeYaml(current);
    const focus = created[created.length - 1];
    picked = focus;
    revealItem(focus, false);
    return created;
  }

  function cloneDrawn(ref: string) {
    cloneRefs([ref]);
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
    const own = root?.closest('dialog') ?? null;
    const open = [...document.querySelectorAll('dialog[open]')];
    const top = event.target instanceof Node ? open.filter(node => node.contains(event.target)).at(-1) ?? null : null;
    if (own) {
      if (top !== own) return;
    } else if (open.length || [...document.querySelectorAll('[role="dialog"][aria-modal="true"]')].length) return;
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
    const known = key === 'curve'
      ? Boolean(tools?.shape?.kind)
      : Boolean(tools?.sections.some(section => section.key === key));
    if (!known) paramKey = null;
  });

  $effect(() => {
    if (!loaded) return;
    const node = host;
    if (!node) return;
    const initial = untrack(() => source);
    const entries = untrack(() => shownLibrary);
    const address = bare ? `file:///clone/${elementId || 'part'}.yaml` : undefined;
    let cancel = false;
    let cursor: { dispose(): void } | null = null;
    let editor: YamlEditor | null = null;
    void (async () => {
      try {
        const monaco = await import('$lib/schema/monaco');
        if (cancel) return;
        editor = monaco.mountYaml(node, initial, entries, (text) => emit(text), address);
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

{#snippet propertyBar()}
  {#if propertyTools}
    <ObjectBar tools={propertyTools} editable={canModify} onedit={() => { if (picked) openEdit(picked); }} onopen={(key) => openParam(key)} />
  {:else}
    <ObjectBar page={{ kind: 'Page' }} onvue={() => viewOpen = true} />
  {/if}
{/snippet}
<div class="flex h-full min-h-0 flex-col" bind:this={root}>
{#if fault}<p class="fault">{fault}</p>{/if}
{#snippet zoomButton()}
  {#if !fitHome}
    <button type="button" class="zoom" title="Voir tous les objets" onclick={() => fitZoom?.()}>Zoom 100%</button>
  {/if}
{/snippet}
{#snippet board()}
  {#if loaded}
    <SchemaPreview {at} {exerciseId} {element} {elementId} {source} library={shownLibrary} editable selected={picked} bind:fitHome bind:fitZoom bind:objectCenter pageTurn={pageTurn} pageTilt={pageTilt} bind:objectTools bind:phaseIndex={boardPhase} {choicesOf} onpick={pickItem} onmove={moveItemAt} onmoves={moveMany} onknot={knotItem} onvia={viaItem} ontune={tuneItem} onrotate={turnItem} onresize={resizeItem} onlook={(point) => look = point} onfooter={takeAnimation} onshape={reshape} onstyle={applyStyle} onstyles={bare ? undefined : () => fileStylesOpen = true} onrecenter={recenterPage} onforget={forgetDrawn} onclone={cloneDrawn} onclones={cloneRefs} onparam={paramItem} ongroup={groupDrawn} onungroup={ungroupDrawn} onlock={lockItem} />
  {:else}
    <div class="flex h-full items-center justify-center text-body"><LoadingIcon /></div>
  {/if}
{/snippet}
{#if bare}
<SplitPane view="element-yaml" class="min-h-0 flex-1">
  {#snippet left()}
  <div class="panel editor">
    <RawWait ready={editorReady} error={fault}>
      <div class="monaco" bind:this={host}></div>
    </RawWait>
  </div>
  {/snippet}
  {#snippet right()}
  <DrawingStage class="schema-stage">
    {#snippet draw()}
      <DrawTools part="draw" shapes={DRAW_SHAPES} oninsert={drawShape} />
    {/snippet}
    {#snippet zoom()}
      {@render zoomButton()}
    {/snippet}
    {@render board()}
  </DrawingStage>
  {/snippet}
</SplitPane>
{:else}
<SplitPane view={element ? 'element-yaml' : 'exercise-schema'} class="min-h-0 flex-1">
  {#snippet left()}
  <div class="panel editor">
    <RawWait ready={editorReady} error={fault}>
      <div class="monaco" bind:this={host}></div>
    </RawWait>
  </div>
  {/snippet}
  {#snippet right()}
  <DrawingStage class="schema-stage" context={propertyBar}>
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
    {#snippet zoom()}
      {@render zoomButton()}
    {/snippet}
    {#snippet bottom()}
      {#if animation}{@render animation()}{/if}
    {/snippet}
    {@render board()}
  </DrawingStage>
  {/snippet}
</SplitPane>
{/if}
</div>
{#if ElementEditDialog}
  <ElementEditDialog bind:open={editOpen} id={editId} file={editFile} kind={editKind} draft={editDraft} library={shownLibrary} onoriginal={saveOriginal} onvariant={saveVariant} onembed={embedEdited} onapply={applyGroup} />
{/if}
<ChoiceDialog
  open={picker !== null}
  title={pickerTitle}
  choices={elementChoices}
  onchoose={pickElement}
  oncancel={() => picker = null}
/>
<ChoiceDialog
  open={paramKey !== null}
  title={paramKey || ''}
  choices={paramTiles}
  onchoose={pickParam}
  oncancel={() => paramKey = null}
/>

<ViewDialog
  bind:open={viewOpen}
  turn={pageTurn}
  tilt={pageTilt}
  {source}
  library={shownLibrary}
  {at}
  {exerciseId}
  {element}
  {elementId}
  onok={acceptView}
/>

<ShapeStyleDialog
  bind:open={styleOpen}
  style={objectTools?.style}
  arrow={objectTools?.arrowStyle}
  shape={styleShape}
  styles={$settings.styles}
  onok={(next) => { if (styleRef) applyStyle(styleRef, next); }}
  onarrow={(next) => { if (styleRef) applyArrow(styleRef, next); }}
  onstore={storeNamed}
/>

<StyleDialog
  bind:open={fileStylesOpen}
  title="Styles du schéma"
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
  .tool, .zoom {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    height: 1.9rem;
    border: 1px solid color-mix(in srgb, var(--color-heading) 12%, transparent);
    border-radius: 999px;
    background: var(--color-neutral-primary);
    padding: 0 0.8rem;
    color: var(--color-heading);
    font-size: 0.75rem;
    font-weight: 600;
    letter-spacing: 0.01em;
    line-height: 1;
    box-shadow: 0 1px 2px rgba(15, 23, 42, 0.08);
    cursor: pointer;
    transition: transform 0.12s ease, box-shadow 0.12s ease, border-color 0.12s ease;
  }
  .tool:hover, .zoom:hover {
    border-color: #166534;
    box-shadow: 0 4px 10px rgba(15, 23, 42, 0.12);
    transform: translateY(-1px);
  }
  .zoom {
    color: #14532d;
    background: rgba(255, 255, 255, 0.94);
  }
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
