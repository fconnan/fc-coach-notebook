<script lang="ts">
  import { browser } from '$app/environment';
import { onMount, tick } from 'svelte';
  import { get } from 'svelte/store';
  import { schemaFill } from '$lib/schema/chrome';
  import SeanceBoard from './SeanceBoard.svelte';
  import ExerciseEditor from './ExerciseEditor.svelte';
  import ElementYamlEditor from './ElementYamlEditor.svelte';
  import ElementGallery from './ElementGallery.svelte';
  import SvgEditor from './SvgEditor.svelte';
  import SettingsEditor from './SettingsEditor.svelte';
  import { DEFAULT_COLUMNS, settingsPage } from '$lib/schema/viewStyles';
  import { RowDrag } from '$lib/utils/rowDrag.svelte';
  import { matches } from '$lib/utils/search';
  import SearchTable from './SearchTable.svelte';
  import { currentPage } from '$lib/stores/workspace';
  import {
    seasons, themes, libraryItems, libraryDraft, screen,
    exercisePaths,
    navCoach, navDoor, navArea, navItem, navChild, navLeaf, navPlayer, missingPage,
    showHome, createCategory, openCoach, openDoor, openArea, openNavItem, openNavChild, openEvaluation, openSeasonDate, createSeance,
    createSeason, createSeasonCategory, createSlot, createTheme, createThemeSession, createLibraryFolder, createLibraryItem,
    reorderThemes, reorderThemeSessions,
    commitCoachName, refreshPortrait, savePortrait, portraitUrl, trainer,
    renamePlayer, loadEvaluation, saveEvaluation, saveSeasonMarkdown, saveCategoryMarkdown, saveThemeMarkdown, loadFolderMarkdown,
    deleteSeason, deleteTheme, deleteThemeSession, deleteLibraryItem, saveSessionMarkdown,
    playerPortraitUrl, savePlayerPortrait
  } from '$lib/workspace/state';
  import EvaluationCharts from './EvaluationCharts.svelte';
  import BilanSheet from './BilanSheet.svelte';
  import EvaluationTrend from './EvaluationTrend.svelte';
  import RawMarkdown from './RawMarkdown.svelte';
  import MarkdownDialog from './MarkdownDialog.svelte';
  import SplitPane from './SplitPane.svelte';
  import PortraitCard from './PortraitCard.svelte';
import QuietIconButton from './QuietIconButton.svelte';
import ActionMenu from './ActionMenu.svelte';
import ExportMenu, { type ExportMenuControl } from './ExportMenu.svelte';
import RowActions from './RowActions.svelte';
  import ConfirmDelete, { plural, type DeleteRequest } from './ConfirmDelete.svelte';
  import MovePrincipleDialog from './MovePrincipleDialog.svelte';
  import { confirmLeaveEditors, registerEditorGate, type EditorGate } from '$lib/workspace/editorLeave';
  import { renderMarkdown } from '$lib/workspace/markdownHtml';
  import { ArrowRightOutline, CloseOutline, FileExportOutline, FloppyDiskOutline, PenOutline, PlusOutline, PrinterOutline } from 'flowbite-svelte-icons';
  import {
    THEMES_DIR, WORKSPACE_DOORS, elementRel, findCategory,
    type LibraryItem, type SeasonInfo, type ThemeInfo, type ThemeSessionInfo, type WorkspaceArea, type WorkspaceDoor
  } from '$lib/workspace/catalog';
  import { WEEKDAYS, longFrenchDate, monthGrid, monthLabel, shiftMonth, todayParts } from '$lib/workspace/calendar';
  import { parseEvaluation, sheetLead, skillsMarkerFrom, splitSkills, withoutSkillsMarker, type SkillsMarker } from '$lib/workspace/evaluation';
  import { printNow, standalonePage } from '$lib/print/print';
  import { fillTemplate, readTemplate } from '$lib/workspace/templates';
  import { accountAdmin, avatarInk, canEdit, coachInitial, DEFAULT_AVATAR_COLOR, directory, fetchAccount, reorderCoaches } from '$lib/workspace/profiles';
  import seancesArt from '$lib/assets/door-seances.jpg';
  import seasonArt from '$lib/assets/door-season.jpg';
  import elementsArt from '$lib/assets/door-atelier.jpg';
  import {
    Alert, Button, Card, Datepicker, Heading, Input, Label, Modal, Select, TabItem, Tabs,
    TableBody, TableBodyCell, TableBodyRow, TableHead, TableHeadCell
  } from 'flowbite-svelte';

  let dialog = $state<'category' | 'seance' | 'season' | 'slot' | 'theme' | 'session' | 'library' | null>(null);
  let libraryKind = $state<'folder' | 'yaml' | 'svg'>('yaml');
  let entryOpen = $state(false);
  let entryName = $state('');
  let plainName = $state('');
  let sessionId = $state('');
  let dialogError = $state('');
  let query = $state('');
  let evaluationDraft = $state('');
  let evaluationSaved = $state('');
  let evaluationEditing = $state(false);
  let evaluationNew = $state(false);
  let evaluationDate = $state<Date | undefined>(undefined);
  let skillsMarker = $state<SkillsMarker | null>(null);
  let draftPlayer = $state('');
  let evaluationTexts = $state<Record<string, string>>({});
  let editorToken = $state('');
  let savingEvaluation = $state(false);
  let chartZoom = $state(1);
  let chartHome = $state(true);
  let chartPane = $state<HTMLElement | undefined>(undefined);
  let clubLogo = $state('');

  function logoSrc(logo: string): string {
    if (!logo) return '';
    if (/^https?:\/\//i.test(logo)) return logo;
    return '/api/settings/logo';
  }
  let chartColumns = $state(DEFAULT_COLUMNS);
  const columnChoices = [1, 2, 3, 4];
  let bilanExport = $state<ExportMenuControl | null>(null);

  function chartScroller(): HTMLElement | null {
    const node = chartPane?.querySelector('.eval-x');
    return node instanceof HTMLElement ? node : null;
  }

  function fittedChartZoom(): number | null {
    const pane = chartScroller();
    const charts = pane?.querySelector('.charts');
    if (!pane || !(charts instanceof HTMLElement) || !(chartZoom > 0)) return null;
    const cards = [...charts.querySelectorAll('.chart-card')].filter((node): node is HTMLElement => node instanceof HTMLElement);
    if (!cards.length) return null;
    const style = getComputedStyle(charts);
    const gap = Number.parseFloat(style.columnGap || style.gap) || 0;
    const padX = (Number.parseFloat(style.paddingLeft) || 0) + (Number.parseFloat(style.paddingRight) || 0);
    const padY = (Number.parseFloat(style.paddingTop) || 0) + (Number.parseFloat(style.paddingBottom) || 0);
    const items = cards.map(card => {
      const header = card.querySelector('header');
      const svg = card.querySelector('svg');
      const head = header instanceof HTMLElement ? header.offsetHeight : 0;
      const svgW = svg instanceof SVGSVGElement ? svg.clientWidth : 0;
      const svgH = svg instanceof SVGSVGElement ? svg.clientHeight : 0;
      return { head, extra: card.offsetHeight - head - svgH, ratio: svgW > 0 ? svgH / svgW : 0, unit: card.offsetWidth / chartZoom };
    });
    const unit = Math.max(...items.map(item => item.unit));
    if (!(unit > 0) || items.some(item => !(item.ratio > 0))) return null;
    const width = pane.clientWidth;
    const height = pane.clientHeight;
    const stacked = (cols: number, cardWidth: number) => {
      const rows = Math.ceil(items.length / cols);
      let total = padY + gap * (rows - 1);
      for (let row = 0; row < rows; row += 1) {
        let tall = 0;
        for (let col = 0; col < cols; col += 1) {
          const item = items[row * cols + col];
          if (!item) break;
          tall = Math.max(tall, item.head + item.extra + item.ratio * cardWidth);
        }
        total += tall;
      }
      return total;
    };
    let best = 0;
    for (let cols = 1; cols <= items.length; cols += 1) {
      const cap = (width - padX - gap * (cols - 1)) / cols;
      if (cap < 8) continue;
      let low = 0;
      let high = cap;
      if (stacked(cols, high) <= height) low = high;
      else {
        for (let step = 0; step < 18; step += 1) {
          const mid = (low + high) / 2;
          if (stacked(cols, mid) <= height) low = mid;
          else high = mid;
        }
      }
      best = Math.max(best, low);
    }
    return best > 1 ? best / unit : null;
  }

  function nearChartFit(value: number, target: number) {
    const card = chartScroller()?.querySelector('.chart-card');
    const unit = card instanceof HTMLElement && chartZoom > 0 ? card.offsetWidth / chartZoom : 400;
    return Math.abs(value - target) * unit < 1.5;
  }

  function rememberChartHome() {
    const fit = fittedChartZoom();
    chartHome = fit == null || nearChartFit(chartZoom, fit);
  }

  function fitCharts() {
    const fit = fittedChartZoom();
    if (fit == null) return;
    chartHome = true;
    if (!nearChartFit(chartZoom, fit)) chartZoom = fit;
    const host = chartScroller();
    if (!host) return;
    host.scrollLeft = 0;
    host.scrollTop = 0;
  }

  function zoomCharts(factor: number, host?: HTMLElement, event?: WheelEvent) {
    const next = chartZoom * factor;
    if (!Number.isFinite(next) || next < 0.08 || next > 6) return;
    const ratio = next / chartZoom;
    chartZoom = next;
    if (!host || !event) {
      void tick().then(rememberChartHome);
      return;
    }
    const rect = host.getBoundingClientRect();
    const offsetX = event.clientX - rect.left;
    const offsetY = event.clientY - rect.top;
    const anchorX = offsetX + host.scrollLeft;
    const anchorY = offsetY + host.scrollTop;
    void tick().then(() => {
      host.scrollLeft = anchorX * ratio - offsetX;
      host.scrollTop = anchorY * ratio - offsetY;
      rememberChartHome();
    });
  }

  function bindChartZoom(node: HTMLElement) {
    const onWheel = (event: WheelEvent) => {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      let delta = event.deltaY;
      if (event.deltaMode === WheelEvent.DOM_DELTA_LINE) delta *= 16;
      else if (event.deltaMode === WheelEvent.DOM_DELTA_PAGE) delta *= node.clientHeight;
      const factor = Math.exp(-delta * 0.0018);
      if (!Number.isFinite(factor) || factor === 1) return;
      const host = node.querySelector('.eval-x');
      zoomCharts(factor, host instanceof HTMLElement ? host : undefined, event);
    };
    node.addEventListener('wheel', onWheel, { passive: false });
    return { destroy() { node.removeEventListener('wheel', onWheel); } };
  }

  $effect(() => {
    const pane = chartPane;
    if (!pane || !evaluationLive) return;
    skillsMarker;
    const settle = () => {
      if (chartHome) fitCharts();
      else rememberChartHome();
    };
    const observer = new ResizeObserver(settle);
    observer.observe(pane);
    const charts = pane.querySelector('.charts');
    if (charts) observer.observe(charts);
    const frame = requestAnimationFrame(settle);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  });
  let playerPhoto = $state('');
  let portraits = $state<Record<string, string>>({});
  let coachPhotos = $state<Record<string, string>>({});
  let coachDrag = $state('');
  let coachMoved = false;

  async function dropCoach(targetId: string, event: DragEvent) {
    const from = coachDrag || event.dataTransfer?.getData('text/plain') || '';
    coachDrag = '';
    if (!$accountAdmin || !from || from === targetId) return;
    const list = get(directory);
    const moved = list.find(item => item.id === from);
    if (!moved) return;
    const next = list.filter(item => item.id !== from);
    const index = next.findIndex(item => item.id === targetId);
    if (index < 0) return;
    next.splice(index, 0, moved);
    directory.set(next);
    const error = await reorderCoaches(next.map(item => item.id));
    if (error) await fetchAccount();
  }
  let photoError = $state('');
  let photoNotice = $state(0);
  let seasonSeen = '';
  let shownPhoto = '';
  const today = todayParts();
  let calendarYear = $state(today.year);
  let calendarMonth = $state(today.month);
  const SEASON_VIEW = 'fctactics_season_view';
  let seasonView = $state(savedSeasonView());
  const drag = new RowDrag();
let phone = $state(browser && window.matchMedia('(max-width: 639px)').matches);

function shift(ids: string[], id: string, dir: -1 | 1): string[] | null {
  const index = ids.indexOf(id);
  const target = index + dir;
  if (index < 0 || target < 0 || target >= ids.length) return null;
  const next = ids.slice();
  const [item] = next.splice(index, 1);
  next.splice(target, 0, item);
  return next;
}

async function moveTheme(id: string, dir: -1 | 1) {
  const next = shift(themeIds, id, dir);
  if (next) drag.error = (await reorderThemes(next)) || '';
}

async function moveSession(id: string, dir: -1 | 1) {
  if (!openedTheme) return;
  const next = shift(sessionIds, id, dir);
  if (next) drag.error = (await reorderThemeSessions(openedTheme.id, next)) || '';
}

  function savedSeasonView(): 'players' | 'sessions' {
    try { return sessionStorage.getItem(SEASON_VIEW) === 'sessions' ? 'sessions' : 'players'; } catch { return 'players'; }
  }

  $effect(() => {
    try { sessionStorage.setItem(SEASON_VIEW, seasonView); } catch { /* ignore */ }
  });

  let deleteRequest = $state<DeleteRequest | null>(null);
  let movingPrinciple = $state<{ themeId: string; sessionId: string } | null>(null);
  let movePrincipleOpen = $state(false);

  function startMovePrinciple(themeId: string, sessionId: string) {
    movingPrinciple = { themeId, sessionId };
    movePrincipleOpen = true;
  }

  function plannedIn(sessions: ThemeSessionInfo[]) {
    const ids = new Set(sessions.map(session => session.id));
    const count = $seasons.reduce((sum, season) => sum + season.categories.reduce((inner, category) => inner + category.slots.filter(slot => ids.has(slot.session)).length, 0), 0);
    return `${plural(count, 'séance planifiée', 'séances planifiées')} dans les saisons`;
  }

  function askDeleteSeason(season: SeasonInfo) {
    deleteRequest = {
      title: 'Supprimer la saison',
      subject: 'La saison',
      name: season.name,
      deleted: 'supprimée',
      note: 'Les procédés restent disponibles dans la bibliothèque.',
      items: [
        plural(season.categories.length, 'catégorie', 'catégories'),
        plural(season.categories.reduce((sum, category) => sum + category.players.length, 0), 'joueur', 'joueurs'),
        plural(season.categories.reduce((sum, category) => sum + category.slots.length, 0), 'séance planifiée', 'séances planifiées')
      ],
      run: () => deleteSeason(season.id)
    };
  }

  function askDeleteTheme(theme: ThemeInfo) {
    deleteRequest = {
      title: 'Supprimer la phase',
      subject: 'La phase',
      name: theme.name,
      deleted: 'supprimé',
      items: [
        plural(theme.sessions.length, 'principe', 'principes'),
        plural(theme.sessions.reduce((sum, session) => sum + session.exercises, 0), 'procédé', 'procédés'),
        plannedIn(theme.sessions)
      ],
      run: () => deleteTheme(theme.id)
    };
  }

  function askDeleteSession(theme: ThemeInfo, session: ThemeSessionInfo) {
    deleteRequest = {
      title: 'Supprimer le principe',
      subject: 'Le principe',
      name: session.name,
      deleted: 'supprimée',
      items: [plural(session.exercises, 'procédé', 'procédés'), plannedIn([session])],
      run: () => deleteThemeSession(theme.id, session.id)
    };
  }

  function askDeleteFile(item: LibraryItem) {
    const folder = item.kind === 'folder';
    const inside = folder
      ? $libraryItems.filter(entry => entry.kind !== 'folder' && entry.path.startsWith(`${item.path}/`)).length
      : 0;
    deleteRequest = {
      title: folder ? 'Supprimer le dossier' : 'Supprimer le fichier',
      subject: folder ? 'Le dossier' : 'Le fichier',
      name: item.name,
      deleted: 'supprimé',
      items: folder ? [plural(inside, 'fichier', 'fichiers')] : undefined,
      run: () => deleteLibraryItem(item.path)
    };
  }

  let seasonEditing = $state(false);
  let seasonDraft = $state('');
  let seasonError = $state('');
  let savingSeason = $state(false);

  $effect(() => {
    void $navItem;
    seasonEditing = false;
  });

  function editSeason() {
    seasonDraft = openedSeason?.markdown || '';
    seasonError = '';
    seasonEditing = true;
  }

  async function saveSeason(): Promise<boolean> {
    savingSeason = true;
    seasonError = '';
    const ok = await saveSeasonMarkdown(seasonDraft);
    savingSeason = false;
    if (!ok) {
      seasonError = 'Enregistrement impossible.';
      return false;
    }
    seasonEditing = false;
    return true;
  }

  function discardSeason() {
    seasonDraft = openedSeason?.markdown || '';
    seasonEditing = false;
  }

  const seasonGate: EditorGate = {
    dirty: () => seasonEditing && seasonDraft !== (openedSeason?.markdown || ''),
    save: saveSeason,
    discard: discardSeason
  };

  async function cancelSeason() {
    if (!(await confirmLeaveEditors(seasonGate))) return;
    discardSeason();
  }

  const openedSeason = $derived($seasons.find(season => season.id === $navItem) ?? null);
  const openedCategory = $derived(findCategory(openedSeason, $navChild));
  const openedTheme = $derived($themes.find(theme => theme.id === $navItem) ?? null);
  const elementHere = $derived.by(() => {
    const found = $libraryItems.find(item => elementRel(item.path) === $navItem);
    if (found) return found;
    const draft = $libraryDraft;
    if (!draft || elementRel(draft.path) !== $navItem) return null;
    const base = draft.path.split('/').pop() || '';
    return { path: draft.path, name: base, kind: draft.kind };
  });
  const elementRows = $derived($libraryItems.filter(item => {
    const rel = elementRel(item.path);
    const parent = rel.split('/').slice(0, -1).join('/');
    return parent === $navItem;
  }).sort((a, b) => {
    if ((a.kind === 'folder') !== (b.kind === 'folder')) return a.kind === 'folder' ? -1 : 1;
    return a.name.localeCompare(b.name, 'fr');
  }));
  const sessionChoices = $derived($themes.flatMap(theme => theme.sessions.map(session => ({
    id: session.id,
    label: `${theme.name} — ${session.name || session.folder}`
  }))));
  const showingBoard = $derived(($screen === 'seance' || $screen === 'practice') && (
    ($navArea === 'themes' && Boolean($navChild)) ||
    ($navArea === 'seasons' && Boolean($navLeaf) && !$navPlayer)
  ));
  const visibleSeasons = $derived($seasons.filter(season => phone || matches(query, season.name)));
  const currentPlayer = $derived((openedCategory?.players || []).find(player => player.id === $navPlayer) ?? null);
  const visiblePlayers = $derived(openedCategory?.players || []);
  const evaluationLive = $derived(
    evaluationNew || editorToken === `${currentPlayer?.id || ''}:${$navLeaf}`
      ? evaluationDraft
      : (evaluationTexts[$navLeaf] || '')
  );
  const slotsByDate = $derived(new Map((openedCategory?.slots || []).map(slot => [slot.date, slot])));
  const calendarDays = $derived(monthGrid(calendarYear, calendarMonth));
  const calendarTitle = $derived(monthLabel(calendarYear, calendarMonth));
  const todayIso = $derived(todayParts().iso);
  const visibleThemes = $derived($themes);
  const visibleSessions = $derived(openedTheme?.sessions ?? []);
  const themeIds = $derived($themes.map(theme => theme.id));
  const sessionIds = $derived(openedTheme?.sessions.map(session => session.id) ?? []);
  const editingExercise = $derived($screen === 'exercise' && Boolean($currentPage));

  function showMonth(delta: number) {
    const next = shiftMonth(calendarYear, calendarMonth, delta);
    calendarYear = next.year;
    calendarMonth = next.month;
  }

  function showToday() {
    const now = todayParts();
    calendarYear = now.year;
    calendarMonth = now.month;
  }

  function schemaAt(id: string): string {
    return $exercisePaths[id] || '';
  }

  $effect(() => {
    const id = $navItem;
    if (id === seasonSeen) return;
    seasonSeen = id;
    editorToken = '';
    photoError = '';
    const now = todayParts();
    calendarYear = now.year;
    calendarMonth = now.month;
  });

  $effect(() => {
    const coach = $navCoach;
    if ($navDoor || !coach) return;
    void refreshPortrait(coach);
  });

  $effect(() => {
    if ($navCoach || $navDoor) return;
    const ids = $directory.map(person => person.id);
    let stop = false;
    const owned: string[] = [];
    void Promise.all(ids.map(async id => {
      try {
        const response = await fetch(`/api/workspace/portrait?profile=${encodeURIComponent(id)}`, { cache: 'no-store' });
        if (!response.ok) return [id, ''] as const;
        const url = URL.createObjectURL(await response.blob());
        return [id, url] as const;
      } catch {
        return [id, ''] as const;
      }
    })).then(pairs => {
      if (stop) {
        for (const [, url] of pairs) if (url.startsWith('blob:')) URL.revokeObjectURL(url);
        return;
      }
      const next: Record<string, string> = {};
      for (const [id, url] of pairs) {
        if (!url) continue;
        next[id] = url;
        owned.push(url);
      }
      coachPhotos = next;
    });
    return () => { stop = true; for (const url of owned) if (url.startsWith('blob:')) URL.revokeObjectURL(url); };
  });

  $effect(() => {
    const ids = (openedCategory?.players || []).map(player => player.id);
    let stop = false;
    const owned: string[] = [];
    void Promise.all(ids.map(async id => [id, await playerPortraitUrl(id)] as const)).then(pairs => {
      if (stop) {
        for (const [, url] of pairs) if (url.startsWith('blob:')) URL.revokeObjectURL(url);
        return;
      }
      const next: Record<string, string> = {};
      for (const [id, url] of pairs) {
        if (!url) continue;
        next[id] = url;
        owned.push(url);
      }
      portraits = next;
    });
    return () => { stop = true; for (const url of owned) if (url.startsWith('blob:')) URL.revokeObjectURL(url); };
  });

  function evaluationContext(text: string): string {
    const sheet = parseEvaluation(text, skillsMarker);
    return [
      sheet.training ? 'Entraînement' : '',
      sheet.match ? 'Match' : '',
      sheet.position ? `Poste : ${sheet.position}` : ''
    ].filter(Boolean).join(' · ');
  }

  function exportEvaluation() {
    const article = document.querySelector('article.bilan');
    const player = currentPlayer;
    const date = $navLeaf;
    if (!article || !player || !bilanExport) return;
    const filename = `${player.id}${date ? `-${date}` : ''}.html`;
    bilanExport.show('Bilan : HTML', 'html', async (report) => {
      report(0, 2, 'Mise en page');
      const html = await standalonePage(player.name || 'Bilan', article);
      report(2, 2, 'Prêt');
      return { filename, blob: new Blob([html], { type: 'text/html;charset=utf-8' }) };
    });
  }

  async function printEvaluation() {
    if (!currentPlayer) return;
    const photo = shownPhoto || await playerPortraitUrl(currentPlayer.id);
    const sheet = parseEvaluation(evaluationDraft, skillsMarker);
    const parts = splitSkills(evaluationDraft, skillsMarker);
    const context = evaluationContext(evaluationDraft);
    await printNow({
      kind: 'evaluation',
      name: currentPlayer.name,
      photo,
      date: sheet.title,
      context,
      before: parts.before,
      after: parts.after,
      markdown: evaluationDraft,
      marker: skillsMarker,
      logo: clubLogo,
      columns: chartColumns
    });
  }

  function columnsLine(text: string, count: number): string {
    const without = text.replace(/^columns:.*\r?\n?/m, '');
    if (count === DEFAULT_COLUMNS) return without.endsWith('\n') || !without ? without : `${without}\n`;
    const base = without.endsWith('\n') ? without : `${without}\n`;
    return `${base}columns: ${count}\n`;
  }

  async function setChartColumns(count: number) {
    if (!columnChoices.includes(count) || count === chartColumns) return;
    const previous = chartColumns;
    chartColumns = count;
    if (!get(canEdit)) return;
    try {
      const response = await fetch('/api/settings?raw=1');
      if (!response.ok) {
        chartColumns = previous;
        return;
      }
      const text = columnsLine(await response.text(), count);
      const saved = await fetch('/api/settings', {
        method: 'PUT',
        headers: { 'content-type': 'text/yaml' },
        body: text
      });
      if (!saved.ok) chartColumns = previous;
    } catch {
      chartColumns = previous;
    }
  }

  function openPlayer(id: string) {
    navPlayer.set(id);
    navLeaf.set('');
  }

  $effect(() => {
    const season = openedSeason?.id || '';
    const player = currentPlayer?.id || '';
    if (!season || !player) return;
    let stop = false;
    void playerPortraitUrl(player).then(url => {
      if (stop) {
        if (url.startsWith('blob:')) URL.revokeObjectURL(url);
        return;
      }
      if (shownPhoto.startsWith('blob:')) URL.revokeObjectURL(shownPhoto);
      shownPhoto = url;
      playerPhoto = url;
    });
    const dates = currentPlayer?.evaluations || [];
    void Promise.all(dates.map(async item => [item, await loadEvaluation(player, item)] as const)).then(rows => {
      if (!stop) evaluationTexts = Object.fromEntries(rows);
    });
    void readTemplate('evaluation').then(text => {
      if (!stop) skillsMarker = skillsMarkerFrom(text);
    });
    void fetch('/api/settings').then(async response => {
      if (!response.ok) return { logo: '', columns: DEFAULT_COLUMNS };
      const body = await response.json() as { settings?: { logo?: string; columns?: number } };
      return {
        logo: logoSrc(body.settings?.logo || ''),
        columns: body.settings?.columns || DEFAULT_COLUMNS
      };
    }).then(next => {
      if (stop) return;
      clubLogo = next.logo;
      chartColumns = next.columns;
    }).catch(() => { if (!stop) clubLogo = ''; });
    return () => { stop = true; };
  });

  $effect(() => {
    const date = $navLeaf;
    const id = currentPlayer?.id || '';
    if (evaluationNew) {
      if (!date && id === draftPlayer) return;
      evaluationNew = false;
      evaluationDate = undefined;
    }
    if (!date || !id) {
      editorToken = '';
      return;
    }
    if (!(date in evaluationTexts)) return;
    const token = `${id}:${date}`;
    if (editorToken === token) return;
    evaluationDraft = evaluationTexts[date];
    evaluationSaved = evaluationTexts[date];
    evaluationEditing = false;
    editorToken = token;
  });

  function localIso(date: Date): string {
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  }

  function dateFromIso(iso: string): Date | undefined {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
    if (!match) return undefined;
    return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  }

  function evaluationBody(text: string): string {
    return withoutSkillsMarker(text.replace(/^#[^\r\n]*\r?\n(?:\r?\n)?/, ''));
  }

  async function startEvaluation() {
    if (!currentPlayer) return;
    photoError = '';
    const template = await readTemplate('evaluation');
    skillsMarker = skillsMarkerFrom(template);
    const source = fillTemplate(template, { date: '' });
    const body = evaluationBody(source).replace(/\n+$/, '\n');
    draftPlayer = currentPlayer.id;
    evaluationDraft = body;
    evaluationSaved = body;
    evaluationDate = dateFromIso(todayParts().iso);
    evaluationEditing = true;
    evaluationNew = true;
    editorToken = `${currentPlayer.id}:new`;
  }

  function editEvaluation() {
    const date = $navLeaf;
    const body = evaluationBody(evaluationTexts[date] || '');
    evaluationDate = date ? dateFromIso(date) : undefined;
    evaluationDraft = body;
    evaluationSaved = body;
    evaluationEditing = true;
  }

  function evaluationDirty(): boolean {
    if (!evaluationEditing) return false;
    if (!evaluationDate) return evaluationDraft !== evaluationSaved;
    return !(localIso(evaluationDate) === (evaluationNew ? '' : $navLeaf) && evaluationDraft === evaluationSaved);
  }

  async function saveOpenEvaluation(): Promise<boolean> {
    if (!currentPlayer || !evaluationDate) return false;
    const date = localIso(evaluationDate);
    const previous = evaluationNew ? '' : $navLeaf;
    if (!date) return false;
    if (date !== previous && currentPlayer.evaluations.includes(date)) {
      photoError = 'Cette date existe déjà.';
      return false;
    }
    const text = `# ${longFrenchDate(date)}\n\n${evaluationBody(evaluationDraft).replace(/\n+$/, '')}\n`;
    savingEvaluation = true;
    const saved = await saveEvaluation(currentPlayer.id, date, text);
    savingEvaluation = false;
    if ('error' in saved) {
      photoError = saved.error;
      return false;
    }
    const next = { ...evaluationTexts };
    if (previous && saved.date !== previous) delete next[previous];
    next[saved.date] = text;
    evaluationTexts = next;
    evaluationSaved = text;
    evaluationDraft = text;
    evaluationEditing = false;
    evaluationNew = false;
    evaluationDate = undefined;
    if (saved.date !== $navLeaf) {
      editorToken = '';
      openEvaluation(saved.date);
    }
    return true;
  }

  function revertEvaluation() {
    if (evaluationNew) {
      evaluationNew = false;
      evaluationDate = undefined;
      evaluationDraft = '';
      evaluationSaved = '';
      evaluationEditing = false;
      editorToken = '';
      photoError = '';
      return;
    }
    evaluationDraft = evaluationTexts[$navLeaf] || '';
    evaluationSaved = evaluationDraft;
    evaluationEditing = false;
    editorToken = '';
  }

  const evaluationGate: EditorGate = {
    dirty: evaluationDirty,
    save: saveOpenEvaluation,
    discard: revertEvaluation
  };

  async function cancelEvaluation() {
    if (!(await confirmLeaveEditors(evaluationGate))) return;
    revertEvaluation();
  }

  onMount(() => {
    const query = window.matchMedia('(max-width: 639px)');
    const apply = () => { phone = query.matches; };
    apply();
    query.addEventListener('change', apply);
    const stopSeason = registerEditorGate(seasonGate);
    const stopEvaluation = registerEditorGate(evaluationGate);
    return () => {
      query.removeEventListener('change', apply);
      stopSeason();
      stopEvaluation();
    };
  });

  async function onCoachPhoto(file: File) {
    photoError = (await savePortrait(file)) || '';
  }

  function reportPhoto(message: string) {
    photoNotice += 1;
    photoError = message;
  }

  function clearPhotoError() {
    photoError = '';
  }

  async function applyPlayerPhoto(file: File) {
    if (!currentPlayer) return;
    const playerId = currentPlayer.id;
    photoError = (await savePlayerPortrait(playerId, file)) || '';
    if (photoError) return;
    const url = await playerPortraitUrl(playerId);
    if (shownPhoto.startsWith('blob:')) URL.revokeObjectURL(shownPhoto);
    shownPhoto = url;
    playerPhoto = url;
    const previous = portraits[playerId];
    if (previous && previous !== url && previous.startsWith('blob:')) URL.revokeObjectURL(previous);
    portraits = { ...portraits, [playerId]: url };
  }

  async function onPlayerPhoto(file: File) {
    await applyPlayerPhoto(file);
  }

  const door = $derived(WORKSPACE_DOORS.find(item => item.id === $navDoor) ?? null);
  const dialogTitle = $derived(dialog === 'category' ? 'Nouvelle catégorie'
    : dialog === 'seance' || dialog === 'session' ? 'Nouveau principe'
    : dialog === 'season' ? 'Nouvelle saison'
    : dialog === 'slot' ? 'Nouveau créneau'
    : dialog === 'theme' ? 'Nouvelle phase'
    : 'Ajouter');

  const doorArt: Record<WorkspaceDoor, string> = {
    repertoire: seancesArt,
    season: seasonArt,
    elements: elementsArt
  };

  function closeDialog() {
    dialog = null;
    entryOpen = false;
  }

  let mdOpen = $state(false);
  let mdTitle = $state('');
  let mdValue = $state('');
  let mdSave = $state<(markdown: string) => Promise<string | void>>(async () => {});

  function openMarkdown(title: string, value: string, save: (markdown: string) => Promise<string | null>) {
    mdTitle = title;
    mdValue = value;
    mdSave = async (markdown) => (await save(markdown)) || undefined;
    mdOpen = true;
  }

  async function saveSeasonMarkdownText(markdown: string): Promise<string | null> {
    return (await saveSeasonMarkdown(markdown)) ? null : 'Enregistrement impossible.';
  }

  async function saveCategoryMarkdownText(markdown: string): Promise<string | null> {
    return (await saveCategoryMarkdown(markdown)) ? null : 'Enregistrement impossible.';
  }

  async function editPhase(theme: ThemeInfo) {
    const markdown = await loadFolderMarkdown(`${THEMES_DIR}/${theme.id}`);
    openMarkdown('Modifier la phase', markdown || `# ${theme.name}\n`, async (text) => (
      (await saveThemeMarkdown(theme.id, text)) ? null : 'Enregistrement impossible.'
    ));
  }

  async function editPrinciple(theme: ThemeInfo, session: ThemeSessionInfo) {
    const markdown = await loadFolderMarkdown(`${THEMES_DIR}/${theme.id}/${session.folder || session.id}`);
    openMarkdown('Modifier le principe', markdown || `# ${session.name}\n`, async (text) => (
      (await saveSessionMarkdown(text, session.id)) ? null : 'Enregistrement impossible.'
    ));
  }

  function openDialog(kind: NonNullable<typeof dialog>, date = '') {
    dialog = kind;
    libraryKind = 'yaml';
    entryName = date;
    plainName = '';
    sessionId = sessionChoices[0]?.id ?? '';
    dialogError = '';
    entryOpen = true;
  }

  function fieldValue(event: Event): string {
    const target = event.currentTarget;
    return target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement
      ? target.value
      : '';
  }

  async function confirmDialog() {
    if (dialog === 'category') {
      dialogError = (await createSeasonCategory(plainName || entryName)) || '';
      if (dialogError) return;
      closeDialog();
      return;
    }
    if (dialog === 'seance') {
      dialogError = (await createSeance(entryName, plainName)) || '';
      if (!dialogError) closeDialog();
      return;
    }
    if (dialog === 'season') {
      dialogError = (await createSeason(entryName)) || '';
      if (!dialogError) closeDialog();
      return;
    }
    if (dialog === 'slot') {
      dialogError = (await createSlot(entryName, sessionId)) || '';
      if (!dialogError) closeDialog();
      return;
    }
    if (dialog === 'theme') {
      dialogError = (await createTheme(`# ${plainName || entryName}\n`)) || '';
      if (dialogError) return;
      closeDialog();
      return;
    }
    if (dialog === 'session') {
      dialogError = (await createThemeSession(`# ${plainName || entryName}\n`)) || '';
      if (!dialogError) closeDialog();
      return;
    }
    if (libraryKind === 'folder') {
      dialogError = (await createLibraryFolder(entryName)) || '';
      if (!dialogError) closeDialog();
      return;
    }
    dialogError = (await createLibraryItem(entryName, libraryKind)) || '';
    if (dialogError) return;
    const draft = get(libraryDraft);
    closeDialog();
    if (draft) await openNavItem(elementRel(draft.path));
  }

  $effect(() => {
    if (!entryOpen) dialog = null;
  });

  $effect(() => {
    void $navItem;
    drag.error = '';
  });

  $effect(() => {
    void [$navArea, $navItem, $navChild];
    query = '';
  });

  function emptyText(none: string): string {
    return query.trim() ? 'Aucun résultat' : none;
  }
</script>

{#snippet photoBanner(className: string)}
  {#if photoError}
    {#key photoNotice}
      <Alert color="red" class={className} dismissable closeAriaLabel="Fermer" closeButtonProps={{ name: 'Fermer', ariaLabel: 'Fermer', onclick: clearPhotoError }}>{photoError}</Alert>
    {/key}
  {/if}
{/snippet}

{#snippet orderAlert()}
  {#if drag.error}<Alert color="red" class="mb-3">{drag.error}</Alert>{/if}
{/snippet}

{#snippet panelTitle(title: string, onadd: (() => void) | undefined = undefined, addLabel = 'Ajouter')}
  <div class="mb-3 flex items-center justify-between gap-2">
    <Heading tag="h2" class="text-xl">{title}</Heading>
    {#if onadd}
      <ActionMenu>
        <button type="button" role="menuitem" onclick={onadd}>
          <PlusOutline class="h-4 w-4 shrink-0" />
          {addLabel}
        </button>
      </ActionMenu>
    {/if}
  </div>
{/snippet}

<div class={editingExercise || $schemaFill || $settingsPage ? 'flex h-full min-h-0 flex-col' : ''}>
  <div class:off={$settingsPage} class={editingExercise || $schemaFill ? 'flex h-full min-h-0 min-w-0 flex-1 flex-col overflow-hidden' : ''}>
  {#if $missingPage}
    {@render panelTitle('Page introuvable')}
    <Card size="xl" class="p-6">
      <p class="font-medium text-heading">{$missingPage}</p>
      <p class="mt-2 text-sm text-body">Elle a peut-être été supprimée ou déplacée. Le lien ou le favori utilisé n’est plus valable.</p>
      <div class="mt-4">
        <Button color="brand" onclick={() => { missingPage.set(''); void showHome(); }}>Aller à l’accueil</Button>
      </div>
    </Card>
  {:else if $screen === 'exercise' && $currentPage}
    {#key `${schemaAt($currentPage.id)}/${$currentPage.id}`}
      <div class="min-h-0 flex-1">
        <ExerciseEditor at={schemaAt($currentPage.id)} exerciseId={$currentPage.id} />
      </div>
    {/key}
  {:else if showingBoard}
    <SeanceBoard />
  {:else if !$navDoor && !$navCoach}
    {@render panelTitle('Coachs')}
    <div class="flex flex-wrap gap-3">
      {#each $directory as person (person.id)}
        <button
          type="button"
          class="group cursor-pointer {coachDrag === person.id ? 'opacity-50' : ''}"
          draggable={$accountAdmin ? 'true' : 'false'}
          onclick={() => { if (coachMoved) { coachMoved = false; return; } void openCoach(person.id); }}
          ondragstart={(event) => { coachDrag = person.id; coachMoved = true; event.dataTransfer?.setData('text/plain', person.id); if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move'; }}
          ondragend={() => { coachDrag = ''; setTimeout(() => { coachMoved = false; }, 0); }}
          ondragover={(event) => { if ($accountAdmin) event.preventDefault(); }}
          ondrop={(event) => { event.preventDefault(); void dropCoach(person.id, event); }}
        >
          <span class="flex h-16 w-60 items-stretch overflow-hidden rounded-2xl border border-default-medium bg-white shadow-[0_4px_14px_rgba(15,23,42,0.14)] transition group-hover:-translate-y-0.5 group-hover:shadow-[0_8px_20px_rgba(15,23,42,0.18)] dark:bg-neutral-primary dark:shadow-[0_4px_14px_rgba(0,0,0,0.45)]">
            <span class="flex min-w-0 flex-1 items-center justify-center px-3 text-center text-sm leading-tight font-medium"><span class="line-clamp-3 break-words">{person.name}</span></span>
            {#if coachPhotos[person.id]}
              <img src={coachPhotos[person.id]} alt="" draggable="false" class="h-16 w-16 shrink-0 object-cover" />
            {:else}
              <span class="flex h-16 w-16 shrink-0 items-center justify-center text-sm font-semibold" style:background-color={person.color || DEFAULT_AVATAR_COLOR} style:color={avatarInk(person.color || DEFAULT_AVATAR_COLOR)}>{coachInitial(person.name)}</span>
            {/if}
          </span>
        </button>
      {:else}
        <p class="text-sm">Aucun coach</p>
      {/each}
    </div>
  {:else if !$navDoor}
    <PortraitCard class="mb-6" heading="Coach" photo={$portraitUrl} name={$trainer.name} editable={$canEdit} onphoto={onCoachPhoto} onname={commitCoachName} onerror={reportPhoto} />
    {@render photoBanner('mb-6')}
    <div class="mb-6 grid gap-3 sm:grid-cols-2">
      {#each WORKSPACE_DOORS as item (item.id)}
        <div class="flex min-w-0 flex-col">
          {@render panelTitle(item.id === 'season' ? 'Saisons' : item.label)}
          <Card size="xl" class="flex flex-1 cursor-pointer flex-col overflow-hidden p-0" onclick={() => openDoor(item.id)}>
            <img src={doorArt[item.id]} alt="" class="aspect-[5/4] w-full object-cover" />
            <div class="flex flex-1 px-5 pt-3 pb-4">
              <p class="text-sm text-gray-500 dark:text-gray-400">{item.line}</p>
            </div>
          </Card>
        </div>
      {/each}
    </div>
  {:else if !$navArea}
    <div class="flex flex-wrap gap-2">
      {#each door?.children || [] as child (child.id)}
        <Button color="alternative" onclick={() => openArea(child.id)}>{child.label}</Button>
      {/each}
    </div>
  {:else if $navArea === 'seasons' && !openedSeason}
    {@render panelTitle('Saisons', $canEdit ? () => openMarkdown('Ajouter une saison', '# \n', createSeason) : undefined, 'Ajouter une saison')}
    <Card size="xl" class="p-6">
      <SearchTable bind:query placeholder="Rechercher une saison">
        <TableHead>
          <TableHeadCell>Nom</TableHeadCell>
          {#if $canEdit}<TableHeadCell class="w-14"><span class="sr-only">Actions</span></TableHeadCell>{/if}
        </TableHead>
        <TableBody>
          {#each visibleSeasons as season (season.id)}
            <TableBodyRow class="cursor-pointer" onclick={() => openNavItem(season.id)}>
              <TableBodyCell>{season.name}</TableBodyCell>
              {#if $canEdit}<TableBodyCell class="py-0"><RowActions ondelete={() => askDeleteSeason(season)} /></TableBodyCell>{/if}
            </TableBodyRow>
          {:else}
            <TableBodyRow><TableBodyCell colspan={2}>{emptyText('Aucune saison')}</TableBodyCell></TableBodyRow>
          {/each}
        </TableBody>
      </SearchTable>
    </Card>
  {:else if openedSeason && !openedCategory}
    <div class="mb-3 flex items-center justify-between gap-2">
      <Heading tag="h2" class="text-xl">Catégories</Heading>
      {#if $canEdit}
      <ActionMenu>
        <button type="button" role="menuitem" onclick={() => openMarkdown('Modifier la saison', openedSeason?.markdown || `# ${openedSeason?.name || ''}\n`, saveSeasonMarkdownText)}>
          <PenOutline class="h-4 w-4 shrink-0" />
          Modifier
        </button>
        <button type="button" role="menuitem" onclick={() => openMarkdown('Ajouter une catégorie', '# \n', createSeasonCategory)}>
          <PlusOutline class="h-4 w-4 shrink-0" />
          Ajouter une catégorie
        </button>
      </ActionMenu>
      {/if}
    </div>
    <Card size="xl" class="p-6">
      <SearchTable bind:query placeholder="Rechercher une catégorie">
        <TableHead>
          <TableHeadCell>Nom</TableHeadCell>
        </TableHead>
        <TableBody>
          {#each openedSeason.categories as category (category.id)}
            <TableBodyRow class="cursor-pointer" onclick={() => openNavChild(category.id)}>
              <TableBodyCell>{category.name}</TableBodyCell>
            </TableBodyRow>
          {:else}
            <TableBodyRow><TableBodyCell>{emptyText('Aucune catégorie')}</TableBodyCell></TableBodyRow>
          {/each}
        </TableBody>
      </SearchTable>
    </Card>
  {:else if openedCategory && currentPlayer && ($navLeaf || evaluationNew)}
    {@const liveSheet = parseEvaluation(evaluationLive, skillsMarker)}
    {@const liveParts = splitSkills(evaluationLive, skillsMarker)}
    <div class="eval-page" class:is-editing={evaluationEditing}>
      <ExportMenu bind:control={bilanExport} />
      {@render photoBanner('shrink-0')}
      <div class="eval-bar">
        {#if evaluationEditing}
          <div class="eval-date">
            <Datepicker
              bind:value={evaluationDate}
              locale="fr-FR"
              firstDayOfWeek={1}
              placeholder=""
              dateFormat={{ weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }}
              inputmode="none"
              color="alternative"
              inputProps={{ readonly: true, 'aria-label': 'Date', tabindex: -1 }}
            />
            {#if evaluationDate}
              <span class="eval-date-value">{longFrenchDate(localIso(evaluationDate))}</span>
            {/if}
          </div>
        {/if}
        <div class="eval-actions">
          {#if evaluationEditing && $canEdit}
            <Button class="bar-icon" color="brand" disabled={savingEvaluation || !evaluationDate || (localIso(evaluationDate) === (evaluationNew ? '' : $navLeaf) && evaluationDraft === evaluationSaved)} aria-label="Sauver" title="Sauver" onclick={() => { void saveOpenEvaluation(); }}>
              <FloppyDiskOutline class="h-4 w-4" />
            </Button>
            <ActionMenu>
              <button type="button" role="menuitem" onclick={() => { void printEvaluation(); }}>
                <PrinterOutline class="h-4 w-4 shrink-0" />
                Imprimer
              </button>
            </ActionMenu>
            <Button class="bar-icon" color="alternative" disabled={savingEvaluation} aria-label="Fermer" title="Fermer" onclick={() => { void cancelEvaluation(); }}>
              <CloseOutline class="h-4 w-4" />
            </Button>
          {:else}
            {#if $canEdit}
              <ActionMenu label="Colonnes">
                {#snippet icon()}<span class="col-count">{chartColumns}</span>{/snippet}
                {#each columnChoices as count (count)}
                  <button type="button" role="menuitem" style:font-weight={chartColumns === count ? '700' : '400'} onclick={() => { void setChartColumns(count); }}>
                    {count} {count > 1 ? 'colonnes' : 'colonne'}
                  </button>
                {/each}
              </ActionMenu>
            {/if}
            <Button class="bar-icon" color="alternative" aria-label="HTML" title="HTML" onclick={exportEvaluation}>
              <FileExportOutline class="h-4 w-4" />
            </Button>
            {#if $canEdit}
              <Button class="bar-icon" color="alternative" aria-label="Modifier" title="Modifier" onclick={editEvaluation}>
                <PenOutline class="h-4 w-4" />
              </Button>
            {/if}
          {/if}
        </div>
      </div>
      {#if evaluationEditing}
        <div class="eval-frame">
          <SplitPane view="evaluation" stack class="min-h-0 flex-1">
          {#snippet left()}
          <div class="eval-pane">
            {#if evaluationNew || editorToken === `${currentPlayer.id}:${$navLeaf}`}
              {#key editorToken}
                <div class="eval-x">
                  <div class="eval-editor">
                    <RawMarkdown bind:value={evaluationDraft} />
                  </div>
                </div>
              {/key}
            {/if}
          </div>
          {/snippet}
          {#snippet right()}
          <div class="eval-charts-pane" bind:this={chartPane} use:bindChartZoom>
            {#if !chartHome}
              <div class="eval-zoom">
                <button type="button" class="zoom" title="Voir tous les diagrammes" onclick={fitCharts}>Zoom 100%</button>
              </div>
            {/if}
            <div class="eval-x">
              <EvaluationCharts markdown={evaluationLive} marker={skillsMarker} zoom={chartZoom} />
            </div>
          </div>
          {/snippet}
          </SplitPane>
        </div>
      {:else}
        <BilanSheet
          name={currentPlayer.name}
          photo={playerPhoto}
          date={liveSheet.title}
          context={evaluationContext(evaluationLive)}
          lead={sheetLead(liveParts.before) ? renderMarkdown(sheetLead(liveParts.before)) : ''}
          after={liveParts.after ? renderMarkdown(liveParts.after) : ''}
          logo={clubLogo}
          columns={chartColumns}
          markdown={evaluationLive}
          marker={skillsMarker}
        />
      {/if}
    </div>
  {:else if openedCategory && currentPlayer}
    <PortraitCard class="mb-6" heading="Joueur" photo={playerPhoto} name={currentPlayer.name} editable={$canEdit} onphoto={onPlayerPhoto} onname={(value) => renamePlayer(currentPlayer.id, value)} onerror={reportPhoto} />
    {@render photoBanner('mb-6')}
    {@render panelTitle('Évaluations', $canEdit ? startEvaluation : undefined, 'Ajouter une évaluation')}
    <Card size="xl" class="p-6">
      <EvaluationTrend
        rows={(currentPlayer.evaluations || []).map(date => ({ date, markdown: evaluationTexts[date] || '' }))}
        season={openedCategory ? `${openedSeason?.id || ''}/${openedCategory.id}` : ''}
        player={currentPlayer.id}
        marker={skillsMarker}
        onopen={openEvaluation}
      />
    </Card>
  {:else if openedSeason && seasonEditing}
    <div class="mb-3 flex items-center gap-1">
      <Heading tag="h2" class="text-xl">{openedSeason.name}</Heading>
      <QuietIconButton label="Annuler" onclick={() => { void cancelSeason(); }}>
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" aria-hidden="true"><path stroke="currentColor" stroke-linecap="round" stroke-width="2" d="M6 6l12 12M18 6 6 18" /></svg>
      </QuietIconButton>
      <QuietIconButton label="Sauver" disabled={savingSeason || seasonDraft === openedSeason.markdown} onclick={() => { void saveSeason(); }}>
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" aria-hidden="true"><path stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="m5 13 4 4L19 7" /></svg>
      </QuietIconButton>
    </div>
    {#if seasonError}<Alert color="red" class="mb-3">{seasonError}</Alert>{/if}
    <Card size="xl" class="season-editor overflow-hidden p-0">
      <RawMarkdown bind:value={seasonDraft} uri="file:///season/content.md" />
    </Card>
  {:else if openedCategory}
    <div class="mb-3 flex items-center justify-between gap-2">
      <Heading tag="h2" class="text-xl">{openedCategory.name}</Heading>
      {#if $canEdit}
      <ActionMenu>
        <button type="button" role="menuitem" onclick={() => openMarkdown('Modifier la catégorie', openedCategory?.markdown || `# ${openedCategory?.name || ''}\n`, saveCategoryMarkdownText)}>
          <PenOutline class="h-4 w-4 shrink-0" />
          Modifier
        </button>
      </ActionMenu>
      {/if}
    </div>
    <div class="mb-3">
      <Tabs tabStyle="underline" bind:selected={seasonView} classes={{ content: 'hidden' }} aria-label="Contenu de la saison">
        <TabItem key="players" title="Joueurs" />
        <TabItem key="sessions" title="Calendrier" />
      </Tabs>
    </div>
    {#if seasonView === 'sessions'}
      <Card size="xl" class="p-6">
        <div class="mb-4 flex flex-wrap items-center gap-2">
          <Button size="sm" color="alternative" onclick={() => showMonth(-1)}>Précédent</Button>
          <Button size="sm" color="alternative" onclick={() => showMonth(1)}>Suivant</Button>
          <Button size="sm" color="alternative" onclick={showToday}>Aujourd’hui</Button>
          <p class="min-w-40 px-2 text-center text-base font-semibold">{calendarTitle}</p>
        </div>
        <div class="border border-default-medium bg-gray-200 dark:bg-gray-800">
          <div class="grid grid-cols-7 border-b border-default-medium">
            {#each WEEKDAYS as name}
              <div class="px-1 py-2 text-center text-xs font-medium uppercase">{name}</div>
            {/each}
          </div>
          <div class="grid grid-cols-7">
            {#each calendarDays as cell, index (cell.iso)}
              {@const slot = cell.inMonth ? slotsByDate.get(cell.iso) : undefined}
              {@const col = index % 7}
              {@const lastRow = index >= calendarDays.length - 7}
              {@const leftIn = col > 0 && calendarDays[index - 1].inMonth}
              {@const aboveIn = index >= 7 && calendarDays[index - 7].inMonth}
              {@const rightIn = col < 6 && calendarDays[index + 1].inMonth}
              {@const belowIn = !lastRow && calendarDays[index + 7].inMonth}
              {#if cell.inMonth}
                <div class="relative min-h-24 border-default-medium bg-white p-1 dark:bg-neutral-primary {col < 6 && rightIn ? 'border-r' : ''} {!lastRow && belowIn ? 'border-b' : ''} {cell.iso === todayIso ? 'z-10 ring-2 ring-inset ring-primary-700' : ''} {!slot && $canEdit ? 'cursor-pointer' : ''}" onclick={() => { if (!slot && $canEdit) openDialog('slot', cell.iso); }}>
                  <div class="text-sm">{cell.day}</div>
                  {#if slot}
                    <button type="button" class="mt-1 w-full cursor-pointer rounded px-1 py-0.5 text-left text-xs hover:underline" onclick={() => openSeasonDate(slot.date)}>{slot.sessionName}</button>
                  {/if}
                </div>
              {:else}
                <div class="min-h-24 border-dotted border-default-medium bg-gray-100 dark:bg-gray-700 {col < 6 ? 'border-r' : ''} {!lastRow ? 'border-b' : ''} {leftIn ? 'border-l' : ''} {aboveIn ? 'border-t' : ''}"></div>
              {/if}
            {/each}
          </div>
        </div>
      </Card>
    {:else}
      <Card size="xl" class="p-6">
        {@render photoBanner('mb-3')}
        <div class="flex flex-wrap gap-3">
          {#each visiblePlayers as player (player.id)}
            <button type="button" class="group cursor-pointer" onclick={() => openPlayer(player.id)}>
              <span class="flex h-16 w-60 items-stretch overflow-hidden rounded-2xl border border-default-medium bg-white shadow-[0_4px_14px_rgba(15,23,42,0.14)] transition group-hover:-translate-y-0.5 group-hover:shadow-[0_8px_20px_rgba(15,23,42,0.18)] dark:bg-neutral-primary dark:shadow-[0_4px_14px_rgba(0,0,0,0.45)]">
                <span class="flex min-w-0 flex-1 items-center justify-center px-3 text-center text-sm leading-tight font-medium"><span class="line-clamp-3 break-words">{player.name}</span></span>
                {#if portraits[player.id]}
                  <img src={portraits[player.id]} alt="" class="h-16 w-16 shrink-0 object-cover" />
                {:else}
                  <span class="flex h-16 w-16 shrink-0 items-center justify-center bg-gray-100 text-xs dark:bg-gray-700">Photo</span>
                {/if}
              </span>
            </button>
          {:else}
            <p class="text-sm">Aucun joueur</p>
          {/each}
        </div>
      </Card>
    {/if}
  {:else if $navArea === 'themes' && !openedTheme}
    <div class="mb-3 flex items-center justify-between gap-2">
      <Heading tag="h2" class="text-xl">Phases</Heading>
      {#if $canEdit}
        <QuietIconButton label="Ajouter une phase" onclick={() => openMarkdown('Ajouter une phase', '# \n', createTheme)}>
          <PlusOutline class="h-4 w-4" />
        </QuietIconButton>
      {/if}
    </div>
    <Card size="xl" class="p-6">
    {@render orderAlert()}
    <SearchTable search={false}>
      <TableHead>
        <TableHeadCell>Nom</TableHeadCell>
        {#if $canEdit}<TableHeadCell class="w-14"><span class="sr-only">Actions</span></TableHeadCell>{/if}
      </TableHead>
      <TableBody>
        {#each visibleThemes as theme (theme.id)}
          <TableBodyRow
            class={phone || !$canEdit ? 'cursor-pointer' : drag.rowClass(themeIds, theme.id)}
            draggable={phone || !$canEdit ? 'false' : 'true'}
            ondragstart={(e: DragEvent) => { if (!phone && $canEdit) drag.start(e, theme.id); }}
            ondragover={(e: DragEvent) => { if (!phone && $canEdit) drag.over(e, theme.id); }}
            ondrop={(e: DragEvent) => { if (!phone && $canEdit) drag.drop(e, themeIds, theme.id, reorderThemes); }}
            ondragend={drag.end}
            onclick={() => openNavItem(theme.id)}
          >
            <TableBodyCell>{theme.name}</TableBodyCell>
            {#if $canEdit}
            <TableBodyCell class="py-0">
              <RowActions
                onedit={() => { void editPhase(theme); }}
                onup={phone && themeIds[0] !== theme.id ? () => { void moveTheme(theme.id, -1); } : undefined}
                ondown={phone && themeIds.at(-1) !== theme.id ? () => { void moveTheme(theme.id, 1); } : undefined}
                ondelete={() => askDeleteTheme(theme)}
              />
            </TableBodyCell>
            {/if}
          </TableBodyRow>
        {:else}
          <TableBodyRow><TableBodyCell colspan={($canEdit ? 1 : 0) + 1}>Aucune phase</TableBodyCell></TableBodyRow>
        {/each}
      </TableBody>
    </SearchTable>
    </Card>
  {:else if openedTheme}
    <div class="mb-3 flex items-center justify-between gap-2">
      <Heading tag="h2" class="text-xl">Principes</Heading>
      {#if $canEdit}
        <QuietIconButton label="Ajouter un principe" onclick={() => openMarkdown('Ajouter un principe', '# \n', createThemeSession)}>
          <PlusOutline class="h-4 w-4" />
        </QuietIconButton>
      {/if}
    </div>
    <Card size="xl" class="p-6">
      {@render orderAlert()}
      <SearchTable search={false}>
        <TableHead>
          <TableHeadCell>Nom</TableHeadCell>
          {#if $canEdit}<TableHeadCell class="w-14"><span class="sr-only">Actions</span></TableHeadCell>{/if}
        </TableHead>
        <TableBody>
          {#each visibleSessions as session (session.id)}
            <TableBodyRow
              class={phone || !$canEdit ? 'cursor-pointer' : drag.rowClass(sessionIds, session.id)}
              draggable={phone || !$canEdit ? 'false' : 'true'}
              ondragstart={(e: DragEvent) => { if (!phone && $canEdit) drag.start(e, session.id); }}
              ondragover={(e: DragEvent) => { if (!phone && $canEdit) drag.over(e, session.id); }}
              ondrop={(e: DragEvent) => { if (!phone && $canEdit) drag.drop(e, sessionIds, session.id, ids => reorderThemeSessions(openedTheme.id, ids)); }}
              ondragend={drag.end}
              onclick={() => openNavChild(session.id)}
            >
              <TableBodyCell>{session.name}</TableBodyCell>
              {#if $canEdit}
              <TableBodyCell class="py-0">
                <RowActions
                  onedit={() => { void editPrinciple(openedTheme, session); }}
                  onup={phone && sessionIds[0] !== session.id ? () => { void moveSession(session.id, -1); } : undefined}
                  ondown={phone && sessionIds.at(-1) !== session.id ? () => { void moveSession(session.id, 1); } : undefined}
                  ondelete={() => askDeleteSession(openedTheme, session)}
                >
                  {#if $themes.length > 1}
                    <button type="button" role="menuitem" onclick={() => startMovePrinciple(openedTheme.id, session.id)}>
                      <ArrowRightOutline class="h-4 w-4 shrink-0" />
                      Déplacer vers…
                    </button>
                  {/if}
                </RowActions>
              </TableBodyCell>
              {/if}
            </TableBodyRow>
          {:else}
            <TableBodyRow><TableBodyCell colspan={($canEdit ? 1 : 0) + 1}>Aucun principe</TableBodyCell></TableBodyRow>
          {/each}
        </TableBody>
      </SearchTable>
    </Card>
  {:else if $navArea === 'elements' && (elementHere?.kind === 'yaml' || elementHere?.kind === 'svg')}
    <div class="element-editor">
      {#key elementHere.path}
        {#if elementHere.kind === 'yaml'}
          <ElementYamlEditor file={elementHere.path} />
        {:else}
          <SvgEditor file={elementHere.path} />
        {/if}
      {/key}
    </div>
  {:else if $navArea === 'elements'}
    {@render panelTitle($navItem ? ($navItem.split('/').pop() || 'Éléments') : 'Éléments', $accountAdmin ? () => openDialog('library') : undefined, 'Ajouter')}
    <Card size="xl" class="p-6">
      <ElementGallery
        items={elementRows}
        onopen={(item) => openNavItem(elementRel(item.path))}
        ondelete={$accountAdmin ? askDeleteFile : undefined}
      />
    </Card>
  {/if}
  </div>
  {#if $settingsPage}
    <div class="element-editor">
      <SettingsEditor />
    </div>
  {/if}
</div>

<svelte:window onkeydown={(e) => { if (entryOpen && e.key === 'Escape') closeDialog(); }} />

<MarkdownDialog title={mdTitle} value={mdValue} bind:open={mdOpen} onsave={mdSave} />

<Modal title={dialogTitle} bind:open={entryOpen} size="md">
  <form id="entry-form" class="space-y-3" onsubmit={(e) => { e.preventDefault(); void confirmDialog(); }}>
    {#if dialog === 'season'}
      <Label>Nom <Input class="mt-1" bind:value={entryName} /></Label>
    {:else if dialog === 'slot'}
      <Label>Date <Input class="mt-1" type="date" bind:value={entryName} /></Label>
      <Label>Séance
        <Select class="mt-1" bind:value={sessionId} items={sessionChoices.map(session => ({ value: session.id, name: session.label }))} />
      </Label>
    {:else if dialog === 'library'}
      <Label>Type
        <Select class="mt-1" bind:value={libraryKind} items={[
          { value: 'folder', name: 'Dossier' },
          { value: 'yaml', name: 'Élément' },
          { value: 'svg', name: 'Dessin SVG' }
        ]} />
      </Label>
      <Label>Nom <Input class="mt-1" data-autofocus bind:value={entryName} /></Label>
    {:else}
      <Label>Répertoire
        <Input class="mt-1" bind:value={entryName} />
      </Label>
      <Label>Nom <Input class="mt-1" bind:value={plainName} /></Label>
    {/if}
    {#if dialogError}<Alert color="red">{dialogError}</Alert>{/if}
  </form>
  {#snippet footer()}
    <Button color="alternative" onclick={closeDialog}>Annuler</Button>
    <Button color="brand" type="submit" form="entry-form">OK</Button>
  {/snippet}
</Modal>

<ConfirmDelete bind:request={deleteRequest} />
<MovePrincipleDialog bind:open={movePrincipleOpen} themeId={movingPrinciple?.themeId || ''} sessionId={movingPrinciple?.sessionId || ''} />

<style>
  .off { display: none; }
  .element-editor {
    height: calc(var(--vvh, 100dvh) - 10.5rem - var(--safe-top) - var(--safe-bottom));
    min-height: 24rem;
  }
  :global(.schema-fill) .element-editor {
    flex: 1 1 auto;
    height: 100%;
    min-height: 0;
    overflow: hidden;
  }
  .eval-page.is-editing {
    display: flex;
    flex-direction: column;
    height: calc(var(--vvh, 100dvh) - 12.5rem - var(--safe-top) - var(--safe-bottom));
    min-height: 22rem;
  }
  :global(.is-wide) .eval-page.is-editing { --split-left: 28rem; }
  .eval-bar {
    display: flex;
    flex: 0 0 auto;
    align-items: center;
    gap: 0.75rem;
    min-height: 2.25rem;
    margin-bottom: 0.75rem;
  }
  .eval-actions {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    margin-left: auto;
  }
  .col-count {
    font-size: 0.85rem;
    font-weight: 700;
    line-height: 1;
  }
  .eval-frame {
    display: flex;
    flex: 1 1 auto;
    flex-direction: column;
    min-width: 0;
    min-height: 0;
    overflow: hidden;
    border: 1px solid var(--color-default-medium);
    border-radius: var(--radius-base);
    background: var(--color-neutral-primary);
  }
  .eval-pane,
  .eval-charts-pane {
    display: flex;
    flex-direction: column;
    min-width: 0;
    min-height: 0;
    height: 100%;
  }
  .eval-x {
    flex: 1 1 auto;
    min-width: 0;
    min-height: 0;
    overflow: auto;
    scrollbar-gutter: stable;
    overscroll-behavior: contain;
  }
  .eval-charts-pane { position: relative; }
  .eval-zoom {
    position: absolute;
    z-index: 5;
    top: 0.55rem;
    right: 0.55rem;
    pointer-events: none;
  }
  .zoom {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    height: 1.9rem;
    border: 1px solid color-mix(in srgb, var(--color-heading) 12%, transparent);
    border-radius: 999px;
    padding: 0 0.8rem;
    color: #14532d;
    background: rgba(255, 255, 255, 0.94);
    font-size: 0.75rem;
    font-weight: 600;
    letter-spacing: 0.01em;
    line-height: 1;
    box-shadow: 0 1px 2px rgba(15, 23, 42, 0.08);
    cursor: pointer;
    pointer-events: auto;
    transition: transform 0.12s ease, box-shadow 0.12s ease, border-color 0.12s ease;
  }
  .zoom:hover {
    border-color: #166534;
    box-shadow: 0 4px 10px rgba(15, 23, 42, 0.12);
    transform: translateY(-1px);
  }
  .eval-md { padding: 1rem; font-size: 0.975rem; line-height: 1.5; }
  .eval-md :global(h1) { margin: 0 0 0.75rem; font-size: 1.15rem; font-weight: 700; }
  .eval-md :global(h2) { margin: 0.9rem 0 0.3rem; font-size: 1rem; font-weight: 650; }
  .eval-md :global(p) { margin: 0.35rem 0; }
  .eval-md :global(ul) { margin: 0.25rem 0 0.6rem; padding-left: 1.15rem; list-style: disc; }
  .eval-md :global(li) { margin: 0.12rem 0; }
  .eval-md :global(.md-note) { list-style: none; color: #6b7280; }
  .eval-date {
    position: relative;
    z-index: 20;
    display: flex;
    align-items: center;
    gap: 0.65rem;
  }
  .eval-date-value {
    font-size: 0.95rem;
    line-height: 1.2;
  }
  .eval-date :global([data-scope="datepicker"]) { display: flex; }
  .eval-date :global([data-scope="datepicker"] > .relative) {
    display: flex;
    align-items: center;
  }
  .eval-date :global(input[data-part="input"]) {
    position: absolute;
    width: 1px;
    height: 1px;
    margin: 0;
    padding: 0;
    border: 0;
    opacity: 0;
    pointer-events: none;
  }
  .eval-date :global(button[data-part="trigger"]) {
    position: static;
    display: inline-flex;
    box-sizing: border-box;
    align-items: center;
    justify-content: center;
    width: 2.25rem;
    height: 2.25rem;
    min-width: 2.25rem;
    min-height: 2.25rem;
    padding: 0;
    border: 1px solid var(--color-default-medium);
    border-radius: 9999px;
    background: var(--color-neutral-primary);
    color: var(--color-heading);
    box-shadow: none;
  }
  .eval-date :global(button[data-part="trigger"]:hover) {
    background: var(--color-neutral-primary);
    color: var(--color-heading);
  }
  .eval-date :global(button[data-part="trigger"] svg) {
    width: 1rem;
    height: 1rem;
    color: currentColor;
  }
  .eval-editor {
    display: flex;
    flex-direction: column;
    box-sizing: border-box;
    height: 100%;
    min-height: 0;
    padding-bottom: 1rem;
  }
  :global(.season-editor) :global(.raw-md) {
    border: 0;
  }
  .eval-editor :global(.raw-md) {
    flex: 1 1 auto;
    height: auto;
    min-height: 0;
    border: 0;
  }
</style>
