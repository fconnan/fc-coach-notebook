<script lang="ts">
  import { browser } from '$app/environment';
  import { onDestroy, tick, untrack, type Snippet } from 'svelte';
  import { get } from 'svelte/store';
  import { readSchema } from '$lib/schema/layout';
  import { formationAsksTeam, insertElement, insertFormation, insertShape, isFormationCopy, nextPlayer, pitchOfSource } from '$lib/schema/assist';
  import { actionAimsPlayer, addAction, addVia, appendBody, blankCopiedPlayer, clearArg, cloneItem, ensureId, groupBlocksUngroup, groupChildRefs, groupHasBox, groupItems, groupSchema, inlineGroup, itemAnchor, itemAt, itemBody, itemOffset, moveKnot, movePoint, passAimsAt, raiseFront, readArg, readKnotTitle, readTitleAt, rekind, relocate, removeAction, removeItems, removeVia, renameCall, replaceGroup, resizeJoined, retagShape, retargetPass, seatBeside, seatFree, seatShift, setAngle, setArg, setSize, setTravel, shiftEnd, shiftItem, unbindEnd, ungroupItems, writeArg, writeArgToken, writeArrowStyle, writeEngine, writeKnotTitle, writeShape, writeStyle, writeTitle, type KnotRole } from '$lib/schema/edit';
  import { genreHits } from '$lib/schema/items';
  import { refreshLibrary } from '$lib/schema/preview';
  import { directoryNameIssue } from '$lib/workspace/model';
  import { rememberLibraryFile } from '$lib/workspace/state';
  import type ElementEditDialogComponent from './ElementEditDialog.svelte';
  import { DRAW_SHAPES } from '$lib/editor/drawShapes';
  import { callDefaults, declaredParams, displayCategories, displayFactor, documentChoices, instanceDisplayCategory, paramChoices, paramValues, resolveParams, schemaFactor, writeDefaults, writeDisplayFactor, writeParam, writeSchemaFactor } from '$lib/schema/parameters';
  import type { LibraryEntry } from '$lib/schema/types';
  import { toolbarTiles, type ToolbarTile } from '$lib/schema/toolbar';
  import { arrowWrites, styleKind, styleWrites, type ArrowStyle, type ShapeStyle } from '$lib/schema/shapeStyle';
  import { clearSettings, DEFAULT_SHORTCUTS, loadPalette, palette, pitchArgs, publishSettings, settings, settingsAsk, storeSettings, styledSession } from '$lib/schema/viewStyles';
  import { behaviorOf } from '$lib/schema/behavior';
  import { argsAt, callAt, genreOf, listHome, styleArgs } from '$lib/schema/items';
  import { engineField } from '$lib/schema/engineFields';
  import { buildInspector, factorControl, pickShortcuts, toolbarPicks, type InspectorParam } from '$lib/schema/inspectorBuild';
  import type { PitchFormHeld, PitchFormKey, PitchFormModel } from './pitchForm';
  import { namedEntry, toolbarOf } from '$lib/schema/family';
  import { callPreview, formationSides, frameSize, libraryFor, paramChoicePreview, type FormationSide } from '$lib/schema/scene';
  import ChoiceDialog, { type ChoiceTile } from './ChoiceDialog.svelte';
  import DrawTools from './DrawTools.svelte';
  import type { ObjectTools } from './objectTools';
  import PropertyShortcuts from './PropertyShortcuts.svelte';
  import SchemaInspector from './SchemaInspector.svelte';
  import SchemaPalette from './SchemaPalette.svelte';
  import { accountAdmin } from '$lib/workspace/profiles';
  import { CodeOutline, FileCopyOutline, PaletteOutline, WindowOutline } from 'flowbite-svelte-icons';
  import DrawingStage from './DrawingStage.svelte';
  import LoadingIcon from './LoadingIcon.svelte';
  import RawWait from './RawWait.svelte';
  import SchemaPreview from './SchemaPreview.svelte';
  import EditorFrame from './EditorFrame.svelte';

  export type SchemaViewControl = {
    yaml: boolean;
    palette: boolean;
    properties: boolean;
    filled: boolean;
    toggleYaml: () => void;
    togglePalette: () => void;
    toggleProperties: () => void;
    toggleFill: () => void;
    undo: () => void;
    redo: () => void;
    canUndo: boolean;
    canRedo: boolean;
  };
  import SplitPane from './SplitPane.svelte';
  import { attachViewChrome, detachViewChrome, pageWide, setPageWide, setViewFill, sideLock } from '$lib/schema/chrome';
  let {
    source,
    library,
    loaded = false,
    at = '',
    exerciseId = '',
    element = false,
    elementId = '',
    bare = false,
    bar = true,
    pane = 'both' as 'raw' | 'schema' | 'both',
    control = $bindable<SchemaViewControl | null>(null),
    chrome = '',
    caption = '',
    unsaved = false,
    status = '',
    saving = false,
    canSave,
    onsave,
    onclose,
    onpane,
    onchange,
    hosted = false,
    canAct = true,
    onfork,
    onembed,
    pitchDoc = null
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
    /** Faux : la barre du schéma est retirée, ses actions passent par `control`. */
    bar?: boolean;
    /** `raw` le YAML, `schema` le dessin, `both` les deux. */
    pane?: 'raw' | 'schema' | 'both';
    control?: SchemaViewControl | null;
    /** Identité de la vue : son élargissement et son agrandissement lui restent. */
    chrome?: string;
    /** Nom du fichier, affiché dans la barre du schéma. */
    caption?: string;
    /** Vrai tant que le fichier diffère de la copie enregistrée. */
    unsaved?: boolean;
    /** Message d’enregistrement, vide une fois le fichier écrit. */
    status?: string;
    saving?: boolean;
    /** Si défini, remplace `unsaved` pour activer Sauver. */
    canSave?: boolean;
    onsave?: () => void;
    onclose?: () => void;
    onpane?: (pane: 'raw' | 'schema' | 'both') => void;
    onchange: (text: string) => void;
    /** Dans une boîte : le cadre de la page et les réglages restent à l’éditeur du dessous. */
    hosted?: boolean;
    /** Faux : variante et intégration sont indisponibles. */
    canAct?: boolean;
    /** Enregistrer le fichier sous un autre nom. */
    onfork?: () => void;
    /** Copier l’élément dans le schéma qui a ouvert la boîte. */
    onembed?: () => void;
    /** Schéma hôte : son pitch sert de fond quand on édite un composant. */
    pitchDoc?: import('$lib/schema/types').SchemaDoc | null;
  } = $props();

  const saveEnabled = $derived(canSave === undefined ? unsaved : canSave);

  const VIEW_KEY = 'fctactics.schema.view';

  function storedView(): 'raw' | 'schema' | 'both' | null {
    if (!browser) return null;
    try {
      const value = sessionStorage.getItem(VIEW_KEY);
      return value === 'raw' || value === 'schema' || value === 'both' ? value : null;
    } catch {
      return null;
    }
  }

  let viewPick = $state<'raw' | 'schema' | 'both' | null>(storedView());
  const shown = $derived(viewPick ?? pane);
  $effect(() => {
    if (!browser || viewPick !== null) return;
    const saved = storedView();
    if (saved) viewPick = saved;
  });

  function show(next: 'raw' | 'schema' | 'both') {
    viewPick = next;
    try { sessionStorage.setItem(VIEW_KEY, next); } catch { /* quota */ }
    onpane?.(next);
  }

  let root = $state<HTMLDivElement | null>(null);
  let host = $state<HTMLDivElement | null>(null);
  let editorReady = $state(false);
  let fault = $state('');
  let picked = $state('');
  let picker = $state<number | null>(null);
  let look = $state<{ x: number; y: number; ppm?: number } | null>(null);
  let displayPpm = $state(0);
  let scaleTo = $state<((ppm: number) => void) | undefined>(undefined);
  const oneToOne = $derived(displayPpm > 0 && !!look?.ppm && Math.abs(look.ppm - displayPpm) <= Math.max(0.05, displayPpm * 0.02));
  let fitHome = $state(true);
  let fitZoom = $state<(() => void) | undefined>(undefined);
  let objectCenter = $state<(() => { x: number; y: number } | null) | undefined>(undefined);
  let animation = $state<Snippet | undefined>();
  let knot = $state<{ ref: string; role: 'start' | 'via' | 'end'; index: number } | null>(null);
  let chosen = $state<string[]>([]);
  let previewApi = $state<{ ungroupFrame: (ref: string) => { group: { x: number; y: number; w: number; h: number }; parent: { x: number; y: number; w: number; h: number } } | null } | null>(null);
  const storedPanels = browser ? readPanels() : { left: false, right: false, leftWidth: 240, rightWidth: 256 };
  /** Largeur du schéma en dessous de laquelle les barres latérales se réduisent. */
  const STAGE_MIN = 385;
  const SIDE_MIN = 160;
  let phone = $state(browser && window.matchMedia('(max-width: 639px)').matches);
  let leftFold = $state(storedPanels.left);
  let rightFold = $state(storedPanels.right);
  let leftPref = $state(storedPanels.leftWidth);
  let rightPref = $state(storedPanels.rightWidth);
  let leftWidth = $state(storedPanels.leftWidth);
  let rightWidth = $state(storedPanels.rightWidth);
  let deskEl = $state<HTMLElement | null>(null);

  function fitSides(priority?: 'left' | 'right') {
    const desk = deskEl;
    const width = desk?.clientWidth ?? 0;
    if (width < 40) return;
    const lock = get(sideLock);
    if (phone) {
      leftWidth = 0;
      rightWidth = rightFold ? 0 : rightPref;
      return;
    }
    let wantL = leftFold ? 0 : leftPref;
    let wantR = rightFold ? 0 : rightPref;
    if (lock?.left) wantL = Math.min(wantL, lock.left);
    if (lock?.right) wantR = Math.min(wantR, lock.right);
    const budget = width - STAGE_MIN;
    if (budget >= wantL + wantR) {
      leftWidth = wantL;
      rightWidth = wantR;
      return;
    }
    if (budget <= 0 || wantL + wantR === 0) {
      leftWidth = 0;
      rightWidth = 0;
      return;
    }
    if (priority === 'left' && wantL) {
      const keep = wantR ? Math.min(wantR, SIDE_MIN) : 0;
      leftWidth = Math.min(wantL, Math.max(0, budget - keep));
      rightWidth = wantR ? budget - leftWidth : 0;
      return;
    }
    if (priority === 'right' && wantR) {
      const keep = wantL ? Math.min(wantL, SIDE_MIN) : 0;
      rightWidth = Math.min(wantR, Math.max(0, budget - keep));
      leftWidth = wantL ? budget - rightWidth : 0;
      return;
    }
    const open = (wantL > 0 ? 1 : 0) + (wantR > 0 ? 1 : 0);
    const floor = Math.min(SIDE_MIN, Math.floor(budget / open));
    const rest = budget - floor * open;
    const extraL = Math.max(0, wantL - floor);
    const extraR = Math.max(0, wantR - floor);
    const extra = extraL + extraR;
    const addL = !wantL || !extra ? 0 : Math.round(rest * extraL / extra);
    leftWidth = wantL ? floor + addL : 0;
    rightWidth = wantR ? budget - leftWidth : 0;
  }

  $effect(() => {
    const desk = deskEl;
    leftFold;
    rightFold;
    phone;
    if (!desk) return;
    fitSides();
    const observer = new ResizeObserver(() => fitSides());
    observer.observe(desk);
    return () => observer.disconnect();
  });
  let filled = $state(false);
  let objectTools = $state<ObjectTools | null>(null);
  let undoField = '';
  let undoAt = 0;
  let undoTimer = 0;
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
      canUndo(): boolean;
      canRedo(): boolean;
    } | null;
    getPosition(): { lineNumber: number; column: number } | null;
    onDidChangeCursorPosition(listener: () => void): { dispose(): void };
    setPosition(position: { lineNumber: number; column: number }): void;
    revealPositionInCenter(position: { lineNumber: number; column: number }): void;
    pushUndoStop(): void;
    trigger(source: string, handlerId: string, payload: null): void;
    layout(): void;
    executeEdits(source: string, edits: { range: { startLineNumber: number; startColumn: number; endLineNumber: number; endColumn: number }; text: string }[]): void;
  };
  let yamlEditor: YamlEditor | null = null;
  let history = $state({ undo: false, redo: false });
  let emit: (text: string) => void = (text) => onchange(text);

  function refreshHistory() {
    const model = yamlEditor?.getModel();
    history = { undo: Boolean(model?.canUndo()), redo: Boolean(model?.canRedo()) };
  }

  function undoYaml() {
    yamlEditor?.trigger('menu', 'undo', null);
    refreshHistory();
  }

  function redoYaml() {
    yamlEditor?.trigger('menu', 'redo', null);
    refreshHistory();
  }

  $effect(() => {
    emit = onchange;
  });

  const currentPitch = $derived(pitchOfSource(source));
  let openedPitch: string | null = null;
  $effect(() => {
    const pitch = currentPitch;
    if (!browser) return;
    if (openedPitch === null) {
      openedPitch = pitch;
      return;
    }
    const previous = openedPitch;
    openedPitch = pitch;
    if (!previous || !pitch || previous === pitch) return;
    untrack(() => requestAnimationFrame(() => requestAnimationFrame(() => fitZoom?.())));
  });
  const pickerCategory = $derived(picker === null ? null : $palette[picker] || null);
  const parsedDoc = $derived.by(() => {
    try {
      const doc = readSchema(source);
      return doc && typeof doc === 'object' ? doc : null;
    } catch {
      return null;
    }
  });
  const pickerTiles = $derived(pickerCategory ? toolbarTiles(pickerCategory, shownLibrary, 'dark', $settings.display, styledSession($settings, pitchDoc || parsedDoc), pitchDoc || parsedDoc).filter(tile => tile.entry) : []);
  const pickerTitle = $derived(pickerCategory?.name || 'Éléments');
  const elementChoices = $derived<ChoiceTile[]>(pickerTiles.map((tile, index) => ({
    id: String(index),
    label: tile.label,
    preview: tile.preview,
    current: Boolean(tile.entry && behaviorOf(tile.entry.doc, new Map(shownLibrary.map(item => [item.id, item]))).frame && tile.entry.id === currentPitch)
  })));
  const pageTilt = $derived.by(() => {
    const tilt = typeof parsedDoc?.perspective === 'number' && Number.isFinite(parsedDoc.perspective) ? parsedDoc.perspective : 0;
    return Math.min(60, Math.max(0, tilt));
  });
  const fileChoices = $derived(parsedDoc ? documentChoices(parsedDoc, shownLibrary, elementId) : []);
  const fileSelected = $derived(callDefaults(parsedDoc));
  const pageChoices = $derived.by(() => {
    const rows = [...fileChoices];
    const add = (id: string, key: string) => {
      if (key === 'team' || rows.some(item => item.element === id && item.key === key)) return;
      const entry = shownLibrary.find(item => item.id === id);
      const choice = entry ? paramChoices(entry, shownLibrary).find(item => item.key === key) : undefined;
      if (!choice || !entry) return;
      rows.push({ element: entry.id, key: choice.key, names: choice.names });
    };
    const addColor = (id: string, key: string) => {
      const entry = shownLibrary.find(item => item.id === id);
      if (!entry) return;
      const element = entry.id;
      if (rows.some(item => item.element === element && item.key === key)) return;
      if (!declaredParams(entry, shownLibrary).some(item => item.key === key)) return;
      rows.push({ element, key, names: [] });
    };
    add('player', 'shape');
    add('equipement.ball', 'shape');
    addColor('equipement.ball', 'color');
    return rows;
  });

  const defaultChoices = $derived(shownLibrary.flatMap(entry => {
    const own = (entry.doc.parameters || []).some(item => item && typeof item === 'object' && !Array.isArray(item) && Object.keys(item).length > 0);
    if (!own) return [];
    const element = entry.id;
    const choices = paramChoices(entry, shownLibrary).filter(choice => choice.key !== 'team').map(choice => ({ element, key: choice.key, names: choice.names }));
    if (entry.id === 'equipement.ball' && !choices.some(item => item.key === 'color') && declaredParams(entry, shownLibrary).some(item => item.key === 'color')) {
      choices.push({ element, key: 'color', names: [] });
    }
    return choices;
  }));
  $effect(() => {
    if (bare || hosted) return;
    publishSettings(defaultChoices, shownLibrary);
  });

  let chromeReady = false;
  $effect(() => {
    if (bare || hosted || !chrome) return;
    const view = chrome;
    const saved = attachViewChrome(view);
    chromeReady = false;
    filled = saved.fill;
    chromeReady = true;
    return () => {
      chromeReady = false;
      detachViewChrome(view);
    };
  });

  $effect(() => {
    if (bare || !chromeReady) return;
    const next = filled;
    if (next && get(pageWide)) setPageWide(false);
    setViewFill(next);
  });

  onDestroy(() => {
    window.clearTimeout(undoTimer);
    if (!bare && !hosted) clearSettings();
  });

  function choicesOf(element: string) {
    const entry = shownLibrary.find(item => item.id === element);
    return entry ? paramChoices(entry, shownLibrary) : [];
  }

  function takeAnimation(bar: Snippet | undefined) {
    animation = bar;
  }

  function readPanels(): { left: boolean; right: boolean; leftWidth: number; rightWidth: number } {
    const fallback = { left: false, right: false, leftWidth: 240, rightWidth: 256 };
    try {
      const raw = JSON.parse(sessionStorage.getItem('fctactics.schema.panels') || '');
      const width = (value: unknown, base: number) => {
        const next = Number(value);
        return Number.isFinite(next) && next >= 160 ? next : base;
      };
      return {
        left: raw?.left === true,
        right: raw?.right === true,
        leftWidth: width(raw?.leftWidth, fallback.leftWidth),
        rightWidth: width(raw?.rightWidth, fallback.rightWidth)
      };
    } catch {
      return fallback;
    }
  }

  function togglePanel(side: 'left' | 'right') {
    sideLock.set(null);
    if (side === 'left') leftFold = !leftFold;
    else rightFold = !rightFold;
    savePanels();
  }

  function foldPalette() {
    if (leftFold) return;
    sideLock.set(null);
    leftFold = true;
    savePanels();
  }

  let paletteEl = $state<HTMLElement | null>(null);
  let paletteButton = $state<HTMLButtonElement | null>(null);

  function onDeskPointer(event: PointerEvent) {
    if (!phone || leftFold) return;
    const target = event.target;
    if (!(target instanceof Node)) return;
    if (paletteEl?.contains(target) || paletteButton?.contains(target)) return;
    foldPalette();
  }

  $effect(() => {
    if (!browser) return;
    const query = window.matchMedia('(max-width: 639px)');
    const apply = () => { phone = query.matches; };
    query.addEventListener('change', apply);
    return () => query.removeEventListener('change', apply);
  });

  async function toggleFill() {
    const next = !filled;
    if (next && !hosted) setPageWide(false);
    filled = next;
    await tick();
    requestAnimationFrame(() => requestAnimationFrame(() => fitZoom?.()));
  }

  $effect(() => {
    if (bar) return;
    const yamlOn = shown !== 'schema';
    control = {
      yaml: yamlOn,
      palette: !leftFold,
      properties: !rightFold,
      filled,
      toggleYaml: () => show(yamlOn ? 'schema' : 'both'),
      togglePalette: () => togglePanel('left'),
      toggleProperties: () => togglePanel('right'),
      toggleFill: () => { void toggleFill(); },
      undo: undoYaml,
      redo: redoYaml,
      canUndo: history.undo,
      canRedo: history.redo
    };
  });

  function savePanels() {
    if (!browser) return;
    sessionStorage.setItem('fctactics.schema.panels', JSON.stringify({
      left: leftFold,
      right: rightFold,
      leftWidth: leftPref,
      rightWidth: rightPref
    }));
  }

  function startGrip(event: PointerEvent, side: 'left' | 'right') {
    if (event.button !== 0) return;
    const handle = event.currentTarget;
    if (!(handle instanceof HTMLElement)) return;
    const desk = handle.closest('.desk');
    if (!(desk instanceof HTMLElement)) return;
    event.preventDefault();
    sideLock.set(null);
    const startX = event.clientX;
    const folded = side === 'left' ? leftFold : rightFold;
    const startWidth = side === 'left' ? leftPref : rightPref;
    let moved = false;
    const onMove = (ev: PointerEvent) => {
      const dx = ev.clientX - startX;
      if (Math.abs(dx) < 3) return;
      moved = true;
      const delta = side === 'left' ? dx : -dx;
      const otherOpen = side === 'left' ? !rightFold : !leftFold;
      const room = desk.clientWidth - STAGE_MIN - (otherOpen ? SIDE_MIN : 0);
      const next = Math.min(Math.max(SIDE_MIN, (folded ? 0 : startWidth) + delta), Math.max(SIDE_MIN, room));
      if (side === 'left') {
        leftPref = next;
        leftFold = false;
      } else {
        rightPref = next;
        rightFold = false;
      }
      fitSides(side);
    };
    const onUp = () => {
      handle.removeEventListener('pointermove', onMove);
      handle.removeEventListener('pointerup', onUp);
      if (!moved) {
        if (side === 'left') leftFold = !leftFold;
        else rightFold = !rightFold;
      }
      savePanels();
    };
    try { handle.setPointerCapture(event.pointerId); } catch { /* le pointeur n’est plus actif */ }
    handle.addEventListener('pointermove', onMove);
    handle.addEventListener('pointerup', onUp);
  }

  function selectionKind(ref: string): { id: string; label: string } {
    if (knot && knot.ref === ref) return { id: 'knot', label: 'Nœud' };
    if (!ref) return { id: 'page', label: 'Page' };
    if (/\/actions\/\d+\/(?:run|dribble|pass|shoot)$/.test(ref)) return { id: 'action', label: 'Action' };
    const name = callAt(ref)?.id || '';
    const genre = genreOf(name);
    const entry = shownLibrary.find(item => item.id === name);
    const titled = typeof entry?.doc.name === 'string' ? entry.doc.name : '';
    if (genre === 'pitch') return { id: 'pitch', label: 'Terrain' };
    if (genre === 'player') return { id: 'actor', label: 'Joueur' };
    if (genre === 'zone') return { id: 'zone', label: 'Zone' };
    if (genre === 'svg' || genre === 'arrow') return { id: 'drawing', label: 'Dessin' };
    return { id: 'element', label: titled || 'Élément' };
  }

  const selection = $derived(selectionKind(picked));
  function gestureOf(ref: string, text: string) {
    const leaf = ref.split('/').pop();
    const actionKind = leaf === 'run' || leaf === 'dribble' || leaf === 'pass' || leaf === 'shoot' ? leaf : '' as const;
    const aimsPlayer = Boolean(actionKind && actionAimsPlayer(text, ref));
    const meet = (actionKind === 'run' || actionKind === 'dribble') && passAimsAt(text, ref)
      ? readArg(text, ref, 'meet') === 'hold'
      : null;
    return { actionKind, aimsPlayer, meet };
  }
  const heading = $derived.by(() => {
    const focus = knot && knot.ref === picked ? knot : null;
    if (focus) return readKnotTitle(source, focus.ref, focus.role, focus.index);
    return readTitleAt(source, picked);
  });
  const placeHint = $derived(selection.id === 'actor' ? 'Au-dessus du joueur' : selection.id === 'zone' ? 'En haut, dans la zone' : 'Centré');
  const lockedNow = $derived.by(() => {
    if (!picked) return false;
    const raw = readArg(source, picked, 'locked');
    if (raw == null) return genreOf(callAt(picked)?.id || '') === 'pitch';
    return raw === 'true';
  });
  const canGroupNow = $derived.by(() => {
    if (chosen.length < 2) return false;
    const key = listHome(chosen[0]);
    return Boolean(key) && chosen.every(item => listHome(item) === key);
  });
  const canUngroupNow = $derived(chosen.length === 1 && callAt(chosen[0])?.family === '$group' && !callAt(chosen[0])?.name && !groupHasBox(source, chosen[0]));
  const ungroupHint = $derived(chosen.length === 1 && groupBlocksUngroup(source, chosen[0]) ? 'le groupe parent a déjà un terrain' : '');
  const playerGroup = $derived.by(() => {
    const refs = chosen.length ? chosen : [];
    if (refs.length < 2) return [];
    const names = libraryFor('', shownLibrary);
    return refs.every(ref => genreOf(callAt(ref)?.id || '', names) === 'player') ? refs : [];
  });

  function schemaPitchLook() {
    if (selection.id !== 'pitch' || !picked) return undefined;
    const chosenName = callDefaults(parsedDoc).look?.pitch || get(settings).pitch;
    const styles = get(settings).pitches;
    const style = styles.find(item => item.name === chosenName) || styles[0];
    if (!style) return undefined;
    const sections = objectTools?.sections || [];
    const held: PitchFormHeld = {};
    const written = (key: string) => readArg(source, picked, key);
    const resolved = (key: string, fallback: string) => sections.find(item => item.key === key)?.current || fallback;
    const color = (key: PitchFormKey, fallback: string) => {
      const raw = written(key);
      held[key] = raw == null || raw === '';
      return raw || resolved(key, fallback);
    };
    const linesRaw = written('lines');
    held.lines = linesRaw == null || linesRaw === '';
    const shownLines = Number(held.lines ? resolved('lines', String(style.lines)) : linesRaw);
    const flag = (key: 'buts' | 'foot8', fallback: boolean) => {
      const raw = written(key);
      held[key] = raw == null || raw === '';
      if (raw === 'true' || raw === 'false') return raw === 'true';
      return resolved(key, fallback ? 'true' : 'false') !== 'false';
    };
    const aroundRaw = parsedDoc?.around || '';
    held.around = !aroundRaw;
    const value: PitchFormModel = {
      stripe: color('stripe', style.stripe),
      around: aroundRaw || style.around,
      ink: color('ink', style.ink),
      shade: color('shade', style.shade),
      lines: shownLines > 0 ? shownLines : 12,
      buts: flag('buts', style.buts),
      goal: color('goal', style.goal),
      foot8: flag('foot8', style.foot8),
      trace: color('trace', style.trace)
    };
    return { value, bands: shownLines > 0, held };
  }

  const inspector = $derived.by(() => {
    const many = playerGroup.length > 1;
    const page = !picked && !many;
    const knotOnly = !many && selection.id === 'knot';
    const map = libraryFor('', shownLibrary);
    const params: InspectorParam[] = [];
    const colorLabel: Record<string, string> = {
      color: 'Couleur',
      fill: 'Couleur',
      ink: 'Couleur',
      stroke: 'Couleur',
      post: 'Poteaux',
      net: 'Filet',
      hole: 'Trou',
      edge: 'Contour',
      head: 'Tête',
      flag: 'Drapeau',
      pole: 'Mât',
      band: 'Couleur',
      stripe: 'Fond',
      shade: 'Bande',
      trace: 'Couleur du tracé'
    };
    const boolLabel: Record<string, string> = { captain: 'Brassard', foot8: 'Foot à 8', buts: 'Buts' };
    const numberLabel: Record<string, string> = { lines: 'Bandes' };
    const writtenOf = (key: string) => readArg(source, picked, key);
    if (many) {
      const player = shownLibrary.find(item => item.id === 'player');
      const names = player ? (paramChoices(player, shownLibrary).find(choice => choice.key === 'team')?.names || []) : [];
      const teams = playerGroup.map(ref => readArg(source, ref, 'team') || declaredParams(player, shownLibrary).find(item => item.key === 'team')?.value || 'blue');
      const current = teams.every(team => team === teams[0]) ? teams[0] : '';
      params.push({
        key: 'team',
        names,
        current,
        options: names.map(name => ({
          value: name,
          label: paramValues(player, { team: name }, map).name || name,
          preview: callPreview('player', { x: 0, y: 0, team: name }, map, 'dark', $settings.display, true, styledSession($settings, pitchDoc || parsedDoc), pitchDoc || parsedDoc)
        }))
      });
    } else if (!page && !knotOnly && picked) {
      if (objectTools?.shape?.kind) {
        const names = [
          { value: 'smooth', label: 'Courbe' },
          { value: 'line', label: 'Segments' },
          { value: 'free', label: 'Bézier' }
        ];
        params.push({
          key: 'curve',
          names: names.map(item => item.value),
          current: objectTools.shape.kind,
          options: names.map(item => ({ ...item, preview: paramChoicePreview(source, map, picked, 'curve', item.value, styledSession($settings, pitchDoc || parsedDoc), pitchDoc || parsedDoc) }))
        });
      }
      for (const section of objectTools?.sections || []) {
        const written = writtenOf(section.key);
        const inherited = written == null;
        if (section.bool) {
          params.push({
            key: section.key,
            names: [],
            current: inherited ? '' : (written === 'true' || written === 'false' ? written : section.current),
            resolved: section.current,
            inherited,
            label: boolLabel[section.key] || section.key
          });
          continue;
        }
        if (section.color) {
          params.push({
            key: section.key,
            names: [],
            current: inherited ? '' : (written || section.current),
            resolved: section.current,
            inherited,
            label: colorLabel[section.key] || section.key
          });
          continue;
        }
        if (section.list) {
          params.push({ key: section.key, names: [], current: section.current, list: true, columns: section.columns, rows: section.rows });
          continue;
        }
        if (section.number) {
          params.push({
            key: section.key,
            names: [],
            current: inherited ? '' : (written || section.current),
            resolved: section.current,
            inherited,
            label: numberLabel[section.key] || section.key,
            number: true
          });
          continue;
        }
        const names = section.current && !section.names.includes(section.current) ? [section.current, ...section.names] : section.names;
        params.push({
          key: section.key,
          names,
          current: inherited ? '' : (written || section.current),
          resolved: section.current,
          inherited,
          options: [
            { value: '', label: 'Défaut', preview: paramChoicePreview(source, map, picked, section.key, '', styledSession($settings, pitchDoc || parsedDoc), pitchDoc || parsedDoc) },
            ...names.map(name => ({ value: name, label: name, preview: paramChoicePreview(source, map, picked, section.key, name, styledSession($settings, pitchDoc || parsedDoc), pitchDoc || parsedDoc) }))
          ]
        });
      }
    }
    const entry = element
      ? shownLibrary.find(item => item.id === elementId || item.file === elementId || item.file.endsWith(`/${elementId}`) || item.file.endsWith(`/${elementId}.yaml`))
      : undefined;
    const selfName = entry?.id.split('.').pop() || '';
    const choiceNames = new Map((entry ? paramChoices(entry, shownLibrary) : []).map(item => [item.key, item.names]));
    const names = libraryFor('', shownLibrary);
    const thumb = $settings.display;
    const host = pitchDoc || parsedDoc;
    const chosen = $settings.pitches.find(style => style.name === $settings.pitch) || $settings.pitches[0];
    return buildInspector({
      page,
      knot: knotOnly,
      label: page ? 'Fond' : many ? 'Joueurs' : selection.label,
      fieldPitch: selection.id === 'pitch',
      editable: canModify,
      locked: lockedNow,
      canGroup: canGroupNow,
      canUngroup: canUngroupNow,
      ungroupTitle: ungroupHint,
      title: heading.text,
      dx: heading.dx,
      dy: heading.dy,
      placeHint,
      doc: parsedDoc,
      author: page && entry ? declaredParams(entry, shownLibrary).map(item => ({ key: item.key, value: item.value, names: choiceNames.get(item.key) || [] })) : [],
      defaults: page
        ? pageChoices
          .filter(item => item.key !== 'team' && (!element || (item.element !== selfName && item.element !== entry?.id)))
          .map(item => {
            const found = shownLibrary.find(row => row.id === item.element);
            const declared = found ? (declaredParams(found, shownLibrary).find(row => row.key === item.key)?.value || '') : '';
            const map = libraryFor('', shownLibrary);
            const view = $settings.display;
            const session = styledSession($settings, pitchDoc || parsedDoc);
            const inherited = $settings.params[item.element]?.[item.key] || '';
            return {
              element: item.element,
              key: item.key,
              names: item.names,
              current: fileSelected[item.element]?.[item.key] || '',
              declared,
              options: item.names.map(name => ({
                value: name,
                label: name,
                preview: callPreview(item.element, { x: 0, y: 0, [item.key]: name }, map, 'dark', view, true, session, host)
              })),
              blankPreview: callPreview(item.element, { x: 0, y: 0, ...(inherited ? { [item.key]: inherited } : {}) }, map, 'dark', view, true, session, host)
            };
          })
        : [],
      sizes: page && parsedDoc ? displayCategories(parsedDoc, names).map(item => ({
        ...item,
        factor: displayFactor(parsedDoc, item.id)
      })) : [],
      schemaFactor: page && parsedDoc ? schemaFactor(parsedDoc) : undefined,
      appSpeed: $settings.speed,
      appParams: $settings.params,
      pitchLook: page || selection.id !== 'pitch' ? undefined : schemaPitchLook(),
      pitch: page ? {
        styles: $settings.pitches,
        current: fileSelected.look?.pitch || '',
        edit: false,
        fallback: $settings.pitch,
        options: $settings.pitches.map(style => ({
          value: style.name,
          label: style.name,
          preview: callPreview('pitch.rect', pitchArgs(style), names, 'dark', thumb, true, styledSession($settings, pitchDoc || parsedDoc), host)
        })),
        blank: chosen ? callPreview('pitch.rect', pitchArgs(chosen), names, 'dark', thumb, true, styledSession($settings, pitchDoc || parsedDoc), host) : ''
      } : undefined,
      params,
      name: many ? '' : picked ? readArg(source, picked, 'name') || '' : '',
      args: many ? null : parsedDoc && picked ? argsAt(parsedDoc, picked) : null,
      style: many || knotOnly ? null : objectTools?.style || null,
      styles: $settings.styles || [],
      properties: $settings.properties,
      arrow: many || knotOnly || page ? null : objectTools?.arrowStyle || null,
      canAdd: many ? false : Boolean(objectTools?.shape?.canAdd || objectTools?.arrow?.canAdd),
      canRemove: many ? false : Boolean(objectTools?.shape?.canRemove || objectTools?.arrow?.canRemove),
      canDelete: Boolean(picked && !knotOnly && objectTools),
      ...gestureOf(page || knotOnly || many ? '' : picked, source)
    });
  });
  const shortcutPicks = $derived.by(() => {
    if (playerGroup.length > 1) {
      const catalog = new Map(shownLibrary.map(entry => [entry.id, entry]));
      const entry = namedEntry(catalog, 'player') || catalog.get('object');
      return toolbarPicks(inspector.tabs, toolbarOf(entry, catalog), '0');
    }
    if (!picked) {
      const page = ($settings.shortcuts ?? DEFAULT_SHORTCUTS).filter(item => item.on === 'page');
      return pickShortcuts(inspector.tabs, page, 'page');
    }
    const place = callAt(picked);
    const leaf = picked.split('/').pop() || '';
    const kind = leaf === 'run' || leaf === 'dribble' || leaf === 'pass' || leaf === 'shoot' ? `arrow.${leaf}` : place?.family === '$group' ? 'object' : place?.id || '';
    const catalog = new Map(shownLibrary.map(entry => [entry.id, entry]));
    const entry = namedEntry(catalog, kind) || catalog.get('object');
    const angle = readArg(source, picked, 'angle') || '0';
    return toolbarPicks(inspector.tabs, toolbarOf(entry, catalog), angle);
  });
  const factorPick = $derived.by(() => {
    if (!picked || !parsedDoc) return null;
    const place = callAt(picked);
    if (!place || place.action) return null;
    const map = libraryFor('', shownLibrary);
    const entry = namedEntry(map, place.id);
    const args = argsAt(parsedDoc, picked) || {};
    const params = resolveParams({
      entry,
      library: map,
      callType: place.id,
      args,
      docs: [callDefaults(parsedDoc)]
    });
    const category = instanceDisplayCategory(entry, map, params);
    return category ? factorControl(category.id, displayFactor(parsedDoc, category.id)) : null;
  });
  const leftPicks = $derived.by(() => {
    if (!factorPick || !picked) return [];
    const place = callAt(picked);
    const leaf = picked.split('/').pop() || '';
    const kind = leaf === 'run' || leaf === 'dribble' || leaf === 'pass' || leaf === 'shoot' ? `arrow.${leaf}` : place?.family === '$group' ? 'object' : place?.id || '';
    const catalog = new Map(shownLibrary.map(entry => [entry.id, entry]));
    const entry = namedEntry(catalog, kind) || catalog.get('object');
    return toolbarPicks(inspector.tabs, toolbarOf(entry, catalog), '0', 'left', factorPick);
  });

  function titleItem(ref: string, role: 'start' | 'via' | 'end' | null, index: number, text: string, dx: number, dy: number) {
    const editor = yamlEditor;
    if (!editor) return;
    const current = editor.getValue();
    const next = role
      ? writeKnotTitle(current, ref, role, index, text, dx, dy)
      : writeTitle(current, ref, text, dx, dy);
    writeItem(ref && ref !== 'page' ? ref : '', next, false);
  }

  function commitTitle(text: string, dx: number, dy: number) {
    const focus = knot && knot.ref === picked ? knot : null;
    titleItem(focus?.ref || picked || 'page', focus?.role ?? null, focus?.index ?? 0, text, dx, dy);
  }

  function lastInFamily(text: string, family: string): string {
    try {
      return genreHits(readSchema(text)).map(hit => hit.ref).filter(item => callAt(item)?.family === family).at(-1) || '';
    } catch {
      return '';
    }
  }

  function selectDrawn(refs: string[]) {
    const focus = refs[refs.length - 1] || '';
    picked = focus;
    chosen = refs.filter(Boolean);
    if (focus) revealItem(focus, false);
  }

  /** Taille d'insertion tirée du terrain, indépendante du zoom optique. */
  function dropView(point?: { x: number; y: number } | null): { x: number; y: number; span: number } {
    const frame = parsedDoc ? frameSize(parsedDoc, libraryFor('', shownLibrary)) : { width: 20, length: 20 };
    const span = Math.min(frame.width, frame.length);
    if (point && Number.isFinite(point.x) && Number.isFinite(point.y)) return { x: point.x, y: point.y, span };
    return { x: Number.NaN, y: Number.NaN, span };
  }

  let formationPlacement = $state<{
    tile: ToolbarTile;
    step: 'team' | 'side';
    team: string;
    teamChoices: ChoiceTile[];
    sideChoices: ChoiceTile[];
  } | null>(null);

  function teamChoices(current = ''): ChoiceTile[] {
    const player = shownLibrary.find(item => item.id === 'player');
    const names = player ? (paramChoices(player, shownLibrary).find(choice => choice.key === 'team')?.names || []) : [];
    const map = libraryFor('', shownLibrary);
    const fallback = declaredParams(player, shownLibrary).find(item => item.key === 'team')?.value || 'blue';
    const preferred = current || fallback;
    return [preferred, ...names.filter(name => name !== preferred)].filter((name, index, all) => name && all.indexOf(name) === index).map(name => ({
      id: name,
      label: paramValues(player, { team: name }, map).name || name,
      preview: callPreview('player', { x: 0, y: 0, team: name }, map, 'dark', $settings.display, true, styledSession($settings, pitchDoc || parsedDoc), pitchDoc || parsedDoc),
      current: name === preferred
    }));
  }

  function sideChoices(preferred: FormationSide, choices: FormationSide[]): ChoiceTile[] {
    return [preferred, ...choices.filter(side => side !== preferred)].map(side => ({
      id: side,
      label: side === 'attack' ? 'Attaque' : 'Défense',
      current: side === preferred
    }));
  }

  function copyFormation(tile: ToolbarTile, side?: FormationSide, team?: string) {
    if (!tile.entry) return;
    try {
      const current = yamlEditor?.getValue() || source;
      const added = insertFormation(current, tile.entry, shownLibrary, side, team ? { ...tile.args, team } : tile.args);
      if (!added.refs.length) return;
      fault = '';
      writeYaml(added.source);
      selectDrawn(added.refs);
    } catch (err) {
      fault = err instanceof Error ? err.message : 'Impossible d’insérer la formation';
    }
  }

  function placeFormation(tile: ToolbarTile, team: string) {
    const entry = tile.entry;
    if (!entry) return;
    const names = libraryFor('', shownLibrary);
    const current = yamlEditor?.getValue() || source;
    const { preferred, choices } = formationSides(readSchema(current), entry, names);
    if (choices.length === 2) {
      formationPlacement = {
        tile,
        step: 'side',
        team,
        teamChoices: teamChoices(team),
        sideChoices: sideChoices(preferred, choices)
      };
      return;
    }
    formationPlacement = null;
    copyFormation(tile, undefined, team || undefined);
  }

  async function insertTile(tile: ToolbarTile) {
    const entry = tile.entry;
    if (!entry) return;
    const names = libraryFor('', shownLibrary);
    const frame = behaviorOf(entry.doc, names).frame;
    if (frame && entry.id === currentPitch) return;
    const current = yamlEditor?.getValue() || source;
    if (isFormationCopy(entry, names)) {
      try {
        if (formationAsksTeam(entry, names)) {
          const { preferred, choices } = formationSides(readSchema(current), entry, names);
          formationPlacement = {
            tile,
            step: 'team',
            team: '',
            teamChoices: teamChoices(typeof tile.args.team === 'string' ? tile.args.team : ''),
            sideChoices: choices.length === 2 ? sideChoices(preferred, choices) : []
          };
        } else {
          const { preferred, choices } = formationSides(readSchema(current), entry, names);
          if (choices.length === 2) {
            formationPlacement = { tile, step: 'side', team: '', teamChoices: [], sideChoices: sideChoices(preferred, choices) };
          } else copyFormation(tile);
        }
      } catch (err) {
        fault = err instanceof Error ? err.message : 'Impossible d’insérer la formation';
      }
      return;
    }
    let next = insertElement(current, entry, shownLibrary, dropView(look), tile.args);
    const family = entry.id.split('.')[0] || '';
    const ref = lastInFamily(next, family);
    if (ref) next = raiseFront(next, ref, shownLibrary);
    fault = '';
    writeYaml(next);
    if (ref) selectDrawn([ref]);
    if (!frame) return;
    await tick();
    requestAnimationFrame(() => fitZoom?.());
  }

  function groupSelection() {
    if (chosen.length >= 2) groupDrawn(chosen);
  }

  function ungroupSelection() {
    const ref = picked;
    const frame = previewApi?.ungroupFrame(ref);
    if (!frame) return;
    ungroupDrawn(ref, frame);
  }

  /** Une action du dessin = un pas d’annulation Monaco. Sans arrêt, Ctrl+Z revient au début. */
  function commitYaml(next: string, field = '') {
    const editor = yamlEditor;
    const model = editor?.getModel();
    if (!editor || !model) {
      emit(next);
      return;
    }
    if (next === editor.getValue()) return;
    const now = Date.now();
    const merge = Boolean(field && field === undoField && now - undoAt < 600);
    if (!merge) editor.pushUndoStop();
    const keep = picked;
    editor.executeEdits('schema', [{ range: model.getFullModelRange(), text: next }]);
    undoField = field;
    undoAt = now;
    window.clearTimeout(undoTimer);
    if (field) undoTimer = window.setTimeout(() => editor.pushUndoStop(), 600);
    else editor.pushUndoStop();
    if (keep) {
      picked = keep;
      revealItem(keep, false);
    }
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
    const list = value.trim().startsWith('[');
    writeItem(ref, list ? writeArgToken(current, ref, key, value.trim()) : value ? writeArg(current, ref, key, value) : clearArg(current, ref, key), false);
  }

  function applyPlayerTeam(refs: string[], team: string) {
    const editor = yamlEditor;
    if (!editor || !refs.length || !team) return;
    let next = editor.getValue();
    for (const ref of refs) next = writeArg(next, ref, 'team', team);
    if (next !== editor.getValue()) commitYaml(next);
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
    const grouped = groupItems(editor.getValue(), refs, shownLibrary);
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
    return genreOf(callAt(ref)?.id || '') === 'zone';
  }

  /** Unité réelle de la zone : celle écrite, sinon celle du document. */
  function zoneUnit(source: string, ref: string): 'meters' | 'relative' | 'fill' {
    const written = readArg(source, ref, 'unit');
    if (written === 'meters' || written === 'relative' || written === 'fill') return written;
    const doc = parsedDoc?.units;
    if (doc === 'relative' || doc === 'fill') return doc;
    return 'meters';
  }

  /** Une zone qui recouvre son parent omet le centre (0,5) et la taille (1). */
  function tidyZone(source: string, ref: string, values: { x?: number | null; y?: number | null; w?: number | null; h?: number | null }): string {
    if (!zoneRef(ref) || zoneUnit(source, ref) === 'meters') return source;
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

  function entryOf(ref: string): LibraryEntry | undefined {
    const id = callAt(ref)?.id || '';
    if (!id || id === 'group') return undefined;
    return shownLibrary.find(item => item.id === id);
  }

  function canEdit(ref: string): boolean {
    const place = callAt(ref);
    if (!place) return false;
    if (place.family === '$group') return groupSchema(yamlEditor?.getValue() || '', ref) != null;
    return Boolean(entryOf(ref)?.doc.items?.length);
  }

  const yamlShortcut = $derived.by(() => {
    if (!$accountAdmin || !picked) return false;
    const entry = entryOf(picked);
    return Boolean(entry?.file && entry.doc.items?.length);
  });

  function openLibraryEdit(tile: ToolbarTile) {
    const entry = tile.entry;
    if (!entry?.file || !entry.doc.items?.length) return;
    editKind = 'file';
    editRef = '';
    editId = entry.id;
    editFile = entry.file;
    editDraft = '';
    editOpen = true;
    if (!ElementEditDialog) void import('./ElementEditDialog.svelte').then(mod => ElementEditDialog = mod.default);
  }

  function openEdit(ref: string) {
    const place = callAt(ref);
    const id = place?.id || '';
    if (place?.family === '$group' && !place.name) {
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
    const entry = entryOf(ref);
    if (!entry?.file || !entry.doc.items?.length) return;
    editKind = 'file';
    editRef = ref;
    editId = entry.id;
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
    void loadPalette();
    const response = await fetch('/api/schema?part=library', { cache: 'no-store' });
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
    const next = inlineGroup(editor.getValue(), ref, text);
    commitYaml(next);
    revealItem(lastInFamily(next, '$group'), false);
  }

  function lockItem(ref: string, locked: boolean) {
    const editor = yamlEditor;
    if (!editor || !ref) return;
    const pitch = genreOf(callAt(ref)?.id || '') === 'pitch';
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

  function knotItem(ref: string, role: KnotRole, index: number, x: number, y: number, bind?: { link?: string; at?: string; owner?: string } | { pair: true } | null) {
    const editor = yamlEditor;
    if (!editor) return;
    if (bind && 'pair' in bind) {
      writeItem(ref, shiftEnd(editor.getValue(), ref, role === 'start' ? 'start' : 'end', x, y, undefined));
      return;
    }
    if (/\/actions\/\d+\/pass$/.test(ref) && role === 'end' && bind && (bind.link || '').includes(':')) {
      let current = editor.getValue();
      const link = bind.link || '';
      const cut = link.indexOf(':');
      const team = link.slice(0, cut);
      const raw = link.slice(cut + 1);
      const name = /^-?\d+$/.test(raw) ? Number(raw) : raw;
      let moment = 'start';
      if (bind.at === 'end' && bind.owner) {
        const made = ensureId(current, bind.owner);
        current = made.source;
        if (made.id) moment = made.id;
      }
      writeItem(ref, retargetPass(current, ref, { team, name, at: moment }));
      return;
    }
    if (/\/actions\/\d+\/pass$/.test(ref) && role === 'end' && !bind) {
      writeItem(ref, retargetPass(editor.getValue(), ref, { x, y }));
      return;
    }
    let current = editor.getValue();
    let link = bind?.link || '';
    if (bind && !link && bind.owner) {
      const made = ensureId(current, bind.owner);
      current = made.source;
      link = made.id;
    }
    const tied = bind && link ? { link, at: bind.at || 'c' } : bind === undefined ? undefined : null;
    if (role === 'start' || role === 'end') {
      writeItem(ref, shiftEnd(current, ref, role, x, y, tied));
      return;
    }
    writeItem(ref, moveKnot(current, ref, role, index, x, y, tied));
  }

  function unbindItem(ref: string, end: 'start' | 'end', point?: { x: number; y: number }) {
    const editor = yamlEditor;
    if (!editor) return;
    writeItem(ref, unbindEnd(editor.getValue(), ref, end, point), false);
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

  function resizeItem(ref: string, w: number | null, h: number | null, x?: number | null, y?: number | null, pixels?: boolean) {
    const editor = yamlEditor;
    const model = editor?.getModel();
    if (!editor || !model) return;
    const current = editor.getValue();
    let next = current;
    if (pixels && displayPpm > 0) {
      const px = (meters: number) => String(Math.max(1, Math.round(meters * displayPpm)));
      if (w != null) next = writeArg(next, ref, '$display.width', px(w));
      if (h != null) next = writeArg(next, ref, '$display.height', px(h));
      if (w != null) next = clearArg(next, ref, 'w');
      if (h != null) next = clearArg(next, ref, 'h');
      if (x != null || y != null) next = setSize(next, ref, null, null, x, y);
    } else next = setSize(current, ref, w, h, x, y);
    if (zoneRef(ref)) {
      const unit = zoneUnit(next, ref);
      if (readArg(next, ref, 'unit') !== unit) next = setArg(next, ref, 'unit', unit);
    }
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

  function pickElement(id: string) {
    const tile = pickerTiles[Number(id)];
    const entry = tile?.entry;
    if (!tile || !entry) return;
    picker = null;
    if (behaviorOf(entry.doc, new Map(shownLibrary.map(item => [item.id, item]))).frame && entry.id === currentPitch) return;
    insertTile(tile);
  }

  async function writeStyles(next: ShapeStyle[]) {
    const current = get(settings);
    await storeSettings({ ...current, styles: next.map(style => ({ ...style })) });
  }

  function applyStyle(ref: string, next: ShapeStyle, field = '') {
    const kind = styleKind(ref);
    if (!kind) return;
    const current = yamlEditor?.getValue() || source;
    commitYaml(writeStyle(current, ref, styleWrites(kind, next)), field);
  }

  function applyArrow(ref: string, next: ArrowStyle, field = '') {
    const current = yamlEditor?.getValue() || source;
    commitYaml(writeArrowStyle(current, ref, arrowWrites(next)), field);
  }

  function enginePayload(path: string, value: string): unknown {
    const field = engineField(path);
    if (!field || value === '') return null;
    if (field.kind === 'bool') {
      if (path === 'action.past') return value === 'true' ? true : null;
      if (path === 'display.numbers') return value === 'true' ? null : false;
      return value === 'true';
    }
    if (field.kind === 'number') {
      const number = Number(value);
      return Number.isFinite(number) ? number : null;
    }
    if (field.kind === 'list') return value.trim().split(/\s+/).filter(Boolean);
    if (field.path === 'field.origin') {
      const [x, y] = value.trim().split(/[\s,]+/).map(Number);
      return { x: Number.isFinite(x) ? x : 0, y: Number.isFinite(y) ? y : 0 };
    }
    if (field.kind === 'object') {
      try { return JSON.parse(value) as unknown; } catch { return null; }
    }
    return value;
  }

  function writeItemEngine(current: string, ref: string, path: string, value: string): string {
    const field = engineField(path);
    if (!field) return current;
    const key = `$${path}`;
    let next = current;
    if (!value) next = clearArg(next, ref, key);
    else if (field.kind === 'list') {
      const names = value.trim().split(/\s+/).filter(Boolean);
      next = names.length ? writeArgToken(current, ref, key, `[${names.join(', ')}]`) : clearArg(current, ref, key);
    } else next = writeArg(current, ref, key, value);
    if (field.legacy) next = clearArg(next, ref, field.legacy);
    return next;
  }

  function patchStyle(id: string, value: string, live: boolean) {
    const style = objectTools?.style;
    if (!style || !picked) return;
    const next: ShapeStyle = { ...style };
    if (id === 'style.fill') next.fill = value || null;
    else if (id === 'style.fillOpacity') next.fillOpacity = Number(value);
    else if (id === 'style.stroke') next.stroke = value || null;
    else if (id === 'style.strokeWidth') next.strokeWidth = Number(value);
    else if (id === 'style.dash' && (value === 'plein' || value === 'pointille' || value === 'tirets' || value === 'tiret-point')) next.dash = value;
    else return;
    applyStyle(picked, next, live ? id : '');
  }

  function patchArrow(id: string, value: string, live: boolean) {
    const arrow = objectTools?.arrowStyle;
    if (!arrow || !picked) return;
    const next: ArrowStyle = { ...arrow };
    if (id === 'arrow.motif' && (value === 'none' || value === 'sine' || value === 'zigzag')) next.motif = value;
    else if (id === 'arrow.wave') next.wave = Number(value);
    else if (id === 'arrow.amp') next.amp = Number(value);
    else if (id === 'arrow.head' && (value === 'none' || value === 'start' || value === 'end' || value === 'both')) next.head = value;
    else if (id === 'arrow.width') next.width = Number(value);
    else if (id === 'arrow.dash' && (value === 'plein' || value === 'pointille' || value === 'tirets' || value === 'tiret-point')) next.dash = value;
    else if (id === 'arrow.ink') next.ink = value || next.ink;
    else if (id === 'arrow.curve' && (value === 'line' || value === 'smooth' || value === 'free')) next.curve = value;
    else return;
    applyArrow(picked, next, live ? id : '');
  }

  function onInspector(id: string, value: string, live: boolean) {
    const current = yamlEditor?.getValue() || source;
    const field = live ? id : '';
    if (id.startsWith('style.')) {
      patchStyle(id, value, live);
      return;
    }
    if (id.startsWith('arrow.')) {
      patchArrow(id, value, live);
      return;
    }
    if (id.startsWith('author:')) {
      commitYaml(writeParam(current, id.slice(7), value), field);
      return;
    }
    if (id === 'look:pitch') {
      commitYaml(writeDefaults(current, 'look', 'pitch', value), field);
      return;
    }
    if (id.startsWith('default:')) {
      const rest = id.slice(8);
      const cut = rest.lastIndexOf(':');
      if (cut <= 0) return;
      commitYaml(writeDefaults(current, rest.slice(0, cut), rest.slice(cut + 1), value), field);
      return;
    }
    if (id === 'factor:schema') {
      commitYaml(writeSchemaFactor(current, value), field);
      return;
    }
    if (id.startsWith('factor:')) {
      commitYaml(writeDisplayFactor(current, id.slice(7), value), field);
      return;
    }
    if (id.startsWith('pitch:') && picked) {
      const look = schemaPitchLook();
      if (!look) return;
      if (id === 'pitch:bands') {
        const next = value === '1' ? String(look.value.lines > 0 ? look.value.lines : 12) : '0';
        paramItem(picked, 'lines', next);
        return;
      }
      if (id.startsWith('pitch:hold:')) {
        const key = id.slice(11);
        const hold = value === '1';
        if (key === 'around') {
          commitYaml(writeEngine(current, 'field.around', hold ? null : look.value.around), field);
          return;
        }
        if (hold) {
          paramItem(picked, key, '');
          return;
        }
        const written = key === 'buts' || key === 'foot8'
          ? (look.value[key] ? 'true' : 'false')
          : key === 'lines'
            ? String(look.bands ? look.value.lines : 0)
            : String(look.value[key as PitchFormKey] ?? '');
        paramItem(picked, key, written);
        return;
      }
      const key = id.slice(6);
      if (key === 'around') {
        commitYaml(writeEngine(current, 'field.around', value || null), field);
        return;
      }
      paramItem(picked, key, value);
      return;
    }
    if (id.startsWith('param:')) {
      const key = id.slice(6);
      if (key === 'curve' && (value === 'smooth' || value === 'line' || value === 'free')) {
        objectTools?.setKind(value);
        return;
      }
      const written = key === 'lines' ? value.replace(',', '.') : value;
      if (key === 'lines' && written !== '' && !/^\d+$/.test(written)) return;
      if (key === 'team' && playerGroup.length > 1) {
        applyPlayerTeam(playerGroup, written);
        return;
      }
      if (objectTools) objectTools.setParam(key, written);
      else if (picked) paramItem(picked, key, written);
      return;
    }
    if (id === 'name' && picked) {
      const text = value.trim();
      commitYaml(text ? writeArg(current, picked, 'name', text) : writeArgToken(current, picked, 'name', '""'), field);
      return;
    }
    if (id === 'ball' && picked) {
      ballItem(picked, value === 'true');
      return;
    }
    if (id === 'action:kind' && picked && (value === 'run' || value === 'dribble' || value === 'pass' || value === 'shoot')) {
      rekindItem(picked, value);
      return;
    }
    if (id === 'action:meet' && picked) {
      meetItem(picked, value === 'true');
      return;
    }
    if (id.startsWith('speed:')) {
      const key = id.slice(6);
      if (key !== 'run' && key !== 'dribble' && key !== 'pass' && key !== 'shoot') return;
      const speed = { ...(parsedDoc?.speed || {}) };
      if (!value) delete speed[key];
      else {
        const number = Number(value);
        if (!Number.isFinite(number) || number <= 0) return;
        speed[key] = number;
      }
      commitYaml(writeEngine(current, 'action.speed', Object.keys(speed).length ? speed : null), field);
      return;
    }
    if (id.startsWith('engine:')) {
      const path = id.slice(7);
      if (!picked) commitYaml(writeEngine(current, path, enginePayload(path, value)), field);
      else commitYaml(writeItemEngine(current, picked, path, value), field);
      return;
    }
    if (id === 'place:lock') {
      if (picked) lockItem(picked, value === 'true');
      return;
    }
    if (id === 'place:title') {
      commitTitle(value, heading.dx, heading.dy);
      return;
    }
    if (id === 'place:dx' || id === 'place:dy') {
      const dx = id === 'place:dx' ? Number(value) : heading.dx;
      const dy = id === 'place:dy' ? Number(value) : heading.dy;
      commitTitle(heading.text, dx, dy);
      return;
    }
    if ((id === 'place:angle' || id === '$orientation-0-90') && picked) {
      commitYaml(setAngle(current, picked, Number(value) || 0), field);
      return;
    }
    if (id.startsWith('place:') && picked) {
      const key = id.slice(6);
      commitYaml(value ? writeArg(current, picked, key, value) : clearArg(current, picked, key), field);
    }
  }

  function onInspectorAction(id: string) {
    if (id === 'group') groupSelection();
    else if (id === 'ungroup') ungroupSelection();
    else if (id === 'add-point') objectTools?.addPoint();
    else if (id === 'remove-point') objectTools?.removePoint();
    else if (id === 'remove') objectTools?.remove();
  }

  function drawShape(kind: string) {
    try {
      let next = insertShape(source, kind, shownLibrary, dropView(look));
      const ref = lastInFamily(next, '$draw');
      if (ref) next = raiseFront(next, ref, shownLibrary);
      fault = '';
      writeYaml(next);
      selectDrawn([ref]);
    } catch (err) {
      fault = err instanceof Error ? err.message : 'YAML illisible';
    }
  }

  function listIndex(ref: string): number {
    return callAt(ref)?.index ?? -1;
  }

  function anchorsOf(text: string): { x: number; y: number }[] {
    try {
      return genreHits(readSchema(text))
        .map(hit => itemAnchor(text, hit.ref))
        .filter((point): point is { x: number; y: number } => !!point);
    } catch {
      return [];
    }
  }

  function playerTeam(text: string, ref: string, entry: LibraryEntry): string {
    const written = readArg(text, ref, 'team');
    if (written) return written;
    return declaredParams(entry, shownLibrary).find(item => item.key === 'team')?.value || 'blue';
  }

  /** Style écrit sur l’appel (couleur, angle, taille). Un joueur garde son équipe. Le ballon est recopié ensuite. Les actions ne suivent pas. */
  function paletteArgs(text: string, ref: string, entry: LibraryEntry): Record<string, string | number> {
    const behavior = behaviorOf(entry.doc, new Map(shownLibrary.map(item => [item.id, item])));
    let args: Record<string, unknown> | null = null;
    try {
      args = argsAt(readSchema(text), ref);
    } catch {
      args = null;
    }
    const out = styleArgs(args, declaredParams(entry, shownLibrary).map(item => item.key));
    if (behavior.insert === 'number' && out.team == null) out.team = playerTeam(text, ref, entry);
    return out;
  }

  /** Pose une copie comme si on l’avait prise dans la palette. */
  function dropFresh(text: string, ref: string, at: { x: number; y: number }): { source: string; ref: string } | null {
    const id = callAt(ref)?.id || '';
    if (ref.includes('/actions/')) return cloneItem(text, ref);
    const names = new Map(shownLibrary.map(item => [item.id, item]));
    if (genreOf(id, names) === 'pitch') return null;
    const entry = shownLibrary.find(item => item.id === id);
    const kind = genreOf(id, names);
    if (entry && kind !== 'svg' && kind !== 'group' && kind !== '') {
      let next = insertElement(text, entry, shownLibrary, dropView(at), paletteArgs(text, ref, entry));
      const created = lastInFamily(next, callAt(ref)?.family || entry.id.split('.')[0] || '');
      if (!created) return null;
      if (kind === 'player') {
        next = blankCopiedPlayer(text, ref, next, created);
        const raw = readArg(text, ref, 'name');
        const cloned = Number(raw);
        if (raw && Number.isInteger(cloned) && cloned > 0) {
          const team = playerTeam(text, ref, entry);
          next = setArg(next, created, 'name', String(nextPlayer(text, team, team, cloned + 1)));
        }
      }
      next = raiseFront(next, created, shownLibrary);
      return { source: next, ref: created };
    }
    return cloneItem(text, ref, { atEnd: true, to: at });
  }

  function placeCopies(text: string, ordered: string[], spots: { x: number; y: number }[]): { source: string; refs: string[] } {
    let current = text;
    const created: string[] = [];
    ordered.forEach((ref, index) => {
      const at = spots[index];
      if (!at) return;
      const placed = dropFresh(current, ref, at);
      if (!placed) return;
      current = placed.source;
      created.push(placed.ref);
    });
    return { source: current, refs: created };
  }

  function cloneSpots(text: string, ordered: string[]): { x: number; y: number }[] {
    const origins = ordered.map(ref => itemAnchor(text, ref));
    const known = origins.filter((point): point is { x: number; y: number } => !!point);
    const taken = anchorsOf(text);
    const shift = seatShift(known, taken);
    if (shift) {
      return origins.map(point => point
        ? { x: Math.round((point.x + shift.dx) * 100) / 100, y: Math.round((point.y + shift.dy) * 100) / 100 }
        : seatBeside({ x: 0, y: 0 }, taken));
    }
    const seats: { x: number; y: number }[] = [];
    const busy = [...taken];
    for (const point of origins) {
      const origin = point || (look && Number.isFinite(look.x) && Number.isFinite(look.y) ? { x: look.x, y: look.y } : { x: 0, y: 0 });
      const seat = seatBeside(origin, busy);
      seats.push(seat);
      busy.push(seat);
    }
    return seats;
  }

  function cloneRefs(refs: string[]): string[] {
    const editor = yamlEditor;
    let current = editor?.getValue() || source;
    const ordered = [...new Set(refs)]
      .filter(ref => ref && !/\/actions\/\d+\/(?:run|dribble|pass|shoot)$/.test(ref))
      .sort((a, b) => listIndex(a) - listIndex(b));
    if (!ordered.length) return [];
    const placed = placeCopies(current, ordered, cloneSpots(current, ordered));
    if (!placed.refs.length) return [];
    fault = '';
    writeYaml(placed.source);
    selectDrawn(placed.refs);
    return placed.refs;
  }

  function cloneDrawn(ref: string) {
    if (/\/actions\/\d+\/(?:run|dribble|pass|shoot)$/.test(ref)) return;
    cloneRefs([ref]);
  }

  type ClipPiece = { body: string; dx: number; dy: number; family: string };
  let clip: ClipPiece[] = [];

  function selectionRefs(refs?: string[]): string[] {
    if (refs?.length) return [...new Set(refs)].filter(Boolean);
    if (chosen.length) return [...chosen];
    return picked ? [picked] : [];
  }

  function copyDrawn(refs?: string[]) {
    const current = yamlEditor?.getValue() || source;
    const ordered = selectionRefs(refs).sort((a, b) => listIndex(a) - listIndex(b));
    if (!ordered.length) return;
    const base = itemAnchor(current, ordered[0]) || { x: 0, y: 0 };
    const pieces: ClipPiece[] = [];
    for (const ref of ordered) {
      const body = itemBody(current, ref);
      if (!body) continue;
      const at = itemAnchor(current, ref) || base;
      pieces.push({ body, dx: at.x - base.x, dy: at.y - base.y, family: callAt(ref)?.family || '' });
    }
    clip = pieces;
  }

  function pasteDrawn(): string[] {
    if (!clip.length) return [];
    let current = yamlEditor?.getValue() || source;
    const origin = look && Number.isFinite(look.x) && Number.isFinite(look.y)
      ? { x: look.x, y: look.y }
      : null;
    const created: string[] = [];
    for (const piece of clip) {
      const added = appendBody(current, piece.body, piece.family);
      if (!added) continue;
      current = added.source;
      const ref = added.ref;
      if (origin) {
        const from = itemAnchor(current, ref);
        if (from) current = shiftItem(current, ref, origin.x + piece.dx - from.x, origin.y + piece.dy - from.y);
        else current = movePoint(current, ref, origin.x + piece.dx, origin.y + piece.dy);
      } else {
        current = shiftItem(current, ref, 2, 2);
      }
      current = raiseFront(current, ref, shownLibrary);
      created.push(ref);
    }
    if (!created.length) return [];
    fault = '';
    writeYaml(current);
    selectDrawn(created);
    return created;
  }

  function stampDrawn(refs: string[], at: { x: number; y: number }): string[] {
    const ordered = selectionRefs(refs).sort((a, b) => listIndex(a) - listIndex(b));
    if (!ordered.length) return [];
    const current = yamlEditor?.getValue() || source;
    const primary = (picked && ordered.includes(picked) ? picked : ordered[0]);
    const base = itemAnchor(current, primary) || at;
    const origins = ordered.map(ref => itemAnchor(current, ref) || base);
    const taken = anchorsOf(current);
    const piled = !seatShift(origins, taken);
    let spots: { x: number; y: number }[];
    if (ordered.length === 1 || piled) {
      const busy = [...taken];
      const around = ordered.length > 1 ? at : seatFree(at, busy);
      spots = [];
      if (ordered.length === 1) spots = [around];
      else {
        for (let index = 0; index < ordered.length; index += 1) {
          const seat = seatBeside(at, busy);
          spots.push(seat);
          busy.push(seat);
        }
      }
    } else {
      const spot = seatFree(at, taken);
      spots = origins.map(from => ({
        x: Math.round((spot.x + from.x - base.x) * 100) / 100,
        y: Math.round((spot.y + from.y - base.y) * 100) / 100
      }));
    }
    const placed = placeCopies(current, ordered, spots);
    if (!placed.refs.length) return [];
    fault = '';
    writeYaml(placed.source);
    return placed.refs;
  }

  function forgetDrawn(ref: string | string[]) {
    const refs = (Array.isArray(ref) ? ref : [ref]).filter(Boolean);
    if (!refs.length) return;
    const actions = refs.filter(item => /\/actions\/\d+\//.test(item))
      .sort((a, b) => Number(b.match(/\/actions\/(\d+)\//)?.[1] || 0) - Number(a.match(/\/actions\/(\d+)\//)?.[1] || 0));
    const rest = refs.filter(item => !/\/actions\/\d+\//.test(item));
    let current = yamlEditor?.getValue() || source;
    for (const item of actions) current = removeAction(current, item);
    if (rest.length) current = removeItems(current, rest);
    writeYaml(current);
    if (refs.includes(picked)) picked = '';
  }

  function rekindItem(ref: string, kind: 'run' | 'dribble' | 'pass' | 'shoot') {
    const editor = yamlEditor;
    if (!editor) return;
    const made = rekind(editor.getValue(), ref, kind);
    if (!made.ref) return;
    if (picked === ref) picked = made.ref;
    writeItem(made.ref, made.source, false);
  }

  function actItem(playerRef: string, kind: 'run' | 'dribble' | 'pass' | 'shoot', to: { x: number; y: number }, at?: number) {
    const editor = yamlEditor;
    if (!editor) return;
    const made = addAction(editor.getValue(), playerRef, kind, to, at);
    if (!made.ref) return;
    picked = made.ref;
    writeItem(made.ref, made.source, false);
  }

  function ballItem(playerRef: string, give: boolean) {
    const editor = yamlEditor;
    if (!editor) return;
    const current = editor.getValue();
    writeItem(playerRef, give ? setArg(current, playerRef, 'ball', 'true') : clearArg(current, playerRef, 'ball'), false);
  }

  function meetItem(ref: string, hold: boolean) {
    const editor = yamlEditor;
    if (!editor) return;
    const current = editor.getValue();
    writeItem(ref, hold ? setArg(current, ref, 'meet', 'hold') : clearArg(current, ref, 'meet'), false);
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
    const target = event.target;
    const top = target instanceof Node ? open.filter(node => node.contains(target)).at(-1) ?? null : null;
    if (own) {
      if (top !== own) return;
    } else if (open.length || [...document.querySelectorAll('[role="dialog"][aria-modal="true"]')].length) return;
    if (event.key === 'Escape') picker = null;
    if (!(target instanceof Element) || !yamlEditor) return;
    if (target.closest('input, textarea, select, [contenteditable="true"], .monaco-editor')) return;
    const mod = event.ctrlKey || event.metaKey;
    if (!mod) return;
    const key = event.key.toLowerCase();
    if (key === 'c') {
      if (!selectionRefs().length) return;
      event.preventDefault();
      copyDrawn();
      return;
    }
    if (key === 'v') {
      if (!clip.length) return;
      event.preventDefault();
      pasteDrawn();
      return;
    }
    const undo = key === 'z' && !event.shiftKey;
    const redo = key === 'y' || (key === 'z' && event.shiftKey);
    if (!undo && !redo) return;
    event.preventDefault();
    yamlEditor.trigger('keyboard', undo ? 'undo' : 'redo', null);
    refreshHistory();
  }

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
        editor = monaco.mountYaml(node, initial, entries, (text) => { refreshHistory(); emit(text); }, address);
        yamlEditor = editor;
        cursor = editor.onDidChangeCursorPosition(followYaml);
        followYaml();
        refreshHistory();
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
      history = { undo: false, redo: false };
      editorReady = false;
    };
  });

  $effect(() => {
    if (shown === 'schema') return;
    yamlEditor?.layout();
  });
</script>

<svelte:window onkeydown={onPickerKey} />

<div class="flex h-full min-h-0 flex-col" data-schema-edit bind:this={root}>
{#if fault}<p class="fault">{fault}</p>{/if}
{#snippet zoomButton()}
  <button type="button" class="zoom" aria-pressed={oneToOne} title="1 pixel du display = 1 pixel à l'écran" onclick={() => { if (displayPpm > 0) scaleTo?.(displayPpm); }}>1:1</button>
  <button type="button" class="zoom" aria-pressed={fitHome} title="Voir tous les objets" onclick={() => fitZoom?.()}>Fit</button>
{/snippet}
{#snippet board()}
  {#if loaded}
    <SchemaPreview {at} {exerciseId} {element} {elementId} {pitchDoc} {source} library={shownLibrary} editable selected={picked} bind:this={previewApi} bind:knot bind:chosen bind:fitHome bind:fitZoom bind:scaleTo bind:displayPpm bind:objectCenter pageTilt={pageTilt} bind:objectTools {choicesOf} onpick={pickItem} onmove={moveItemAt} onmoves={moveMany} onknot={knotItem} onvia={viaItem} ontune={tuneItem} onrotate={turnItem} onresize={resizeItem} onlook={(point) => look = point} onfooter={takeAnimation} onshape={reshape} onstyle={applyStyle} onforget={forgetDrawn} onclone={cloneDrawn} onclones={cloneRefs} onstamp={stampDrawn} onparam={paramItem} onact={actItem} onrekind={rekindItem} onunbind={unbindItem} onball={ballItem} onmeet={meetItem} ongroup={groupDrawn} onungroup={ungroupDrawn} onlock={lockItem} ontitle={titleItem} />
  {:else}
    <div class="flex h-full items-center justify-center text-body"><LoadingIcon /></div>
  {/if}
{/snippet}
{#if bare}
<SplitPane view="element-yaml" solo={pane === 'raw' ? 'left' : pane === 'schema' ? 'right' : null} class="min-h-0 flex-1">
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
<EditorFrame
  class="min-h-0 flex-1"
  {bar}
  {caption}
  {unsaved}
  {status}
  yaml={shown !== 'schema'}
  schema={shown !== 'raw'}
  onyaml={() => show(shown === 'both' ? 'schema' : 'both')}
  onschema={() => show(shown === 'both' ? 'raw' : 'both')}
  {onsave}
  {onclose}
  canSave={saveEnabled}
  {saving}
  {filled}
  onfill={toggleFill}
  onundo={undoYaml}
  onredo={redoYaml}
  canUndo={history.undo}
  canRedo={history.redo}
  split={element ? 'element-yaml' : 'exercise-schema'}
>
  {#snippet palette()}
    <button type="button" role="menuitem" onclick={() => togglePanel('left')}>
      <PaletteOutline class="h-4 w-4 shrink-0" />
      {leftFold ? 'Afficher la palette' : 'Masquer la palette'}
    </button>
  {/snippet}
  {#snippet print()}
    {#if onfork}
      <button type="button" role="menuitem" disabled={!loaded || saving || !canAct} onclick={() => onfork?.()}>
        <FileCopyOutline class="h-4 w-4 shrink-0" />
        Enregistrer une variante…
      </button>
    {/if}
    {#if onembed}
      <button type="button" role="menuitem" disabled={!loaded || saving || !canAct} onclick={() => onembed?.()}>Intégrer au schéma</button>
    {/if}
  {/snippet}
  {#snippet properties()}
    <button type="button" role="menuitem" onclick={() => togglePanel('right')}>
      <WindowOutline class="h-4 w-4 shrink-0" />
      {rightFold ? 'Afficher les propriétés' : 'Masquer les propriétés'}
    </button>
  {/snippet}
  {#snippet left()}
  <div class="panel editor embedded">
    <RawWait ready={editorReady} error={fault}>
      <div class="monaco" bind:this={host}></div>
    </RawWait>
  </div>
  {/snippet}
  {#snippet right()}
  <div class="desk" bind:this={deskEl} onpointerdown={onDeskPointer}>
    <div class="columns">
    {#if !leftFold && (phone || leftWidth > 0)}
      <div class="slot" class:fly={phone} style:width={phone ? undefined : `${leftWidth}px`} bind:this={paletteEl}>
        <SchemaPalette
          library={shownLibrary}
          session={styledSession($settings, pitchDoc || parsedDoc)}
          host={pitchDoc || parsedDoc}
          oninsert={(tile) => { insertTile(tile); if (phone) foldPalette(); }}
          ondraw={(kind) => { drawShape(kind); if (phone) foldPalette(); }}
          onsettings={() => { settingsAsk.set(true); if (phone) foldPalette(); }}
          onedit={openLibraryEdit}
        />
        {#if !phone}<button type="button" class="grip" aria-label="Replier la palette" onpointerdown={(event) => startGrip(event, 'left')}></button>{/if}
      </div>
    {/if}
    <div class="stage-wrap">
    <DrawingStage class="schema-stage">
      {#snippet zoom()}
        {#if !bar}
          <button type="button" class="pane" class:aside={phone && !leftFold} bind:this={paletteButton} aria-pressed={!leftFold} aria-label={leftFold ? 'Afficher la palette' : 'Masquer la palette'} title={leftFold ? 'Afficher la palette' : 'Masquer la palette'} onclick={() => togglePanel('left')}>
            <PaletteOutline />
          </button>
          <span class="zoom-mid">{@render zoomButton()}</span>
          <div class="edge-col">
            <button type="button" class="pane edge" aria-pressed={!rightFold} aria-label={rightFold ? 'Afficher les propriétés' : 'Masquer les propriétés'} title={rightFold ? 'Afficher les propriétés' : 'Masquer les propriétés'} onclick={() => togglePanel('right')}>
              <WindowOutline />
            </button>
          </div>
        {:else}
          <span class="zoom-mid">{@render zoomButton()}</span>
        {/if}
      {/snippet}
      {#snippet bottom()}
        {#if animation}{@render animation()}{/if}
      {/snippet}
      {@render board()}
    </DrawingStage>
    {#if !bar}
      {#if (yamlShortcut && picked) || leftPicks.length}
        <div class="edge-yaml" data-act="1" onpointerdown={(event) => event.stopPropagation()}>
          {#if yamlShortcut && picked}
            <button type="button" class="pane" data-act="1" aria-label="Modifier le YAML" title="Modifier le YAML" onclick={() => openEdit(picked)}>
              <CodeOutline />
            </button>
          {/if}
          <PropertyShortcuts
            picks={leftPicks}
            kind={playerGroup.length > 1 ? 'actor' : selection.id}
            edge="left"
            onfield={onInspector}
            onaction={onInspectorAction}
            onswatch={(style) => { if (picked) applyStyle(picked, style); }}
            onstyles={(styles) => { void writeStyles(styles); }}
          />
        </div>
      {/if}
      <div class="edge-shortcuts">
        <PropertyShortcuts
          picks={shortcutPicks}
          kind={playerGroup.length > 1 ? 'actor' : selection.id}
          onfield={onInspector}
          onaction={onInspectorAction}
          onswatch={(style) => { if (picked) applyStyle(picked, style); }}
          onstyles={(styles) => { void writeStyles(styles); }}
        />
      </div>
    {/if}
    </div>
    {#if !rightFold && rightWidth > 0}
    <div class="slot" style:width="{rightWidth}px">
    <button type="button" class="grip edge-left" aria-label="Replier les propriétés" onpointerdown={(event) => startGrip(event, 'right')}></button>
    <SchemaInspector
      title={inspector.title}
      tabs={inspector.tabs}
      focus={picked || 'page'}
      onfield={onInspector}
      onaction={onInspectorAction}
      onswatch={(style) => { if (picked) applyStyle(picked, style); }}
      onstyles={(styles) => { void writeStyles(styles); }}
    />
    </div>
    {/if}
    </div>
  </div>
  {/snippet}
</EditorFrame>
{/if}
</div>
{#if ElementEditDialog}
  <ElementEditDialog bind:open={editOpen} id={editId} file={editFile} kind={editKind} draft={editDraft} library={shownLibrary} pitchDoc={element ? pitchDoc : parsedDoc} onoriginal={saveOriginal} onvariant={saveVariant} onembed={embedEdited} onapply={applyGroup} onlibrary={reloadLibrary} />
{/if}
<ChoiceDialog
  open={picker !== null}
  title={pickerTitle}
  choices={elementChoices}
  onchoose={pickElement}
  oncancel={() => picker = null}
/>
<ChoiceDialog
  open={formationPlacement !== null}
  title={formationPlacement?.step === 'side' ? 'Placer la formation' : 'Équipe de la formation'}
  choices={formationPlacement?.step === 'side' ? formationPlacement.sideChoices : formationPlacement?.teamChoices || []}
  onchoose={(id) => {
    const pending = formationPlacement;
    if (!pending) return;
    if (pending.step === 'team') {
      placeFormation(pending.tile, id);
      return;
    }
    formationPlacement = null;
    if (id === 'attack' || id === 'defense') copyFormation(pending.tile, id, pending.team || undefined);
  }}
  oncancel={() => formationPlacement = null}
  onback={formationPlacement?.step === 'side' && formationPlacement.teamChoices.length ? () => {
    if (!formationPlacement) return;
    formationPlacement = { ...formationPlacement, step: 'team' };
  } : undefined}
/>
<style>
  .desk {
    display: flex;
    flex-direction: column;
    min-width: 0;
    min-height: 0;
    height: 100%;
    overflow: hidden;
    background: var(--color-neutral-primary);
  }
  .pane {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    box-sizing: border-box;
    width: 2.25rem;
    height: 2.25rem;
    border: 1px solid var(--color-default-medium);
    border-radius: 9999px;
    background: var(--color-neutral-primary);
    padding: 0;
    color: var(--color-heading);
    box-shadow: none;
    cursor: pointer;
    pointer-events: auto;
  }
  .pane:disabled {
    opacity: 0.45;
    cursor: default;
  }
  .pane[aria-pressed="true"] {
    border-color: var(--color-brand);
    background: var(--color-brand);
    color: white;
    box-shadow: none;
  }
  .pane svg { width: 1rem; height: 1rem; flex: 0 0 auto; }
  .edge-col {
    position: relative;
    margin-left: auto;
    pointer-events: none;
  }
  .edge-yaml,
  .edge-shortcuts {
    position: absolute;
    z-index: 6;
    top: 50%;
    transform: translateY(-50%);
    pointer-events: none;
  }
  .edge-yaml {
    left: calc(1.75rem + 0.45rem);
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.35rem;
  }
  .edge-yaml .pane { pointer-events: auto; }
  .edge-shortcuts { right: 0.55rem; }
  .columns {
    position: relative;
    display: flex;
    flex: 1 1 auto;
    min-width: 0;
    min-height: 0;
  }
  .stage-wrap {
    position: relative;
    display: flex;
    flex: 1 1 auto;
    min-width: 0;
    min-height: 0;
  }
  .stage-wrap :global(.zoom:has(.zoom-mid)) {
    z-index: 8;
    top: calc(1.35rem + 0.45rem);
    left: calc(1.75rem + 0.45rem);
    right: 0.55rem;
    display: flex;
    align-items: center;
  }
  .zoom-mid {
    position: absolute;
    left: 50%;
    top: 50%;
    transform: translate(-50%, -50%);
    pointer-events: none;
  }
  .pane.edge { margin-left: auto; }
  .pane.aside {
    position: absolute;
    left: calc(min(18rem, 86vw) - 1.75rem - 0.45rem);
  }
  .slot {
    position: relative;
    display: flex;
    flex: 0 0 auto;
    min-width: 0;
    min-height: 0;
  }
  .slot.fly {
    position: absolute;
    z-index: 5;
    top: 0;
    bottom: 0;
    left: 0;
    width: min(18rem, 86vw);
    box-shadow: 0 8px 28px rgb(0 0 0 / 18%);
  }
  .grip {
    position: absolute;
    z-index: 2;
    top: 0;
    bottom: 0;
    right: -3px;
    width: 6px;
    border: 0;
    padding: 0;
    background: transparent;
    cursor: col-resize;
  }
  .grip.edge-left { right: auto; left: -3px; }
  .grip::after {
    content: '';
    position: absolute;
    top: 0;
    bottom: 0;
    left: 2px;
    width: 1px;
    background: var(--color-default-medium);
  }
  .grip:hover,
  .grip:focus-visible { background: color-mix(in srgb, var(--color-heading) 18%, transparent); }
  .desk :global(.schema-stage) {
    flex: 1 1 auto;
    min-width: 0;
    border: 0;
    border-radius: 0;
  }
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
  .panel.embedded {
    height: 100%;
    border: 0;
    border-radius: 0;
    background: transparent;
  }
  .panel.embedded.editor { padding: 0 0.65rem 0 0; }
  .panel.embedded .monaco { border: 0; }
  .zoom {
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
  .zoom + .zoom { margin-left: 0.35rem; }
  .zoom:hover {
    border-color: #166534;
    box-shadow: 0 4px 10px rgba(15, 23, 42, 0.12);
    transform: translateY(-1px);
  }
  .zoom[aria-pressed='true'] {
    border-color: #166534;
    background: #dcfce7;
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
