<script lang="ts">
  import { mount, unmount, untrack, type Snippet } from 'svelte';
  import ItemContextMenu from './ItemContextMenu.svelte';
  import SelectionActions from './SelectionActions.svelte';
  import { canonicalPoint, coverScale, fieldLength, fileFrame, perspectiveDepth, schemaAxes, schemaFrame, spanCamera, unprojectView, worldOnPlane, worldPoint, type Camera, type Frame } from '$lib/editor/board';
  import { insertAnchor, nearestSegment, pathAnchors, pathHint, pathKind, removeAnchor, setPathKind, stampPath } from '$lib/editor/pathEdit';
  import { nearerStroke } from '$lib/editor/hit';
  import { SNAP_PX, boxPoints, snapOctant, snapShift, type SnapGuide, type SnapPoint } from '$lib/editor/snap';
  import { bindShapeControls, holdRotateCursor, pointerAngle, shapeAngle } from '$lib/editor/shapeHandles';
  import { fitShape, moveShapeKnot, rotateShape, shapeCenter, shapeKnots, translateShape, type FittedShape, type ShapeAttrs } from '$lib/editor/shapeModel';
  import { ratioBox, squareBox, type FitMode } from '$lib/schema/fit';
  import { passAimsAt, readArg, readShape } from '$lib/schema/edit';
  import { callAt, genreOf, listHome, parentGroupRef } from '$lib/schema/items';
  import { readArrowStyle, readStyle, type ShapeStyle } from '$lib/schema/shapeStyle';
  import type { LibraryEntry } from '$lib/schema/types';
  import AnimationBar from './AnimationBar.svelte';
  import { type ObjectTools } from './objectTools';
  import DrawingBoard from './DrawingBoard.svelte';
  import { barButtons, type BarContext } from '$lib/schema/bar';
  import { namedEntry, toolbarOf } from '$lib/schema/family';
  import { ballOnPlayer, ballRadius, ballTransform, playerTokenRadius } from '$lib/schema/ball';
  import { crispStrokes } from '$lib/schema/crisp';
  import { mapPath } from '$lib/schema/svgGeometry';
  import { chrome, groundColor } from '$lib/schema/scene';
  import { chooseTarget } from '$lib/schema/order';
  import { refreshUpright } from '$lib/schema/upright';
  import { curvePath, generateTrajectory, type Point } from '$lib/trajectory';
  import { frameOfSize, stretchSvg } from '$lib/schema/stretch';
  import { readSchema } from '$lib/schema/layout';
  import { declaredParams, isListText, snapAngle } from '$lib/schema/parameters';
  import { repeatGrid } from '$lib/schema/repeat';
  import { isColorValue } from '$lib/schema/params';
  import { actionAimsPlayer, bondOf, groupBlocksUngroup, groupChildRefs, groupHasBox, type EndBond } from '$lib/schema/edit';
  import { draftOf, type TrajectoryDraft } from '$lib/schema/arrowDraft';
  import { liveElementPreview, liveExercisePreview, loadExercisePreview, type ExercisePreview, type TrajectoryOverlay } from '$lib/schema/preview';
  import { titleOffset } from '$lib/schema/title';
  import { settings, styledSession } from '$lib/schema/viewStyles';
  import type { SchemaDoc, TrajectorySpec } from '$lib/schema/types';
  import TrajectoryControls from './TrajectoryControls.svelte';

  let {
    at = '',
    exerciseId = '',
    element = false,
    elementId = '',
    pitchDoc = null as SchemaDoc | null,
    compact = false,
    fitted = false,
    source = undefined as string | undefined,
    editable = false,
    selected = '',
    onpick = undefined as ((ref: string, focus?: boolean) => void) | undefined,
    onmove = undefined as ((ref: string, x: number, y: number) => void) | undefined,
    onmoves = undefined as ((
      moves: { ref: string; x: number; y: number }[],
      slides: { ref: string; dx: number; dy: number }[],
      shapes?: { ref: string; attrs: Record<string, string> }[]
    ) => void) | undefined,
    onknot = undefined as ((ref: string, role: 'start' | 'via' | 'end', index: number, x: number, y: number, bind?: { link?: string; at?: string; owner?: string } | { pair: true } | null) => void) | undefined,
    onvia = undefined as ((ref: string, action: 'add' | 'remove', index: number, x?: number, y?: number) => void) | undefined,
    ontune = undefined as ((ref: string, key: 'wave' | 'amp', value: number) => void) | undefined,
    onrotate = undefined as ((ref: string, angle: number) => void) | undefined,
    onresize = undefined as ((ref: string, w: number | null, h: number | null, x?: number | null, y?: number | null, pixels?: boolean) => void) | undefined,
    onlook = undefined as ((point: { x: number; y: number; ppm?: number }) => void) | undefined,
    onfooter = undefined as ((bar: Snippet | undefined) => void) | undefined,
    onshape = undefined as ((ref: string, attrs: Record<string, string>, tag?: string) => void) | undefined,
    onstyle = undefined as ((ref: string, style: ShapeStyle) => void) | undefined,
    onstyles = undefined as (() => void) | undefined,
    library = [] as LibraryEntry[],
    onforget = undefined as ((ref: string | string[]) => void) | undefined,
    onclone = undefined as ((ref: string) => void) | undefined,
    onclones = undefined as ((refs: string[]) => string[]) | undefined,
    onstamp = undefined as ((refs: string[], at: { x: number; y: number }) => string[]) | undefined,
    ongroup = undefined as ((refs: string[]) => void) | undefined,
    onungroup = undefined as ((ref: string, frame: { group: { x: number; y: number; w: number; h: number }; parent: { x: number; y: number; w: number; h: number } }) => void) | undefined,
    onparam = undefined as ((ref: string, key: string, value: string) => void) | undefined,
    onact = undefined as ((playerRef: string, kind: 'run' | 'dribble' | 'pass' | 'shoot', to: { x: number; y: number }, at?: number) => void) | undefined,
    onrekind = undefined as ((ref: string, kind: 'run' | 'dribble' | 'pass' | 'shoot') => void) | undefined,
    onunbind = undefined as ((ref: string, end: 'start' | 'end', point?: { x: number; y: number }) => void) | undefined,
    onball = undefined as ((playerRef: string, give: boolean) => void) | undefined,
    onmeet = undefined as ((ref: string, hold: boolean) => void) | undefined,
    onlock = undefined as ((ref: string, locked: boolean) => void) | undefined,
    ontitle = undefined as ((ref: string, role: 'start' | 'via' | 'end' | null, index: number, text: string, dx: number, dy: number) => void) | undefined,
    knot = $bindable<{ ref: string; role: 'start' | 'via' | 'end'; index: number } | null>(null),
    chosen = $bindable<string[]>([]),
    choicesOf = undefined as ((element: string) => { key: string; names: string[] }[]) | undefined,
    objectTools = $bindable<ObjectTools | null>(null),
    fitHome = $bindable(true),
    fitZoom = $bindable<(() => void) | undefined>(undefined),
    scaleTo = $bindable<((ppm: number) => void) | undefined>(undefined),
    displayPpm = $bindable(0),
    objectCenter = $bindable<(() => { x: number; y: number } | null) | undefined>(undefined),
    pageTilt = $bindable(0)
  }: {
    at?: string;
    exerciseId?: string;
    element?: boolean;
    elementId?: string;
    /** Schéma hôte, pour le style de pitch pendant l’édition d’un composant. */
    pitchDoc?: SchemaDoc | null;
    compact?: boolean;
    /** Cadre le dessin comme sur la page, sans le rendre modifiable. */
    fitted?: boolean;
    source?: string;
    editable?: boolean;
    selected?: string;
    onpick?: (ref: string, focus?: boolean) => void;
    onmove?: (ref: string, x: number, y: number) => void;
    onmoves?: (
      moves: { ref: string; x: number; y: number }[],
      slides: { ref: string; dx: number; dy: number }[],
      shapes?: { ref: string; attrs: Record<string, string> }[]
    ) => void;
    onknot?: (ref: string, role: 'start' | 'via' | 'end', index: number, x: number, y: number, bind?: { link?: string; at?: string; owner?: string } | { pair: true } | null) => void;
    onvia?: (ref: string, action: 'add' | 'remove', index: number, x?: number, y?: number) => void;
    ontune?: (ref: string, key: 'wave' | 'amp', value: number) => void;
    onrotate?: (ref: string, angle: number) => void;
    onresize?: (ref: string, w: number | null, h: number | null, x?: number | null, y?: number | null, pixels?: boolean) => void;
    onlook?: (point: { x: number; y: number; ppm?: number }) => void;
    /** Publie la barre d’animation pour qu’elle se place sous la zone de dessin. */
    onfooter?: (bar: Snippet | undefined) => void;
    onshape?: (ref: string, attrs: Record<string, string>, tag?: string) => void;
    onstyle?: (ref: string, style: ShapeStyle) => void;
    /** Clic droit sur le fond : styles écrits dans le schéma. */
    onstyles?: () => void;
    library?: LibraryEntry[];
    onforget?: (ref: string | string[]) => void;
    onclone?: (ref: string) => void;
    /** Copie chaque item. Renvoie les références des copies, dans l’ordre reçu. */
    onclones?: (refs: string[]) => string[];
    /** Tampon : clone la sélection à la position cliquée. */
    onstamp?: (refs: string[], at: { x: number; y: number }) => string[];
    ongroup?: (refs: string[]) => void;
    onungroup?: (ref: string, frame: { group: { x: number; y: number; w: number; h: number }; parent: { x: number; y: number; w: number; h: number } }) => void;
    /** Écrit ou retire un paramètre de l’item. Une valeur vide retire l’argument. */
    onparam?: (ref: string, key: string, value: string) => void;
    /** Ajoute une action au joueur. `at` l'insère à cet index. */
    onact?: (playerRef: string, kind: 'run' | 'dribble' | 'pass' | 'shoot', to: { x: number; y: number }, at?: number) => void;
    /** Change le type du geste. La cible reste. */
    onrekind?: (ref: string, kind: 'run' | 'dribble' | 'pass' | 'shoot') => void;
    /** Retire la liaison de l'extrémité cliquée. */
    onunbind?: (ref: string, end: 'start' | 'end', point?: { x: number; y: number }) => void;
    /** Donne ou retire le ballon de départ du joueur. */
    onball?: (playerRef: string, give: boolean) => void;
    /** Écrit le texte. `role` null : l’objet. Sinon le nœud. */
    ontitle?: (ref: string, role: 'start' | 'via' | 'end' | null, index: number, text: string, dx: number, dy: number) => void;
    knot?: { ref: string; role: 'start' | 'via' | 'end'; index: number } | null;
    /** Références sélectionnées, pour grouper depuis l’inspecteur. */
    chosen?: string[];
    /** Écrit ou retire `meet: hold` sur une course qui reçoit le ballon. */
    onmeet?: (ref: string, hold: boolean) => void;
    /** Écrit le verrou de sélection. `locked` est l’état voulu. */
    onlock?: (ref: string, locked: boolean) => void;
    /** Valeurs proposées pour l’élément cliqué. */
    choicesOf?: (element: string) => { key: string; names: string[] }[];
    /** Propriétés internes de l’objet sélectionné, lues par la barre sous les éléments. */
    objectTools?: ObjectTools | null;
    fitHome?: boolean;
    fitZoom?: () => void;
    /** Pose le zoom optique : 1 pixel du display = 1 pixel à l'écran quand `ppm` est celui du display. */
    scaleTo?: (ppm: number) => void;
    /** Pixels par mètre du display résolu pour la scène affichée. */
    displayPpm?: number;
    /** Centre du rectangle dessiné, en mètres. */
    objectCenter?: () => { x: number; y: number } | null;
    /** Inclinaison de la page, en degrés. */
    pageTilt?: number;
  } = $props();

  let preview = $state<ExercisePreview | null>(null);
  let shownFor = $state('');
  let error = $state('');
  let time = $state(0);
  let playing = $state(false);
  let grabbing = $state(false);
  let releaseSpin: (() => void) | null = null;
  let lensEl = $state<HTMLDivElement | null>(null);
  let sheetEl = $state<HTMLDivElement | null>(null);
  let board = $state<{ settle(retry?: boolean): void; nudge(pin: { lx: number; ly: number; worldX: number; worldY: number }): void; project(worldX: number, worldY: number): { x: number; y: number; ppm: number } | null } | null>(null);
  let viewEpoch = $state(0);
  let placedTitles = $state<{ ref: string; text: string; left: number; top: number; seat: 'center' | 'above' | 'top'; dx: number; dy: number; ppm: number }[]>([]);
  let titlePull: { ref: string; dx: number; dy: number; baseDx: number; baseDy: number; x: number; y: number; ppm: number } | null = $state(null);
  /** Point du monde qui doit rester sous le curseur après le prochain dessin. */
  let hold: { lx: number; ly: number; worldX: number; worldY: number; at: number } | null = null;
  type Spot = { role: string; index: number; x: number; y: number };
  type Member = {
    ref: string;
    arrow: boolean;
    zone?: boolean;
    x: number;
    y: number;
    w?: number;
    h?: number;
    ox: number;
    oy: number;
    sx: number;
    sy: number;
    relative: boolean;
    spots: Spot[];
  };
  type ShapeMove = {
    ref: string;
    tag: string;
    node: SVGGraphicsElement;
    attrs: ShapeAttrs;
  };
  let drag: {
    ref: string;
    canMove: boolean;
    moved: boolean;
    startX: number;
    startY: number;
    ox: number;
    oy: number;
    sx: number;
    sy: number;
    relative: boolean;
    mode: 'move' | 'rotate' | 'resize' | 'knot' | 'band' | 'box' | 'group' | 'zone';
    gx?: number;
    gy?: number;
    edge?: string;
    box?: { minX: number; minY: number; maxX: number; maxY: number };
    fitted?: {
      kind: 'shape' | 'player' | 'ball' | 'mark' | 'zone';
      node: SVGGraphicsElement;
      tag: string;
      attrs: ShapeAttrs;
      ux: number;
      uy: number;
      fit: FitMode;
    };
    role: 'start' | 'via' | 'end';
    index: number;
    axis: 'x' | 'y' | 'xy';
    ax: number;
    ay: number;
    angle: number;
    vx: number;
    vy: number;
    vw: number;
    vh: number;
    mw: number;
    mh: number;
    grabX: number;
    grabY: number;
    worldX: number;
    worldY: number;
    members: Member[];
    shapes: ShapeMove[];
    /** Réf du ballon inclus dans le bloc, pour que son dessin suive le geste. */
    art: string;
    /** Angle du pointeur au début d’une rotation de forme, et attributs qui en résultent. */
    spinOrigin?: number;
    spun?: ShapeAttrs;
    /** Repère écran → attributs, figé au début de l’étirement. */
    plane?: DOMMatrix | null;
    /** Zones de la même liste, figées au début du redimensionnement. */
    mates?: { ref: string; x: number; y: number; w: number; h: number; relative: boolean }[];
    /** Points figés au début du geste, en pixels d’écran. */
    snap?: {
      moving: SnapPoint[];
      targets: SnapPoint[];
      axes: { x: boolean; y: boolean };
      /** Le bord tiré suit le pointeur. Un déplacement translate les points. */
      track: 'pointer' | 'delta';
    };
    /** Liaison visée par le bout de flèche, pendant le geste. */
    knotLink?: { link?: string; at?: string; owner?: string } | null;
    /** Liaison déjà écrite sur cette extrémité, au début du geste. */
    endBond?: EndBond | null;
    /** Objet verrouillé sous le pointeur : un clic sans glisser le sélectionne. */
    lockedRef?: string;
    knotX?: number;
    knotY?: number;
  } | null = null;
  /** Sélection du dessin. Le premier est celui que le YAML suit. */
  let marks = $state<string[]>([]);
  let primary = '';
  /** Clic droit : garder l’objet choisi si le curseur du texte ne le suit pas. */
  let pinned = '';
  let band = $state<{ left: number; top: number; width: number; height: number } | null>(null);

  const token = $derived(source === undefined ? (exerciseId || at) : `live:${exerciseId || at}`);
  const active = $derived(preview && shownFor === token ? preview : null);
  const arrowOn = $derived(element && elementId.startsWith('arrow.'));
  let track = $state<TrajectoryDraft | null>(null);
  let tunedFor = $state('');
  const trackBase = $derived.by(() => {
    if (!arrowOn) return null;
    try {
      const doc = source ? readSchema(source) : null;
      return draftOf(doc && typeof doc === 'object' ? doc : null);
    } catch {
      return draftOf(null);
    }
  });
  const trackShown = $derived(track ?? trackBase);
  const pace = $derived($settings.speed);
  const pageDoc = $derived.by(() => {
    const text = source || preview?.source;
    if (!text) return null;
    try { return readSchema(text); } catch { return null; }
  });
  let cameraPpm = $state(0);
  const session = $derived(styledSession($settings, pitchDoc || pageDoc));
  const clock = $derived(active ? active.measure(session, pace) : null);
  const picture = $derived(active ? active.picture(time, editable, arrowOn && track && trackBase ? overlayOf(track, trackBase) : undefined, session, pace, $settings.display) : null);
  const titlePx = $derived(displayPpm > 0 && cameraPpm > 0 ? 13 * cameraPpm / displayPpm : 13);
  const svg = $derived(picture?.svg ?? '');
  $effect(() => {
    displayPpm = Number(svg.match(/\bdata-ppm="([^"]+)"/)?.[1]) || 0;
  });
  const ground = $derived(groundColor(svg));
  const titles = $derived(picture?.titles ?? []);
  const duration = $derived(clock?.duration ?? active?.duration ?? 0);

  $effect(() => {
    if (elementId === tunedFor) return;
    tunedFor = elementId;
    track = null;
  });

  function overlayOf(value: TrajectoryDraft, base: TrajectoryDraft): TrajectoryOverlay {
    const trajectory: TrajectorySpec = {};
    const params: Record<string, string | number> = {};
    if (value.motif !== base.motif) trajectory.motif = value.motif;
    if (Math.abs(value.wave - base.wave) > 1e-6) trajectory.wave = value.wave;
    if (Math.abs(value.amp - base.amp) > 1e-6) trajectory.amp = value.amp;
    if (Math.abs(value.phase - base.phase) > 1e-6) trajectory.phase = value.phase;
    if (value.side !== base.side) trajectory.side = value.side;
    if (Math.abs(value.taper - base.taper) > 1e-6) trajectory.taper = value.taper;
    if (value.ink !== base.ink) params.ink = value.ink;
    if (Math.abs(value.width - base.width) > 1e-6) params.width = value.width;
    if (value.dash !== base.dash) params.dash = value.dash;
    return { trajectory, params };
  }

  $effect(() => {
    const path = at;
    const id = exerciseId;
    const live = source;
    const names = library;
    const key = live === undefined ? (id || path) : `live:${id || path}`;
    if (!key) return;
    let cancelled = false;
    const task = element ? liveElementPreview(live || '', elementId, 'dark', false, names) : live === undefined ? loadExercisePreview(path, id, names) : liveExercisePreview(live, path, id, names);
    void task.then(next => {
      if (cancelled) return;
      preview = next;
      shownFor = key;
      error = '';
      if (live === undefined || time > next.duration) {
        time = 0;
        playing = false;
      }
    }).catch(err => {
      if (cancelled) return;
      if (live === undefined && shownFor === key) return;
      preview = null;
      shownFor = '';
      error = err instanceof Error ? err.message : 'Schéma illisible';
    });
    return () => { cancelled = true; };
  });

  $effect(() => {
    if (duration > 0 && time > duration) time = duration;
  });

  $effect(() => {
    if (!playing) return;
    const span = duration;
    let frame = 0;
    let last = 0;
    const tick = (now: number) => {
      frame = requestAnimationFrame(tick);
      if (span <= 0) {
        last = now;
        playing = false;
        return;
      }
      const delta = last ? now - last : 0;
      last = now;
      const next = time + delta / 1000;
      if (next >= span) {
        time = span;
        playing = false;
      } else {
        time = next;
      }
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  });

  function seekTime(value: number) {
    playing = false;
    const span = duration;
    time = Math.max(0, Math.min(value, span || value));
  }

  function togglePlay() {
    if (duration <= 0) return;
    if (!playing && time >= duration) time = 0;
    playing = !playing;
  }

  function resetAnimation() {
    playing = false;
    time = 0;
  }

  $effect(() => {
    const publish = onfooter;
    if (!publish) return;
    publish(compact || duration <= 0 ? undefined : animationBar);
    return () => publish(undefined);
  });

  function worldAt(event: { clientX: number; clientY: number }): { x: number; y: number } | null {
    const svgNode = sheetEl?.querySelector('svg');
    const host = lensEl;
    if (!(svgNode instanceof SVGSVGElement) || !host) return null;
    const frame = viewFrame(svgNode);
    if (!frame) return null;
    const rect = host.getBoundingClientRect();
    const box = svgNode.viewBox.baseVal;
    if (!(box.width > 0) || !(box.height > 0) || !(rect.width > 0) || !(rect.height > 0)) return null;
    const pose = { tilt: pageTilt, depth: perspectiveDepth(rect.width, rect.height) };
    const pre = unprojectView(event.clientX - rect.left, event.clientY - rect.top, rect.width, rect.height, pose);
    const shown = worldOnPlane(frame, { x: box.x, y: box.y, width: box.width, height: box.height }, rect.width, rect.height, pre.x, pre.y, coverScale(rect.width, rect.height, pose));
    return canonicalPoint(schemaAxes(svgNode), shown);
  }

  function viewFrame(root: SVGSVGElement): Frame | null {
    return schemaFrame(root) ?? fileFrame(root);
  }

  function samplePreset(root: SVGSVGElement, lensW: number, lensH: number): Camera | null {
    if (elementId.startsWith('sample.') && root.classList.contains('fc-bare')) return spanCamera(10, lensW, lensH);
    return null;
  }

  function fitKnots() {
    const root = sheetEl?.querySelector('svg');
    if (!(root instanceof SVGSVGElement)) return;
    const scale = Math.abs(root.getScreenCTM()?.a || 0) || 1;
    const radius = KNOT_PX / scale;
    const stroke = KNOT_STROKE_PX / scale;
    for (const node of root.querySelectorAll('[data-knot="1"]')) {
      if (!(node instanceof SVGCircleElement)) continue;
      if (!(Number(node.getAttribute('r')) > 0)) continue;
      node.setAttribute('r', String(radius));
      node.setAttribute('stroke-width', String(stroke));
    }
  }

  function refreshInk() {
    const root = sheetEl?.querySelector('svg');
    if (root instanceof SVGSVGElement) crispStrokes(root);
    fitKnots();
    if (marks.length >= 1) placeSelection();
  }

  function outerGroup(ref: string): string {
    const at = ref.indexOf('/group');
    return at < 0 ? ref : ref.slice(0, at + '/group'.length);
  }

  function nudgeGroup(ref: string, dx: number, dy: number) {
    const root = sheetEl;
    if (!root) return;
    const host = root.querySelector(`[data-group="${CSS.escape(ref)}"]`);
    if (host instanceof SVGElement) host.setAttribute('transform', `translate(${dx} ${dy})`);
    for (const node of root.querySelectorAll('[data-pick]')) {
      if (!(node instanceof SVGElement)) continue;
      const id = node.getAttribute('data-pick') || '';
      if (id === ref || !id.startsWith(`${ref}/`)) continue;
      if (node.closest(`[data-group="${CSS.escape(ref)}"]`)) continue;
      const base = node.getAttribute('data-base-transform');
      if (base == null) node.setAttribute('data-base-transform', node.getAttribute('transform') || '');
      const saved = node.getAttribute('data-base-transform') || '';
      node.setAttribute('transform', `translate(${dx} ${dy}) ${saved}`.trim());
    }
  }

  /** Mémorise la boîte d’un dessin par rapport à la zone, une seule fois pour le geste. */
  function pinBox(node: SVGElement, zx: number, zy: number, zw: number, zh: number) {
    if (node.hasAttribute('data-home-x')) return;
    node.setAttribute('data-home-x', node.getAttribute('x') || '0');
    node.setAttribute('data-home-y', node.getAttribute('y') || '0');
    node.setAttribute('data-home-w', node.getAttribute('width') || '0');
    node.setAttribute('data-home-h', node.getAttribute('height') || '0');
    node.setAttribute('data-home-zx', String(zx));
    node.setAttribute('data-home-zy', String(zy));
    node.setAttribute('data-home-zw', String(zw || 1));
    node.setAttribute('data-home-zh', String(zh || 1));
  }

  function drawnNumber(node: Element, name: string): number | null {
    const raw = node.getAttribute(name);
    if (raw == null || raw.includes('%')) return null;
    const value = Number(raw);
    return Number.isFinite(value) ? value : null;
  }

  /** Étend la géométrie. Le contour, les pointillés et le texte gardent leur taille. */
  function scaleDrawn(root: Element, sx: number, sy: number) {
    const put = (node: Element, name: string, value: number) => {
      node.setAttribute(name, String(Math.round(value * 10000) / 10000));
    };
    for (const node of [root, ...root.querySelectorAll('*')]) {
      for (const name of node.getAttributeNames()) {
        if (name.startsWith('data-crisp-')) node.removeAttribute(name);
      }
      const x = drawnNumber(node, 'x');
      const y = drawnNumber(node, 'y');
      const width = drawnNumber(node, 'width');
      const height = drawnNumber(node, 'height');
      if (x != null) put(node, 'x', x * sx);
      if (y != null) put(node, 'y', y * sy);
      if (width != null) put(node, 'width', width * sx);
      if (height != null) put(node, 'height', height * sy);
      for (const [name, factor] of [['cx', sx], ['cy', sy], ['rx', sx], ['ry', sy], ['x1', sx], ['y1', sy], ['x2', sx], ['y2', sy]] as const) {
        const value = drawnNumber(node, name);
        if (value != null) put(node, name, value * factor);
      }
      const points = node.getAttribute('points');
      if (points) {
        const values = points.trim().split(/[\s,]+/).map(Number);
        const pairs: string[] = [];
        for (let i = 0; i + 1 < values.length; i += 2) {
          if (!Number.isFinite(values[i]) || !Number.isFinite(values[i + 1])) continue;
          pairs.push(`${Math.round(values[i] * sx * 10000) / 10000},${Math.round(values[i + 1] * sy * 10000) / 10000}`);
        }
        if (pairs.length) node.setAttribute('points', pairs.join(' '));
      }
      const path = node.getAttribute('d');
      if (path) {
        try { node.setAttribute('d', mapPath(path, (value) => value * sx, (value) => value * sy)); } catch { /* tracé illisible */ }
      }
    }
  }

  /**
   * Le viewport d’un svg imbriqué est figé après sa première mise en page :
   * changer width ensuite ne change pas ce qu’on voit. On le recrée.
   */
  function retargetDrawing(node: SVGElement, x: number, y: number, w: number, h: number) {
    if (!(w > 0) || !(h > 0)) return;
    if (!node.hasAttribute('data-home-html')) {
      node.setAttribute('data-home-html', node.innerHTML);
      node.setAttribute('data-home-vb', node.getAttribute('viewBox') || `0 0 ${node.getAttribute('data-home-w') || w} ${node.getAttribute('data-home-h') || h}`);
    }
    const html = node.getAttribute('data-home-html') || '';
    const parts = (node.getAttribute('data-home-vb') || '').trim().split(/[\s,]+/).map(Number);
    const minX = parts[0] || 0;
    const minY = parts[1] || 0;
    const vw = parts[2] || Number(node.getAttribute('data-home-w')) || w;
    const vh = parts[3] || Number(node.getAttribute('data-home-h')) || h;
    const fresh = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    for (const attr of node.attributes) {
      if (attr.name === 'x' || attr.name === 'y' || attr.name === 'width' || attr.name === 'height' || attr.name === 'viewBox') continue;
      fresh.setAttribute(attr.name, attr.value);
    }
    fresh.setAttribute('x', String(x));
    fresh.setAttribute('y', String(y));
    fresh.setAttribute('width', String(w));
    fresh.setAttribute('height', String(h));
    fresh.setAttribute('viewBox', `0 0 ${w} ${h}`);
    const wrap = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    const sx = w / vw;
    const sy = h / vh;
    wrap.setAttribute('transform', `translate(${-minX * sx} ${-minY * sy})`);
    wrap.innerHTML = html;
    scaleDrawn(wrap, sx, sy);
    fresh.appendChild(wrap);
    node.replaceWith(fresh);
  }

  /** Replace la boîte selon sa part de la zone. Un rectangle de zone est en y montant, un dessin est en y écran. */
  function scaleBox(node: SVGElement, length: number, world: boolean, x: number, y: number, w: number, h: number) {
    const hx = Number(node.getAttribute('data-home-x'));
    const hy = Number(node.getAttribute('data-home-y'));
    const hw = Number(node.getAttribute('data-home-w'));
    const hh = Number(node.getAttribute('data-home-h'));
    const zx = Number(node.getAttribute('data-home-zx'));
    const zy = Number(node.getAttribute('data-home-zy'));
    const zw = Number(node.getAttribute('data-home-zw')) || 1;
    const zh = Number(node.getAttribute('data-home-zh')) || 1;
    const worldY = world ? hy : length - (hy + hh);
    const nx = x + ((hx - zx) / zw) * w;
    const ny = y + ((worldY - zy) / zh) * h;
    const nw = (hw / zw) * w;
    const nh = (hh / zh) * h;
    const screenY = length - (ny + nh);
    if (!world && node instanceof SVGSVGElement) {
      retargetDrawing(node, nx, screenY, nw, nh);
      return;
    }
    node.setAttribute('x', String(nx));
    node.setAttribute('y', String(world ? ny : screenY));
    node.setAttribute('width', String(nw));
    node.setAttribute('height', String(nh));
  }

  /** Déplace le rectangle de zone, son dessin, et les sous-zones qui en dépendent. */
  function paintZone(ref: string, x: number, y: number, w: number, h: number) {
    const sheet = sheetEl;
    const root = sheet?.querySelector('svg');
    const zone = sheet?.querySelector(`[data-kind="zone"][data-pick="${CSS.escape(ref)}"]`);
    if (!sheet || !(zone instanceof SVGGraphicsElement) || !(root instanceof SVGSVGElement)) return;
    const axes = schemaAxes(root);
    const length = axes ? fieldLength(axes) : 0;
    const prev = boxAttrs(zone);
    zone.setAttribute('x', String(x));
    zone.setAttribute('y', String(y));
    zone.setAttribute('width', String(w));
    zone.setAttribute('height', String(h));
    const paint = (node: SVGElement, world: boolean) => {
      pinBox(node, prev.x, prev.y, prev.w, prev.h);
      scaleBox(node, length, world, x, y, w, h);
    };
    for (const field of sheet.querySelectorAll(`[data-field="${CSS.escape(ref)}"]`)) {
      if (!(field instanceof SVGElement) || field === zone || !field.hasAttribute('width')) continue;
      paint(field, false);
    }
    const prefix = `${ref}/`;
    for (const node of sheet.querySelectorAll('[data-pick], [data-field]')) {
      if (!(node instanceof SVGElement) || node === zone || node.closest('#svg-selection')) continue;
      const id = node.getAttribute('data-pick') || node.getAttribute('data-field') || '';
      if (!id.startsWith(prefix) || !node.hasAttribute('width')) continue;
      paint(node, node.getAttribute('data-kind') === 'zone');
    }
    syncBorders(ref);
  }

  function phaseOf(start: number, dash: string): string {
    const parts = dash.trim().split(/[\s,]+/).map(Number).filter(part => Number.isFinite(part) && part > 0);
    if (!parts.length) return '';
    const pattern = parts.length % 2 === 1 ? [...parts, ...parts] : parts;
    const period = pattern.reduce((sum, part) => sum + part, 0);
    if (!(period > 0)) return '';
    const rest = start % period;
    const value = Math.round((rest < 0 ? rest + period : rest) * 10000) / 10000;
    return String(Object.is(value, -0) ? 0 : value);
  }

  /** Le contour suit le rectangle pendant le glisser. Son pointillé reste calé sur l’axe. */
  function syncBorders(ref: string) {
    const drawn = sheetEl?.querySelector(`svg[data-field="${CSS.escape(ref)}"]`);
    if (!(drawn instanceof SVGSVGElement)) return;
    const x = Number(drawn.getAttribute('x') || 0);
    const y = Number(drawn.getAttribute('y') || 0);
    const w = Number(drawn.getAttribute('width') || 0);
    const h = Number(drawn.getAttribute('height') || 0);
    const put = (node: SVGLineElement, name: string, value: number) => {
      node.removeAttribute(`data-crisp-${name}`);
      node.setAttribute(name, String(Math.round(value * 10000) / 10000));
    };
    for (const node of sheetEl?.querySelectorAll(`line[data-border="1"][data-field="${CSS.escape(ref)}"]`) ?? []) {
      if (!(node instanceof SVGLineElement)) continue;
      const edge = node.getAttribute('data-edge');
      const dash = node.getAttribute('stroke-dasharray') || '';
      if (edge === 'w' || edge === 'e') {
        const px = edge === 'w' ? x : x + w;
        put(node, 'x1', px);
        put(node, 'x2', px);
        put(node, 'y1', y);
        put(node, 'y2', y + h);
        const phase = phaseOf(y, dash);
        if (phase) node.setAttribute('stroke-dashoffset', phase);
      } else if (edge === 'n' || edge === 's') {
        const py = edge === 'n' ? y : y + h;
        put(node, 'y1', py);
        put(node, 'y2', py);
        put(node, 'x1', x);
        put(node, 'x2', x + w);
        const phase = phaseOf(x, dash);
        if (phase) node.setAttribute('stroke-dashoffset', phase);
      }
    }
  }

  function boxAttrs(node: SVGGraphicsElement): { x: number; y: number; w: number; h: number } {
    return {
      x: Number(node.getAttribute('x') || 0),
      y: Number(node.getAttribute('y') || 0),
      w: Number(node.getAttribute('width') || 0),
      h: Number(node.getAttribute('height') || 0)
    };
  }

  export function ungroupFrame(ref: string) {
    return groupFrame(ref);
  }

  function groupFrame(ref: string): { group: { x: number; y: number; w: number; h: number }; parent: { x: number; y: number; w: number; h: number } } | null {
    const root = sheetEl?.querySelector('svg');
    if (!(root instanceof SVGSVGElement)) return null;
    const node = root.querySelector(`[data-field="${CSS.escape(ref)}"]`);
    if (!(node instanceof SVGGraphicsElement)) return null;
    const group = boxAttrs(node);
    const parentRef = parentGroupRef(ref);
    const parentNode = parentRef && callAt(parentRef)?.family === '$group'
      ? root.querySelector(`[data-field="${CSS.escape(parentRef)}"]`)
      : [...root.querySelectorAll('[data-field]')].find(item => /(?:^|\/)pitch(?:\.|\/|$)/.test(item.getAttribute('data-field') || ''));
    const parent = parentNode instanceof SVGGraphicsElement ? boxAttrs(parentNode) : group;
    return { group, parent };
  }

  function sameList(refs: string[]): boolean {
    if (refs.length < 2) return false;
    const key = listHome(refs[0]);
    return Boolean(key) && refs.every(item => listHome(item) === key);
  }

  function shift(ref: string, x: number, y: number, stick = true) {
    const root = sheetEl;
    if (!root) return;
    const nodes = [...root.querySelectorAll(`[data-ref="${CSS.escape(ref)}"]`)];
    const handle = nodes.find(node => node.hasAttribute('data-handle'));
    const ball = root.querySelector('[data-ball]');
    if (stick && handle && ball instanceof SVGElement && handle.hasAttribute('cx')) {
      const bx = Number(ball.getAttribute('data-x') ?? ball.getAttribute('cx'));
      const by = Number(ball.getAttribute('data-y') ?? ball.getAttribute('cy'));
      const cx = Number(handle.getAttribute('cx'));
      const cy = Number(handle.getAttribute('cy'));
      const dx = bx - cx;
      const dy = by - cy;
      const near = Math.hypot(dx, dy);
      let closest = near;
      for (const node of root.querySelectorAll('circle[data-handle]')) {
        const distance = Math.hypot(bx - Number(node.getAttribute('cx')), by - Number(node.getAttribute('cy')));
        if (distance < closest) closest = distance;
      }
      const token = root.querySelector(`[data-kind="player"][data-pick="${CSS.escape(handle.getAttribute('data-ref') || '')}"]`);
      const playerR = Number(token?.getAttribute('data-radius')) || playerTokenRadius;
      const ballR = Number(ball.getAttribute('data-radius')) || ballRadius;
      const gap = playerR + ballR * 0.4;
      if (near <= closest + playerR * 0.05 && near < gap + playerR * 0.35) {
        const nextX = x + dx;
        const nextY = y + dy;
        ball.setAttribute('data-x', String(nextX));
        ball.setAttribute('data-y', String(nextY));
        ball.setAttribute('transform', ballTransform(nextX, nextY, Number(ball.getAttribute('data-radius')) || undefined, Number(ball.getAttribute('data-radius-y')) || undefined));
      }
    }
    for (const node of nodes) {
      if (!(node instanceof SVGElement)) continue;
      if (node.tagName === 'circle') {
        node.setAttribute('cx', String(x));
        node.setAttribute('cy', String(y));
      } else if (node.tagName === 'rect') {
        node.setAttribute('x', String(x + Number(node.getAttribute('data-dx') || 0)));
        node.setAttribute('y', String(y + Number(node.getAttribute('data-dy') || 0)));
      } else if (node.getAttribute('data-kind') === 'mark') {
        node.setAttribute('data-x', String(x));
        node.setAttribute('data-y', String(y));
        faceMark(node);
      } else if (node.getAttribute('data-kind') === 'player') {
        const angle = node.getAttribute('data-angle') || '0';
        node.setAttribute('data-x', String(x));
        node.setAttribute('data-y', String(y));
        node.setAttribute('transform', `translate(${x} ${y}) rotate(${angle})`);
      } else {
        node.setAttribute('transform', `translate(${x} ${y})`);
      }
    }
  }

  function localOf(angle: number, ax: number, ay: number, world: { x: number; y: number }): { x: number; y: number } {
    const t = angle * Math.PI / 180;
    const cos = Math.cos(t);
    const sin = Math.sin(t);
    const dx = world.x - ax;
    const dy = world.y - ay;
    return { x: dx * cos + dy * sin, y: -dx * sin + dy * cos };
  }

  function lengthFrom(edge: number, origin: number, extent: number, horizontal: boolean): number {
    const floor = Math.max(extent * 0.15, 0.05);
    if (horizontal) {
      const far = origin + extent;
      if (Math.abs(far) < 1e-4) return Math.max(floor, Math.abs(edge));
      return Math.max(floor, edge * extent / far);
    }
    const share = extent ? (0 - origin) / extent : 0;
    if (Math.abs(share) < 1e-4) return Math.max(floor, Math.abs(edge));
    return Math.max(floor, edge / share);
  }

  function paintSize(group: SVGElement, w: number, h: number) {
    const vx = Number(group.getAttribute('data-vx'));
    const vy = Number(group.getAttribute('data-vy'));
    const vw = Number(group.getAttribute('data-vw'));
    const vh = Number(group.getAttribute('data-vh'));
    const mold = group.querySelector('[data-mold]');
    const ink = group.querySelector('[data-ink]');
    if (!(mold instanceof SVGElement) || !(ink instanceof SVGElement) || !(vw > 0) || !(vh > 0)) return;
    const xRule = group.getAttribute('data-stretch-x') || undefined;
    const yRule = group.getAttribute('data-stretch-y') || undefined;
    const ux = Number(group.getAttribute('data-ux')) || 1;
    const uy = Number(group.getAttribute('data-uy')) || 1;
    const drawn = stretchSvg({
      markup: mold.innerHTML,
      viewBox: `${vx} ${vy} ${vw} ${vh}`,
      stretch: { x: xRule, y: yRule }
    }, w / ux, h / uy);
    ink.innerHTML = drawn.markup;
    const factor = 1;
    const u = Number(group.getAttribute('data-u')) || 1;
    const draw = group.querySelector('[data-draw]');
    if (draw instanceof SVGElement) {
      draw.setAttribute('transform', `scale(${factor * ux} ${-factor * uy})`);
      refreshUpright(group, Number(group.getAttribute('data-angle')) || 0);
    }
    const pad = chrome.pad * u;
    const frame = frameOfSize({ x: vx, y: vy, w: vw, h: vh }, w, h);
    const rect = group.querySelector('[data-frame]');
    const left = frame.x * factor - pad;
    const bottom = frame.y * factor - pad;
    const width = frame.w * factor + pad * 2;
    const height = frame.h * factor + pad * 2;
    if (rect instanceof SVGElement) {
      rect.setAttribute('x', String(left));
      rect.setAttribute('y', String(bottom));
      rect.setAttribute('width', String(width));
      rect.setAttribute('height', String(height));
    }
    const size = chrome.handle * u;
    const place = (axis: string, cx: number, cy: number) => {
      const node = group.querySelector(`[data-resize="${axis}"]`);
      if (!(node instanceof SVGElement)) return;
      node.setAttribute('x', String(cx - size / 2));
      node.setAttribute('y', String(cy - size / 2));
    };
    place('x', left + width, bottom + height / 2);
    place('y', left + width / 2, bottom + height);
    place('xy', left + width, bottom + height);
    const knob = group.querySelector('[data-rotate] circle[cy]');
    if (knob instanceof SVGElement) knob.setAttribute('cy', String(bottom + height + (chrome.knob + chrome.knobGap) * u));
    group.setAttribute('data-mw', String(w));
    group.setAttribute('data-mh', String(h));
  }

  function knotGroup(ref: string): Element | null {
    return sheetEl?.querySelector(`[data-knots="${CSS.escape(ref)}"]`) ?? null;
  }

  /** Point fixe du segment dont on déplace l’extrémité. */
  function knotAnchor(ref: string, role: string): Point | null {
    const group = knotGroup(ref);
    if (!group) return null;
    const points = knotPoints(group);
    if (points.length < 2) return null;
    if (role === 'start') return points[1] ?? null;
    if (role === 'end') return points[points.length - 2] ?? null;
    return null;
  }

  function knotPoints(group: Element): Point[] {
    const nodes = [...group.querySelectorAll('[data-role]')];
    const start = nodes.find(node => node.getAttribute('data-role') === 'start');
    const end = nodes.find(node => node.getAttribute('data-role') === 'end');
    const vias = nodes
      .filter(node => node.getAttribute('data-role') === 'via')
      .sort((a, b) => Number(a.getAttribute('data-index')) - Number(b.getAttribute('data-index')));
    return [start, ...vias, end].flatMap(node => {
      if (!(node instanceof Element)) return [];
      return [{ x: Number(node.getAttribute('cx')), y: Number(node.getAttribute('cy')) }];
    });
  }

  function pointSegment(p: Point, a: Point, b: Point): number {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = dx * dx + dy * dy;
    const t = len > 0 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len)) : 0;
    return Math.hypot(p.x - (a.x + dx * t), p.y - (a.y + dy * t));
  }

  function segmentNear(points: Point[], world: Point): number {
    let best = 0;
    let dist = Infinity;
    for (let i = 0; i < points.length - 1; i += 1) {
      const gap = pointSegment(world, points[i], points[i + 1]);
      if (gap < dist) {
        dist = gap;
        best = i;
      }
    }
    return best;
  }

  function storedAt(ref: string, world: Point): Point {
    const group = knotGroup(ref);
    const ox = Number(group?.getAttribute('data-ox') || 0);
    const oy = Number(group?.getAttribute('data-oy') || 0);
    const sx = Number(group?.getAttribute('data-sx') || 0);
    const sy = Number(group?.getAttribute('data-sy') || 0);
    if (group?.getAttribute('data-rel') !== '1') return { x: world.x - ox, y: world.y - oy };
    return { x: sx ? (world.x - ox) / sx : 0, y: sy ? (world.y - oy) / sy : 0 };
  }

  function paintKnot(ref: string, role: string, index: number, world: Point) {
    const group = knotGroup(ref);
    if (!(group instanceof SVGGElement)) return;
    const circle = [...group.querySelectorAll('[data-knot]')].find(node =>
      node.getAttribute('data-role') === role && Number(node.getAttribute('data-index')) === index
    );
    if (circle instanceof SVGCircleElement) {
      circle.setAttribute('cx', String(world.x));
      circle.setAttribute('cy', String(world.y));
      if (role === 'start' || role === 'end') {
        const on = Boolean(drag?.knotLink) || Boolean(drag?.endBond);
        circle.classList.toggle('fc-bound', on);
      }
    }
    let ghost = group.querySelector('[data-ghost]');
    if (!(ghost instanceof SVGPathElement)) {
      ghost = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      ghost.setAttribute('data-ghost', '1');
      ghost.setAttribute('fill', 'none');
      ghost.setAttribute('class', 'fc-picked');
      ghost.setAttribute('stroke-dasharray', '0.35 0.22');
      ghost.setAttribute('stroke-width', '0.12');
      ghost.setAttribute('pointer-events', 'none');
      group.insertBefore(ghost, group.firstChild);
    }
    ghost.setAttribute('d', curvePath(knotPoints(group)));
  }

  /** Le joueur sous la pointe change de teinte : relâcher l’associe. */
  function markAim(hit: { link?: string; owner?: string } | null) {
    const root = sheetEl;
    if (!root) return;
    for (const node of root.querySelectorAll('[data-aim]')) node.remove();
    for (const node of root.querySelectorAll('.fc-aim')) node.classList.remove('fc-aim');
    if (!hit) return;
    let player: Element | null = null;
    if (hit.link?.includes(':')) {
      player = root.querySelector(`[data-kind="player"][data-link="${CSS.escape(hit.link)}"]`);
    }
    if (!player && hit.owner) {
      const playerRef = hit.owner.replace(/\/actions\/\d+\/[^/]+$/, '');
      if (playerRef !== hit.owner) player = root.querySelector(`[data-kind="player"][data-pick="${CSS.escape(playerRef)}"]`);
    }
    if (!(player instanceof SVGGElement)) return;
    player.classList.add('fc-aim');
    const ring = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    const radius = Number(player.getAttribute('data-radius'));
    ring.setAttribute('data-aim', '1');
    ring.setAttribute('r', String((Number.isFinite(radius) && radius > 0 ? radius : playerTokenRadius) * 1.08));
    ring.setAttribute('fill', '#f59e0b');
    ring.setAttribute('fill-opacity', '0.34');
    ring.setAttribute('stroke', '#f59e0b');
    ring.setAttribute('stroke-width', '0.14');
    ring.setAttribute('pointer-events', 'none');
    player.appendChild(ring);
  }

  /** Pointe libérée, en retrait du joueur, le long du dernier segment. */
  function freedSpot(ref: string, end: 'start' | 'end', link: string): { x: number; y: number } | undefined {
    if (!link.includes(':') || !sheetEl) return undefined;
    const player = sheetEl.querySelector(`[data-kind="player"][data-link="${CSS.escape(link)}"]`);
    const px = Number(player?.getAttribute('data-x'));
    const py = Number(player?.getAttribute('data-y'));
    if (!Number.isFinite(px) || !Number.isFinite(py)) return undefined;
    const radius = Number(player?.getAttribute('data-radius'));
    const token = (Number.isFinite(radius) && radius > 0 ? radius : playerTokenRadius) + 0.4;
    const host = knotGroup(ref);
    const points = host ? knotPoints(host) : [];
    const arrow = sheetEl.querySelector(`[data-kind="arrow"][data-pick="${CSS.escape(ref)}"]`);
    const fallback = end === 'end'
      ? { x: Number(arrow?.getAttribute('data-x1')), y: Number(arrow?.getAttribute('data-y1')) }
      : { x: Number(arrow?.getAttribute('data-x2')), y: Number(arrow?.getAttribute('data-y2')) };
    const tip = end === 'end' ? points[points.length - 1] : points[0];
    const seen = tip && Number.isFinite(tip.x) ? Math.hypot(tip.x - px, tip.y - py) : 0;
    const keep = Math.max(token, seen + 0.45);
    const from = end === 'end' ? points[points.length - 2] : points[1];
    const ox = from && Number.isFinite(from.x) ? from.x : fallback.x;
    const oy = from && Number.isFinite(from.y) ? from.y : fallback.y;
    if (!Number.isFinite(ox) || !Number.isFinite(oy)) return { x: round3(px - keep), y: round3(py) };
    const dx = px - ox;
    const dy = py - oy;
    const len = Math.hypot(dx, dy);
    if (len < 1e-4) return { x: round3(px - keep), y: round3(py) };
    const back = Math.min(keep, Math.max(0.2, len - 0.35));
    return { x: round3(px - (dx / len) * back), y: round3(py - (dy / len) * back) };
  }

  function releaseLink(ref: string, end: 'start' | 'end') {
    const bond = source ? bondOf(source, ref, end) : null;
    onunbind?.(ref, end, bond ? freedSpot(ref, end, bond.link) : undefined);
  }

  /** Le tracé suit le bout tout de suite, pour que le cadre se recalcule avant le relâchement. */
  function paintArrowLive(ref: string) {
    const knots = knotGroup(ref);
    const arrow = sheetEl?.querySelector(`[data-kind="arrow"][data-pick="${CSS.escape(ref)}"]`);
    if (!(knots instanceof Element) || !(arrow instanceof SVGElement)) return;
    const points = knotPoints(knots);
    if (points.length < 2) return;
    const start = points[0];
    const end = points[points.length - 1];
    arrow.setAttribute('data-x1', String(start.x));
    arrow.setAttribute('data-y1', String(start.y));
    arrow.setAttribute('data-x2', String(end.x));
    arrow.setAttribute('data-y2', String(end.y));
    const motif = arrow.getAttribute('data-motif');
    const curve = arrow.getAttribute('data-curve');
    const read = (name: string) => {
      const value = Number(arrow.getAttribute(name));
      return Number.isFinite(value) ? value : undefined;
    };
    let d = '';
    try {
      d = generateTrajectory({
        start,
        end,
        via: points.slice(1, -1),
        motif: motif === 'sine' || motif === 'zigzag' ? motif : 'none',
        wave: read('data-wave'),
        amp: read('data-amp'),
        curve: curve === 'line' || curve === 'smooth' || curve === 'free' ? curve : undefined
      }).d;
    } catch {
      d = '';
    }
    if (!d) d = curvePath(points);
    if (!d) return;
    for (const path of arrow.querySelectorAll('[data-track], [data-line]')) path.setAttribute('d', d);
  }

  /** Objets sous le pointeur, du dessus vers le dessous. */
  function objectHits(event: { clientX: number; clientY: number }): { ref: string; node: Element; z: number }[] {
    const root = sheetEl;
    if (!root) return [];
    const seen = new Set<string>();
    const found: { ref: string; node: Element; z: number }[] = [];
    for (const el of document.elementsFromPoint(event.clientX, event.clientY)) {
      if (!(el instanceof Element) || !root.contains(el) || el.closest('#svg-selection')) continue;
      const ref = hitRef(el);
      if (!ref || seen.has(ref)) continue;
      const node = root.querySelector(`[data-kind="zone"][data-pick="${CSS.escape(ref)}"]`)
        || root.querySelector(`[data-pick="${CSS.escape(ref)}"]`)
        || root.querySelector(`[data-field="${CSS.escape(ref)}"]`)
        || root.querySelector(`[data-zone="${CSS.escape(ref)}"]`);
      if (!(node instanceof Element)) continue;
      seen.add(ref);
      const z = Number(node.getAttribute('data-z') || 0);
      found.push({ ref, node, z: Number.isFinite(z) ? z : 0 });
    }
    return found;
  }

  function arrowGap(node: Element, world: Point): number | null {
    if (node.getAttribute('data-kind') !== 'arrow' || node.closest('[data-locked]')) return null;
    const path = node.querySelector('[data-line]');
    if (path instanceof SVGGeometryElement) {
      try {
        const length = path.getTotalLength();
        if (length > 0) {
          const steps = Math.max(8, Math.ceil(length / 0.35));
          let best = Infinity;
          for (let i = 0; i <= steps; i += 1) {
            const point = path.getPointAtLength((length * i) / steps);
            best = Math.min(best, Math.hypot(point.x - world.x, point.y - world.y));
          }
          return best;
        }
      } catch {
        /* le tracé n’est pas mesurable */
      }
    }
    const x1 = Number(node.getAttribute('data-x1'));
    const y1 = Number(node.getAttribute('data-y1'));
    const x2 = Number(node.getAttribute('data-x2'));
    const y2 = Number(node.getAttribute('data-y2'));
    if (![x1, y1, x2, y2].every(Number.isFinite)) return null;
    return pointSegment(world, { x: x1, y: y1 }, { x: x2, y: y2 });
  }

  function aimedHits(event: { clientX: number; clientY: number }): { ref: string; node: Element; z: number }[] {
    const hits = objectHits(event);
    const world = worldAt(event);
    if (!world || hits.length < 2) return hits;
    const top = hits.find(hit => !hit.node.closest('[data-locked]'));
    if (!top) return hits;
    return nearerStroke(hits, top.ref, hit => arrowGap(hit.node, world));
  }

  function focusBoard() {
    const board = sheetEl;
    if (!board || document.activeElement === board) return;
    board.focus({ preventScroll: true });
  }

  /** Bout réellement sous le pointeur. Le cadre est peint par-dessus, le premier élément n’est donc pas le bout. */
  function knotStacked(clientX: number, clientY: number): Element | null {
    const root = sheetEl;
    if (!root) return null;
    for (const el of document.elementsFromPoint(clientX, clientY)) {
      if (!(el instanceof Element)) continue;
      const knot = el.closest('[data-knot]');
      if (knot instanceof Element && root.contains(knot) && knot.getAttribute('data-knot') === '1') return knot;
    }
    return null;
  }

  /** Bout le plus proche, dans la bande du cadre. Sert quand le trait du cadre recouvre l’extrémité. */
  function knotNear(clientX: number, clientY: number, extra = 9): Element | null {
    const root = sheetEl;
    if (!root) return null;
    let best: Element | null = null;
    let bestD = Infinity;
    for (const node of root.querySelectorAll('[data-knot="1"]')) {
      if (!(node instanceof SVGGraphicsElement)) continue;
      if (node.closest('[data-knots]')?.getAttribute('display') === 'none') continue;
      const box = node.getBoundingClientRect();
      const radius = Math.max(box.width, box.height) / 2;
      if (radius < 1) continue;
      const d = Math.hypot(clientX - (box.left + box.width / 2), clientY - (box.top + box.height / 2));
      if (d <= radius + extra && d < bestD) {
        best = node;
        bestD = d;
      }
    }
    return best;
  }

  /** Joueur le plus proche, pour un doigt plus large que le jeton. */
  function playerNear(clientX: number, clientY: number, pad: number): Element | null {
    const root = sheetEl;
    if (!root) return null;
    let best: Element | null = null;
    let bestD = Infinity;
    for (const node of root.querySelectorAll('[data-kind="player"]')) {
      if (!(node instanceof Element)) continue;
      const box = node.getBoundingClientRect();
      if (box.width < 1 && box.height < 1) continue;
      const d = Math.hypot(clientX - (box.left + box.width / 2), clientY - (box.top + box.height / 2));
      if (d <= Math.max(box.width, box.height) / 2 + pad && d < bestD) {
        best = node;
        bestD = d;
      }
    }
    return best;
  }

  function objectKnot(ref: string, role: string | null): boolean {
    if ((role !== 'start' && role !== 'end') || !ref || !source) return false;
    const bond = bondOf(source, ref, role);
    return Boolean(bond && !bond.paired);
  }

  function beginKnot(event: PointerEvent, handle: Element): boolean {
    const role = handle.getAttribute('data-role');
    const ref = handle.closest('[data-knots]')?.getAttribute('data-knots') || '';
    if (!ref || (role !== 'start' && role !== 'via' && role !== 'end')) return false;
    knot = { ref, role, index: Number(handle.getAttribute('data-index') || 0) };
    if (objectKnot(ref, role)) {
      event.preventDefault();
      onpick?.(ref, false);
      return true;
    }
    event.preventDefault();
    try { sheetEl?.setPointerCapture(event.pointerId); } catch { /* le pointeur n’est plus actif */ }
    playing = false;
    time = 0;
    const endBond = (role === 'start' || role === 'end') && source ? bondOf(source, ref, role) : null;
    drag = {
      ref,
      canMove: true,
      moved: false,
      startX: event.clientX,
      startY: event.clientY,
      endBond,
      knotX: Number(handle.getAttribute('cx')),
      knotY: Number(handle.getAttribute('cy')),
      ox: 0,
      oy: 0,
      sx: 0,
      sy: 0,
      relative: false,
      mode: 'knot',
      role,
      index: Number(handle.getAttribute('data-index') || 0),
      axis: 'xy',
      ax: 0,
      ay: 0,
      angle: 0,
      vx: 0,
      vy: 0,
      vw: 0,
      vh: 0,
      mw: 0,
      mh: 0,
      grabX: 0,
      grabY: 0,
      worldX: 0,
      worldY: 0,
      members: [],
      shapes: [],
      art: '',
      snap: {
        moving: [{ x: event.clientX, y: event.clientY }],
        targets: snapTargets(new Set([ref])),
        axes: { x: true, y: true },
        track: 'pointer'
      }
    };
    onpick?.(ref, false);
    return true;
  }

  function down(event: PointerEvent) {
    if (!editable || event.button !== 0) return;
    itemMenu = null;
    pinned = '';
    focusBoard();
    if ((event.ctrlKey || event.metaKey) && !event.altKey && marks.length) {
      const world = worldAt(event);
      if (world) {
        event.preventDefault();
        onstamp?.([...marks], world);
        return;
      }
    }
    const target = event.target instanceof Element ? event.target : null;
    const grip = target?.closest('[data-box-handle]');
    if (grip instanceof SVGElement && marks.length === 1) {
      knot = null;
      event.preventDefault();
      try { sheetEl?.setPointerCapture(event.pointerId); } catch { /* le pointeur n’est plus actif */ }
      startBox(event, grip.getAttribute('data-box-handle') || '', marks[0]);
      return;
    }
    if (target?.closest('#svg-selection [data-rotate]') && marks.length === 1) {
      knot = null;
      event.preventDefault();
      try { sheetEl?.setPointerCapture(event.pointerId); } catch { /* le pointeur n’est plus actif */ }
      startSpin(event, marks[0]);
      return;
    }
    const knotHit = target?.closest('[data-knot]') ?? knotStacked(event.clientX, event.clientY);
    if (knotHit && beginKnot(event, knotHit)) return;
    if (event.pointerType === 'touch') {
      const fat = knotNear(event.clientX, event.clientY, 28);
      if (fat && beginKnot(event, fat)) return;
    }
    knot = null;
    if (target?.closest('[data-selection]') && marks.length) {
      const near = knotNear(event.clientX, event.clientY);
      if (near && beginKnot(event, near)) return;
      const other = aimedHits(event).find(hit => !hit.node.closest('[data-locked]') && !marks.includes(hit.ref) && !marks.includes(outerGroup(hit.ref)));
      if (!other) {
        startBlock(event);
        return;
      }
    }
    let hits = aimedHits(event);
    if (event.pointerType === 'touch') {
      const player = playerNear(event.clientX, event.clientY, 22);
      const pref = player?.getAttribute('data-pick') || '';
      if (player && pref) {
        const known = hits.find(hit => hit.ref === pref);
        const hit = known ?? { ref: pref, node: player, z: Number(player.getAttribute('data-z') || 0) };
        hits = [hit, ...hits.filter(item => item.ref !== pref)];
      }
    }
    const open = hits.find(hit => !hit.node.closest('[data-locked]'));
    const lockedHit = hits.find(hit => hit.node.closest('[data-locked]'));
    const node = open?.node ?? null;
    let ref = open?.ref || '';
    if (event.detail < 2) ref = outerGroup(ref);
    const drawn = node?.closest('[data-kind="svg"]') ?? curveAim(target)?.closest('[data-kind="svg"]');
    const grouped = !!ref && marks.includes(ref) && marks.length > 1;
    if (drawn instanceof SVGGraphicsElement && ref && drawn.getAttribute('data-pick') === ref && !grouped) {
      event.preventDefault();
      playing = false;
      time = 0;
      primary = ref;
      marks = [ref];
      onpick?.(ref, false);
      shapeEpoch += 1;
      mountShape(ref, source || '', sheetEl);
      boundShape?.grab(event);
      return;
    }
    if (!ref) {
      event.preventDefault();
      try { sheetEl?.setPointerCapture(event.pointerId); } catch { /* le pointeur n’est plus actif */ }
      drag = {
        ref: '',
        canMove: false,
        moved: false,
        startX: event.clientX,
        startY: event.clientY,
        ox: 0,
        oy: 0,
        sx: 0,
        sy: 0,
        relative: false,
        mode: 'band',
        role: 'end',
        index: 0,
        axis: 'xy',
        ax: 0,
        ay: 0,
        angle: 0,
        vx: 0,
        vy: 0,
        vw: 0,
        vh: 0,
        mw: 0,
        mh: 0,
        grabX: 0,
        grabY: 0,
        worldX: 0,
        worldY: 0,
        members: [],
        shapes: [],
        art: '',
        lockedRef: lockedHit ? (event.detail < 2 ? outerGroup(lockedHit.ref) : lockedHit.ref) : ''
      };
      return;
    }
    event.preventDefault();
    try { sheetEl?.setPointerCapture(event.pointerId); } catch { /* le pointeur n’est plus actif */ }
    playing = false;
    time = 0;
    const rotating = !!target?.closest('[data-rotate]');
    const resizing = target?.closest('[data-resize]')?.getAttribute('data-resize') || '';
    const handle = node?.hasAttribute('data-handle')
      ? node
      : sheetEl?.querySelector(`[data-handle][data-ref="${CSS.escape(ref)}"]`);
    const group = sheetEl?.querySelector(`[data-kind="mark"][data-ref="${CSS.escape(ref)}"], [data-kind="player"][data-ref="${CSS.escape(ref)}"]`);
    const ax = Number(group?.getAttribute('data-x') || handle?.getAttribute('data-x') || 0);
    const ay = Number(group?.getAttribute('data-y') || handle?.getAttribute('data-y') || 0);
    const angle = Number(group?.getAttribute('data-angle') || 0);
    const world = worldAt(event);
    const local = world ? localOf(angle, ax, ay, world) : { x: 0, y: 0 };
    const vx = Number(group?.getAttribute('data-vx') || 0);
    const vy = Number(group?.getAttribute('data-vy') || 0);
    const vw = Number(group?.getAttribute('data-vw') || 0);
    const vh = Number(group?.getAttribute('data-vh') || 0);
    const mw = Number(group?.getAttribute('data-mw') || vw);
    const mh = Number(group?.getAttribute('data-mh') || vh);
    const edge = vw > 0 && vh > 0 ? frameOfSize({ x: vx, y: vy, w: vw, h: vh }, mw, mh) : null;
    const localReal = { x: local.x, y: local.y };
    drag = {
      ref,
      canMove: !!handle && !rotating && !resizing,
      moved: false,
      startX: event.clientX,
      startY: event.clientY,
      ox: Number(handle?.getAttribute('data-ox') || 0),
      oy: Number(handle?.getAttribute('data-oy') || 0),
      sx: Number(group?.getAttribute('data-sx') || handle?.getAttribute('data-sx') || 0),
      sy: Number(group?.getAttribute('data-sy') || handle?.getAttribute('data-sy') || 0),
      relative: (group?.getAttribute('data-rel') || handle?.getAttribute('data-rel')) === '1',
      mode: rotating ? 'rotate' : resizing === 'x' || resizing === 'y' || resizing === 'xy' ? 'resize' : 'move',
      role: 'end',
      index: 0,
      axis: resizing === 'x' || resizing === 'y' || resizing === 'xy' ? resizing : 'xy',
      ax,
      ay,
      angle,
      vx,
      vy,
      vw,
      vh,
      mw,
      mh,
      grabX: edge ? localReal.x - (edge.x + edge.w) : 0,
      grabY: edge ? localReal.y - (edge.y + edge.h) : 0,
      worldX: world?.x ?? 0,
      worldY: world?.y ?? 0,
      members: [],
      shapes: [],
      art: ''
    };
    const zoneHost = sheetEl?.querySelector(`[data-kind="zone"][data-pick="${CSS.escape(ref)}"]`);
    if (zoneHost instanceof SVGElement && !rotating && !resizing && !(marks.includes(ref) && marks.length > 1)) {
      drag.mode = 'zone';
      drag.canMove = true;
      drag.ax = Number(zoneHost.getAttribute('x') || 0);
      drag.ay = Number(zoneHost.getAttribute('y') || 0);
      drag.mw = Number(zoneHost.getAttribute('width') || 0);
      drag.mh = Number(zoneHost.getAttribute('height') || 0);
      drag.relative = zoneHost.getAttribute('data-rel') === '1';
      drag.ox = Number(zoneHost.getAttribute('data-ox') || 0);
      drag.oy = Number(zoneHost.getAttribute('data-oy') || 0);
      drag.sx = Number(zoneHost.getAttribute('data-sx') || 0);
      drag.sy = Number(zoneHost.getAttribute('data-sy') || 0);
      primary = ref;
      marks = [ref];
    }
    const host = sheetEl?.querySelector(`[data-kind="group"][data-pick="${CSS.escape(ref)}"]`);
    if (host instanceof SVGElement && !rotating && !resizing) {
      drag.mode = 'group';
      drag.canMove = true;
      drag.gx = Number(host.getAttribute('data-gx') || 0);
      drag.gy = Number(host.getAttribute('data-gy') || 0);
      drag.relative = host.getAttribute('data-rel') === '1';
      drag.sx = Number(host.getAttribute('data-sx') || 0);
      drag.sy = Number(host.getAttribute('data-sy') || 0);
      primary = ref;
      marks = [ref];
    }
    const arrowHost = sheetEl?.querySelector(`[data-kind="arrow"][data-pick="${CSS.escape(ref)}"]`);
    if (arrowHost instanceof Element && !rotating && !resizing && !(marks.includes(ref) && marks.length > 1)) {
      const member = memberOf(ref);
      drag.canMove = Boolean(member) && !selectionLocked(ref);
      drag.members = member ? [member] : [];
      drag.shapes = [];
      primary = ref;
      marks = [ref];
    }
    const block = !rotating && !resizing && drag.mode !== 'group' && drag.mode !== 'zone' && marks.includes(ref) && marks.length > 1 ? collectBlock(marks) : null;
    if (block && (block.members.length || block.shapes.length)) {
      drag.mode = 'move';
      drag.canMove = true;
      drag.members = block.members;
      drag.shapes = block.shapes;
      drag.art = ballIn(block.members);
    } else if (drag.mode === 'move' && drag.canMove) {
      primary = ref;
      marks = [ref];
    }
    if (drag.mode === 'rotate') holdSpin();
    if (drag.mode === 'zone' || drag.mode === 'group' || (drag.mode === 'move' && drag.canMove)) armSnap(drag, movingRefs(drag));
    onpick?.(ref, false);
  }

  function choose(refs: string[]) {
    marks = refs;
    primary = refs[0] || '';
    if ((selected || '') !== primary) onpick?.(primary, false);
  }

  function memberOf(ref: string): Member | null {
    const root = sheetEl;
    if (!root) return null;
    const zone = root.querySelector(`[data-kind="zone"][data-pick="${CSS.escape(ref)}"]`);
    if (zone instanceof SVGElement) {
      return {
        ref,
        arrow: false,
        zone: true,
        x: Number(zone.getAttribute('x') || 0),
        y: Number(zone.getAttribute('y') || 0),
        w: Number(zone.getAttribute('width') || 0),
        h: Number(zone.getAttribute('height') || 0),
        ox: Number(zone.getAttribute('data-ox') || 0),
        oy: Number(zone.getAttribute('data-oy') || 0),
        sx: Number(zone.getAttribute('data-sx') || 0),
        sy: Number(zone.getAttribute('data-sy') || 0),
        relative: zone.getAttribute('data-rel') === '1',
        spots: []
      };
    }
    const arrow = root.querySelector(`[data-kind="arrow"][data-pick="${CSS.escape(ref)}"]`);
    if (arrow) {
      const knots = root.querySelector(`[data-knots="${CSS.escape(ref)}"]`);
      const spots = [...(knots?.querySelectorAll('[data-role]') ?? [])].flatMap(node => {
        const x = Number(node.getAttribute('cx'));
        const y = Number(node.getAttribute('cy'));
        if (!Number.isFinite(x) || !Number.isFinite(y)) return [];
        return [{ role: node.getAttribute('data-role') || '', index: Number(node.getAttribute('data-index') || 0), x, y }];
      });
      return {
        ref,
        arrow: true,
        x: 0,
        y: 0,
        ox: Number(knots?.getAttribute('data-ox') || 0),
        oy: Number(knots?.getAttribute('data-oy') || 0),
        sx: Number(knots?.getAttribute('data-sx') || 0),
        sy: Number(knots?.getAttribute('data-sy') || 0),
        relative: knots?.getAttribute('data-rel') === '1',
        spots
      };
    }
    const handle = root.querySelector(`[data-handle][data-ref="${CSS.escape(ref)}"]`);
    const group = root.querySelector(`[data-kind="mark"][data-ref="${CSS.escape(ref)}"], [data-kind="player"][data-ref="${CSS.escape(ref)}"]`);
    if (!handle && !(group instanceof SVGElement)) return null;
    const translated = group instanceof SVGElement ? group.getAttribute('transform')?.match(/translate\(\s*(-?[\d.]+)[,\s]+(-?[\d.]+)/) : null;
    return {
      ref,
      arrow: false,
      x: Number(group?.getAttribute('data-x') || handle?.getAttribute('cx') || translated?.[1] || 0),
      y: Number(group?.getAttribute('data-y') || handle?.getAttribute('cy') || translated?.[2] || 0),
      ox: Number(handle?.getAttribute('data-ox') || 0),
      oy: Number(handle?.getAttribute('data-oy') || 0),
      sx: Number(group?.getAttribute('data-sx') || handle?.getAttribute('data-sx') || 0),
      sy: Number(group?.getAttribute('data-sy') || handle?.getAttribute('data-sy') || 0),
      relative: (group?.getAttribute('data-rel') || handle?.getAttribute('data-rel')) === '1',
      spots: []
    };
  }

  function collectBlock(refs: string[]): { members: Member[]; shapes: ShapeMove[] } {
    const members: Member[] = [];
    const shapes: ShapeMove[] = [];
    const text = source || '';
    const root = sheetEl;
    for (const id of refs) {
      const node = root?.querySelector(`[data-kind="svg"][data-pick="${CSS.escape(id)}"]`);
      if (node instanceof SVGGraphicsElement) {
        const shape = readShape(text, id);
        if (!shape) continue;
        shapes.push({ ref: id, tag: shape.tag, node, attrs: { ...shape.attrs } });
        continue;
      }
      const member = memberOf(id);
      if (member) members.push(member);
    }
    return { members, shapes };
  }

  function startBlock(event: PointerEvent) {
    if (marks.length && marks.every(ref => selectionLocked(ref))) return;
    const world = worldAt(event);
    const block = collectBlock(marks);
    if (!world || (!block.members.length && !block.shapes.length)) return;
    event.preventDefault();
    try { sheetEl?.setPointerCapture(event.pointerId); } catch { /* le pointeur n’est plus actif */ }
    playing = false;
    time = 0;
    clearShape();
    drag = {
      ref: marks[0] || '',
      canMove: true,
      moved: false,
      startX: event.clientX,
      startY: event.clientY,
      ox: 0,
      oy: 0,
      sx: 0,
      sy: 0,
      relative: false,
      mode: 'move',
      role: 'end',
      index: 0,
      axis: 'xy',
      ax: 0,
      ay: 0,
      angle: 0,
      vx: 0,
      vy: 0,
      vw: 0,
      vh: 0,
      mw: 0,
      mh: 0,
      grabX: 0,
      grabY: 0,
      worldX: world.x,
      worldY: world.y,
      members: block.members,
      shapes: block.shapes,
      art: ballIn(block.members)
    };
    if (drag) armSnap(drag, movingRefs(drag));
  }

  function ballIn(members: Member[]): string {
    const ball = sheetEl?.querySelector('[data-ball]');
    if (!(ball instanceof SVGElement)) return '';
    const x = Number(ball.getAttribute('data-x'));
    const y = Number(ball.getAttribute('data-y'));
    const found = members.find(member => !member.arrow && Math.hypot(member.x - x, member.y - y) < 0.05);
    return found?.ref || '';
  }

  function placeBallArt(x: number, y: number) {
    const ball = sheetEl?.querySelector('[data-ball]');
    if (!(ball instanceof SVGElement)) return;
    const radius = Number(ball.getAttribute('data-radius')) || undefined;
    const radiusY = Number(ball.getAttribute('data-radius-y')) || radius;
    ball.setAttribute('data-x', String(x));
    ball.setAttribute('data-y', String(y));
    ball.setAttribute('transform', ballTransform(x, y, radius, radiusY));
  }

  function paintShapeAttrs(node: SVGElement, attrs: ShapeAttrs) {
    for (const [key, value] of Object.entries(attrs)) {
      if (key === 'curve' || key === 'fit' || !value) continue;
      node.setAttribute(key, value);
    }
  }

  /** Boîte locale, sans le transform de l’élément et sans la poignée de rotation. */
  function ownBox(node: SVGGraphicsElement): DOMRect | null {
    const hidden: Element[] = [];
    for (const item of node.querySelectorAll('[data-rotate], [data-frame]')) {
      if (item.getAttribute('display') === 'none') continue;
      hidden.push(item);
      item.setAttribute('display', 'none');
    }
    let box: DOMRect | null = null;
    try { box = node.getBBox(); }
    catch { box = null; }
    for (const item of hidden) item.removeAttribute('display');
    if (!box || !(box.width > 0) || !(box.height > 0)) return null;
    return box;
  }

  function rootBounds(node: SVGGraphicsElement, root: SVGSVGElement): { minX: number; minY: number; maxX: number; maxY: number } | null {
    const box = ownBox(node);
    if (!box) return null;
    const from = node.getScreenCTM();
    const to = root.getScreenCTM();
    if (!from || !to) return null;
    const into = to.inverse().multiply(from);
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const [x, y] of [[box.x, box.y], [box.x + box.width, box.y], [box.x, box.y + box.height], [box.x + box.width, box.y + box.height]]) {
      const point = new DOMPoint(x, y).matrixTransform(into);
      minX = Math.min(minX, point.x);
      minY = Math.min(minY, point.y);
      maxX = Math.max(maxX, point.x);
      maxY = Math.max(maxY, point.y);
    }
    return { minX, minY, maxX, maxY };
  }

  const HANDLE_PX = 8;
  const HANDLE_HIT_PX = 22;
  const KNOT_PX = 6;
  const KNOT_STROKE_PX = 1.5;
  const KNOB_PX = 14;
  const KNOB_HIT_PX = 28;
  /** Écart minimal entre le bouton et le milieu du côté, pour un objet très plat. */
  const KNOB_MIN_GAP_PX = 28;
  /** La zone de clic s'arrête à cette distance du cadre. */
  const KNOB_CLEAR_PX = 4;
  const FRAME_PAD_PX = 2;
  const EDGE_OUT: Record<string, [number, number]> = {
    e: [1, 0], w: [-1, 0], s: [0, 1], n: [0, -1],
    ne: [1, -1], nw: [-1, -1], se: [1, 1], sw: [-1, 1]
  };

  /** Curseur d'étirement selon la direction à l'écran, pas selon le nom du bord. */
  function resizeCursor(dx: number, dy: number): string {
    const sector = Math.round(Math.atan2(dy, dx) / (Math.PI / 4));
    return ['ew-resize', 'nwse-resize', 'ns-resize', 'nesw-resize'][((sector % 4) + 4) % 4];
  }

  function cursorFor(from: DOMMatrix, edge: string): string {
    const [dx, dy] = EDGE_OUT[edge] || [1, 0];
    return resizeCursor(from.a * dx + from.c * dy, from.b * dx + from.d * dy);
  }

  function inverseLinear(matrix: DOMMatrix): { a: number; b: number; c: number; d: number } | null {
    const det = matrix.a * matrix.d - matrix.b * matrix.c;
    if (!Number.isFinite(det) || Math.abs(det) < 1e-12) return null;
    return { a: matrix.d / det, b: -matrix.b / det, c: -matrix.c / det, d: matrix.a / det };
  }

  /** Demi-épaisseur du contour, dans le repère de l'élément. Le cadre s'en écarte. */
  function strokeOutset(node: SVGGraphicsElement): number {
    const painted = node.getAttribute('stroke');
    if (!painted || painted === 'none' || painted === 'transparent') return 0;
    const width = Number(node.getAttribute('stroke-width'));
    const size = Number.isFinite(width) && width > 0 ? width : 1;
    return size / 2;
  }

  /** Terrain ou groupe : cadre sans poignées. Une zone est un objet, avec les siennes. */
  function fieldRef(ref: string): boolean {
    const place = callAt(ref);
    if (!place) return false;
    if (place.family === '$group' && !place.name && groupHasBox(source || '', ref)) return false;
    return (place.family === '$group' && !place.name) || place.family === 'pitch';
  }

  function fieldNodes(root: ParentNode, ref: string): SVGGraphicsElement[] {
    const drawn = [...root.querySelectorAll(`[data-field="${CSS.escape(ref)}"]`)]
      .filter((node): node is SVGGraphicsElement => node instanceof SVGGraphicsElement);
    if (drawn.length) return drawn;
    return [...root.querySelectorAll(`[data-zone="${CSS.escape(ref)}"]`)]
      .filter((node): node is SVGGraphicsElement => node instanceof SVGGraphicsElement);
  }

  function graphicOf(root: ParentNode, ref: string): SVGGraphicsElement | null {
    const nodes = [...root.querySelectorAll(`[data-pick="${CSS.escape(ref)}"]`)]
      .filter((node): node is SVGGraphicsElement => node instanceof SVGGraphicsElement);
    const drawn = nodes.find(node => node.getAttribute('data-kind') === 'svg' || node.getAttribute('data-kind') === 'arrow' || node.getAttribute('data-kind') === 'mark' || node.tagName === 'g');
    if (drawn) return drawn;
    const ring = nodes.find(node => node.tagName === 'circle');
    if (ring) {
      for (const ball of root.querySelectorAll('[data-ball="1"]')) {
        if (!(ball instanceof SVGGraphicsElement) || ball.getAttribute('data-kind') === 'player') continue;
        const near = Math.hypot(Number(ball.getAttribute('data-x')) - Number(ring.getAttribute('cx')), Number(ball.getAttribute('data-y')) - Number(ring.getAttribute('cy')));
        if (near < 0.2) return ball;
      }
    }
    return nodes[0] ?? null;
  }

  function worldBoxOf(node: SVGGraphicsElement): { minX: number; minY: number; maxX: number; maxY: number } | null {
    const root = sheetEl?.querySelector('svg');
    if (!(root instanceof SVGSVGElement)) return null;
    const box = rootBounds(node, root);
    const frame = viewFrame(root);
    if (!box || !frame) return null;
    const axes = schemaAxes(root);
    const a = canonicalPoint(axes, worldPoint(frame, box.minX, box.minY));
    const b = canonicalPoint(axes, worldPoint(frame, box.maxX, box.maxY));
    return {
      minX: Math.min(a.x, b.x),
      maxX: Math.max(a.x, b.x),
      minY: Math.min(a.y, b.y),
      maxY: Math.max(a.y, b.y)
    };
  }

  function resizedBox(
    start: { minX: number; minY: number; maxX: number; maxY: number },
    edge: string,
    world: { x: number; y: number }
  ) {
    const min = 0.08;
    const next = { ...start };
    if (edge.includes('e')) next.maxX = Math.max(start.minX + min, world.x);
    if (edge.includes('w')) next.minX = Math.min(start.maxX - min, world.x);
    if (edge.includes('n')) next.maxY = Math.max(start.minY + min, world.y);
    if (edge.includes('s')) next.minY = Math.min(start.maxY - min, world.y);
    return next;
  }

  /** Même geste que `resizedBox`, dans le repère du tracé : n est le petit y, s le grand y. */
  function localSized(
    start: { minX: number; minY: number; maxX: number; maxY: number },
    edge: string,
    point: { x: number; y: number },
    lock: boolean,
    square = false
  ) {
    const flip = (box: { minX: number; minY: number; maxX: number; maxY: number }) => ({
      minX: box.minX,
      maxX: box.maxX,
      minY: -box.maxY,
      maxY: -box.minY
    });
    const at = { x: point.x, y: -point.y };
    const turned = flip(start);
    const next = square
      ? squareBox(turned, edge, at)
      : lock ? ratioBox(turned, edge, at) : resizedBox(turned, edge, at);
    return flip(next);
  }

  function nodePoint(node: SVGGraphicsElement, event: { clientX: number; clientY: number }, frozen?: DOMMatrix | null): { x: number; y: number } | null {
    const matrix = frozen ?? node.getScreenCTM()?.inverse();
    if (!matrix) return null;
    const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix);
    return { x: point.x, y: point.y };
  }

  function paintFitted(node: SVGGraphicsElement, fitted: FittedShape): SVGGraphicsElement {
    let host = node;
    if (host.tagName.toLowerCase() !== fitted.tag) {
      const next = document.createElementNS('http://www.w3.org/2000/svg', fitted.tag) as SVGGraphicsElement;
      for (const attr of host.attributes) {
        if (attr.name === 'cx' || attr.name === 'cy' || attr.name === 'r' || attr.name === 'rx' || attr.name === 'ry') continue;
        next.setAttribute(attr.name, attr.value);
      }
      host.replaceWith(next);
      host = next;
    }
    paintShapeAttrs(host, fitted.attrs);
    return host;
  }

  /** Zones de la même liste. Leur bord commun suit pendant le glisser. */
  function zoneMates(ref: string): { ref: string; x: number; y: number; w: number; h: number; relative: boolean }[] {
    const sheet = sheetEl;
    if (!sheet) return [];
    const key = listHome(ref);
    const mates: { ref: string; x: number; y: number; w: number; h: number; relative: boolean }[] = [];
    for (const node of sheet.querySelectorAll('[data-kind="zone"][data-pick]')) {
      if (!(node instanceof SVGGraphicsElement)) continue;
      const id = node.getAttribute('data-pick') || '';
      if (!id || id === ref || listHome(id) !== key) continue;
      const box = boxAttrs(node);
      if (!(box.w > 0) || !(box.h > 0)) continue;
      mates.push({ ref: id, x: box.x, y: box.y, w: box.w, h: box.h, relative: node.getAttribute('data-rel') === '1' });
    }
    return mates;
  }

  /** La voisine qui partageait le bord tiré s’étend pendant le geste. L’autre côté reste en place. */
  function followMates(
    current: NonNullable<typeof drag>,
    next: { minX: number; minY: number; maxX: number; maxY: number }
  ) {
    const mates = current.mates;
    const start = current.box;
    const host = current.fitted?.node;
    if (!mates?.length || !start || !(host instanceof SVGGraphicsElement)) return;
    const relative = host.getAttribute('data-rel') === '1';
    const span = (name: string) => Math.abs(Number(host.getAttribute(name) || 0));
    const tolX = relative ? 0.001 * (span('data-sx') || 1) : 0.001;
    const tolY = relative ? 0.001 * (span('data-sy') || 1) : 0.001;
    const near = (a: number, b: number, tol: number) => Math.abs(a - b) <= tol;
    const touch = (a0: number, a1: number, b0: number, b1: number, tol: number) => Math.min(a1, b1) - Math.max(a0, b0) > tol;
    const leftMoved = Math.abs(start.minX - next.minX) > 1e-4;
    const rightMoved = Math.abs(start.maxX - next.maxX) > 1e-4;
    const bottomMoved = Math.abs(start.minY - next.minY) > 1e-4;
    const topMoved = Math.abs(start.maxY - next.maxY) > 1e-4;
    for (const mate of mates) {
      if (mate.relative !== relative) continue;
      let left = mate.x;
      let right = mate.x + mate.w;
      let bottom = mate.y;
      let top = mate.y + mate.h;
      const touchY = touch(bottom, top, start.minY, start.maxY, tolY);
      const touchX = touch(left, right, start.minX, start.maxX, tolX);
      if (rightMoved && touchY && near(left, start.maxX, tolX)) left = next.maxX;
      if (leftMoved && touchY && near(right, start.minX, tolX)) right = next.minX;
      if (topMoved && touchX && near(bottom, start.maxY, tolY)) bottom = next.maxY;
      if (bottomMoved && touchX && near(top, start.minY, tolY)) top = next.minY;
      const same = near(left, mate.x, 1e-4) && near(right, mate.x + mate.w, 1e-4) && near(bottom, mate.y, 1e-4) && near(top, mate.y + mate.h, 1e-4);
      if (same) continue;
      if (!(right - left > tolX) || !(top - bottom > tolY)) {
        paintZone(mate.ref, mate.x, mate.y, mate.w, mate.h);
        continue;
      }
      paintZone(mate.ref, left, bottom, right - left, top - bottom);
    }
  }

  function applyBox(
    current: NonNullable<typeof drag>,
    next: { minX: number; minY: number; maxX: number; maxY: number }
  ): FittedShape | null {
    const fitted = current.fitted;
    const start = current.box;
    if (!fitted || !start || !(start.maxX - start.minX) || !(start.maxY - start.minY)) return null;
    let sx = (next.maxX - next.minX) / (start.maxX - start.minX);
    let sy = (next.maxY - next.minY) / (start.maxY - start.minY);
    const edge = current.edge || '';
    if (fitted.tag === 'circle' || fitted.fit !== 'free') {
      const scale = (edge.includes('n') || edge.includes('s')) && !edge.includes('e') && !edge.includes('w') ? sy : sx;
      sx = scale;
      sy = scale;
    }
    const cx = (next.minX + next.maxX) / 2;
    const cy = (next.minY + next.maxY) / 2;
    if (fitted.kind === 'zone') {
      paintZone(current.ref, next.minX, next.minY, next.maxX - next.minX, next.maxY - next.minY);
      followMates(current, next);
      return null;
    }
    if (fitted.kind === 'shape') {
      let anchorX = start.minX;
      let anchorY = start.maxY;
      if (edge.includes('w')) anchorX = start.maxX;
      else if (!edge.includes('e')) anchorX = (start.minX + start.maxX) / 2;
      if (edge.includes('s')) anchorY = start.minY;
      else if (!edge.includes('n')) anchorY = (start.minY + start.maxY) / 2;
      const shaped = fitShape(fitted.tag, fitted.attrs, anchorX, anchorY, sx, sy);
      fitted.node = paintFitted(fitted.node, shaped);
      return shaped;
    }
    if (fitted.kind === 'ball') {
      const rx = fitted.ux * sx;
      const ry = fitted.uy * sy;
      fitted.node.setAttribute('data-x', String(cx));
      fitted.node.setAttribute('data-y', String(cy));
      fitted.node.setAttribute('data-radius', String(rx));
      fitted.node.setAttribute('data-radius-y', String(ry));
      fitted.node.setAttribute('transform', ballTransform(cx, cy, rx, ry));
    } else {
      const angle = fitted.node.getAttribute('data-angle');
      fitted.node.setAttribute('data-x', String(cx));
      fitted.node.setAttribute('data-y', String(cy));
      if (fitted.node.getAttribute('data-kind') === 'mark') faceMark(fitted.node);
      else fitted.node.setAttribute('transform', angle != null ? `translate(${cx} ${cy}) rotate(${angle})` : `translate(${cx} ${cy})`);
      const inner = fitted.node.querySelector(':scope > g');
      if (inner instanceof SVGElement) inner.setAttribute('transform', `scale(${fitted.ux * sx} ${fitted.uy * sy})`);
      if (fitted.node.getAttribute('data-kind') !== 'mark') refreshUpright(fitted.node, Number(angle) || 0);
    }
    const ring = sheetEl?.querySelector(`circle[data-pick="${CSS.escape(current.ref)}"]`);
    if (ring instanceof SVGElement) {
      ring.setAttribute('cx', String(cx));
      ring.setAttribute('cy', String(cy));
      ring.setAttribute('r', String(Math.max(next.maxX - next.minX, next.maxY - next.minY) / 2));
    }
    return null;
  }

  const SPOT_NAMES = ['nw', 'n', 'ne', 'w', 'c', 'e', 'sw', 's', 'se'];

  function namedPoint(point: SnapPoint, at: string, node: SVGGraphicsElement): SnapPoint {
    const link = node.getAttribute('data-link') || '';
    const owner = node.getAttribute('data-pick') || node.getAttribute('data-field') || '';
    return { ...point, at, link: link || undefined, owner: link ? undefined : owner || undefined };
  }

  const EDGE_POINTS: Record<string, number[]> = {
    n: [0, 1, 2],
    s: [6, 7, 8],
    e: [2, 5, 8],
    w: [0, 3, 6],
    ne: [2],
    nw: [0],
    se: [8],
    sw: [6]
  };

  function screenOf(node: SVGGraphicsElement, x: number, y: number): SnapPoint | null {
    const ctm = node.getScreenCTM();
    if (!ctm) return null;
    const point = new DOMPoint(x, y).matrixTransform(ctm);
    return { x: point.x, y: point.y };
  }

  /** Neuf points du cadre, dans l’ordre de `boxPoints`, puis rien si le cadre manque. */
  function framePoints(node: SVGGraphicsElement): SnapPoint[] {
    const box = ownBox(node);
    if (!box) return [];
    const points: SnapPoint[] = [];
    const spots = boxPoints(box.x, box.y, box.width, box.height);
    spots.forEach((point, index) => {
      const screen = screenOf(node, point.x, point.y);
      if (screen) points.push(namedPoint(screen, SPOT_NAMES[index], node));
    });
    return points.length === 9 ? points : [];
  }

  /** Poignées, centre, et sommets d’un chemin. */
  function nodePoints(node: SVGGraphicsElement, ref: string): { frame: SnapPoint[]; all: SnapPoint[] } {
    const frame = framePoints(node);
    const all = [...frame];
    const shape = source ? readShape(source, ref) : null;
    const d = shape?.tag === 'path' ? shape.attrs.d || '' : node.tagName.toLowerCase() === 'path' ? node.getAttribute('d') || '' : '';
    if (d) {
      const anchors = pathAnchors(d);
      anchors.forEach((anchor, index) => {
        const at = index === 0 ? 'start' : index === anchors.length - 1 ? 'end' : `k${index}`;
        const screen = screenOf(node, anchor.x, anchor.y);
        if (screen) all.push(namedPoint(screen, at, node));
      });
    }
    const kind = node.getAttribute('data-kind');
    const tag = node.tagName.toLowerCase();
    const addEnd = (at: 'start' | 'end', x: number, y: number, space: SVGGraphicsElement) => {
      if (!Number.isFinite(x) || !Number.isFinite(y)) return;
      const screen = screenOf(space, x, y);
      if (screen) all.push(namedPoint(screen, at, node));
    };
    if (kind === 'arrow') {
      const track = node.querySelector('[data-track], [data-line]');
      const space = track instanceof SVGGraphicsElement ? track : node;
      addEnd('start', Number(node.getAttribute('data-x1')), Number(node.getAttribute('data-y1')), space);
      addEnd('end', Number(node.getAttribute('data-x2')), Number(node.getAttribute('data-y2')), space);
    } else if (tag === 'line') {
      addEnd('start', Number(node.getAttribute('x1')), Number(node.getAttribute('y1')), node);
      addEnd('end', Number(node.getAttribute('x2')), Number(node.getAttribute('y2')), node);
    } else if (tag === 'polyline' || tag === 'polygon') {
      const values = (node.getAttribute('points') || '').trim().split(/[\s,]+/).map(Number).filter(Number.isFinite);
      if (values.length >= 4) {
        addEnd('start', values[0], values[1], node);
        addEnd('end', values[values.length - 2], values[values.length - 1], node);
      }
    }
    return { frame, all };
  }

  function held(ref: string, skip: Set<string>): boolean {
    for (const item of skip) {
      if (ref === item || ref.startsWith(`${item}/`)) return true;
    }
    return false;
  }

  function isPitch(ref: string): boolean {
    return /(?:^|\/)pitch(?:\.|\/|$)/.test(ref);
  }

  /** Le dessin du terrain, pas l’étiquette qui porte le même ref. */
  function pitchNode(root: ParentNode, ref: string): SVGGraphicsElement | null {
    const drawn = [...root.querySelectorAll(`[data-field="${CSS.escape(ref)}"]`)]
      .find((node): node is SVGGraphicsElement => node instanceof SVGGraphicsElement && node.tagName.toLowerCase() === 'svg');
    return drawn ?? null;
  }

  /** Rectangle de la ligne du terrain. Le dessin complet inclut le but, qui dépasse cette ligne. */
  function outlinePoints(node: SVGGraphicsElement): SnapPoint[] | null {
    let best: SVGRectElement | null = null;
    let area = 0;
    for (const item of node.querySelectorAll('rect')) {
      if (!(item instanceof SVGRectElement)) continue;
      const w = Number(item.getAttribute('width'));
      const h = Number(item.getAttribute('height'));
      if (!(w > 0) || !(h > 0) || w * h <= area) continue;
      area = w * h;
      best = item;
    }
    if (!best) return null;
    const x = Number(best.getAttribute('x') || 0);
    const y = Number(best.getAttribute('y') || 0);
    const w = Number(best.getAttribute('width'));
    const h = Number(best.getAttribute('height'));
    const points: SnapPoint[] = [];
    boxPoints(x, y, w, h).forEach((point, index) => {
      const screen = screenOf(best, point.x, point.y);
      if (screen) points.push(namedPoint(screen, SPOT_NAMES[index], node));
    });
    return points.length === 9 ? points : null;
  }

  /** Points cibles : objets sélectionnables, sans l’objet déplacé ni ses enfants, plus le cadre du terrain. */
  function snapTargets(skip: Set<string>): SnapPoint[] {
    const root = sheetEl;
    if (!root) return [];
    const chosen = new Map<string, SVGGraphicsElement>();
    for (const node of root.querySelectorAll('[data-pick]')) {
      if (!(node instanceof SVGGraphicsElement)) continue;
      if (node.closest('#svg-selection, #svg-snap, #svg-edit')) continue;
      const ref = node.getAttribute('data-pick') || '';
      if (!ref || held(ref, skip) || chosen.has(ref)) continue;
      const graphic = graphicOf(root, ref);
      if (graphic) chosen.set(ref, graphic);
    }
    for (const [ref] of chosen) {
      if (!isPitch(ref)) continue;
      const drawn = pitchNode(root, ref);
      if (drawn) chosen.set(ref, drawn);
    }
    for (const node of root.querySelectorAll('[data-field]')) {
      if (!(node instanceof SVGGraphicsElement) || node.tagName.toLowerCase() !== 'svg') continue;
      const ref = node.getAttribute('data-field') || '';
      if (!ref || held(ref, skip) || !isPitch(ref) || chosen.has(ref)) continue;
      chosen.set(ref, node);
    }
    const points: SnapPoint[] = [];
    for (const [ref, node] of chosen) {
      const frame = isPitch(ref) ? outlinePoints(node) : null;
      points.push(...(frame ?? nodePoints(node, ref).all));
    }
    return points;
  }

  function movingRefs(current: NonNullable<typeof drag>): string[] {
    if (current.members.length || current.shapes.length) {
      return [...current.members.map(item => item.ref), ...current.shapes.map(item => item.ref)];
    }
    return current.ref ? [current.ref] : [];
  }

  function armSnap(current: NonNullable<typeof drag>, refs: string[], edge?: string) {
    const moving: SnapPoint[] = [];
    const indexes = edge ? EDGE_POINTS[edge] : null;
    for (const ref of refs) {
      const node = sheetEl ? graphicOf(sheetEl, ref) : null;
      if (!node) continue;
      const points = nodePoints(node, ref);
      if (!indexes) {
        moving.push(...points.all);
        continue;
      }
      for (const index of indexes) {
        const point = points.frame[index];
        if (point) moving.push(point);
      }
    }
    const root = sheetEl?.querySelector('svg');
    const turned = root instanceof SVGSVGElement && schemaAxes(root)?.turn === 90;
    const across = !edge || edge.includes('e') || edge.includes('w');
    const along = !edge || edge.includes('n') || edge.includes('s');
    current.snap = {
      moving,
      targets: snapTargets(new Set(refs)),
      axes: turned ? { x: along, y: across } : { x: across, y: along },
      track: edge ? 'pointer' : 'delta'
    };
  }

  function paintSnap(guides: SnapGuide[]) {
    const root = sheetEl?.querySelector('svg');
    if (!(root instanceof SVGSVGElement)) return;
    let host = root.querySelector('#svg-snap');
    if (!guides.length) {
      host?.remove();
      return;
    }
    const into = root.getScreenCTM()?.inverse();
    if (!into) return;
    if (!(host instanceof SVGGElement)) {
      host = document.createElementNS('http://www.w3.org/2000/svg', 'g');
      host.id = 'svg-snap';
      root.appendChild(host);
    }
    host.replaceChildren();
    host.setAttribute('pointer-events', 'none');
    root.appendChild(host);
    for (const guide of guides) {
      let from = guide.from;
      let to = guide.to;
      if (Math.abs(to - from) < 1) {
        from -= 12;
        to += 12;
      }
      const start = guide.axis === 'x' ? new DOMPoint(guide.at, from) : new DOMPoint(from, guide.at);
      const end = guide.axis === 'x' ? new DOMPoint(guide.at, to) : new DOMPoint(to, guide.at);
      const a = start.matrixTransform(into);
      const b = end.matrixTransform(into);
      const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
      line.setAttribute('x1', String(a.x));
      line.setAttribute('y1', String(a.y));
      line.setAttribute('x2', String(b.x));
      line.setAttribute('y2', String(b.y));
      line.setAttribute('stroke', '#facc15');
      line.setAttribute('stroke-width', '1');
      line.setAttribute('vector-effect', 'non-scaling-stroke');
      line.setAttribute('pointer-events', 'none');
      host.appendChild(line);
    }
  }

  function clearSnap() {
    sheetEl?.querySelector('#svg-snap')?.remove();
  }

  function raiseSnap() {
    const host = sheetEl?.querySelector('#svg-snap');
    host?.parentElement?.appendChild(host);
  }

  /** Fin d'une course ou d'une conduite : la passe peut y arriver. */
  function moveEnds(root: ParentNode, skip: string): { x: number; y: number; link: string; owner: string }[] {
    const ends: { x: number; y: number; link: string; owner: string }[] = [];
    for (const arrow of root.querySelectorAll('[data-kind="arrow"]')) {
      const pick = arrow.getAttribute('data-pick') || '';
      if (pick === skip || !/\/actions\/\d+\/(?:run|dribble)$/.test(pick)) continue;
      const playerRef = pick.replace(/\/actions\/\d+\/(?:run|dribble)$/, '');
      const player = root.querySelector(`[data-kind="player"][data-pick="${CSS.escape(playerRef)}"]`);
      const link = player?.getAttribute('data-link') || '';
      if (!link.includes(':')) continue;
      const path = arrow.querySelector('[data-track], [data-line]');
      if (!(path instanceof SVGGraphicsElement)) continue;
      const from = path.getScreenCTM();
      const x2 = Number(arrow.getAttribute('data-x2'));
      const y2 = Number(arrow.getAttribute('data-y2'));
      if (!from || !Number.isFinite(x2) || !Number.isFinite(y2)) continue;
      const point = new DOMPoint(x2, y2).matrixTransform(from);
      ends.push({ x: point.x, y: point.y, link, owner: pick });
    }
    return ends;
  }

  /** Joueur sous le pointeur, par équipe et numéro. */
  function playerUnder(x: number, y: number, root: Element): string {
    for (const el of document.elementsFromPoint(x, y)) {
      if (!(el instanceof Element) || !root.contains(el)) continue;
      if (el.closest('#svg-selection, #svg-snap, [data-knots]')) continue;
      const player = el.closest('[data-kind="player"]');
      const link = player?.getAttribute('data-link') || '';
      if (player && root.contains(player) && link.includes(':')) return link;
    }
    for (const player of root.querySelectorAll('[data-kind="player"]')) {
      if (!(player instanceof SVGGraphicsElement)) continue;
      const link = player.getAttribute('data-link') || '';
      if (!link.includes(':')) continue;
      const box = player.getBoundingClientRect();
      if (x >= box.left && x <= box.right && y >= box.top && y <= box.bottom) return link;
    }
    return '';
  }

  /**
   * Passe vers un joueur. La fin d'une course gagne sur le jeton :
   * le jeton est le placement, la pointe de la course est la fin du geste.
   */
  function passAim(pointer: { clientX: number; clientY: number }, ref: string): { link: string; at: string; owner?: string } | null {
    const root = sheetEl;
    if (!root || !/\/actions\/\d+\/pass$/.test(ref)) return null;
    let best: { link: string; owner: string; d: number } | null = null;
    for (const end of moveEnds(root, ref)) {
      const d = Math.hypot(end.x - pointer.clientX, end.y - pointer.clientY);
      if (d > 28 || (best && d >= best.d)) continue;
      best = { link: end.link, owner: end.owner, d };
    }
    if (best) return { link: best.link, at: 'end', owner: best.owner };
    const link = playerUnder(pointer.clientX, pointer.clientY, root);
    return link ? { link, at: 'start' } : null;
  }

  /** Pointeur décalé de l’aimant. Alt le laisse tel quel. */
  function magnet(pointer: { clientX: number; clientY: number }, targets: SnapPoint[]): { link?: string; at?: string; owner?: string } | null {
    let best: SnapPoint | null = null;
    let bestD = SNAP_PX;
    for (const target of targets) {
      if (!target.at || (!target.link && !target.owner)) continue;
      const d = Math.hypot(target.x - pointer.clientX, target.y - pointer.clientY);
      if (d > bestD) continue;
      best = target;
      bestD = d;
    }
    if (!best?.at) return null;
    return { link: best.link, at: best.at, owner: best.owner };
  }

  function snapPointer(event: PointerEvent, current: NonNullable<typeof drag>): { clientX: number; clientY: number } {
    const raw = { clientX: event.clientX, clientY: event.clientY };
    const snap = current.snap;
    if (!snap || event.altKey) {
      clearSnap();
      return raw;
    }
    const dx = event.clientX - current.startX;
    const dy = event.clientY - current.startY;
    const moving = snap.moving.map(point => ({
      x: snap.track === 'pointer' && snap.axes.x ? event.clientX : point.x + (snap.axes.x ? dx : 0),
      y: snap.track === 'pointer' && snap.axes.y ? event.clientY : point.y + (snap.axes.y ? dy : 0)
    }));
    const shift = snapShift(moving, snap.targets, SNAP_PX, snap.axes);
    paintSnap(shift.guides);
    return {
      clientX: event.clientX + (snap.axes.x ? shift.dx : 0),
      clientY: event.clientY + (snap.axes.y ? shift.dy : 0)
    };
  }

  function startBox(event: PointerEvent, edge: string, ref: string) {
    if (selectionLocked(ref)) return;
    const root = sheetEl;
    const graphic = root ? graphicOf(root, ref) : null;
    if (!graphic || graphic.getAttribute('data-kind') === 'arrow') return;
    const fit = selectionFit(graphic);
    if (fit === 'none') return;
    const kindAttr = graphic.getAttribute('data-kind');
    const local = kindAttr === 'svg' ? ownBox(graphic) : null;
    const box = local
      ? { minX: local.x, minY: local.y, maxX: local.x + local.width, maxY: local.y + local.height }
      : worldBoxOf(graphic);
    if (!box) return;
    const kind = graphic.getAttribute('data-ball') === '1' && kindAttr !== 'player' ? 'ball' : kindAttr === 'svg' ? 'shape' : kindAttr === 'player' ? 'player' : kindAttr === 'zone' ? 'zone' : 'mark';
    const read = kind === 'shape' && source ? readShape(source, ref) : null;
    const attrs = read?.attrs ?? {};
    let ux = 1;
    let uy = 1;
    if (kind === 'ball') {
      ux = Number(graphic.getAttribute('data-radius')) || (box.maxX - box.minX) / 2;
      uy = Number(graphic.getAttribute('data-radius-y')) || ux;
    } else if (kind !== 'shape') {
      const transform = graphic.querySelector(':scope > g')?.getAttribute('transform') || '';
      const match = /scale\(\s*([-\d.eE+]+)(?:[\s,]+([-\d.eE+]+))?\s*\)/.exec(transform);
      ux = match ? Number(match[1]) || 1 : 1;
      uy = match ? Number(match[2] ?? match[1]) || 1 : -1;
    }
    playing = false;
    time = 0;
    drag = {
      ref,
      canMove: false,
      moved: false,
      startX: event.clientX,
      startY: event.clientY,
      ox: 0, oy: 0, sx: 0, sy: 0, relative: false,
      mode: 'box',
      role: 'end',
      index: 0,
      axis: 'xy',
      ax: 0, ay: 0, angle: 0,
      vx: 0, vy: 0, vw: 0, vh: 0, mw: 0, mh: 0, grabX: 0, grabY: 0,
      worldX: 0, worldY: 0,
      members: [], shapes: [], art: '',
      edge,
      box,
      mates: kind === 'zone' ? zoneMates(ref) : undefined,
      plane: kind === 'shape' ? graphic.getScreenCTM()?.inverse() ?? null : null,
      fitted: { kind, node: graphic, tag: read?.tag || graphic.tagName.toLowerCase(), attrs, ux, uy, fit }
    };
    if (drag) armSnap(drag, [ref], edge);
  }

  /** Cercle dessiné : toujours étirable, jamais déformable. Un autre tracé est déformable, sauf `data-fit` explicite. Le reste suit data-fit, absent vaut none. */
  function selectionFit(node: SVGGraphicsElement): FitMode {
    if (node.tagName.toLowerCase() === 'circle' && node.getAttribute('data-kind') === 'svg') return 'ratio';
    const value = node.getAttribute('data-fit');
    if (node.getAttribute('data-kind') === 'svg') {
      if (value === 'ratio' || value === 'none') return value;
      return 'free';
    }
    return value === 'free' || value === 'ratio' ? value : 'none';
  }

  /** Joueur, repère ou tracé : la poignée tourne l’objet. Pas un cercle dessiné, pas le ballon, pas une flèche. */
  function canSpin(node: SVGGraphicsElement): boolean {
    const kind = node.getAttribute('data-kind');
    if (kind === 'arrow') return false;
    if (node.getAttribute('data-ball') === '1' && kind !== 'player') return false;
    if (kind === 'svg' && (node.tagName.toLowerCase() === 'circle' || node.tagName.toLowerCase() === 'path')) return false;
    return kind === 'player' || kind === 'mark' || kind === 'svg';
  }

  /** Maj sur un dispositif : le cadre devient un carré. */
  function squareFrame(current: NonNullable<typeof drag>, shift: boolean): boolean {
    if (!shift) return false;
    return genreOf(callAt(current.ref)?.id || '') === 'shape';
  }

  function nextBox(
    current: NonNullable<typeof drag>,
    world: { x: number; y: number },
    shift = false
  ): { minX: number; minY: number; maxX: number; maxY: number } | null {
    if (!current.box || !current.edge) return current.box ?? null;
    const square = squareFrame(current, shift);
    const lock = !square && (current.fitted?.tag === 'circle' || current.fitted?.fit !== 'free');
    // Le cadre est retourné : « n » est le petit y, « s » le grand y.
    if (current.fitted?.kind === 'shape' || current.fitted?.kind === 'zone') return localSized(current.box, current.edge, world, lock, square);
    return lock ? ratioBox(current.box, current.edge, world) : resizedBox(current.box, current.edge, world);
  }

  interface GripSpace {
    /** Repère local de l'objet vers le SVG racine. */
    into: DOMMatrix;
    /** Repère local vers l'écran, pour les curseurs et l'écart constant. */
    from: DOMMatrix;
    /** Unité racine correspondant à un pixel d'écran. */
    unitX: number;
    unitY: number;
  }

  function svgEl<T extends keyof SVGElementTagNameMap>(name: T): SVGElementTagNameMap[T] {
    return document.createElementNS('http://www.w3.org/2000/svg', name);
  }

  /** Carré ou disque de taille d'écran fixe, centré sur un point du cadre. */
  function screenHost(parent: SVGGElement, cx: number, cy: number, space: GripSpace): SVGGElement {
    const host = svgEl('g');
    const inv = inverseLinear(space.into);
    host.setAttribute('transform', inv
      ? `translate(${cx} ${cy}) matrix(${inv.a} ${inv.b} ${inv.c} ${inv.d} 0 0)`
      : `translate(${cx} ${cy})`);
    parent.appendChild(host);
    return host;
  }

  /** Cadre et poignées. Les poignées restent des carrés d'écran, collés aux bords. */
  function paintFrame(group: SVGGElement, x: number, y: number, width: number, height: number, multi: boolean, handles: boolean, space: GripSpace) {
    const hit = svgEl('rect');
    hit.setAttribute('fill', 'none');
    hit.setAttribute('stroke', 'transparent');
    hit.setAttribute('stroke-width', '14');
    hit.setAttribute('vector-effect', 'non-scaling-stroke');
    hit.setAttribute('pointer-events', 'stroke');
    hit.setAttribute('cursor', 'grab');
    hit.setAttribute('x', String(x));
    hit.setAttribute('y', String(y));
    hit.setAttribute('width', String(width));
    hit.setAttribute('height', String(height));
    group.appendChild(hit);
    const rect = svgEl('rect');
    rect.setAttribute('class', multi ? 'fc-select fc-multi' : 'fc-select');
    rect.setAttribute('stroke-width', '1.5');
    rect.setAttribute('vector-effect', 'non-scaling-stroke');
    rect.setAttribute('pointer-events', multi ? 'all' : 'none');
    if (multi) rect.setAttribute('cursor', 'grab');
    rect.setAttribute('x', String(x));
    rect.setAttribute('y', String(y));
    rect.setAttribute('width', String(width));
    rect.setAttribute('height', String(height));
    group.appendChild(rect);
    if (!handles) return;
    const left = x;
    const right = x + width;
    const top = y;
    const bottom = y + height;
    const midX = (left + right) / 2;
    const midY = (top + bottom) / 2;
    const spots: [string, number, number][] = [
      ['nw', left, top], ['n', midX, top], ['ne', right, top], ['e', right, midY],
      ['se', right, bottom], ['s', midX, bottom], ['sw', left, bottom], ['w', left, midY]
    ];
    const hitW = HANDLE_HIT_PX * space.unitX;
    const hitH = HANDLE_HIT_PX * space.unitY;
    const faceW = HANDLE_PX * space.unitX;
    const faceH = HANDLE_PX * space.unitY;
    for (const [edge, cx, cy] of spots) {
      const host = screenHost(group, cx, cy, space);
      const cursor = cursorFor(space.from, edge);
      const target = svgEl('rect');
      target.setAttribute('data-box-handle', edge);
      target.setAttribute('x', String(-hitW / 2));
      target.setAttribute('y', String(-hitH / 2));
      target.setAttribute('width', String(hitW));
      target.setAttribute('height', String(hitH));
      target.setAttribute('fill', 'transparent');
      target.setAttribute('stroke', 'none');
      target.setAttribute('pointer-events', 'all');
      target.setAttribute('style', `cursor:${cursor}`);
      const face = svgEl('rect');
      face.setAttribute('x', String(-faceW / 2));
      face.setAttribute('y', String(-faceH / 2));
      face.setAttribute('width', String(faceW));
      face.setAttribute('height', String(faceH));
      face.setAttribute('class', 'fc-grip');
      face.setAttribute('stroke-width', '1.25');
      face.setAttribute('vector-effect', 'non-scaling-stroke');
      face.setAttribute('pointer-events', 'none');
      host.append(target, face);
    }
  }

  /** Rectangle autour de la sélection. Un objet seul reste dans son repère : le cadre tourne avec lui. */
  function followLinks() {
    const root = sheetEl;
    if (!root) return;
    for (const arrow of root.querySelectorAll('[data-kind="arrow"]')) {
      if (!(arrow instanceof SVGGraphicsElement)) continue;
      const from = arrow.getAttribute('data-from') || '';
      const to = arrow.getAttribute('data-to') || '';
      if (!from && !to) continue;
      const track = arrow.querySelector('[data-track]');
      if (!(track instanceof SVGPathElement)) continue;
      const start = from ? linkedPoint(root, from, arrow.getAttribute('data-from-at') || 'c', track) : null;
      const end = to ? linkedPoint(root, to, arrow.getAttribute('data-to-at') || 'c', track) : null;
      const x1 = start?.x ?? Number(arrow.getAttribute('data-x1'));
      const y1 = start?.y ?? Number(arrow.getAttribute('data-y1'));
      const x2 = end?.x ?? Number(arrow.getAttribute('data-x2'));
      const y2 = end?.y ?? Number(arrow.getAttribute('data-y2'));
      if (![x1, y1, x2, y2].every(Number.isFinite)) continue;
      const ref = arrow.getAttribute('data-pick') || '';
      const knots = ref ? root.querySelector(`[data-knots="${CSS.escape(ref)}"]`) : null;
      if (knots instanceof SVGGElement) {
        const moveKnot = (role: string, x: number, y: number) => {
          const circle = [...knots.querySelectorAll('[data-knot]')].find(node => node.getAttribute('data-role') === role);
          if (circle instanceof SVGCircleElement) {
            circle.setAttribute('cx', String(x));
            circle.setAttribute('cy', String(y));
          }
        };
        if (start) moveKnot('start', x1, y1);
        if (end) moveKnot('end', x2, y2);
      }
      const near = (value: number, name: string) => Math.abs(value - Number(arrow.getAttribute(name))) < 0.02;
      const shifted = Boolean(start && (!near(x1, 'data-x1') || !near(y1, 'data-y1')))
        || Boolean(end && (!near(x2, 'data-x2') || !near(y2, 'data-y2')));
      if (shifted && ref) paintArrowLive(ref);
    }
    if (root.querySelector('#svg-edit[data-dragging]')) return;
    for (const shape of root.querySelectorAll('[data-kind="svg"]')) {
      if (!(shape instanceof SVGGraphicsElement)) continue;
      const from = shape.getAttribute('data-from') || '';
      const to = shape.getAttribute('data-to') || '';
      if (!from && !to) continue;
      const moveEnd = (end: 'start' | 'end', link: string, at: string) => {
        const point = linkedPoint(root, link, at, shape);
        if (!point) return;
        const tag = shape.tagName.toLowerCase();
        if (tag === 'line') {
          shape.setAttribute(end === 'start' ? 'x1' : 'x2', String(point.x));
          shape.setAttribute(end === 'start' ? 'y1' : 'y2', String(point.y));
          const hit = shape.parentElement?.querySelector(`[data-for="${CSS.escape(shape.getAttribute('data-pick') || '')}"]`);
          if (hit) {
            hit.setAttribute(end === 'start' ? 'x1' : 'x2', String(point.x));
            hit.setAttribute(end === 'start' ? 'y1' : 'y2', String(point.y));
          }
        } else if (tag === 'path' || tag === 'polyline' || tag === 'polygon') {
          const attrs: Record<string, string> = {};
          if (tag === 'path') attrs.d = shape.getAttribute('d') || '';
          else attrs.points = shape.getAttribute('points') || '';
          const knots = shapeKnots(tag, attrs);
          const anchors = knots.map((knot, index) => ({ knot, index })).filter(item => item.knot.role === 'anchor');
          const index = end === 'start' ? anchors[0]?.index : anchors[anchors.length - 1]?.index;
          if (index == null || index < 0) return;
          const moved = moveShapeKnot(tag, attrs, index, point.x, point.y);
          if (moved.d) {
            shape.setAttribute('d', moved.d);
            const hit = shape.parentElement?.querySelector(`[data-for="${CSS.escape(shape.getAttribute('data-pick') || '')}"]`);
            if (hit) hit.setAttribute('d', moved.d);
          }
          if (moved.points) shape.setAttribute('points', moved.points);
        }
        const rootSvg = root.querySelector('svg');
        const handle = shape === boundShape?.node ? root.querySelector(`#svg-edit [data-end="${end}"]`) : null;
        if (handle instanceof SVGCircleElement && rootSvg instanceof SVGSVGElement) {
          const atRoot = project(shape, point.x, point.y, rootSvg);
          if (atRoot) {
            handle.setAttribute('cx', String(atRoot.x));
            handle.setAttribute('cy', String(atRoot.y));
          }
        }
      };
      if (from) moveEnd('start', from, shape.getAttribute('data-from-at') || 'c');
      if (to) moveEnd('end', to, shape.getAttribute('data-to-at') || 'c');
    }
  }

  function linkedPoint(root: ParentNode, link: string, at: string, space: SVGGraphicsElement): { x: number; y: number } | null {
    const node = root.querySelector(`[data-link="${CSS.escape(link)}"]`);
    if (!(node instanceof SVGGraphicsElement)) return null;
    const box = ownBox(node);
    const names = SPOT_NAMES;
    const index = names.indexOf(at);
    if (box && index >= 0) {
      const local = boxPoints(box.x, box.y, box.width, box.height)[index];
      return project(node, local.x, local.y, space);
    }
    if (at.startsWith('k')) {
      const shape = node.querySelector('path');
      const anchors = shape instanceof SVGPathElement ? pathAnchors(shape.getAttribute('d') || '') : [];
      const knot = anchors[Number(at.slice(1))];
      if (knot && shape instanceof SVGGraphicsElement) return project(shape, knot.x, knot.y, space);
    }
    if (at === 'start' || at === 'end') {
      const arrow = node.getAttribute('data-kind') === 'arrow' ? node : node.querySelector('[data-kind="arrow"]');
      if (arrow instanceof SVGGraphicsElement) {
        const x = Number(arrow.getAttribute(at === 'start' ? 'data-x1' : 'data-x2'));
        const y = Number(arrow.getAttribute(at === 'start' ? 'data-y1' : 'data-y2'));
        const track = arrow.querySelector('[data-track], [data-line]');
        const host = track instanceof SVGGraphicsElement ? track : arrow;
        if (Number.isFinite(x) && Number.isFinite(y)) return project(host, x, y, space);
      }
      const shape = node.matches('line, path, polyline, polygon') ? node : node.querySelector('line, path, polyline, polygon');
      if (shape instanceof SVGGraphicsElement) {
        const tag = shape.tagName.toLowerCase();
        if (tag === 'line') {
          const x = Number(shape.getAttribute(at === 'start' ? 'x1' : 'x2'));
          const y = Number(shape.getAttribute(at === 'start' ? 'y1' : 'y2'));
          if (Number.isFinite(x) && Number.isFinite(y)) return project(shape, x, y, space);
        }
        if (tag === 'path' && shape instanceof SVGPathElement) {
          const anchors = pathAnchors(shape.getAttribute('d') || '');
          const knot = at === 'start' ? anchors[0] : anchors[anchors.length - 1];
          if (knot) return project(shape, knot.x, knot.y, space);
        }
        if (tag === 'polyline' || tag === 'polygon') {
          const values = (shape.getAttribute('points') || '').trim().split(/[\s,]+/).map(Number).filter(Number.isFinite);
          if (values.length >= 4) {
            const x = at === 'start' ? values[0] : values[values.length - 2];
            const y = at === 'start' ? values[1] : values[values.length - 1];
            return project(shape, x, y, space);
          }
        }
      }
    }
    return project(node, 0, 0, space);
  }

  function project(node: SVGGraphicsElement, x: number, y: number, space: SVGGraphicsElement): { x: number; y: number } | null {
    const from = node.getScreenCTM();
    const to = space.getScreenCTM();
    if (!from || !to) return null;
    const point = new DOMPoint(x, y).matrixTransform(from).matrixTransform(to.inverse());
    return { x: point.x, y: point.y };
  }

  /** Flèche, ligne ou chemin : on déplace les points, pas le rectangle qui les contient. */
  function editedByPoints(node: SVGGraphicsElement): boolean {
    if (node.getAttribute('data-kind') === 'arrow') return true;
    if (node.getAttribute('data-kind') !== 'svg') return false;
    const tag = node.tagName.toLowerCase();
    return tag === 'path' || tag === 'line' || tag === 'polyline' || tag === 'polygon';
  }

  function strokeSource(node: SVGGraphicsElement): SVGGeometryElement | null {
    if (node.getAttribute('data-kind') === 'arrow') {
      const track = node.querySelector('[data-track]');
      if (track instanceof SVGGeometryElement) return track;
      const line = node.querySelector('[data-line]');
      return line instanceof SVGGeometryElement ? line : null;
    }
    return node instanceof SVGGeometryElement ? node : null;
  }

  /** Halo le long du tracé, derrière l'objet, pour voir lequel est choisi. */
  function paintStrokeSelection(root: SVGSVGElement, group: SVGGElement, node: SVGGraphicsElement) {
    const source = strokeSource(node);
    const parent = node.parentNode;
    const from = source?.getScreenCTM() ?? null;
    const to = parent instanceof SVGGraphicsElement ? parent.getScreenCTM() : null;
    if (!source || !parent || !from || !to) {
      group.remove();
      return;
    }
    group.replaceChildren();
    group.setAttribute('pointer-events', 'none');
    group.transform.baseVal.initialize(root.createSVGTransformFromMatrix(to.inverse().multiply(from)));
    const glow = source.cloneNode(false);
    if (!(glow instanceof SVGGeometryElement)) {
      group.remove();
      return;
    }
    for (const name of ['id', 'style', 'class', 'transform', 'marker-start', 'marker-end', 'marker-mid', 'filter', 'stroke', 'stroke-dasharray', 'stroke-dashoffset', 'opacity', 'data-line', 'data-track', 'data-pick', 'data-kind']) {
      glow.removeAttribute(name);
    }
    glow.setAttribute('class', 'fc-select');
    glow.setAttribute('fill', 'none');
    glow.setAttribute('stroke-width', '6');
    glow.setAttribute('vector-effect', 'non-scaling-stroke');
    glow.setAttribute('stroke-linecap', 'round');
    glow.setAttribute('stroke-linejoin', 'round');
    glow.setAttribute('pointer-events', 'none');
    group.appendChild(glow);
    parent.insertBefore(group, node);
    raiseSnap();
  }

  function placeSelection() {
    if (drag?.mode !== 'knot') followLinks();
    const root = sheetEl?.querySelector('svg');
    if (!(root instanceof SVGSVGElement) || !sheetEl) return;
    const host = root.querySelector('#svg-selection');
    if (!marks.length || (marks.length === 1 && selectionLocked(marks[0]))) {
      host?.remove();
      return;
    }
    const rootScreen = root.getScreenCTM();
    const group = host instanceof SVGGElement ? host : document.createElementNS('http://www.w3.org/2000/svg', 'g');
    group.id = 'svg-selection';
    group.setAttribute('data-selection', '1');
    const fields = marks.length === 1 && fieldRef(marks[0]) ? fieldNodes(sheetEl, marks[0]) : [];
    const lone = fields.length ? null : marks.length === 1 ? graphicOf(sheetEl, marks[0]) : null;
    if (lone && editedByPoints(lone)) {
      paintStrokeSelection(root, group, lone);
      return;
    }
    group.removeAttribute('pointer-events');
    const handles = !!lone && lone.getAttribute('data-kind') !== 'arrow' && selectionFit(lone) !== 'none';
    group.replaceChildren();
    if (lone && lone.getAttribute('data-kind') !== 'arrow') {
      const box = ownBox(lone);
      const from = lone.getScreenCTM();
      const to = rootScreen;
      if (!box || !from || !to) {
        host?.remove();
        return;
      }
      const into = to.inverse().multiply(from);
      const sx = Math.hypot(from.a, from.b) || 1;
      const sy = Math.hypot(from.c, from.d) || 1;
      const outset = strokeOutset(lone);
      const padX = FRAME_PAD_PX / sx + outset;
      const padY = FRAME_PAD_PX / sy + outset;
      const space: GripSpace = {
        into,
        from,
        unitX: 1 / (Math.hypot(to.a, to.b) || 1),
        unitY: 1 / (Math.hypot(to.c, to.d) || 1)
      };
      group.transform.baseVal.initialize(root.createSVGTransformFromMatrix(into));
      const frameX = box.x - padX;
      const frameY = box.y - padY;
      const frameW = box.width + padX * 2;
      const frameH = box.height + padY * 2;
      paintFrame(group, frameX, frameY, frameW, frameH, false, handles, space);
      if (canSpin(lone)) {
        const reach = Math.hypot(frameW * sx, frameH * sy) / 2;
        const along = Math.max(reach + 12, frameH * sy / 2 + KNOB_MIN_GAP_PX);
        const gap = along - frameH * sy / 2;
        const hitRadius = Math.max(KNOB_PX / 2 + 2, Math.min(KNOB_HIT_PX / 2, gap - KNOB_CLEAR_PX));
        const midX = frameX + frameW / 2;
        const midY = frameY + frameH / 2;
        let x1 = midX;
        let y1 = frameY + frameH;
        let x2 = midX;
        let y2 = midY + along / sy;
        if (lone.getAttribute('data-baked') === '1') {
          const spun = spinLocal(midX, midY, Number(lone.getAttribute('data-angle')) || 0);
          const inner = spun(x1, y1);
          const outer = spun(x2, y2);
          x1 = inner.x;
          y1 = inner.y;
          x2 = outer.x;
          y2 = outer.y;
        }
        placeStem(group, x1, y1, x2, y2, space, hitRadius);
      }
      root.appendChild(group);
      raiseSnap();
      return;
    }
    const fit = rootScreen || root.createSVGMatrix();
    const space: GripSpace = {
      into: root.createSVGMatrix(),
      from: fit,
      unitX: 1 / (Math.hypot(fit.a, fit.b) || 1),
      unitY: 1 / (Math.hypot(fit.c, fit.d) || 1)
    };
    const pad = FRAME_PAD_PX * space.unitX;
    group.removeAttribute('transform');
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const ref of marks) {
      const nodes = fieldRef(ref) ? fieldNodes(sheetEl, ref) : [];
      const targets = nodes.length ? nodes : [graphicOf(sheetEl, ref)].filter((node): node is SVGGraphicsElement => !!node);
      for (const node of targets) {
        const box = rootBounds(node, root);
        if (!box) continue;
        minX = Math.min(minX, box.minX);
        minY = Math.min(minY, box.minY);
        maxX = Math.max(maxX, box.maxX);
        maxY = Math.max(maxY, box.maxY);
      }
    }
    if (!Number.isFinite(minX)) {
      host?.remove();
      return;
    }
    paintFrame(group, minX - pad, minY - pad, maxX - minX + pad * 2, maxY - minY + pad * 2, marks.length > 1, handles, space);
    root.appendChild(group);
    raiseSnap();
  }

  /** Tige du milieu du côté jusqu'au bouton, à la même distance du centre que les coins. */
  function placeStem(group: SVGGElement, x1: number, y1: number, x2: number, y2: number, space: GripSpace, hitRadiusPx: number) {
    const stem = svgEl('g');
    stem.setAttribute('data-rotate', '1');
    const line = svgEl('line');
    line.setAttribute('x1', String(x1));
    line.setAttribute('y1', String(y1));
    line.setAttribute('x2', String(x2));
    line.setAttribute('y2', String(y2));
    line.setAttribute('class', 'fc-stem');
    line.setAttribute('stroke-width', '1.5');
    line.setAttribute('vector-effect', 'non-scaling-stroke');
    line.setAttribute('pointer-events', 'none');
    stem.appendChild(line);
    const host = screenHost(stem, x2, y2, space);
    const hit = svgEl('ellipse');
    hit.setAttribute('rx', String(hitRadiusPx * space.unitX));
    hit.setAttribute('ry', String(hitRadiusPx * space.unitY));
    hit.setAttribute('style', 'fill:transparent;stroke:none;cursor:var(--cursor-rotate)');
    hit.setAttribute('pointer-events', 'all');
    const face = svgEl('ellipse');
    face.setAttribute('rx', String((KNOB_PX / 2) * space.unitX));
    face.setAttribute('ry', String((KNOB_PX / 2) * space.unitY));
    face.setAttribute('class', 'fc-knob');
    face.setAttribute('stroke-width', '1.25');
    face.setAttribute('vector-effect', 'non-scaling-stroke');
    face.setAttribute('pointer-events', 'none');
    host.append(hit, face);
    group.appendChild(stem);
  }

  function slideArrow(member: Member, dx: number, dy: number) {
    const group = sheetEl?.querySelector(`[data-kind="arrow"][data-pick="${CSS.escape(member.ref)}"]`);
    if (group instanceof SVGElement) group.setAttribute('transform', `translate(${dx} ${dy})`);
    const knots = knotGroup(member.ref);
    if (!knots) return;
    for (const spot of member.spots) {
      const node = [...knots.querySelectorAll('[data-role]')].find(item =>
        item.getAttribute('data-role') === spot.role && Number(item.getAttribute('data-index')) === spot.index
      );
      if (!node) continue;
      node.setAttribute('cx', String(spot.x + dx));
      node.setAttribute('cy', String(spot.y + dy));
    }
  }

  function picksInside(x0: number, y0: number, x1: number, y1: number): string[] {
    const left = Math.min(x0, x1);
    const right = Math.max(x0, x1);
    const top = Math.min(y0, y1);
    const bottom = Math.max(y0, y1);
    const found: string[] = [];
    const root = sheetEl;
    if (!root) return found;
    for (const node of root.querySelectorAll('[data-pick], [data-field]')) {
      const ref = node.getAttribute('data-pick') || node.getAttribute('data-field') || '';
      if (!ref || found.includes(ref) || node.closest('[data-locked]') || node.closest('#svg-selection')) continue;
      const box = node.getBoundingClientRect();
      if (box.width < 1 && box.height < 1) continue;
      if (box.right < left || box.left > right || box.bottom < top || box.top > bottom) continue;
      found.push(ref);
    }
    return found;
  }

  function paintBand(x: number, y: number) {
    const lens = lensEl?.getBoundingClientRect();
    if (!lens) return;
    const left = Math.min(drag?.startX ?? x, x) - lens.left;
    const top = Math.min(drag?.startY ?? y, y) - lens.top;
    band = {
      left,
      top,
      width: Math.abs(x - (drag?.startX ?? x)),
      height: Math.abs(y - (drag?.startY ?? y))
    };
  }

  function aim(ax: number, ay: number, x: number, y: number): number {
    const dx = x - ax;
    const dy = y - ay;
    if (Math.hypot(dx, dy) < 0.15) return 0;
    let angle = Math.atan2(-dx, dy) * 180 / Math.PI;
    for (const card of [0, 90, 180, -90]) {
      let delta = angle - card;
      if (delta > 180) delta -= 360;
      if (delta < -180) delta += 360;
      if (Math.abs(delta) <= 8) return card;
    }
    return Math.round(angle * 10) / 10;
  }

  function spinDrawn(current: NonNullable<typeof drag>, event: PointerEvent) {
    const fitted = current.fitted;
    if (!fitted || current.spinOrigin == null) return;
    const center = shapeCenter(fitted.tag, fitted.attrs);
    if (!center) return;
    const now = pointerAngle(fitted.node, center.x, center.y, event);
    if (now == null) return;
    const next = rotateShape(fitted.tag, fitted.attrs, current.angle + now - current.spinOrigin);
    for (const [key, value] of Object.entries(next)) {
      if (value) fitted.node.setAttribute(key, value);
    }
    current.spun = next;
    if (boundShape?.ref === current.ref) boundShape.refresh(next);
    placeSelection();
  }

  function startSpin(event: PointerEvent, ref: string) {
    if (selectionLocked(ref)) return;
    const graphic = sheetEl ? graphicOf(sheetEl, ref) : null;
    if (!graphic || !canSpin(graphic)) return;
    playing = false;
    time = 0;
    const blank = {
      ref,
      canMove: false,
      moved: false,
      startX: event.clientX,
      startY: event.clientY,
      ox: 0, oy: 0, sx: 0, sy: 0, relative: false,
      mode: 'rotate' as const,
      role: 'end' as const,
      index: 0,
      axis: 'xy' as const,
      vx: 0, vy: 0, vw: 0, vh: 0, mw: 0, mh: 0, grabX: 0, grabY: 0,
      worldX: 0, worldY: 0,
      members: [], shapes: [], art: ''
    };
    if (graphic.getAttribute('data-kind') === 'svg') {
      const shape = source ? readShape(source, ref) : null;
      if (!shape) return;
      const center = shapeCenter(shape.tag, shape.attrs);
      const origin = center ? pointerAngle(graphic, center.x, center.y, event) : null;
      if (origin == null) return;
      drag = {
        ...blank,
        ax: 0, ay: 0,
        angle: shapeAngle(shape.attrs),
        spinOrigin: origin,
        fitted: { kind: 'shape', node: graphic, tag: shape.tag, attrs: { ...shape.attrs }, ux: 1, uy: 1, fit: 'free' }
      };
      holdSpin();
      return;
    }
    drag = {
      ...blank,
      ax: Number(graphic.getAttribute('data-x') || 0),
      ay: Number(graphic.getAttribute('data-y') || 0),
      angle: Number(graphic.getAttribute('data-angle') || 0)
    };
    holdSpin();
  }

  function holdSpin() {
    releaseSpin?.();
    releaseSpin = holdRotateCursor();
  }

  /** Même sens que `rotate()` du groupe : 0 laisse le point vers le bas local, donc en haut de l’écran. */
  function spinLocal(cx: number, cy: number, deg: number): (x: number, y: number) => { x: number; y: number } {
    const rad = deg * Math.PI / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    return (x, y) => {
      const dx = x - cx;
      const dy = y - cy;
      return { x: cx + dx * cos - dy * sin, y: cy + dx * sin + dy * cos };
    };
  }

  /** Aligne le rectangle de clic sur le dessin visible. */
  function fitFrame(group: SVGGraphicsElement) {
    const rect = group.querySelector('[data-frame]');
    if (!(rect instanceof SVGElement)) return;
    const box = ownBox(group);
    if (!box) return;
    rect.setAttribute('x', String(box.x));
    rect.setAttribute('y', String(box.y));
    rect.setAttribute('width', String(box.width));
    rect.setAttribute('height', String(box.height));
  }

  /** L'objet garde son angle. Une vue déjà dessinée suit cet angle. */
  function faceMark(group: SVGElement) {
    const own = Number(group.getAttribute('data-angle')) || 0;
    const x = group.getAttribute('data-x') || '0';
    const y = group.getAttribute('data-y') || '0';
    if (group.getAttribute('data-baked') === '1') {
      showPose(group, own);
      group.setAttribute('transform', `translate(${x} ${y}) rotate(0)`);
      return;
    }
    group.setAttribute('transform', `translate(${x} ${y}) rotate(${own})`);
  }

  /** Montre la vue opposée à l'angle de la poignée. Les autres restent masquées. */
  function showPose(group: SVGElement, angle: number) {
    const poses = [...group.querySelectorAll('[data-pose]')];
    if (!poses.length) return;
    const steps = poses.map(node => Number(node.getAttribute('data-pose'))).filter(step => Number.isFinite(step));
    const snapped = Number(snapAngle(String(-angle), steps));
    for (const node of poses) {
      if (Number(node.getAttribute('data-pose')) === snapped) node.removeAttribute('display');
      else node.setAttribute('display', 'none');
    }
    if (group instanceof SVGGraphicsElement) fitFrame(group);
  }

  /** Le ballon posé devant le joueur suit l'angle pendant le geste. */
  function rideBall(player: SVGElement, from: number, to: number) {
    const root = sheetEl;
    if (!root || player.getAttribute('data-ball') !== '1') return;
    const px = Number(player.getAttribute('data-x'));
    const py = Number(player.getAttribute('data-y'));
    const playerR = Number(player.getAttribute('data-radius')) || playerTokenRadius;
    let ball: SVGElement | null = null;
    let best = Infinity;
    for (const node of root.querySelectorAll('g[data-ball="1"]')) {
      if (!(node instanceof SVGElement) || node.getAttribute('data-kind') === 'player') continue;
      const dist = Math.hypot(Number(node.getAttribute('data-x')) - px, Number(node.getAttribute('data-y')) - py);
      if (dist < best) {
        best = dist;
        ball = node;
      }
    }
    if (!ball || !(best > 0)) return;
    const ballR = Number(ball.getAttribute('data-radius')) || ballRadius;
    const gap = ballOnPlayer(playerR, ballR);
    if (best > gap + Math.max(playerR, ballR) * 0.35) return;
    const prior = (from * Math.PI) / 180;
    const dx = Number(ball.getAttribute('data-x')) - px;
    const dy = Number(ball.getAttribute('data-y')) - py;
    const along = (dx * -Math.sin(prior) + dy * Math.cos(prior)) / best;
    if (along < 0.9) return;
    const facing = (to * Math.PI) / 180;
    const x = px - Math.sin(facing) * gap;
    const y = py + Math.cos(facing) * gap;
    ball.setAttribute('data-x', String(x));
    ball.setAttribute('data-y', String(y));
    ball.setAttribute('transform', ballTransform(x, y, Number(ball.getAttribute('data-radius')) || undefined, Number(ball.getAttribute('data-radius-y')) || undefined));
  }

  function turn(ref: string, x: number, y: number) {
    const current = drag;
    const group = sheetEl?.querySelector(`[data-kind="mark"][data-ref="${CSS.escape(ref)}"], [data-kind="player"][data-ref="${CSS.escape(ref)}"]`);
    if (!current || !(group instanceof SVGElement)) return;
    const previous = Number(group.getAttribute('data-angle')) || 0;
    const angle = aim(current.ax, current.ay, x, y);
    group.setAttribute('data-angle', String(angle));
    if (group.getAttribute('data-kind') === 'mark') {
      faceMark(group);
      return;
    }
    group.setAttribute('transform', `translate(${current.ax} ${current.ay}) rotate(${angle})`);
    refreshUpright(group, angle);
    rideBall(group, previous, angle);
  }

  function resize(ref: string, world: { x: number; y: number }, current = drag) {
    const group = sheetEl?.querySelector(`[data-kind="mark"][data-ref="${CSS.escape(ref)}"]`);
    if (!current || !(group instanceof SVGElement)) return null;
    const local = localOf(current.angle, current.ax, current.ay, world);
    const x = local.x;
    const y = local.y;
    const w = current.axis === 'y' ? current.mw : lengthFrom(x - current.grabX, current.vx, current.vw, true);
    const h = current.axis === 'x' ? current.mh : lengthFrom(y - current.grabY, current.vy, current.vh, false);
    paintSize(group, w, h);
    return { w, h };
  }

  function move(event: PointerEvent) {
    const current = drag;
    if (current?.mode === 'band') {
      if (!current.moved) {
        if (Math.hypot(event.clientX - current.startX, event.clientY - current.startY) < 4) return;
        current.moved = true;
      }
      paintBand(event.clientX, event.clientY);
      return;
    }
    if (current?.mode === 'box') {
      if (!current.moved) {
        if (Math.hypot(event.clientX - current.startX, event.clientY - current.startY) < 3) return;
        current.moved = true;
        grabbing = true;
      }
      const pointer = snapPointer(event, current);
      const world = current.fitted?.kind === 'shape' ? nodePoint(current.fitted.node, pointer, current.plane) : worldAt(pointer);
      if (!world || !current.box || !current.edge) return;
      const next = nextBox(current, world, event.shiftKey);
      if (next) applyBox(current, next);
      placeSelection();
      return;
    }
    if (current?.mode === 'knot') {
      if (!current.moved) {
        if (Math.hypot(event.clientX - current.startX, event.clientY - current.startY) < 4) return;
        current.moved = true;
        grabbing = true;
      }
      const aimed = event.altKey || event.shiftKey ? null : passAim(event, current.ref);
      const pointer = aimed || event.shiftKey ? event : current.snap ? snapPointer(event, current) : event;
      const world = worldAt(pointer);
      if (!world) return;
      current.knotLink = event.altKey || event.shiftKey ? null : aimed ?? magnet(pointer, current.snap?.targets || []);
      markAim(current.knotLink);
      const anchor = event.shiftKey && (current.role === 'start' || current.role === 'end')
        ? knotAnchor(current.ref, current.role)
        : null;
      paintKnot(current.ref, current.role, current.index, anchor ? snapOctant(anchor, world) : world);
      paintArrowLive(current.ref);
      placeSelection();
      return;
    }
    if (current?.mode === 'rotate' || current?.mode === 'resize') {
      if (!current.moved) {
        if (Math.hypot(event.clientX - current.startX, event.clientY - current.startY) < 4) return;
        current.moved = true;
        grabbing = true;
      }
      const world = worldAt(event);
      if (!world) return;
      if (current.mode === 'resize') resize(current.ref, world);
      else if (current.fitted?.kind === 'shape') spinDrawn(current, event);
      else {
        turn(current.ref, world.x, world.y);
        placeSelection();
      }
      return;
    }
    if (!current?.canMove) return;
    if (!current.moved) {
      if (Math.hypot(event.clientX - current.startX, event.clientY - current.startY) < 4) return;
      current.moved = true;
      grabbing = true;
    }
    const pointer = snapPointer(event, current);
    const world = worldAt(pointer);
    if (!world) return;
    if (current.mode === 'zone') {
      paintZone(current.ref, current.ax + world.x - current.worldX, current.ay + world.y - current.worldY, current.mw, current.mh);
      placeSelection();
      return;
    }
    if (current.members.length || current.shapes.length) {
      const dx = world.x - current.worldX;
      const dy = world.y - current.worldY;
      for (const member of current.members) {
        if (member.zone) paintZone(member.ref, member.x + dx, member.y + dy, member.w || 0, member.h || 0);
        else if (member.arrow) slideArrow(member, dx, dy);
        else shift(member.ref, member.x + dx, member.y + dy, false);
        if (member.ref === current.art) placeBallArt(member.x + dx, member.y + dy);
      }
      for (const shape of current.shapes) paintShapeAttrs(shape.node, translateShape(shape.tag, shape.attrs, dx, dy));
      placeSelection();
      return;
    }
    if (current.mode === 'group') {
      nudgeGroup(current.ref, world.x - current.worldX, world.y - current.worldY);
      placeSelection();
      return;
    }
    shift(current.ref, world.x, world.y);
    placeSelection();
  }

  function up(event: PointerEvent) {
    const current = drag;
    drag = null;
    grabbing = false;
    markAim(null);
    releaseSpin?.();
    releaseSpin = null;
    try {
      if (sheetEl?.hasPointerCapture(event.pointerId)) sheetEl.releasePointerCapture(event.pointerId);
    } catch { /* le pointeur n’est plus actif */ }
    const pointer = current?.moved && current.snap && !event.shiftKey ? snapPointer(event, current) : event;
    clearSnap();
    if (!current) return;
    if (current.mode === 'box') {
      if (current.moved && current.box && current.edge && current.fitted) {
        const world = current.fitted.kind === 'shape' ? nodePoint(current.fitted.node, pointer, current.plane) : worldAt(pointer);
        const next = world ? nextBox(current, world, event.shiftKey) : current.box;
        if (!next) return;
        const shaped = applyBox(current, next);
        if (current.fitted.kind === 'shape' && shaped) {
          if (shaped.tag !== current.fitted.tag) {
            const nextRef = current.ref.replace(/[^/]+$/, shaped.tag);
            primary = nextRef;
            marks = [nextRef];
          }
          onshape?.(current.ref, shaped.attrs, shaped.tag);
        }
        else if (current.fitted.kind === 'zone') {
          const node = current.fitted.node;
          const ox = Number(node.getAttribute('data-ox') || 0);
          const oy = Number(node.getAttribute('data-oy') || 0);
          const sx = Number(node.getAttribute('data-sx') || 0);
          const sy = Number(node.getAttribute('data-sy') || 0);
          const rel = node.getAttribute('data-rel') === '1';
          const part = (value: number, origin: number, span: number) => rel ? (span ? (value - origin) / span : 0) : value - origin;
          const edge = current.edge || '';
          const square = squareFrame(current, event.shiftKey);
          const across = square || edge.includes('e') || edge.includes('w');
          const along = square || edge.includes('n') || edge.includes('s');
          onresize?.(
            current.ref,
            across ? part(next.maxX, ox, sx) - part(next.minX, ox, sx) : null,
            along ? part(next.maxY, oy, sy) - part(next.minY, oy, sy) : null,
            part((next.minX + next.maxX) / 2, ox, sx),
            part((next.minY + next.maxY) / 2, oy, sy)
          );
        }
        else if (current.fitted.kind !== 'shape') {
          const across = current.edge.includes('e') || current.edge.includes('w');
          const along = current.edge.includes('n') || current.edge.includes('s');
          const moved = current.fitted.kind === 'player' || current.fitted.kind === 'ball';
          const host = sheetEl?.querySelector(`[data-ref="${CSS.escape(current.ref)}"]`);
          onresize?.(
            current.ref,
            across ? next.maxX - next.minX : null,
            along ? next.maxY - next.minY : null,
            moved && across ? (next.minX + next.maxX) / 2 : null,
            moved && along ? (next.minY + next.maxY) / 2 : null,
            host?.getAttribute('data-px') === '1'
          );
        }
      }
      return;
    }
    if (current.mode === 'band') {
      band = null;
      if (!current.moved) {
        pinned = '';
        if (current.lockedRef) {
          primary = current.lockedRef;
          marks = [current.lockedRef];
          onpick?.(current.lockedRef, false);
        } else {
          primary = '';
          marks = [];
          onpick?.('');
        }
      } else {
        choose(picksInside(current.startX, current.startY, event.clientX, event.clientY));
      }
      return;
    }
    if (!current.moved) {
      onpick?.(current.ref, false);
      return;
    }
    const world = worldAt(pointer);
    if (current.mode === 'knot') {
      if (!world) return;
      const anchor = event.shiftKey && (current.role === 'start' || current.role === 'end')
        ? knotAnchor(current.ref, current.role)
        : null;
      const stored = storedAt(current.ref, anchor ? snapOctant(anchor, world) : world);
      const hit = event.altKey ? null : current.knotLink;
      const end = current.role === 'start' || current.role === 'end';
      if (end && hit) {
        onknot?.(current.ref, current.role, current.index, stored.x, stored.y, { link: hit.link, at: hit.at, owner: hit.owner });
        return;
      }
      if (end && current.endBond?.paired) {
        onknot?.(current.ref, current.role, current.index, stored.x, stored.y, { pair: true });
        return;
      }
      if (end && current.endBond) {
        if (Number.isFinite(current.knotX) && Number.isFinite(current.knotY)) {
          paintKnot(current.ref, current.role, current.index, { x: current.knotX, y: current.knotY });
          paintArrowLive(current.ref);
        }
        return;
      }
      onknot?.(current.ref, current.role, current.index, stored.x, stored.y, null);
      return;
    }
    if (current.mode === 'rotate') {
      if (current.fitted?.kind === 'shape') {
        if (current.spun) onshape?.(current.ref, current.spun, current.fitted.tag);
        return;
      }
      if (!world) return;
      onrotate?.(current.ref, aim(current.ax, current.ay, world.x, world.y));
      return;
    }
    if (current.mode === 'resize') {
      if (!world) return;
      const sized = resize(current.ref, world, current);
      if (!sized) return;
      const w = current.relative ? (current.sx ? sized.w / current.sx : null) : sized.w;
      const h = current.relative ? (current.sy ? sized.h / current.sy : null) : sized.h;
      const host = sheetEl?.querySelector(`[data-ref="${CSS.escape(current.ref)}"]`);
      onresize?.(current.ref, current.axis === 'y' ? null : w, current.axis === 'x' ? null : h, null, null, host?.getAttribute('data-px') === '1');
      return;
    }
    if (!world) return;
    if (current.mode === 'zone') {
      const dx = world.x - current.worldX;
      const dy = world.y - current.worldY;
      const cx = current.ax + dx + current.mw / 2;
      const cy = current.ay + dy + current.mh / 2;
      const x = current.relative ? (current.sx ? (cx - current.ox) / current.sx : 0) : cx - current.ox;
      const y = current.relative ? (current.sy ? (cy - current.oy) / current.sy : 0) : cy - current.oy;
      onmove?.(current.ref, x, y);
      return;
    }
    if (current.mode === 'group') {
      const dx = world.x - current.worldX;
      const dy = world.y - current.worldY;
      const x = (current.gx ?? 0) + (current.relative ? (current.sx ? dx / current.sx : 0) : dx);
      const y = (current.gy ?? 0) + (current.relative ? (current.sy ? dy / current.sy : 0) : dy);
      onmove?.(current.ref, x, y);
      return;
    }
    const lens = lensEl;
    if (lens) {
      const rect = lens.getBoundingClientRect();
      hold = {
        lx: event.clientX - rect.left,
        ly: event.clientY - rect.top,
        worldX: world.x,
        worldY: world.y,
        at: performance.now()
      };
    }
    if (current.members.length || current.shapes.length) {
      const dx = world.x - current.worldX;
      const dy = world.y - current.worldY;
      const moves: { ref: string; x: number; y: number }[] = [];
      const slides: { ref: string; dx: number; dy: number }[] = [];
      for (const member of current.members) {
        if (member.arrow) {
          slides.push({
            ref: member.ref,
            dx: member.relative ? (member.sx ? dx / member.sx : 0) : dx,
            dy: member.relative ? (member.sy ? dy / member.sy : 0) : dy
          });
        } else {
          const px = member.x + dx + (member.zone ? (member.w || 0) / 2 : 0);
          const py = member.y + dy + (member.zone ? (member.h || 0) / 2 : 0);
          moves.push({
            ref: member.ref,
            x: member.relative ? (member.sx ? (px - member.ox) / member.sx : 0) : px - member.ox,
            y: member.relative ? (member.sy ? (py - member.oy) / member.sy : 0) : py - member.oy
          });
        }
      }
      const shapes = current.shapes.map(shape => ({
        ref: shape.ref,
        attrs: translateShape(shape.tag, shape.attrs, dx, dy)
      }));
      onmoves?.(moves, slides, shapes);
      return;
    }
    const x = current.relative ? (current.sx ? (world.x - current.ox) / current.sx : 0) : world.x - current.ox;
    const y = current.relative ? (current.sy ? (world.y - current.oy) / current.sy : 0) : world.y - current.oy;
    onmove?.(current.ref, x, y);
  }

  function twice(event: MouseEvent) {
    if (!editable) return;
    const target = event.target instanceof Element ? event.target : null;
    const knot = target?.closest('[data-knot]');
    if (knot) {
      if (knot.getAttribute('data-role') !== 'via') return;
      const ref = knot.closest('[data-knots]')?.getAttribute('data-knots') || '';
      if (!ref) return;
      event.preventDefault();
      onvia?.(ref, 'remove', Number(knot.getAttribute('data-index') || 0));
      return;
    }
    const aimed = aimedHits(event).find(hit => hit.node.getAttribute('data-kind') === 'arrow' && !hit.node.closest('[data-locked]'));
    const arrow = aimed?.node ?? target?.closest('[data-kind="arrow"]');
    if (!arrow) return;
    const ref = aimed?.ref || arrow.getAttribute('data-pick') || '';
    const world = worldAt(event);
    const group = ref ? knotGroup(ref) : null;
    if (!ref || !world || !group) return;
    event.preventDefault();
    const stored = storedAt(ref, world);
    onpick?.(ref, true);
    onvia?.(ref, 'add', segmentNear(knotPoints(group), world), stored.x, stored.y);
  }

  function numberAttr(node: Element, name: string, fallback: number): number {
    const raw = node.getAttribute(name);
    if (raw == null || raw === '') return fallback;
    const value = Number(raw);
    return Number.isFinite(value) ? value : fallback;
  }

  function round3(value: number): number {
    const n = Math.round(value * 1000) / 1000;
    return Object.is(n, -0) ? 0 : n;
  }

  function typing(event: KeyboardEvent): boolean {
    const target = event.target;
    if (target instanceof Element && target.closest('input, textarea, select, [contenteditable="true"], .monaco-editor')) return true;
    const dialog = [...document.querySelectorAll('dialog[open], [role="dialog"][aria-modal="true"]')].find(node => !node.contains(sheetEl));
    return Boolean(dialog);
  }

  function dropSelection(event: KeyboardEvent) {
    if (event.key === 'Escape' && itemMenu) {
      itemMenu = null;
      return;
    }
    if (!editable || typing(event)) return;
    const mod = event.ctrlKey || event.metaKey;
    if (event.key === 'Delete') {
      if (!marks.length) return;
      event.preventDefault();
      const refs = [...marks];
      pinned = '';
      primary = selected;
      marks = [];
      onpick?.('');
      onforget?.(refs);
      return;
    }
    if (event.key !== 'c' && event.key !== 'C') return;
    if (event.repeat || mod || event.altKey || !marks.length) return;
    event.preventDefault();
    const created = onclones?.([...marks]) || [];
    if (!created.length) return;
    const focus = created[created.length - 1];
    pinned = focus;
    primary = focus;
    marks = created;
  }

  /** L’anneau d’un joueur porte le `data-pick`. Les paramètres sont sur le groupe. */
  /** Le halo autour d’une courbe compte comme la courbe elle-même. */
  function curveAim(target: Element | null): Element | null {
    const hit = target?.closest('[data-curve-hit]');
    if (!(hit instanceof Element)) return target;
    const ref = hit.getAttribute('data-for') || '';
    const node = ref ? sheetEl?.querySelector(`[data-kind="svg"][data-pick="${CSS.escape(ref)}"]`) : null;
    return node instanceof Element ? node : target;
  }

  function hitRef(target: Element | null): string {
    if (!target) return '';
    const curve = target.closest('[data-curve-hit]')?.getAttribute('data-for');
    if (curve) return curve;
    if (target.closest('[data-shape-ui]') && boundShape?.ref) return boundShape.ref;
    const node = target.closest('[data-pick], [data-ref], [data-zone], [data-field]');
    const picked = node?.getAttribute('data-pick') || node?.getAttribute('data-ref') || node?.getAttribute('data-zone') || node?.getAttribute('data-field') || '';
    if (picked) return picked;
    const knots = target.closest('[data-knots]')?.getAttribute('data-knots') || '';
    if (knots) return knots;
    if (target.closest('#svg-selection') && marks.length) return marks.includes(primary) ? primary : marks[0];
    return '';
  }

  function elementHost(ref: string): Element | null {
    if (!sheetEl || !ref) return null;
    const hosts = [...sheetEl.querySelectorAll(`[data-element][data-pick="${CSS.escape(ref)}"]`)];
    const wanted = callAt(ref)?.id || '';
    const own = wanted ? hosts.find(node => node.getAttribute('data-element') === wanted) : undefined;
    const pitch = !own && (wanted === 'pitch' || wanted.startsWith('pitch.'))
      ? hosts.find(node => {
        const id = node.getAttribute('data-element') || '';
        return id === 'pitch' || id.startsWith('pitch.');
      })
      : undefined;
    const host = own || pitch || hosts[0];
    return host instanceof Element ? host : null;
  }

  function readParams(node: Element | null): Record<string, string> {
    const current: Record<string, string> = {};
    try {
      const parsed = JSON.parse(node?.getAttribute('data-params') || '{}') as unknown;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        for (const [key, value] of Object.entries(parsed)) {
          if (typeof value === 'string') current[key] = value;
        }
      }
    } catch { /* attribut illisible */ }
    return current;
  }

  function paramSections(ref: string): ParamSection[] {
    const host = elementHost(ref);
    const element = host?.getAttribute('data-element') || '';
    const current = readParams(host);
    const choices = (choicesOf?.(element) || []).filter(section => section.names.length);
    const picked = choices.map(section => ({ key: section.key, names: section.names, current: current[section.key] || '' }));
    return [...colorSections(element, current, choices), ...numberSections(element, current, choices), ...listSections(element, current), ...picked];
  }

  /** Nombres déclarés, par exemple le nombre de bandes du terrain. */
  function numberSections(element: string, current: Record<string, string>, choices: { key: string }[]): ParamSection[] {
    if (!element) return [];
    const entry = library.find(item => item.id === element);
    if (!entry) return [];
    const skip = new Set(choices.map(item => item.key));
    const out: ParamSection[] = [];
    for (const param of declaredParams(entry, library)) {
      if (skip.has(param.key)) continue;
      const raw = current[param.key] ?? param.value;
      const shown = raw.replace(',', '.');
      const numeric = param.key === 'lines' ? /^-?\d+$/ : /^-?\d+(?:\.\d+)?$/;
      if (!numeric.test(param.value) && !numeric.test(shown)) continue;
      out.push({ key: param.key, names: [], current: numeric.test(shown) ? shown : param.value, number: true });
    }
    return out;
  }

  /** Paramètres liste, avec la grille du `$repeat` qui les utilise. */
  function listSections(element: string, current: Record<string, string>): ParamSection[] {
    if (!element) return [];
    const entry = library.find(item => item.id === element);
    if (!entry) return [];
    const out: ParamSection[] = [];
    for (const param of declaredParams(entry, library)) {
      const shown = current[param.key] ?? param.value;
      if (!isListText(param.value) && !isListText(shown)) continue;
      const grid = repeatGrid(entry, library, param.key);
      out.push({
        key: param.key,
        names: [],
        current: shown || '[]',
        list: true,
        columns: grid?.columns,
        rows: grid?.rows
      });
    }
    return out;
  }

  /** Cases et couleurs déclarées. La couleur d’équipe reste le choix d’équipe. */
  function colorSections(element: string, current: Record<string, string>, choices: { key: string }[]): ParamSection[] {
    if (!element) return [];
    const entry = library.find(item => item.id === element);
    if (!entry) return [];
    const skip = new Set(choices.map(item => item.key));
    const team = choices.some(item => item.key === 'team');
    const out: ParamSection[] = [];
    for (const param of declaredParams(entry, library)) {
      if (skip.has(param.key)) continue;
      const shown = current[param.key] ?? param.value;
      if (shown === 'true' || shown === 'false') {
        out.push({ key: param.key, names: [], current: shown, bool: true });
        continue;
      }
      if (team && (param.key === 'color' || param.key === 'ink' || param.key === 'line')) continue;
      if (!isColorValue(shown)) continue;
      out.push({ key: param.key, names: [], current: shown, color: true });
    }
    return out;
  }

  /** Même sélection qu’un clic gauche : cadre, et poignées pour un tracé. */
  function selectRef(ref: string) {
    playing = false;
    time = 0;
    pinned = ref;
    primary = ref;
    marks = [ref];
    onpick?.(ref, false);
    const node = sheetEl?.querySelector(`[data-kind="svg"][data-pick="${CSS.escape(ref)}"]`);
    if (!(node instanceof SVGGraphicsElement)) return;
    shapeEpoch += 1;
    mountShape(ref, source || '', sheetEl);
  }

  type ItemMenu = {
    x: number;
    y: number;
    ref: string;
    add: { x: number; y: number } | null;
    remove: number | null;
    arrowAdd: boolean;
    arrowRemove: boolean;
    /** Curseur au moment du clic, dans le repère des bouts de la flèche. */
    arrowAt: { x: number; y: number } | null;
    background: boolean;
    player: { owns: boolean; ball: boolean } | null;
    action: boolean;
    kind?: '' | 'run' | 'dribble' | 'pass' | 'shoot';
    playerTarget?: boolean;
    meet?: boolean | null;
    unbind?: 'start' | 'end' | null;
  };

  let itemMenu = $state<ItemMenu | null>(null);

  function pathLocal(node: SVGGraphicsElement, event: MouseEvent): { x: number; y: number } | null {
    const matrix = node.getScreenCTM();
    if (!matrix) return null;
    const local = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
    return { x: round3(local.x), y: round3(local.y) };
  }

  /** Point réellement sous le clic : bout de flèche, sommet de chemin, ou poignée. */
  function pointAtMenu(event: { clientX: number; clientY: number }, ref: string): { kind: 'arrow'; role: string; index: number; bound?: boolean } | { kind: 'path'; index: number; bound?: boolean; end?: 'start' | 'end' } | { kind: 'handle'; bound?: boolean; end?: 'start' | 'end' } | null {
    const root = sheetEl;
    if (!root) return null;
    for (const el of document.elementsFromPoint(event.clientX, event.clientY)) {
      if (!(el instanceof Element) || !root.contains(el)) continue;
      const knot = el.closest('[data-knot]');
      if (knot instanceof Element && knot.getAttribute('data-knot') === '1') {
        const host = knot.closest('[data-knots]')?.getAttribute('data-knots') || '';
        if (host !== ref) continue;
        const role = knot.getAttribute('data-role') || '';
        return {
          kind: 'arrow',
          role,
          index: Number(knot.getAttribute('data-index') || 0),
          bound: knot.classList.contains('fc-bound') && (role === 'start' || role === 'end')
        };
      }
      const dot = el.closest('#svg-edit [data-shape-ui]');
      if (dot instanceof SVGCircleElement && !dot.hasAttribute('data-shape-rotate')) {
        const endAttr = dot.getAttribute('data-end');
        const end = endAttr === 'start' || endAttr === 'end' ? endAttr : undefined;
        const index = Number(dot.getAttribute('data-path-anchor'));
        const bound = dot.classList.contains('fc-bound') && Boolean(end);
        if (Number.isInteger(index)) return { kind: 'path', index, bound, end };
        return { kind: 'handle', bound, end };
      }
    }
    return null;
  }

  function framePoint(node: Element, world: { x: number; y: number }): { x: number; y: number } {
    const ox = Number(node.getAttribute('data-ox') || 0);
    const oy = Number(node.getAttribute('data-oy') || 0);
    if (node.getAttribute('data-rel') !== '1') return { x: round3(world.x - ox), y: round3(world.y - oy) };
    const sx = Number(node.getAttribute('data-sx') || 0);
    const sy = Number(node.getAttribute('data-sy') || 0);
    return { x: round3(sx ? (world.x - ox) / sx : 0), y: round3(sy ? (world.y - oy) / sy : 0) };
  }

  /** Environ 6 m dans le sens du dernier geste, sinon vers le haut du terrain. */
  function actionTarget(playerRef: string, fromArrow: Element | null): { x: number; y: number } {
    const root = sheetEl;
    const player = root?.querySelector(`[data-kind="player"][data-pick="${CSS.escape(playerRef)}"]`);
    const read = (node: Element, name: string) => Number(node.getAttribute(name));
    let from = player ? { x: read(player, 'data-x'), y: read(player, 'data-y') } : { x: 0, y: 0 };
    let toward = { x: from.x, y: from.y + 6 };
    const arrow = fromArrow || [...(root?.querySelectorAll(`[data-kind="arrow"]`) || [])]
      .filter(node => (node.getAttribute('data-pick') || '').startsWith(`${playerRef}/actions/`))
      .sort((a, b) => Number((a.getAttribute('data-pick') || '').match(/\/actions\/(\d+)\//)?.[1] || 0)
        - Number((b.getAttribute('data-pick') || '').match(/\/actions\/(\d+)\//)?.[1] || 0))
      .at(-1) || null;
    if (arrow) {
      const x1 = read(arrow, 'data-x1');
      const y1 = read(arrow, 'data-y1');
      const x2 = read(arrow, 'data-x2');
      const y2 = read(arrow, 'data-y2');
      if ([x1, y1, x2, y2].every(Number.isFinite)) {
        from = { x: x2, y: y2 };
        const len = Math.hypot(x2 - x1, y2 - y1) || 1;
        toward = { x: x2 + ((x2 - x1) / len) * 6, y: y2 + ((y2 - y1) / len) * 6 };
      }
    }
    const host = player || arrow;
    return host ? framePoint(host, toward) : { x: round3(toward.x), y: round3(toward.y) };
  }

  function openItemMenu(event: MouseEvent) {
    if (!editable) return;
    const hits = aimedHits(event);
    const aimed = hits.find(hit => !hit.node.closest('[data-locked]'));
    let ref = aimed?.node.getAttribute('data-kind') === 'arrow'
      ? aimed.ref
      : chooseTarget(hits.map(hit => ({ ref: hit.ref, z: hit.z })), selected || '');
    if (event.detail < 2) ref = outerGroup(ref);
    event.preventDefault();
    if (!ref) {
      itemMenu = onstyles
        ? { x: event.clientX, y: event.clientY, ref: '', add: null, remove: null, arrowAdd: false, arrowRemove: false, arrowAt: null, background: true, player: null, action: false }
        : null;
      return;
    }
    event.stopPropagation();
    if (!marks.includes(ref) || marks.length < 2) selectRef(ref);
    const node = sheetEl?.querySelector(`[data-kind="svg"][data-pick="${CSS.escape(ref)}"]`);
    const shape = readShape(source || '', ref);
    let add: { x: number; y: number } | null = null;
    let remove: number | null = null;
    let arrowAdd = false;
    let arrowRemove = false;
    let arrowAt: { x: number; y: number } | null = null;
    const under = pointAtMenu(event, ref);
    const unbind = under && 'bound' in under && under.bound && under.end
      ? under.end
      : under?.kind === 'arrow' && under.bound && (under.role === 'start' || under.role === 'end')
        ? under.role
        : null;
    if (node instanceof SVGGraphicsElement && shape?.tag === 'path') {
      const local = pathLocal(node, event);
      const anchors = pathAnchors(shape.attrs.d || '');
      if (under?.kind === 'path' && anchors.length > 2 && under.index >= 0 && under.index < anchors.length) remove = under.index;
      else if (under?.kind !== 'handle' && local && anchors.length >= 2) add = local;
    } else if (sheetEl?.querySelector(`[data-kind="arrow"][data-pick="${CSS.escape(ref)}"]`)) {
      const host = knotGroup(ref);
      const points = host ? knotPoints(host) : [];
      if (under?.kind === 'arrow' && under.role === 'via') {
        arrowRemove = true;
        remove = under.index;
      } else if (!under && points.length >= 2) {
        arrowAt = worldAt(event);
        arrowAdd = !!arrowAt;
      }
    }
    const playerNode = sheetEl?.querySelector(`[data-kind="player"][data-pick="${CSS.escape(ref)}"]`);
    const player = playerNode?.hasAttribute('data-ref')
      ? { owns: playerNode.getAttribute('data-owns') === '1', ball: playerNode.getAttribute('data-ball') === '1' }
      : null;
    const action = /\/actions\/\d+\/(?:run|dribble|pass|shoot)$/.test(ref);
    const leaf = ref.split('/').pop();
    const kind = leaf === 'run' || leaf === 'dribble' || leaf === 'pass' || leaf === 'shoot' ? leaf : '';
    const meet = (kind === 'run' || kind === 'dribble') && passAimsAt(source || '', ref)
      ? readArg(source || '', ref, 'meet') === 'hold'
      : null;
    itemMenu = {
      x: event.clientX,
      y: event.clientY,
      ref,
      add,
      remove,
      arrowAdd,
      arrowRemove,
      arrowAt,
      background: false,
      player,
      action,
      kind: action ? kind : '',
      playerTarget: action && actionAimsPlayer(source || '', ref),
      meet,
      unbind
    };
  }

  function addMenuNode() {
    const menu = itemMenu;
    itemMenu = null;
    if (!menu) return;
    if (menu.arrowAdd && menu.arrowAt) {
      const host = knotGroup(menu.ref);
      const knots = host ? knotPoints(host) : [];
      if (host && knots.length >= 2) {
        const stored = storedAt(menu.ref, menu.arrowAt);
        onvia?.(menu.ref, 'add', segmentNear(knots, menu.arrowAt), round3(stored.x), round3(stored.y));
      }
      return;
    }
    if (!menu.add) return;
    const current = readShape(source || '', menu.ref);
    if (!current || current.tag !== 'path') return;
    const kind = pathKind(current.attrs.d || '', pathHint(current.attrs));
    const anchors = pathAnchors(current.attrs.d || '');
    const at = nearestSegment(anchors, menu.add) + 1;
    onshape?.(menu.ref, stampPath(current.attrs, insertAnchor(current.attrs.d || '', kind, at, menu.add.x, menu.add.y), kind));
  }

  function removeMenuNode() {
    const menu = itemMenu;
    itemMenu = null;
    if (!menu) return;
    if (menu.arrowRemove) {
      if (menu.remove != null) onvia?.(menu.ref, 'remove', menu.remove);
      return;
    }
    if (menu.remove == null) return;
    const current = readShape(source || '', menu.ref);
    if (!current || current.tag !== 'path') return;
    const kind = pathKind(current.attrs.d || '', pathHint(current.attrs));
    onshape?.(menu.ref, stampPath(current.attrs, removeAnchor(current.attrs.d || '', kind, menu.remove), kind));
  }

  function deleteMenuItem() {
    const menu = itemMenu;
    itemMenu = null;
    if (!menu) return;
    onforget?.(menu.ref);
  }

  function cloneMenuItem() {
    const menu = itemMenu;
    itemMenu = null;
    if (!menu) return;
    onclone?.(menu.ref);
  }

  function hideMenu(event: PointerEvent) {
    const target = event.target;
    if (target instanceof Element && target.closest('[role="menu"]')) return;
    if (itemMenu) itemMenu = null;
  }

  $effect(() => {
    const menu = itemMenu;
    if (!menu) return;
    const text = untrack(() => source || '');
    const layer = sheetEl?.closest('dialog') ?? document.body;
    const app = mount(ItemContextMenu, {
      target: layer,
      props: {
        x: menu.x,
        y: menu.y,
        canAdd: !!(menu.add || menu.arrowAdd),
        canRemove: menu.remove != null || menu.arrowRemove,
        onadd: addMenuNode,
        onremove: removeMenuNode,
        ondelete: deleteMenuItem,
        onclone: cloneMenuItem,
        canGroup: sameList(marks),
        canUngroup: marks.length === 1 && callAt(marks[0])?.family === '$group' && !callAt(marks[0])?.name && !groupHasBox(text, marks[0]),
        ungroupTitle: marks.length === 1 && groupBlocksUngroup(text, marks[0]) ? 'le groupe parent a déjà un terrain' : '',
        ongroup: () => {
          const refs = [...marks];
          itemMenu = null;
          ongroup?.(refs);
        },
        background: menu.background,
        player: menu.player,
        action: menu.action,
        kind: menu.kind || '',
        playerTarget: menu.playerTarget === true,
        meet: menu.meet ?? null,
        onmeet: (hold) => {
          const ref = menu.ref;
          itemMenu = null;
          onmeet?.(ref, hold);
        },
        unbind: menu.unbind === 'start' || menu.unbind === 'end',
        canClone: !menu.action,
        onunbind: () => {
          const ref = menu.ref;
          const end = menu.unbind;
          itemMenu = null;
          if (end !== 'start' && end !== 'end') return;
          releaseLink(ref, end);
        },
        onrekind: (kind) => {
          const ref = menu.ref;
          itemMenu = null;
          onrekind?.(ref, kind);
        },
        onball: (give) => {
          const ref = menu.ref;
          itemMenu = null;
          onball?.(ref, give);
        },
        onact: (kind) => {
          const ref = menu.ref;
          itemMenu = null;
          if (menu.action) {
            const playerRef = ref.replace(/\/actions\/\d+\/[^/]+$/, '');
            const index = Number(ref.match(/\/actions\/(\d+)\//)?.[1]);
            const arrow = sheetEl?.querySelector(`[data-kind="arrow"][data-pick="${CSS.escape(ref)}"]`) || null;
            onact?.(playerRef, kind, actionTarget(playerRef, arrow), Number.isInteger(index) ? index + 1 : undefined);
            return;
          }
          onact?.(ref, kind, actionTarget(ref, null));
        },
        onstyles: () => {
          itemMenu = null;
          onstyles?.();
        },
        lockLabel: menu.background || !menu.ref ? '' : selectionLocked(menu.ref) ? 'Débloquer la sélection' : 'Bloquer la sélection',
        onlock: () => {
          const ref = menu.ref;
          const locked = selectionLocked(ref);
          itemMenu = null;
          onlock?.(ref, !locked);
        },
        onungroup: () => {
          const ref = marks[0] || '';
          const frame = groupFrame(ref);
          const children = groupChildRefs(source || '', ref);
          itemMenu = null;
          if (!ref || !frame) return;
          if (children.length) {
            primary = children[0];
            marks = children;
          }
          onungroup?.(ref, frame);
        }
      }
    });
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      itemMenu = null;
    };
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      void unmount(app);
    };
  });

  function selectionLocked(ref: string): boolean {
    const node = sheetEl?.querySelector(`[data-pick="${CSS.escape(ref)}"], [data-field="${CSS.escape(ref)}"], [data-zone="${CSS.escape(ref)}"]`);
    return Boolean(node?.closest('[data-locked]'));
  }

  function pickAt(event: MouseEvent) {
    if (!editable) return;
    openItemMenu(event);
  }

  function releasePinch(ids: number[]) {
    drag = null;
    grabbing = false;
    band = null;
    releaseSpin?.();
    releaseSpin = null;
    const host = sheetEl;
    if (!host) return;
    for (const id of ids) {
      try { if (host.hasPointerCapture(id)) host.releasePointerCapture(id); } catch { /* pointeur déjà lâché */ }
    }
  }

  function toolsFor(ref: string, text: string): ObjectTools | null {
    const sections = paramSections(ref);
    const read = readShape(text, ref);
    const shapeNode = sheetEl?.querySelector(`[data-kind="svg"][data-pick="${CSS.escape(ref)}"]`);
    const arrowNode = sheetEl?.querySelector(`[data-kind="arrow"][data-pick="${CSS.escape(ref)}"]`);
    const drawn = read && shapeNode ? read : null;
    const kind = drawn?.tag === 'path' ? pathKind(drawn.attrs.d || '', pathHint(drawn.attrs)) : null;
    const anchors = drawn?.tag === 'path' ? pathAnchors(drawn.attrs.d || '') : [];
    const group = arrowNode ? knotGroup(ref) : null;
    const points = group ? knotPoints(group) : [];
    const viaCount = group ? group.querySelectorAll('[data-role="via"]').length : 0;
    const motif = arrowNode?.getAttribute('data-motif') || 'none';
    const shape = drawn ? {
      kind,
      canAdd: kind != null && anchors.length >= 2,
      canRemove: kind != null && anchors.length > 2
    } : null;
    const label = callAt(ref)?.id || '';
    const markup = genreOf(label) === 'zone'
      ? (library.find(entry => entry.id === label)?.svgs.map(asset => asset.markup).join('\n') || '')
      : '';
    const style = readStyle(text, ref, markup);
    const arrow = arrowNode ? {
      wave: motif === 'sine' || motif === 'zigzag',
      waveValue: numberAttr(arrowNode, 'data-wave', 0.7),
      ampValue: numberAttr(arrowNode, 'data-amp', 0.2),
      canAdd: points.length >= 2,
      canRemove: viaCount > 0
    } : null;
    const arrowStyle = arrowNode
      ? readArrowStyle(text, ref, {
          motif: motif === 'sine' || motif === 'zigzag' ? motif : 'none',
          wave: numberAttr(arrowNode, 'data-wave', 0.7),
          amp: numberAttr(arrowNode, 'data-amp', 0.2),
          curve: arrowNode.getAttribute('data-curve') === 'line' || arrowNode.getAttribute('data-curve') === 'free'
            ? arrowNode.getAttribute('data-curve') as 'line' | 'free'
            : 'smooth'
        })
      : null;
    if (!label && !sections.length && !shape && !style && !arrow && !arrowStyle) return null;
    const pathLike = drawn?.tag === 'path' && kind != null;
    return {
      ref,
      kind: label,
      sections,
      shape,
      style,
      arrow,
      arrowStyle,
      setParam: (key, value) => {
        const section = paramSections(ref).find(item => item.key === key);
        if (!section) return;
        onparam?.(ref, key, value);
      },
      restyle: (next) => onstyle?.(ref, next),
      setKind: (next) => {
        const current = readShape(source || '', ref);
        if (!current) return;
        onshape?.(ref, stampPath(current.attrs, setPathKind(current.attrs.d || '', next), next));
      },
      addPoint: () => {
        if (pathLike) {
          const current = readShape(source || '', ref);
          const now = current?.tag === 'path' ? pathKind(current.attrs.d || '', pathHint(current.attrs)) : null;
          const pts = current ? pathAnchors(current.attrs.d || '') : [];
          if (!current || !now || pts.length < 2) return;
          const a = pts[pts.length - 2];
          const b = pts[pts.length - 1];
          const d = insertAnchor(current.attrs.d || '', now, pts.length - 1, round3((a.x + b.x) / 2), round3((a.y + b.y) / 2));
          onshape?.(ref, stampPath(current.attrs, d, now));
          return;
        }
        const host = knotGroup(ref);
        if (!host) return;
        const knots = knotPoints(host);
        if (knots.length < 2) return;
        const a = knots[knots.length - 2];
        const b = knots[knots.length - 1];
        const stored = storedAt(ref, { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
        onvia?.(ref, 'add', knots.length - 2, round3(stored.x), round3(stored.y));
      },
      removePoint: () => {
        if (pathLike) {
          const current = readShape(source || '', ref);
          const now = current?.tag === 'path' ? pathKind(current.attrs.d || '', pathHint(current.attrs)) : null;
          const pts = current ? pathAnchors(current.attrs.d || '') : [];
          if (!current || !now || pts.length <= 2) return;
          const d = removeAnchor(current.attrs.d || '', now, pts.length - 2);
          onshape?.(ref, stampPath(current.attrs, d, now));
          return;
        }
        const host = knotGroup(ref);
        if (!host) return;
        let last = -1;
        for (const node of host.querySelectorAll('[data-role="via"]')) {
          last = Math.max(last, Number(node.getAttribute('data-index') || 0));
        }
        if (last >= 0) onvia?.(ref, 'remove', last);
      },
      remove: () => onforget?.(ref),
      tune: (key, value) => ontune?.(ref, key, value)
    };
  }

  $effect(() => {
    chosen = marks;
  });

  $effect(() => {
    titles;
    viewEpoch;
    pageTilt;
    const surface = board;
    if (!surface) {
      placedTitles = [];
      return;
    }
    const root = sheetEl?.querySelector('svg');
    const turned = root instanceof SVGSVGElement && schemaAxes(root)?.turn === 90;
    const next: typeof placedTitles = [];
    for (const title of titles) {
      const at = surface.project(title.x, title.y);
      if (!at) continue;
      const shift = titleOffset(title.seat, title.dx, title.dy, at.ppm, turned ? { ...title, h: title.w } : title);
      next.push({
        ref: title.ref,
        text: title.text,
        left: at.x + shift.x,
        top: at.y + shift.y,
        seat: title.seat,
        dx: title.dx,
        dy: title.dy,
        ppm: at.ppm
      });
    }
    placedTitles = next;
  });

  function grabTitle(event: PointerEvent, title: (typeof placedTitles)[number]) {
    if (!editable || event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    const cut = title.ref.lastIndexOf('@');
    const owner = cut < 0 ? title.ref : title.ref.slice(0, cut);
    const tail = cut < 0 ? '' : title.ref.slice(cut + 1);
    if (tail === 'start' || tail === 'end') knot = { ref: owner, role: tail, index: 0 };
    else if (tail.startsWith('via:')) knot = { ref: owner, role: 'via', index: Number(tail.slice(4)) || 0 };
    else knot = null;
    if (owner && owner !== 'page') onpick?.(owner, false);
    const startX = event.clientX;
    const startY = event.clientY;
    const baseDx = title.dx;
    const baseDy = title.dy;
    const ppm = title.ppm || 1;
    titlePull = { ref: title.ref, dx: baseDx, dy: baseDy, baseDx, baseDy, x: startX, y: startY, ppm };
    const move = (ev: PointerEvent) => {
      titlePull = {
        ref: title.ref,
        dx: baseDx + (ev.clientX - startX) / ppm,
        dy: baseDy - (ev.clientY - startY) / ppm,
        baseDx,
        baseDy,
        x: startX,
        y: startY,
        ppm
      };
    };
    const up = (ev: PointerEvent) => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      const dx = baseDx + (ev.clientX - startX) / ppm;
      const dy = baseDy - (ev.clientY - startY) / ppm;
      titlePull = null;
      if (Math.hypot(ev.clientX - startX, ev.clientY - startY) < 3) return;
      const role = tail === 'start' || tail === 'end' ? tail : tail.startsWith('via:') ? 'via' : null;
      const index = role === 'via' ? Number(tail.slice(4)) || 0 : 0;
      ontitle?.(owner || 'page', role, index, title.text, dx, dy);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  }

  $effect(() => {
    if (!editable) {
      objectTools = null;
      return;
    }
    const ref = marks.length === 1 ? marks[0] : '';
    const text = source || '';
    svg;
    sheetEl;
    objectTools = ref ? toolsFor(ref, text) : null;
  });

  const selectionActs = $derived.by(() => {
    if (!editable || compact || marks.length < 1) return [];
    const ref = marks.length === 1 ? marks[0] : '';
    const actionRef = /\/actions\/\d+\/(?:run|dribble|pass|shoot)$/.test(ref);
    const leaf = ref.split('/').pop() || '';
    const kind = leaf === 'run' || leaf === 'dribble' || leaf === 'pass' || leaf === 'shoot' ? leaf : '';
    const elementId = kind ? `arrow.${kind}` : callAt(ref)?.family === '$group' ? 'object' : callAt(ref)?.id || '';
    const catalog = new Map(library.map(entry => [entry.id, entry]));
    const entry = namedEntry(catalog, elementId) || catalog.get('object');
    const playerNode = ref ? sheetEl?.querySelector(`[data-kind="player"][data-pick="${CSS.escape(ref)}"]`) : null;
    const player = playerNode?.hasAttribute('data-ref')
      ? { owns: playerNode.getAttribute('data-owns') === '1', ball: playerNode.getAttribute('data-ball') === '1' }
      : null;
    const tools = objectTools;
    const ctx: BarContext = {
      ref,
      locked: ref ? selectionLocked(ref) : false,
      action: actionRef,
      actionKind: kind,
      aimsPlayer: Boolean(kind && actionAimsPlayer(source || '', ref)),
      meet: (kind === 'run' || kind === 'dribble') && passAimsAt(source || '', ref)
        ? readArg(source || '', ref, 'meet') === 'hold'
        : null,
      bound: Boolean(source && ref && (bondOf(source, ref, 'end') || bondOf(source, ref, 'start'))),
      player,
      canAdd: Boolean(tools && tools.ref === ref && (tools.shape?.canAdd || tools.arrow?.canAdd)),
      canRemove: Boolean(tools && tools.ref === ref && (tools.shape?.canRemove || tools.arrow?.canRemove)),
      canGroup: sameList(marks),
      canUngroup: marks.length === 1 && callAt(marks[0])?.family === '$group' && !callAt(marks[0])?.name && !groupHasBox(source || '', marks[0]) && !groupBlocksUngroup(source || '', marks[0])
    };
    const run = (id: string) => {
      if (id === 'lock' || id === 'unlock') {
        if (ref) onlock?.(ref, id === 'lock');
        return;
      }
      if (id === 'delete') {
        if (ref) onforget?.(ref);
        return;
      }
      if (id === 'clone') {
        if (ref) onclone?.(ref);
        return;
      }
      if (id === 'group') {
        ongroup?.([...marks]);
        return;
      }
      if (id === 'ungroup' && ref) {
        const frame = groupFrame(ref);
        const children = groupChildRefs(source || '', ref);
        if (!frame) return;
        if (children.length) {
          primary = children[0];
          marks = children;
        }
        onungroup?.(ref, frame);
        return;
      }
      if (id === 'ball' || id === 'ball-off') {
        if (ref && player) onball?.(ref, !player.ball);
        return;
      }
      if (id === 'add') {
        tools?.addPoint();
        return;
      }
      if (id === 'remove') {
        tools?.removePoint();
        return;
      }
      if (id === 'unbind' && ref) {
        const end = source && bondOf(source, ref, 'end') ? 'end' : 'start';
        releaseLink(ref, end);
        return;
      }
      if (id === 'meet' || id === 'meet-off') {
        if (ref) onmeet?.(ref, id === 'meet');
        return;
      }
      if (id.startsWith('rekind-') && ref) {
        const next = id.slice(7);
        if (next === 'run' || next === 'dribble' || next === 'pass' || next === 'shoot') onrekind?.(ref, next);
        return;
      }
      if (id.startsWith('chain-') && ref) {
        const next = id.slice(6);
        if (next !== 'run' && next !== 'dribble' && next !== 'pass' && next !== 'shoot') return;
        const playerRef = ref.replace(/\/actions\/\d+\/[^/]+$/, '');
        const index = Number(ref.match(/\/actions\/(\d+)\//)?.[1]);
        const arrow = sheetEl?.querySelector(`[data-kind="arrow"][data-pick="${CSS.escape(ref)}"]`) || null;
        onact?.(playerRef, next, actionTarget(playerRef, arrow), Number.isInteger(index) ? index + 1 : undefined);
        return;
      }
      if ((id === 'run' || id === 'dribble' || id === 'pass' || id === 'shoot') && ref) {
        onact?.(ref, id, actionTarget(ref, null));
      }
    };
    return barButtons(toolbarOf(entry, catalog), ctx)
      .filter(item => item.place === 'bottom' && !item.field)
      .map(item => ({ id: item.id, label: item.label, group: item.group, run: () => run(item.id) }));
  });

  $effect(() => {
    token;
    hold = null;
  });

  $effect(() => {
    if (!editable) return;
    svg;
    const surface = board;
    if (!surface) return;
    const pending = untrack(() => hold);
    hold = null;
    surface.settle();
    if (pending && performance.now() - pending.at < 800) surface.nudge(pending);
  });

  $effect(() => {
    const host = sheetEl;
    const markup = svg;
    if (!host || !markup) return;
    const root = host.querySelector('svg');
    if (!(root instanceof SVGSVGElement)) return;
    let frame = 0;
    const run = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => crispStrokes(root));
    };
    run();
    const observer = new ResizeObserver(run);
    observer.observe(host);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  });

  type ParamSection = { key: string; names: string[]; current: string; color?: boolean; bool?: boolean; number?: boolean; list?: boolean; columns?: number; rows?: number };

  let shownMark = '';
  let shapeEpoch = 0;
  let boundShape: { ref: string; node: SVGGraphicsElement; grab: (event: PointerEvent) => void; refresh: (attrs: ShapeAttrs) => void; dispose: () => void } | null = null;

  function clearShape() {
    boundShape?.dispose();
    boundShape = null;
    sheetEl?.querySelector('#svg-edit')?.remove();
  }

  function mountShape(ref: string, text: string, host: HTMLElement | null) {
    const root = host?.querySelector('svg');
    if (!(root instanceof SVGSVGElement) || !ref) {
      clearShape();
      return;
    }
    const node = root.querySelector(`[data-kind="svg"][data-pick="${CSS.escape(ref)}"]`);
    const shape = readShape(text, ref);
    if (!(node instanceof SVGGraphicsElement) || !shape) {
      clearShape();
      return;
    }
    if (boundShape?.ref === ref && boundShape.node === node) return;
    clearShape();
    const group = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    group.id = 'svg-edit';
    root.appendChild(group);
    const controls = bindShapeControls({
      root,
      node,
      group,
      tag: shape.tag,
      attrs: shape.attrs,
      spin: false,
      knots: shape.tag === 'path' || shape.tag === 'polygon' || shape.tag === 'polyline' || shape.tag === 'line',
      onSelect: () => {
        primary = ref;
        marks = [ref];
        onpick?.(ref, false);
      },
      onEdit: (attrs, commit) => {
        placeSelection();
        if (commit) onshape?.(ref, attrs);
      },
      points: () => nodePoints(node, ref).all,
      aim: (pointer) => {
        if (pointer.altKey) return null;
        return magnet(pointer, snapTargets(new Set([ref])));
      },
      bound: (end) => Boolean(source && bondOf(source, ref, end)),
      pinned: (end) => {
        const bond = source ? bondOf(source, ref, end) : null;
        return Boolean(bond && !bond.paired);
      },
      finish: (end, attrs, hit) => {
        const bond = source ? bondOf(source, ref, end) : null;
        const x = end === 'start' ? Number(attrs.x1 ?? attrs.x) : Number(attrs.x2 ?? attrs.x);
        let px = x;
        let py = end === 'start' ? Number(attrs.y1 ?? attrs.y) : Number(attrs.y2 ?? attrs.y);
        if (shape.tag === 'path' || shape.tag === 'polyline' || shape.tag === 'polygon') {
          const knots = shapeKnots(shape.tag, attrs).filter(knot => knot.role === 'anchor');
          const spot = end === 'start' ? knots[0] : knots[knots.length - 1];
          if (spot) { px = spot.x; py = spot.y; }
        }
        if (hit && (hit.link || hit.owner)) {
          onknot?.(ref, end, 0, px, py, { link: hit.link, at: hit.at, owner: hit.owner });
          return 'keep';
        }
        if (bond?.paired) {
          onknot?.(ref, end, 0, px, py, { pair: true });
          return 'keep';
        }
        if (bond) return 'back';
        return 'commit';
      },
      snap: (pointer, start, moving) => {
        if (pointer.altKey) {
          clearSnap();
          return { clientX: pointer.clientX, clientY: pointer.clientY };
        }
        const shifted = moving.map(point => ({
          x: point.x + pointer.clientX - start.clientX,
          y: point.y + pointer.clientY - start.clientY
        }));
        const magnet = snapShift(shifted, snapTargets(new Set([ref])), SNAP_PX);
        paintSnap(magnet.guides);
        return { clientX: pointer.clientX + magnet.dx, clientY: pointer.clientY + magnet.dy };
      },
      snapEnd: () => clearSnap()
    });
    boundShape = { ref, node, grab: controls.grab, refresh: controls.refresh, dispose: controls.dispose };
    placeSelection();
  }

  $effect(() => {
    if (!editable) return;
    const mark = selected;
    const held = pinned;
    if (held && mark !== held) {
      if (!mark) {
        if (primary !== held) primary = held;
        if (marks.length !== 1 || marks[0] !== held) marks = [held];
        return;
      }
      pinned = '';
    }
    if (mark === primary) return;
    if (mark && marks.includes(mark) && marks.length > 1) {
      primary = mark;
      return;
    }
    primary = mark;
    marks = mark ? [mark] : [];
  });

  $effect(() => {
    if (!editable || source === undefined) return;
    const ref = marks.length === 1 ? marks[0] : '';
    const text = source;
    svg;
    const host = sheetEl;
    const epoch = ++shapeEpoch;
    const frame = requestAnimationFrame(() => {
      if (epoch !== shapeEpoch) return;
      mountShape(ref, text, host);
    });
    return () => cancelAnimationFrame(frame);
  });

  $effect(() => () => clearShape());

  $effect(() => {
    const root = sheetEl;
    const lens = lensEl;
    const markup = svg;
    const chosen = new Set(editable ? marks : (selected ? [selected] : []));
    const mark = chosen.size === 1 ? [...chosen][0] : '';
    if (!root || !markup) return;
    for (const node of root.querySelectorAll('[data-pick]')) {
      node.classList.toggle('fc-picked', chosen.has(node.getAttribute('data-pick') || ''));
    }
    for (const node of root.querySelectorAll('[data-zone]')) {
      const on = chosen.has(node.getAttribute('data-zone') || '');
      node.classList.toggle('fc-picked', on);
      node.setAttribute('stroke-width', on ? '0.35' : '0.16');
    }
    for (const group of root.querySelectorAll('[data-knots]')) {
      const ref = group.getAttribute('data-knots') || '';
      const shown = ref === mark;
      group.setAttribute('display', shown ? 'inline' : 'none');
      if (!shown || !source) continue;
      for (const role of ['start', 'end'] as const) {
        const circle = [...group.querySelectorAll('[data-knot]')].find(node => node.getAttribute('data-role') === role);
        if (!circle) continue;
        const bond = bondOf(source, ref, role);
        circle.classList.toggle('fc-bound', Boolean(bond));
        if (bond && !bond.paired) circle.setAttribute('data-pinned', '1');
        else circle.removeAttribute('data-pinned');
      }
    }
    for (const node of root.querySelectorAll('[data-rotate], [data-resize]')) {
      if (node.closest('#svg-selection')) continue;
      const host = node.closest('[data-pick]');
      const selected = host?.getAttribute('data-pick') === mark;
      const on = selected && (node.hasAttribute('data-rotate') || host?.getAttribute('data-fit') === 'free');
      node.setAttribute('fill-opacity', on ? '1' : '0');
      node.setAttribute('stroke-opacity', on ? '1' : '0');
      node.setAttribute('pointer-events', on ? 'all' : 'none');
      node.querySelector('.fc-knob')?.setAttribute('pointer-events', on ? 'all' : 'none');
    }
    fitKnots();
    if (editable && marks.length >= 1) placeSelection();
    else root.querySelector('#svg-selection')?.remove();
    if (!mark) {
      shownMark = '';
      return;
    }
    if (!lens || mark === shownMark) return;
    shownMark = mark;
    const hit = root.querySelector(`[data-pick="${CSS.escape(mark)}"], [data-field="${CSS.escape(mark)}"], [data-zone="${CSS.escape(mark)}"]`);
    if (!(hit instanceof Element)) return;
    const box = hit.getBoundingClientRect();
    const view = lens.getBoundingClientRect();
    const pad = 16;
    if (box.bottom > view.bottom - pad) lens.scrollTop += box.bottom - view.bottom + pad;
    else if (box.top < view.top + pad) lens.scrollTop -= view.top - box.top + pad;
    if (box.right > view.right - pad) lens.scrollLeft += box.right - view.right + pad;
    else if (box.left < view.left + pad) lens.scrollLeft -= view.left - box.left + pad;
  });
</script>

<div class="schema">
  {#if arrowOn && trackShown && trackBase && !compact}
    <TrajectoryControls value={trackShown} base={trackBase} onchange={(next) => { track = next; }} onreset={() => { track = null; }} />
  {/if}
  <div class="pitch overflow-hidden" style:--ground={ground || undefined} oncontextmenu={(event) => event.preventDefault()}>
    {#if svg}
      <DrawingBoard
        bind:this={board}
        bind:sheet={sheetEl}
        bind:lens={lensEl}
        bind:home={fitHome}
        bind:fitZoom
        bind:scaleTo
        bind:objectCenter
        bind:tilt={pageTilt}
        ruled={editable || fitted}
        {compact}
        editing={editable}
        {grabbing}
        resetKey={token}
        frameOf={viewFrame}
        axesOf={schemaAxes}
        preset={samplePreset}
        onlook={(point) => { if (point.ppm && point.ppm > 0) cameraPpm = point.ppm; onlook?.(point); }}
        onview={() => { viewEpoch += 1; refreshInk(); }}
        onpointerdown={editable ? down : undefined}
        onpointermove={editable ? move : undefined}
        onpointerup={editable ? up : undefined}
        onpointercancel={editable ? up : undefined}
        ondblclick={editable ? twice : undefined}
        oncontextmenu={editable ? pickAt : undefined}
        onpinch={editable ? releasePinch : undefined}
        onfinger={editable ? () => { itemMenu = null; if (drag?.mode === 'band') { drag = null; band = null; } } : undefined}
      >
        {@html svg}
        {#snippet overlay()}
          <div class="titles" style:--title-size="{titlePx}px">
            {#each placedTitles as title (title.ref)}
              {@const pull = titlePull?.ref === title.ref ? titlePull : null}
              <div
                class="title seat-{title.seat}"
                style:left="{title.left + (pull ? (pull.dx - title.dx) * title.ppm : 0)}px"
                style:top="{title.top - (pull ? (pull.dy - title.dy) * title.ppm : 0)}px"
                onpointerdown={(event) => grabTitle(event, title)}
              >{title.text}</div>
            {/each}
          </div>
          {#if band}
            <div class="marquee fc-marquee" aria-hidden="true" style:left="{band.left}px" style:top="{band.top}px" style:width="{band.width}px" style:height="{band.height}px"></div>
          {/if}
          {#if selectionActs.length}
            <div class="act-bar" role="toolbar" aria-label="Actions de la sélection" onpointerdown={(event) => event.stopPropagation()}>
              <SelectionActions actions={selectionActs} />
            </div>
          {/if}
        {/snippet}
      </DrawingBoard>
    {:else}
      <div class="flex aspect-[3/2] items-center justify-center px-4 text-center text-sm text-white/80">
        {error || 'Schéma…'}
      </div>
    {/if}
  </div>
  {#if !compact && !onfooter && duration > 0}
    {@render animationBar()}
  {/if}
</div>
<svelte:window onkeydown={dropSelection} onpointerdown={hideMenu} />

{#snippet animationBar()}
  <AnimationBar {time} {duration} {playing} onseek={seekTime} onreset={resetAnimation} ontoggle={togglePlay} />
{/snippet}

<style>
  .schema {
    overflow: hidden;
    border: 1px solid var(--color-default-medium);
    border-radius: 0;
  }
  .pitch {
    display: flex;
    min-width: 0;
    min-height: 0;
    background: var(--ground, #f4f5f7);
  }
  .pitch :global(.fc-ground) { fill: var(--ground, #f4f5f7); }
  .pitch :global([data-kind="player"].fc-aim) {
    filter: brightness(1.25) drop-shadow(0 0 0.35rem #f59e0b);
  }
  :global(html.dark) .pitch { background: var(--ground, #1f2937); }
  :global(html.dark) .pitch :global(.fc-ground) { fill: var(--ground, #1f2937); }
  .titles {
    position: absolute;
    inset: 0;
    z-index: 4;
    pointer-events: none;
    overflow: visible;
  }
  .title {
    position: absolute;
    pointer-events: auto;
    cursor: grab;
    color: #fff;
    font: 600 max(13px, var(--title-size, 13px))/1.2 sans-serif;
    white-space: pre;
    text-shadow: 0 0 2px #111, 0 0 2px #111;
    user-select: none;
  }
  .seat-center { transform: translate(-50%, -50%); }
  .seat-above { transform: translate(-50%, -100%); }
  .seat-top { transform: translate(-50%, 0); }
  .act-bar {
    position: absolute;
    z-index: 6;
    right: 0;
    bottom: 0;
    left: 0;
    pointer-events: none;
  }
  .act-bar :global(.acts) { pointer-events: auto; }
  .marquee {
    position: absolute;
    z-index: 3;
    box-sizing: border-box;
    pointer-events: none;
  }
</style>
