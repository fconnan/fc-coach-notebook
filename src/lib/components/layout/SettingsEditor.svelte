<script lang="ts">
  import { browser } from '$app/environment';
  import { onMount, untrack } from 'svelte';
  import { parse } from 'yaml';
  import { declaredParams } from '$lib/schema/parameters';
  import { callPreview, libraryFor } from '$lib/schema/scene';
  import { settingsGroups } from '$lib/schema/settingsInspector';
  import type { ShapeStyle } from '$lib/schema/shapeStyle';
  import {
    DEFAULT_PITCHES,
    elementCatalog,
    formatSettings,
    paramCatalog,
    pitchArgs,
    palette,
    readSettings,
    replaceSettings,
    storePalette,
    type AppSettings,
    type PitchStyle,
    type ToolbarCategory
  } from '$lib/schema/viewStyles';
  import { attachViewChrome, detachViewChrome, setViewFill, uiDark } from '$lib/schema/chrome';
import EditorFrame from './EditorFrame.svelte';
import ElementGallery from './ElementGallery.svelte';
import { registerEditorGate, confirmLeaveEditors, confirmRefreshLoss, editorsDirty, permitUnload, type EditorGate } from '$lib/workspace/editorLeave';
import { elementRel, familyLabel, type LibraryItem } from '$lib/workspace/catalog';
import { chooseWorkspaceSource, folderLabel, hideSettings, libraryItems, openDoor, openNavItem, pickWorkspace, refreshWorkspace, workspaceSource } from '$lib/workspace/state';
import { accountAdmin, avatarInk, canEdit, coachInitial, createCoach, DEFAULT_AVATAR_COLOR, deleteCoach, directory, updateCoach, type CoachCard } from '$lib/workspace/profiles';
import { Alert, Button, Helper, Input, Label, Modal, P, Table, TableBody, TableBodyCell, TableBodyRow, TableHead, TableHeadCell, TabItem, Tabs } from 'flowbite-svelte';
import { AdjustmentsHorizontalOutline, CheckOutline, CloseOutline, FolderOutline, LayersOutline, PlusOutline, TrashBinOutline, UsersGroupOutline } from 'flowbite-svelte-icons';
  import SchemaInspector from './SchemaInspector.svelte';
  import ToolbarPane from './ToolbarPane.svelte';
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

  async function reloadWorkspace() {
    const dirtyEditors = editorsDirty();
    if (dirtyEditors && !(await confirmRefreshLoss())) return;
    if (dirtyEditors) {
      permitUnload();
      location.reload();
      return;
    }
    await refreshWorkspace();
  }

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
      if (!value || typeof value !== 'object' || Array.isArray(value)) return 'Réglages illisibles : le fichier n’est pas un objet YAML.';
      return 'Réglages illisibles : une clé ou une valeur n’est pas reconnue.';
    } catch (error) {
      return `Réglages illisibles : ${error instanceof Error ? error.message : 'YAML invalide'}.`;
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

  const pitchBoard = $derived.by(() => {
    if (!model) return undefined;
    const map = libraryFor('', $elementCatalog);
    const mode = $uiDark ? 'dark' : 'light';
    const view = model.display;
    return {
      styles: model.pitches,
      current: model.pitch,
      edit: true,
      fallback: model.pitch,
      options: model.pitches.map(style => ({
        value: style.name,
        label: style.name,
        preview: callPreview('pitch.rect', pitchArgs(style), map, mode, view)
      }))
    };
  });

  const tabs = $derived.by(() => {
    if (!model) return [];
    const shared = settingsGroups({
      defaults: slots,
      speed: model.speed,
      display: model.display,
      inherited: null,
      pitch: pitchBoard
    });
    const list = [
      { id: 'club' as const, label: 'Club', groups: [{
        id: 'club',
        title: 'Club',
        fields: [{ id: 'club:logo', label: 'Logo', kind: 'text' as const, value: model.logo, wide: true, placeholder: 'Adresse de l’image' }]
      }] },
      { id: 'params' as const, label: 'Paramètres', groups: shared.params },
      { id: 'speed' as const, label: 'Vitesses', groups: shared.speed },
      { id: 'display' as const, label: 'Affichage', groups: shared.display },
      { id: 'styles' as const, label: 'Styles', groups: [{ id: 'styles', title: 'Styles', fields: [], pane: 'styles' as const, styles: model.styles }] },
      { id: 'toolbar' as const, label: 'Barre d’éléments', groups: [{ id: 'toolbar', title: 'Barre', fields: [], pane: undefined }] }
    ];
    return list.filter(tab => tab.id === 'toolbar' || tab.id === 'club' || tab.groups.some(group => group.fields.length > 0 || group.pane));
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
    if (!model) return;
    if (id === 'look:pitch') {
      patch({ ...model, pitch: value });
      return;
    }
    const key = id.slice(5);
    if (key !== 'around' && key !== 'stripe' && key !== 'shade' && key !== 'ink' && key !== 'lines') return;
    if (key !== 'lines' && !value) return;
    const pitches = model.pitches.map(style => {
      if (style.name !== model.pitch) return style;
      if (key === 'lines') {
        const lines = Math.round(Number(value));
        if (!Number.isFinite(lines) || lines < 0) return style;
        return { ...style, lines };
      }
      return { ...style, [key]: value };
    });
    patch({ ...model, pitches });
  }

  function onaction(id: string) {
    if (!model) return;
    if (id === 'look:add') {
      const current = model.pitches.find(style => style.name === model.pitch) || model.pitches[0] || DEFAULT_PITCHES[0];
      const name = freshName(model.pitches, current.name);
      patch({ ...model, pitch: name, pitches: [...model.pitches, { ...current, name }] });
      return;
    }
    if (id === 'look:remove') {
      const pitches = model.pitches.filter(style => style.name !== model.pitch);
      const pitch = pitches[0]?.name || '';
      patch({ ...model, pitch, pitches });
    }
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

  async function setToolbar(toolbar: ToolbarCategory[]) {
    const ok = await storePalette(toolbar);
    if (!ok) fault = 'Palette commune illisible.';
    else if (fault === 'Palette commune illisible.') fault = '';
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
          title="Réglages"
          {tabs}
          focus="settings"
          onfield={(id, value) => onfield(id, value)}
          onaction={onaction}
          onstyles={onstyles}
        >
          {#snippet toolbar()}
            <p class="mb-3 text-sm text-gray-500 dark:text-gray-400">Palette commune à tous les coaches.</p>
            <ToolbarPane categories={$palette} library={$elementCatalog} onchange={setToolbar} />
          {/snippet}
        </SchemaInspector>
      {/if}
    {/snippet}
  </EditorFrame>
  </div>
    </TabItem>
    <TabItem>
      {#snippet titleSlot()}
        <span class="inline-flex items-center gap-2"><FolderOutline class="h-4 w-4" />Répertoire</span>
      {/snippet}
      <P size="sm">Source actuelle : {$workspaceSource === 'local' ? `dossier local ${$folderLabel}` : 'serveur'}.</P>
      <div class="mt-4 flex flex-wrap gap-2">
        <Button color="alternative" onclick={() => { chooseWorkspaceSource('server'); void reloadWorkspace(); }}>Serveur</Button>
        <Button color="alternative" onclick={() => { void pickWorkspace(false); }}>Choisir un dossier</Button>
        <Button color="alternative" onclick={() => { void reloadWorkspace(); }}>Actualiser</Button>
      </div>
    </TabItem>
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
      <input class="mt-1 block h-9 w-14 cursor-pointer bg-transparent p-0" type="color" bind:value={editColor} aria-label="Couleur de l’icône" />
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
</style>
