<script lang="ts">
  import { onMount } from 'svelte';
  import { browser } from '$app/environment';
  import { get } from 'svelte/store';
  import { registerEditorGate } from '$lib/workspace/editorLeave';
  import { refreshLibrary } from '$lib/schema/preview';
  import type { LibraryEntry } from '$lib/schema/types';
  import { libraryDraft, openNavItem, rememberLibraryFile } from '$lib/workspace/state';
  import { accountAdmin } from '$lib/workspace/profiles';
  import { elementRel } from '$lib/workspace/catalog';
  import { dottedId } from '$lib/schema/scene';
  import SchemaEditor from './SchemaEditor.svelte';

  let { file }: { file: string } = $props();
  const elementId = $derived.by(() => {
    const rel = elementRel(file);
    const found = library.find(item => item.file === rel);
    return found?.id || dottedId(file.split('/').pop() || '');
  });

  let yaml = $state('');
  let yamlDisk = $state('');
  let library = $state<LibraryEntry[]>([]);
  let error = $state('');
  let status = $state('');
  let loaded = $state(false);
  let saving = $state(false);
  const VIEW_KEY = 'fctactics.schema.view';
  type SchemaView = 'raw' | 'schema' | 'both';

  function storedView(): SchemaView {
    if (!browser) return 'schema';
    try {
      const value = sessionStorage.getItem(VIEW_KEY);
      return value === 'raw' || value === 'both' ? value : 'schema';
    } catch {
      return 'schema';
    }
  }

  let view = $state<SchemaView>(storedView());

  function showPane(next: SchemaView) {
    view = next;
    try { sessionStorage.setItem(VIEW_KEY, next); } catch { /* quota */ }
  }

  function canon(text: string): string {
    return text.replace(/\r\n/g, '\n').replace(/\n+$/, '');
  }

  const dirty = $derived(loaded && canon(yaml) !== canon(yamlDisk));

  function onYaml(text: string) {
    yaml = text;
  }

  async function load() {
    loaded = false;
    error = '';
    refreshLibrary();
    const draft = get(libraryDraft);
    if (draft && draft.path === file) {
      const response = await fetch('/api/schema?part=library');
      const body = await response.json() as { library?: LibraryEntry[] };
      library = body.library || [];
      yaml = draft.source;
      yamlDisk = '';
      loaded = true;
      status = '';
      return;
    }
    const response = await fetch(`/api/elements?file=${encodeURIComponent(file)}`);
    const body = await response.json() as { source?: string; library?: LibraryEntry[]; error?: string };
    if (!response.ok) {
      error = body.error || 'Lecture impossible';
      return;
    }
    library = body.library || [];
    yaml = yamlDisk = body.source || '';
    loaded = true;
    status = '';
  }

  let epoch = 0;
  let tail: Promise<boolean> = Promise.resolve(true);

  function discard() {
    epoch += 1;
    yaml = yamlDisk;
  }

  async function write(): Promise<boolean> {
    const token = epoch;
    if (!loaded || token !== epoch || canon(yaml) === canon(yamlDisk)) return true;
    if (!$accountAdmin) {
      status = 'Réservé à l’administrateur';
      return false;
    }
    const snapshot = yaml;
    const next = snapshot.replace(/\r\n/g, '\n').replace(/\n+$/, '') + '\n';
    saving = true;
    status = 'Enregistrement…';
    try {
      const response = await fetch('/api/elements', {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ file, source: next })
      });
      if (token !== epoch) return true;
      if (!response.ok) {
        status = 'Échec de l’enregistrement';
        return false;
      }
      if (yaml === snapshot) yamlDisk = snapshot;
      rememberLibraryFile(file);
      refreshLibrary();
      status = 'Enregistré';
      return true;
    } catch {
      if (token !== epoch) return true;
      status = 'Échec de l’enregistrement';
      return false;
    } finally {
      saving = false;
    }
  }

  function save(): Promise<boolean> {
    const run = tail.then(write, write);
    tail = run.then(() => true, () => false);
    return run;
  }

  function close() {
    const parent = elementRel(file).split('/').slice(0, -1).join('/');
    void openNavItem(parent);
  }

  onMount(() => {
    const stop = registerEditorGate({ dirty: () => dirty, save, discard });
    void load();
    return stop;
  });
</script>

<div class="flex h-full min-h-0 flex-col">
  {#if error}<p class="text-sm text-red-700">{error}</p>{/if}
  <div class="min-h-0 flex-1">
    <SchemaEditor
      source={yaml}
      {library}
      {loaded}
      {elementId}
      element
      pane={view}
      chrome={`yaml:${file}`}
      onpane={showPane}
      caption={file.split('/').pop() || ''}
      unsaved={dirty}
      status={status !== 'Enregistré' ? status : ''}
      {saving}
      canSave={dirty && $accountAdmin}
      onsave={() => { void save(); }}
      onclose={close}
      onchange={onYaml}
    />
  </div>
</div>
