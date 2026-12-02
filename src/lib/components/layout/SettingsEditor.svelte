<script lang="ts">
  import { browser } from '$app/environment';
  import { onMount, untrack } from 'svelte';
  import { get } from 'svelte/store';
  import { parse } from 'yaml';
  import { declaredParams } from '$lib/schema/parameters';
  import { callPreview, libraryFor } from '$lib/schema/scene';
  import { settingsGroups } from '$lib/schema/settingsInspector';
  import type { ShapeStyle } from '$lib/schema/shapeStyle';
  import {
    elementCatalog,
    formatSettings,
    paramCatalog,
    readSettings,
    replaceSettings,
    settingsPage,
    type AppSettings,
    type ToolbarCategory
  } from '$lib/schema/viewStyles';
  import { schemaFill, setPageWide, uiDark } from '$lib/schema/chrome';
  import EditorFrame from './EditorFrame.svelte';
  import { registerEditorGate, confirmLeaveEditors, type EditorGate } from '$lib/workspace/editorLeave';
  import SchemaInspector from './SchemaInspector.svelte';
  import ToolbarPane from './ToolbarPane.svelte';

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
  let filled = $state(false);
  let priorFill = false;
  let host = $state<HTMLDivElement | null>(null);
  let yamlEditor: { getValue(): string; setValue(value: string): void; layout(): void; dispose(): void; getModel(): { dispose(): void } | null } | null = null;

  function showPane(next: SettingsView) {
    view = next;
    try { sessionStorage.setItem(VIEW_KEY, view); } catch { /* quota */ }
  }

  function toggleFill() {
    filled = !filled;
    if (filled) setPageWide(false);
    schemaFill.set(filled);
  }

  function canon(text: string): string {
    return text.replace(/\r\n/g, '\n').replace(/\n+$/, '');
  }

  const dirty = $derived(loaded && canon(yaml) !== canon(yamlDisk));

  function read(text: string): AppSettings | null {
    try { return readSettings(parse(text)); } catch { return null; }
  }

  function adopt(text: string) {
    const parsed = read(text);
    yaml = text;
    if (!parsed) {
      fault = 'Réglages illisibles.';
      return;
    }
    fault = '';
    model = parsed;
  }

  function patch(next: AppSettings) {
    model = next;
    fault = '';
    yaml = formatSettings(next);
  }

  const slots = $derived.by(() => {
    if (!model) return [];
    const map = libraryFor('', $elementCatalog);
    const mode = $uiDark ? 'dark' : 'light';
    const thumb = { ppm: 0, pixels: 36, rules: model.visibility.thumb };
    return $paramCatalog.map(choice => {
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
          preview: callPreview(choice.element, { x: 0, y: 0, [choice.key]: name }, map, mode, thumb)
        }))
      };
    });
  });

  const tabs = $derived.by(() => {
    if (!model) return [];
    const shared = settingsGroups({
      defaults: slots,
      speed: model.speed,
      visibility: model.visibility,
      inherited: null
    });
    const list = [
      { id: 'params' as const, label: 'Paramètres', groups: shared.params },
      { id: 'speed' as const, label: 'Vitesses', groups: shared.speed },
      { id: 'visibility' as const, label: 'Lisibilité', groups: shared.visibility },
      { id: 'styles' as const, label: 'Styles', groups: [{ id: 'styles', title: 'Styles', fields: [], pane: 'styles' as const, styles: model.styles }] },
      { id: 'toolbar' as const, label: 'Barre d’éléments', groups: [{ id: 'toolbar', title: 'Barre', fields: [], pane: undefined }] }
    ];
    return list.filter(tab => tab.id === 'toolbar' || tab.groups.some(group => group.fields.length > 0 || group.pane));
  });

  function onfield(id: string, value: string) {
    if (!model) return;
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
    if (id.startsWith('visibility:')) {
      const parts = id.split(':');
      const surface = parts[1];
      const key = parts[2];
      if ((surface !== 'schema' && surface !== 'thumb' && surface !== 'print') || (key !== 'line' && key !== 'text' && key !== 'token')) return;
      const number = Number(value);
      if (!Number.isFinite(number) || number <= 0) return;
      const floor = { ...model.visibility[surface], [key]: number };
      patch({ ...model, visibility: { ...model.visibility, [surface]: floor } });
    }
  }

  function onstyles(styles: ShapeStyle[]) {
    if (!model) return;
    patch({ ...model, styles });
  }

  function setToolbar(toolbar: ToolbarCategory[]) {
    if (!model) return;
    patch({ ...model, toolbar });
  }

  async function save(): Promise<boolean> {
    if (saving) return false;
    const parsed = read(yaml);
    if (!parsed) {
      fault = 'Réglages illisibles.';
      return false;
    }
    saving = true;
    fault = '';
    const body = yaml.endsWith('\n') ? yaml : `${yaml}\n`;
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
    settingsPage.set(false);
  }

  const gate: EditorGate = { dirty: () => dirty, save, discard };

  onMount(() => {
    priorFill = get(schemaFill);
    filled = priorFill;
    const stop = registerEditorGate(gate);
    let cancel = false;
    void (async () => {
      try {
        const response = await fetch('/api/settings?raw=1');
        if (cancel) return;
        if (!response.ok) {
          fault = 'Pas de fichier de réglages.';
          return;
        }
        yamlDisk = await response.text();
        adopt(yamlDisk);
        loaded = true;
      } catch {
        if (!cancel) fault = 'Lecture impossible.';
      }
    })();
    return () => {
      schemaFill.set(priorFill);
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
    let editor: typeof yamlEditor = null;
    void (async () => {
      const monaco = await import('$lib/schema/monaco');
      if (cancel) return;
      editor = monaco.mountYaml(node, initial, [], (text) => adopt(text), 'file:///settings/settings.yaml');
      yamlEditor = editor;
    })();
    return () => {
      cancel = true;
      editor?.getModel()?.dispose();
      editor?.dispose();
      if (yamlEditor === editor) yamlEditor = null;
    };
  });

  $effect(() => {
    const text = yaml;
    const editor = yamlEditor;
    if (!editor || editor.getValue() === text) return;
    editor.setValue(text);
  });

  $effect(() => {
    if (view === 'schema') return;
    yamlEditor?.layout();
  });
</script>

<div class="desk">
  <EditorFrame
    caption="Réglages"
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
    canSave={dirty && loaded}
    {saving}
    {filled}
    onfill={toggleFill}
    split="settings"
  >
    {#snippet left()}
      <div class="monaco" bind:this={host}></div>
    {/snippet}
    {#snippet right()}
      {#if model}
        <SchemaInspector
          title="Réglages"
          {tabs}
          focus="settings"
          onfield={(id, value) => onfield(id, value)}
          onstyles={onstyles}
        >
          {#snippet toolbar()}
            <ToolbarPane categories={model?.toolbar || []} library={$elementCatalog} onchange={setToolbar} />
          {/snippet}
        </SchemaInspector>
      {/if}
    {/snippet}
  </EditorFrame>
</div>

<style>
  .desk { height: 100%; min-height: 0; }
  .monaco { height: 100%; min-width: 0; min-height: 0; }
</style>
