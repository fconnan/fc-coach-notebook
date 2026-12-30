<script lang="ts">
  import { browser } from '$app/environment';
  import { onMount, untrack } from 'svelte';
  import { parse } from 'yaml';
  import { declaredParams, paramChoices } from '$lib/schema/parameters';
  import type { LibraryEntry } from '$lib/schema/types';
  import { callPreview, libraryFor } from '$lib/schema/scene';
  import { settingsGroups } from '$lib/schema/settingsInspector';
  import type { ShapeStyle } from '$lib/schema/shapeStyle';
  import {
    DEFAULT_PITCHES,
    DEFAULT_TRACE,
    elementCatalog,
    formatSettings,
    paramCatalog,
    pitchArgs,
    publishSettings,
    readSettings,
    replaceSettings,
    type AppSettings,
    type PitchStyle
  } from '$lib/schema/viewStyles';
  import { attachViewChrome, detachViewChrome, setViewFill, uiDark } from '$lib/schema/chrome';
  import EditorFrame from './EditorFrame.svelte';
  import ElementGallery from './ElementGallery.svelte';
import { registerEditorGate, confirmLeaveEditors, confirmRefreshLoss, editorsDirty, permitUnload, type EditorGate } from '$lib/workspace/editorLeave';
import { elementRel, familyLabel, type LibraryItem } from '$lib/workspace/catalog';
import { hideSettings, jpegBytes, libraryItems, openDoor, openNavItem, refreshWorkspace } from '$lib/workspace/state';
import { accountAdmin, avatarInk, canEdit, coachInitial, createCoach, DEFAULT_AVATAR_COLOR, deleteCoach, directory, updateCoach, type CoachCard } from '$lib/workspace/profiles';
import { Alert, Button, Helper, Input, Label, Modal, P, Table, TableBody, TableBodyCell, TableBodyRow, TableHead, TableHeadCell, TabItem, Tabs } from 'flowbite-svelte';
import { AdjustmentsHorizontalOutline, CheckOutline, CloseOutline, LayersOutline, PlusOutline, TrashBinOutline, UsersGroupOutline } from 'flowbite-svelte-icons';
  import ColorPick from './ColorPick.svelte';
  import PitchForm from './PitchForm.svelte';
  import SchemaInspector from './SchemaInspector.svelte';
  import CoachMenu from './CoachMenu.svelte';

  let yaml = $state('');
  let yamlDisk = $state('');
  let model = $state<AppSettings | null>(null);
  let fault = $state('');
  let loaded = $state(false);
  let saving = $state(false);
  const VIEW_KEY = 'fctactics.settings.view';
  type SettingsView = 'raw' | 'schema' | 'both';

  function storedView(): SettingsView {
    if (!browser) return 'schema';
    try {
      const value = sessionStorage.getItem(VIEW_KEY);
      return value === 'raw' || value === 'both' ? value : 'schema';
    } catch {
      return 'schema';
    }
  }

  let view = $state<SettingsView>(storedView());
  let family = $state('');
  let filled = $state(false);
  let host = $state<HTMLDivElement | null>(null);
  type SettingsModel = {
    dispose(): void;
    getFullModelRange(): { startLineNumber: number; startColumn: number; endLineNumber: number; endColumn: number };
    canUndo(): boolean;
    canRedo(): boolean;
  };
  type SettingsEditorHandle = {
    getValue(): string;
    setValue(value: string): void;
    layout(): void;
    dispose(): void;
    pushUndoStop(): void;
    trigger(source: string, handlerId: string, payload: null): void;
    executeEdits(source: string, edits: { range: { startLineNumber: number; startColumn: number; endLineNumber: number; endColumn: number }; text: string }[]): void;
    getModel(): SettingsModel | null;
  };
  let yamlEditor: SettingsEditorHandle | null = null;
  let history = $state({ undo: false, redo: false });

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
  let coachOpen = $state(false);
  let coachSlug = $state('');
  let coachName = $state('');
  let coachError = $state('');
  let coachBusy = $state(false);
  let editOpen = $state(false);
  let editId = $state('');
  let editSlug = $state('');
  let editName = $state('');
  let editPassword = $state('');
  let editColor = $state(DEFAULT_AVATAR_COLOR);
  let editAdmin = $state(false);
  let editError = $state('');
  let editBusy = $state(false);
  let deleteOpen = $state(false);
  let deleteTarget = $state<CoachCard | null>(null);
  let deleteError = $state('');
  let pitchOpen = $state(false);
  let pitchEdit = $state('');
  let pitchDraft = $state<PitchStyle>({ name: '', around: '#6d7e50', stripe: '#72a653', shade: '#5e9d44', lines: 12, ink: '#ffffff', foot8: false, trace: DEFAULT_TRACE, goal: '#ffffff', buts: true });
  let pitchBands = $state(true);
  let pitchError = $state('');
  let previewZoom = $state(1);
  let previewX = $state(0);
  let previewY = $state(0);
  let previewDrag = $state<{ x: number; y: number; ox: number; oy: number } | null>(null);
  const previewView = { zoom: 1, x: 0, y: 0 };

  function openCreateCoach() {
    coachSlug = '';
    coachName = '';
    coachError = '';
    coachOpen = true;
  }

  async function submitCreateCoach() {
    coachBusy = true;
    coachError = '';
    try {
      const error = await createCoach(coachSlug.trim(), coachName.trim());
      if (error) {
        coachError = error;
        return;
      }
      coachOpen = false;
      await refreshWorkspace();
    } finally {
      coachBusy = false;
    }
  }

  function openEditCoach(person: CoachCard) {
    editId = person.id;
    editSlug = person.id;
    editName = person.name;
    editPassword = '';
    editColor = person.color || DEFAULT_AVATAR_COLOR;
    editAdmin = person.admin;
    editError = '';
    editOpen = true;
  }

  async function submitEditCoach() {
    editBusy = true;
    editError = '';
    try {
      const error = await updateCoach(editId, { slug: editSlug, name: editName.trim(), color: editColor, password: editPassword, admin: editAdmin });
      if (error) {
        editError = error;
        return;
      }
      editOpen = false;
      await refreshWorkspace();
    } finally {
      editBusy = false;
    }
  }

  function openDeleteCoach(person: CoachCard) {
    if ($directory.length < 2) return;
    deleteTarget = person;
    deleteError = '';
    deleteOpen = true;
  }

  async function submitDeleteCoach() {
    const person = deleteTarget;
    if (!person) return;
    editBusy = true;
    deleteError = '';
    try {
      const error = await deleteCoach(person.id);
      if (error) {
        deleteError = error;
        return;
      }
      deleteOpen = false;
      await refreshWorkspace();
    } finally {
      editBusy = false;
    }
  }

  function componentItems(): LibraryItem[] {
    const prefix = family ? `components/${family}` : 'components';
    return $libraryItems.filter(item => {
      const rel = elementRel(item.path);
      const parent = rel.split('/').slice(0, -1).join('/');
      return parent === prefix;
    });
  }

  async function openComponent(item: LibraryItem) {
    const folder = item.path.split('/').filter(Boolean).pop() || item.name;
    if (item.kind === 'folder' && !family) {
      family = folder;
      return;
    }
    if (item.kind === 'folder') {
      family = folder;
      return;
    }
    hideSettings(false);
    await openDoor('elements');
    await openNavItem(elementRel(item.path));
  }

  function showPane(next: SettingsView) {
    view = next;
    try { sessionStorage.setItem(VIEW_KEY, view); } catch { /* quota */ }
  }

  function toggleFill() {
    filled = !filled;
    setViewFill(filled);
  }

  $effect(() => {
    const saved = attachViewChrome('settings');
    filled = saved.fill;
    return () => detachViewChrome('settings');
  });

  function canon(text: string): string {
    return text.replace(/\r\n/g, '\n').replace(/\n+$/, '');
  }

  const dirty = $derived(loaded && canon(yaml) !== canon(yamlDisk));

  function read(text: string): AppSettings | null {
    try { return readSettings(parse(text)); } catch { return null; }
  }

  function faultOf(text: string): string {
    try {
      const value = parse(text);
      if (readSettings(value)) return '';
      if (!value || typeof value !== 'object' || Array.isArray(value)) return 'Paramètres illisibles : le fichier n’est pas un objet YAML.';
      return 'Paramètres illisibles : une clé ou une valeur n’est pas reconnue.';
    } catch (error) {
      return `Paramètres illisibles : ${error instanceof Error ? error.message : 'YAML invalide'}.`;
    }
  }

  function adopt(text: string) {
    const parsed = read(text);
    yaml = text;
    refreshHistory();
    if (!parsed) {
      fault = faultOf(text);
      return;
    }
    fault = '';
    model = parsed;
    replaceSettings(parsed);
  }

  function patch(next: AppSettings) {
    model = next;
    fault = '';
    yaml = formatSettings(next);
    replaceSettings(next);
  }

  const slots = $derived.by(() => {
    if (!model) return [];
    const map = libraryFor('', $elementCatalog);
    const mode = $uiDark ? 'dark' : 'light';
    const display = model.display;
    return $paramCatalog.filter(choice => choice.key !== 'team').map(choice => {
      const entry = $elementCatalog.find(item => item.id === choice.element);
      const declared = entry ? (declaredParams(entry, $elementCatalog).find(item => item.key === choice.key)?.value || '') : '';
      return {
        element: choice.element,
        key: choice.key,
        names: choice.names,
        current: model?.params[choice.element]?.[choice.key] || '',
        declared,
        options: choice.names.map(name => ({
          value: name,
          label: name,
          preview: callPreview(choice.element, { x: 0, y: 0, [choice.key]: name }, map, mode, display)
        }))
      };
    });
  });

  const pitchPreview = $derived.by(() => {
    if (!pitchOpen || !model) return '';
    const map = libraryFor('', $elementCatalog);
    const mode = $uiDark ? 'dark' : 'light';
    return callPreview('pitch.full', pitchArgs({ ...pitchDraft, lines: pitchBands ? pitchDraft.lines : 0 }), map, mode, model.display, false);
  });

  const pitchPane = $derived.by(() => {
    if (!model) return [];
    const map = libraryFor('', $elementCatalog);
    const mode = $uiDark ? 'dark' : 'light';
    const view = model.display;
    const pitchPreviews: Record<string, string> = {};
    for (const style of model.pitches) {
      pitchPreviews[style.name] = callPreview('pitch.full', pitchArgs(style), map, mode, view);
    }
    return [{
      id: 'pitches',
      title: '',
      fields: [],
      pane: 'pitches' as const,
      pitches: model.pitches,
      pitch: model.pitch,
      pitchPreviews
    }];
  });

  const tabs = $derived.by(() => {
    if (!model) return [];
    const shared = settingsGroups({
      defaults: slots,
      speed: model.speed,
      display: model.display,
      inherited: null
    });
    const defaults = shared.params;
    const list = [
      { id: 'club' as const, label: 'Club', groups: [{
        id: 'club',
        title: 'Club',
        fields: [],
        pane: 'logo' as const,
        logo: model.logo
      }] },
      { id: 'params' as const, label: 'Terrain', groups: pitchPane },
      { id: 'speed' as const, label: 'Vitesses', groups: shared.speed },
      { id: 'display' as const, label: 'Affichage', groups: [...shared.display, ...defaults] },
      { id: 'styles' as const, label: 'Styles', groups: [{ id: 'styles', title: 'Styles', fields: [], pane: 'styles' as const, styles: model.styles }] }
    ];
    return list.filter(tab => tab.id === 'club' || tab.groups.some(group => group.fields.length > 0 || group.pane));
  });

  function freshName(styles: PitchStyle[], name: string): string {
    const used = new Set(styles.map(item => item.name));
    let n = 2;
    let next = `${name}-${n}`;
    while (used.has(next)) {
      n += 1;
      next = `${name}-${n}`;
    }
    return next;
  }

  function onlook(id: string, value: string) {
    const current = model;
    if (!current) return;
    if (id === 'look:pitch') {
      patch({ ...current, pitch: value });
      return;
    }
    const key = id.slice(5);
    if (key !== 'around' && key !== 'stripe' && key !== 'shade' && key !== 'ink' && key !== 'lines') return;
    if (key !== 'lines' && !value) return;
    const pitches = current.pitches.map(style => {
      if (style.name !== current.pitch) return style;
      if (key === 'lines') {
        const lines = Number(value);
        if (!Number.isInteger(lines) || lines < 0) return style;
        return { ...style, lines };
      }
      return { ...style, [key]: value };
    });
    patch({ ...current, pitches });
  }

  function onaction(id: string) {
    const current = model;
    if (!current) return;
    if (id === 'look:add') {
      const style = current.pitches.find(item => item.name === current.pitch) || current.pitches[0] || DEFAULT_PITCHES[0];
      const name = freshName(current.pitches, style.name);
      patch({ ...current, pitch: name, pitches: [...current.pitches, { ...style, name }] });
      return;
    }
    if (id === 'look:remove') {
      const pitches = current.pitches.filter(style => style.name !== current.pitch);
      const pitch = pitches[0]?.name || '';
      patch({ ...current, pitch, pitches });
    }
  }

  function blankPitch(base?: PitchStyle): PitchStyle {
    const style = base || DEFAULT_PITCHES[0];
    return { ...style, name: freshName(model?.pitches || [], style.name) };
  }

  function fitPitchPreview() {
    previewView.zoom = 1;
    previewView.x = 0;
    previewView.y = 0;
    previewZoom = 1;
    previewX = 0;
    previewY = 0;
    previewDrag = null;
  }

  function sizePitchDialog() {
    if (!browser) return;
    const dialog = document.querySelector('dialog.pitch-modal');
    if (!(dialog instanceof HTMLDialogElement) || !dialog.open) return;
    const width = Math.min(window.innerWidth - 24, 720);
    const height = Math.min(window.innerHeight - 24, 680);
    if (dialog.getBoundingClientRect().width + 1 < width) dialog.style.width = `${width}px`;
    if (dialog.getBoundingClientRect().height + 1 < height) dialog.style.height = `${height}px`;
    dialog.style.maxWidth = 'none';
    dialog.style.maxHeight = 'none';
  }

  function previewWheel(node: HTMLDivElement) {
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      if (event.ctrlKey || event.metaKey) {
        const rect = node.getBoundingClientRect();
        const cx = event.clientX - rect.left - rect.width / 2;
        const cy = event.clientY - rect.top - rect.height / 2;
        const next = Math.min(8, Math.max(1, previewView.zoom * (event.deltaY < 0 ? 1.12 : 1 / 1.12)));
        const scale = next / previewView.zoom;
        previewView.x = cx - (cx - previewView.x) * scale;
        previewView.y = cy - (cy - previewView.y) * scale;
        previewView.zoom = next;
        if (next === 1) {
          previewView.x = 0;
          previewView.y = 0;
        }
      } else if (previewView.zoom > 1) {
        let dx = event.deltaX;
        let dy = event.deltaY;
        if (event.deltaMode === 1) {
          dx *= 16;
          dy *= 16;
        } else if (event.deltaMode === 2) {
          dx *= node.clientWidth;
          dy *= node.clientHeight;
        }
        if (event.shiftKey && dx === 0) {
          dx = dy;
          dy = 0;
        }
        previewView.x -= dx;
        previewView.y -= dy;
      }
      previewZoom = previewView.zoom;
      previewX = previewView.x;
      previewY = previewView.y;
    };
    node.addEventListener('wheel', onWheel, { passive: false });
    return {
      destroy() { node.removeEventListener('wheel', onWheel); }
    };
  }

  function startPreviewDrag(event: PointerEvent) {
    if (event.target instanceof Element && event.target.closest('.pitch-fit')) return;
    if (previewView.zoom <= 1 || event.button !== 0) return;
    previewDrag = { x: event.clientX, y: event.clientY, ox: previewView.x, oy: previewView.y };
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
  }

  function movePreviewDrag(event: PointerEvent) {
    if (!previewDrag) return;
    previewView.x = previewDrag.ox + event.clientX - previewDrag.x;
    previewView.y = previewDrag.oy + event.clientY - previewDrag.y;
    previewX = previewView.x;
    previewY = previewView.y;
  }

  function endPreviewDrag() {
    previewDrag = null;
  }

  function openPitchAdd() {
    const current = model;
    if (!current) return;
    const style = current.pitches.find(item => item.name === current.pitch) || current.pitches[0];
    pitchEdit = '';
    pitchDraft = blankPitch(style);
    pitchBands = pitchDraft.lines > 0;
    if (!pitchBands) pitchDraft = { ...pitchDraft, lines: 12 };
    pitchError = '';
    fitPitchPreview();
    pitchOpen = true;
    requestAnimationFrame(() => sizePitchDialog());
  }

  function openPitchEdit(name: string) {
    const style = model?.pitches.find(item => item.name === name);
    if (!style) return;
    pitchEdit = name;
    pitchDraft = { ...style, lines: style.lines > 0 ? style.lines : 12 };
    pitchBands = style.lines > 0;
    pitchError = '';
    fitPitchPreview();
    pitchOpen = true;
    requestAnimationFrame(() => sizePitchDialog());
  }

  function savePitch() {
    const current = model;
    if (!current) return;
    const name = pitchDraft.name.trim();
    if (!/^[\w.-]+$/.test(name)) {
      pitchError = 'Le nom accepte lettres, chiffres, point et tiret.';
      return;
    }
    if (current.pitches.some(item => item.name === name && item.name !== pitchEdit)) {
      pitchError = 'Ce nom existe déjà.';
      return;
    }
    const lines = pitchBands ? Number(pitchDraft.lines) : 0;
    if (pitchBands && (!Number.isInteger(lines) || lines < 1)) {
      pitchError = 'Le nombre de bandes est un entier positif.';
      return;
    }
    const next = { ...pitchDraft, name, lines };
    const pitches = pitchEdit
      ? current.pitches.map(item => item.name === pitchEdit ? next : item)
      : [...current.pitches, next];
    const pitch = !pitchEdit || current.pitch === pitchEdit ? name : current.pitch;
    patch({ ...current, pitch, pitches });
    pitchOpen = false;
  }

  function selectPitch(name: string) {
    if (!model) return;
    patch({ ...model, pitch: name });
  }

  function removePitch(name: string) {
    if (!model) return;
    const pitches = model.pitches.filter(style => style.name !== name);
    const pitch = model.pitch === name ? (pitches[0]?.name || '') : model.pitch;
    patch({ ...model, pitch, pitches });
  }

  function onfield(id: string, value: string) {
    if (!model) return;
    if (id === 'club:logo') {
      patch({ ...model, logo: value.trim() });
      return;
    }
    if (id.startsWith('look:')) {
      onlook(id, value);
      return;
    }
    if (id.startsWith('default:')) {
      const rest = id.slice(8);
      const cut = rest.lastIndexOf(':');
      if (cut <= 0) return;
      const element = rest.slice(0, cut);
      const key = rest.slice(cut + 1);
      const params = { ...model.params, [element]: { ...model.params[element] } };
      if (value) params[element][key] = value;
      else delete params[element][key];
      if (!Object.keys(params[element]).length) delete params[element];
      patch({ ...model, params });
      return;
    }
    if (id.startsWith('speed:')) {
      const key = id.slice(6);
      if (key !== 'run' && key !== 'dribble' && key !== 'pass' && key !== 'shoot') return;
      const number = Number(value);
      if (!Number.isFinite(number) || number <= 0) return;
      patch({ ...model, speed: { ...model.speed, [key]: number } });
      return;
    }
    if (id === 'display:width' || id === 'display:height') {
      const number = Number(value);
      if (!Number.isFinite(number) || number < 1) return;
      const key = id === 'display:width' ? 'width' : 'height';
      patch({ ...model, display: { ...model.display, [key]: number } });
    }
  }

  function onstyles(styles: ShapeStyle[]) {
    if (!model) return;
    patch({ ...model, styles });
  }

  function setLogo(value: string) {
    if (!model) return;
    patch({ ...model, logo: value.trim() });
  }

  async function saveLogo(file: File) {
    if (!model) return;
    if (!file.type.startsWith('image/')) {
      fault = 'Choisis une image.';
      return;
    }
    const bytes = await jpegBytes(file);
    if (!bytes || bytes.length > 2 * 1024 * 1024) {
      fault = bytes ? 'Image trop lourde.' : 'Image impossible à enregistrer.';
      return;
    }
    try {
      const response = await fetch('/api/settings/logo', {
        method: 'PUT',
        headers: { 'content-type': 'image/jpeg' },
        body: new Blob([bytes], { type: 'image/jpeg' })
      });
      if (!response.ok) {
        fault = 'Image impossible à enregistrer.';
        return;
      }
      patch({ ...model, logo: 'club-logo.jpg' });
    } catch {
      fault = 'Image impossible à enregistrer.';
    }
  }

  async function save(): Promise<boolean> {
    if (saving) return false;
    const parsed = read(yaml);
    if (!parsed) {
      fault = faultOf(yaml);
      return false;
    }
    saving = true;
    fault = '';
    const body = formatSettings(parsed);
    try {
      const response = await fetch('/api/settings', {
        method: 'PUT',
        headers: { 'content-type': 'text/yaml' },
        body
      });
      if (!response.ok) {
        fault = 'Enregistrement impossible.';
        return false;
      }
      yamlDisk = body;
      yaml = body;
      model = parsed;
      replaceSettings(parsed);
      return true;
    } catch {
      fault = 'Enregistrement impossible.';
      return false;
    } finally {
      saving = false;
    }
  }

  function discard() {
    adopt(yamlDisk);
  }

  async function close() {
    if (!(await confirmLeaveEditors(gate))) return;
    hideSettings();
  }

  const gate: EditorGate = { dirty: () => dirty, save, discard };

  onMount(() => {
    const stop = registerEditorGate(gate);
    let cancel = false;
    void (async () => {
      try {
        const response = await fetch('/api/settings?raw=1');
        if (cancel) return;
        if (!response.ok) {
          fault = 'Pas de fichier de paramètres.';
          return;
        }
        yamlDisk = await response.text();
        adopt(yamlDisk);
        const libraryResponse = await fetch('/api/schema?part=library', { cache: 'no-store' });
        if (!cancel && libraryResponse.ok) {
          const body = await libraryResponse.json() as { library?: LibraryEntry[] };
          const library = Array.isArray(body.library) ? body.library : [];
          const choices = library.flatMap(entry => {
            const own = (entry.doc.parameters || []).some(item => item && typeof item === 'object' && !Array.isArray(item) && Object.keys(item).length > 0);
            if (!own) return [];
            const rows = paramChoices(entry, library).filter(choice => choice.key !== 'team').map(choice => ({ element: entry.id, key: choice.key, names: choice.names }));
            if (entry.id === 'equipement.ball' && !rows.some(item => item.key === 'color') && declaredParams(entry, library).some(item => item.key === 'color')) {
              rows.push({ element: entry.id, key: 'color', names: [] });
            }
            return rows;
          });
          publishSettings(choices, library);
        }
        loaded = true;
      } catch {
        if (!cancel) fault = 'Lecture impossible.';
      }
    })();
    return () => {
      cancel = true;
      stop();
    };
  });

  $effect(() => {
    if (view === 'schema' || !loaded) return;
    const node = host;
    if (!node) return;
    const initial = untrack(() => yaml);
    let cancel = false;
    let editor: SettingsEditorHandle | null = null;
    void (async () => {
      const monaco = await import('$lib/schema/monaco');
      if (cancel) return;
      editor = monaco.mountYaml(node, initial, [], (text) => adopt(text), 'file:///settings/settings.yaml') as SettingsEditorHandle;
      yamlEditor = editor;
      refreshHistory();
    })();
    return () => {
      cancel = true;
      editor?.getModel()?.dispose();
      editor?.dispose();
      if (yamlEditor === editor) yamlEditor = null;
      history = { undo: false, redo: false };
    };
  });

  $effect(() => {
    const text = yaml;
    const editor = yamlEditor;
    if (!editor || editor.getValue() === text) return;
    const model = editor.getModel();
    if (!model) {
      editor.setValue(text);
      refreshHistory();
      return;
    }
    editor.pushUndoStop();
    editor.executeEdits('settings', [{ range: model.getFullModelRange(), text }]);
    editor.pushUndoStop();
    refreshHistory();
  });

  $effect(() => {
    if (view === 'schema') return;
    yamlEditor?.layout();
  });
</script>

<div class="desk flex h-full min-h-0 flex-col">
  <Tabs class="shrink-0" classes={{ content: 'mt-4 min-h-0 flex-1 overflow-auto bg-transparent p-0' }}>
    <TabItem open>
      {#snippet titleSlot()}
        <span class="inline-flex items-center gap-2"><AdjustmentsHorizontalOutline class="h-4 w-4" />Affichage</span>
      {/snippet}
  <div class="h-full min-h-0">
  <EditorFrame
    caption="Paramètres"
    unsaved={dirty}
    status={fault}
    alarm={Boolean(fault)}
    yaml={view !== 'schema'}
    schema={view !== 'raw'}
    schemaLabel="Propriétés"
    onyaml={() => showPane(view === 'both' ? 'schema' : 'both')}
    onschema={() => showPane(view === 'both' ? 'raw' : 'both')}
    onsave={() => { void save(); }}
    onclose={() => { void close(); }}
    canSave={dirty && loaded && $canEdit}
    {saving}
    {filled}
    onfill={toggleFill}
    onundo={undoYaml}
    onredo={redoYaml}
    canUndo={history.undo}
    canRedo={history.redo}
    split="settings"
  >
    {#snippet left()}
      <div class="monaco" bind:this={host}></div>
    {/snippet}
    {#snippet right()}
      {#if model}
        <SchemaInspector
          title=""
          {tabs}
          focus="settings"
          onfield={(id, value) => onfield(id, value)}
          onaction={onaction}
          onstyles={onstyles}
          onlogo={setLogo}
          onlogofile={saveLogo}
          onpitch={selectPitch}
          onpitchedit={openPitchEdit}
          onpitchadd={openPitchAdd}
          onpitchremove={removePitch}
        />
      {/if}
    {/snippet}
  </EditorFrame>
  </div>
    </TabItem>
    {#if $accountAdmin}
    <TabItem>
      {#snippet titleSlot()}
        <span class="inline-flex items-center gap-2"><LayersOutline class="h-4 w-4" />Composants</span>
      {/snippet}
      <div class="mb-4 flex items-center gap-2">
        {#if family}
          <Button color="alternative" size="sm" onclick={() => { family = ''; }}>Composants</Button>
          <span class="text-sm">{familyLabel(family)}</span>
        {:else}
          <span class="text-sm">Familles</span>
        {/if}
      </div>
      <ElementGallery items={(family ? componentItems() : $libraryItems.filter(item => item.kind === 'folder' && item.path.split('/').length === 2)).map(item => ({ ...item, name: family ? item.name : familyLabel(item.name) }))} onopen={openComponent} />
    </TabItem>
    {/if}
    {#if $accountAdmin}
      <TabItem>
        {#snippet titleSlot()}
          <span class="inline-flex items-center gap-2"><UsersGroupOutline class="h-4 w-4" />Coachs</span>
        {/snippet}
        <P size="sm">Un coach rassemble sa saison et ses procédés. La connexion reprend son nom.</P>
        <div class="mt-4 mb-3 flex justify-end gap-2">
          <Button class="bar-icon" color="alternative" title="Nouveau" aria-label="Nouveau" onclick={openCreateCoach}><PlusOutline class="h-4 w-4" /></Button>
        </div>
        <Table>
          <TableHead>
            <TableHeadCell>Coach</TableHeadCell>
            <TableHeadCell class="w-16"><span class="sr-only">Actions</span></TableHeadCell>
          </TableHead>
          <TableBody>
            {#each $directory as person (person.id)}
              <TableBodyRow>
                <TableBodyCell class="font-medium">
                  <span class="inline-flex items-center gap-2">
                    <span class="inline-flex h-7 w-7 items-center justify-center overflow-hidden rounded-full text-xs font-semibold" style:background-color={person.color || DEFAULT_AVATAR_COLOR} style:color={avatarInk(person.color || DEFAULT_AVATAR_COLOR)}>
                      {coachInitial(person.name)}
                    </span>
                    {person.name} <span class="font-normal text-body">({person.id})</span>
                  </span>
                </TableBodyCell>
                <TableBodyCell class="text-end">
                  <CoachMenu name={person.name} canDelete={$directory.length > 1} onEdit={() => openEditCoach(person)} onDelete={() => openDeleteCoach(person)} />
                </TableBodyCell>
              </TableBodyRow>
            {/each}
          </TableBody>
        </Table>
      </TabItem>
    {/if}
  </Tabs>
</div>

<Modal bind:open={pitchOpen} title={pitchEdit ? 'Modifier le style' : 'Ajouter un style'} size="md" class="pitch-modal" classes={{ close: 'hidden' }}>
  <div class="pitch-edit">
    <div class="pitch-form">
      <label class="pitch-row">
        <span>Nom</span>
        <Input class="pitch-name" autocomplete="off" spellcheck="false" bind:value={pitchDraft.name} />
      </label>
      <PitchForm
        value={pitchDraft}
        bands={pitchBands}
        onchange={(patch) => { pitchDraft = { ...pitchDraft, ...patch }; }}
        onbands={(on) => {
          pitchBands = on;
          if (on && !(pitchDraft.lines > 0)) pitchDraft = { ...pitchDraft, lines: 12 };
        }}
      />
      {#if pitchError}<Alert color="red" class="mt-3">{pitchError}</Alert>{/if}
    </div>
    <div
      class="pitch-preview"
      role="img"
      aria-label="Aperçu du terrain"
      style:background={pitchDraft.around}
      use:previewWheel
      onpointerdown={startPreviewDrag}
      onpointermove={movePreviewDrag}
      onpointerup={endPreviewDrag}
      onpointercancel={endPreviewDrag}
    >
      <div class="pitch-stage" style:transform={`translate(${previewX}px, ${previewY}px) scale(${previewZoom})`}>
        {#if pitchPreview}{@html pitchPreview}{/if}
      </div>
      <button
        type="button"
        class="pitch-fit"
        aria-pressed={previewZoom === 1 && previewX === 0 && previewY === 0}
        title="Voir tout le terrain"
        aria-label="Fit"
        onpointerdown={(event) => event.stopPropagation()}
        onclick={fitPitchPreview}
      >Fit</button>
    </div>
  </div>
  {#snippet footer()}
    <div class="pitch-footer">
      <Button class="bar-icon" color="alternative" title="Annuler" aria-label="Annuler" onclick={() => { pitchOpen = false; }}><CloseOutline class="h-4 w-4" /></Button>
      <Button class="bar-icon" title="Enregistrer" aria-label="Enregistrer" onclick={savePitch}><CheckOutline class="h-4 w-4" /></Button>
    </div>
  {/snippet}
</Modal>

<Modal bind:open={coachOpen} title="Nouveau coach" size="md" outsideclose>
  <Label>Identifiant
    <Input class="mt-1" autocomplete="off" bind:value={coachSlug} placeholder="ex. marie" />
  </Label>
  <Label class="mt-4">Nom
    <Input class="mt-1" autocomplete="off" bind:value={coachName} placeholder="Marie Dupont" />
  </Label>
  <Helper class="mt-2">Mot de passe initial : double initiale de l’identifiant (marie → mm).</Helper>
  {#if coachError}<Alert color="red" class="mt-4">{coachError}</Alert>{/if}
  <div class="mt-4 flex justify-end gap-2">
    <Button class="bar-icon" color="alternative" title="Annuler" aria-label="Annuler" onclick={() => { coachOpen = false; }}><CloseOutline class="h-4 w-4" /></Button>
    <Button class="bar-icon" title="Créer" aria-label="Créer" disabled={coachBusy || !coachSlug.trim()} onclick={() => { void submitCreateCoach(); }}><PlusOutline class="h-4 w-4" /></Button>
  </div>
</Modal>

<Modal bind:open={editOpen} title="Modifier le coach" size="md" outsideclose>
  <Label>Identifiant
    <Input class="mt-1" autocomplete="off" spellcheck="false" bind:value={editSlug} aria-label="Identifiant du coach" />
  </Label>
  <Helper class="mt-2">Dossier data/users/{editSlug.trim().toLocaleLowerCase('fr') || '…'}. Le changer renomme ce dossier. Minuscules, chiffres et tirets.</Helper>
  <Label class="mt-4">Nom
    <Input class="mt-1" bind:value={editName} aria-label="Nom du coach" />
  </Label>
  <Label class="mt-4">Mot de passe
    <Input class="mt-1" type="password" autocomplete="new-password" placeholder="inchangé" bind:value={editPassword} />
  </Label>
  <div class="mt-4 flex items-center gap-3">
    <span class="inline-flex h-10 w-10 items-center justify-center rounded-full text-sm font-semibold" style:background-color={editColor} style:color={avatarInk(editColor)}>{coachInitial(editName)}</span>
    <Label>Couleur
      <span class="mt-1 inline-flex">
        <ColorPick value={editColor} label="Couleur de l’icône" onpick={(color) => { editColor = color || DEFAULT_AVATAR_COLOR; }} />
      </span>
    </Label>
  </div>
  <Helper class="mt-2">La couleur s’affiche sur l’icône de connexion.</Helper>
  <label class="mt-4 flex items-center gap-2 text-sm">
    <input type="checkbox" bind:checked={editAdmin} />
    Administrateur
  </label>
  {#if editError}<Alert color="red" class="mt-4">{editError}</Alert>{/if}
  <div class="mt-4 flex justify-end gap-2">
    <Button class="bar-icon" color="alternative" title="Annuler" aria-label="Annuler" onclick={() => { editOpen = false; }}><CloseOutline class="h-4 w-4" /></Button>
    <Button class="bar-icon" title="Enregistrer" aria-label="Enregistrer" disabled={editBusy || !editName.trim() || !editSlug.trim()} onclick={() => { void submitEditCoach(); }}><CheckOutline class="h-4 w-4" /></Button>
  </div>
</Modal>

<Modal bind:open={deleteOpen} title="Supprimer le coach" size="md" outsideclose>
  <P>Supprimer le coach {deleteTarget?.name} ? Sa saison et ses procédés sont effacés.</P>
  {#if deleteError}<Alert color="red" class="mt-4">{deleteError}</Alert>{/if}
  <div class="mt-4 flex justify-end gap-2">
    <Button class="bar-icon" color="alternative" title="Annuler" aria-label="Annuler" onclick={() => { deleteOpen = false; }}><CloseOutline class="h-4 w-4" /></Button>
    <Button class="bar-icon" color="danger" title="Supprimer" aria-label="Supprimer" disabled={editBusy} onclick={() => { void submitDeleteCoach(); }}><TrashBinOutline class="h-4 w-4" /></Button>
  </div>
</Modal>

<style>
  .desk { height: 100%; min-height: 0; }
  .monaco { height: 100%; min-width: 0; min-height: 0; }
  :global(.pitch-modal) { max-width: none; }
  :global(.pitch-modal [data-part="body"]) {
    display: flex;
    flex-direction: column;
    min-height: 0;
    overflow: hidden;
  }
  :global(.pitch-modal [data-part="close"]),
  :global(.pitch-modal .fc-dialog-max) { display: none; }
  :global(.pitch-modal [data-part="footer"]) {
    margin: 0;
    padding: 0.75rem 1rem 0.9rem;
    border-top: 1px solid var(--color-default);
  }
  .pitch-footer {
    display: flex;
    justify-content: flex-end;
    gap: 0.5rem;
    width: 100%;
  }
  .pitch-edit {
    display: grid;
    grid-template-columns: minmax(12.5rem, 15rem) minmax(0, 1fr);
    gap: 0.85rem;
    align-items: stretch;
    width: 100%;
    height: 100%;
    min-height: 0;
  }
  .pitch-form { min-width: 0; }
  .pitch-row, .pitch-check {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.6rem;
    margin-top: 0.5rem;
    font-size: 0.85rem;
  }
  .pitch-check {
    justify-content: flex-start;
    margin-top: 0.9rem;
  }
  .pitch-form :global(.pitch-name) { width: 8.4rem; }
  .pitch-form :global(.pitch-count) { width: 4.2rem; }
  .pitch-group {
    margin: 0.3rem 0 0.15rem 0.7rem;
    padding: 0.15rem 0.55rem 0.45rem;
    border: 1px solid var(--color-default);
    border-radius: 8px;
    background: var(--color-neutral-primary-soft);
  }
  .pitch-preview {
    position: relative;
    display: flex;
    align-items: center;
    justify-content: center;
    width: 100%;
    min-width: 18rem;
    min-height: 0;
    height: 100%;
    padding: 0.9rem 1.7rem;
    border: 1px solid var(--color-default);
    border-radius: 8px;
    overflow: hidden;
    touch-action: none;
  }
  .pitch-stage {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 100%;
    height: 100%;
    transform-origin: center center;
  }
  .pitch-preview :global(svg) {
    display: block;
    width: auto;
    height: 100%;
    max-width: 100%;
  }
  .pitch-fit {
    position: absolute;
    top: 0.45rem;
    right: 0.45rem;
    z-index: 1;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    height: 1.9rem;
    border: 1px solid color-mix(in srgb, var(--color-heading) 12%, transparent);
    border-radius: 999px;
    background: rgba(255, 255, 255, 0.94);
    padding: 0 0.8rem;
    color: #14532d;
    font-size: 0.75rem;
    font-weight: 600;
    letter-spacing: 0.01em;
    line-height: 1;
    box-shadow: 0 1px 2px rgba(15, 23, 42, 0.08);
    cursor: pointer;
    transition: transform 0.12s ease, box-shadow 0.12s ease, border-color 0.12s ease;
  }
  .pitch-fit:hover {
    border-color: #166534;
    box-shadow: 0 4px 10px rgba(15, 23, 42, 0.12);
    transform: translateY(-1px);
  }
  .pitch-fit[aria-pressed='true'] {
    border-color: #166534;
    background: #dcfce7;
  }
  @media (max-width: 720px) {
    .pitch-edit { grid-template-columns: 1fr; }
    .pitch-preview { width: 100%; height: 22rem; min-height: 22rem; min-width: 0; }
  }
</style>
