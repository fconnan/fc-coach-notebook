<script lang="ts">
  import { tick, untrack, type Snippet } from 'svelte';
  import { uiDark } from '$lib/schema/chrome';
  import {
    canonicalPoint,
    coverScale,
    displayPoint,
    fieldLength,
    fitCamera,
    fitView,
    formatMeter,
    limitPan,
    panByScreen,
    perspectiveDepth,
    planeOnLens,
    projectView,
    reframeCamera,
    rulerStep,
    unprojectView,
    viewOf,
    wheelPixels,
    worldOnPlane,
    worldPoint,
    zoomAbout,
    type Camera,
    type FieldAxes,
    type Frame,
    type Solid,
    type ViewPose
  } from '$lib/editor/board';

  type Pin = { lx: number; ly: number; worldX: number; worldY: number };

  let {
    ruled = false,
    compact = false,
    editing = false,
    grabbing = false,
    resetKey = '',
    frameOf,
    axesOf = undefined as ((root: SVGSVGElement) => FieldAxes | null) | undefined,
    preset = undefined as ((root: SVGSVGElement, lensW: number, lensH: number) => Camera | null) | undefined,
    onlook = undefined as ((point: { x: number; y: number; ppm?: number }) => void) | undefined,
    onview = undefined as (() => void) | undefined,
    onpointerdown = undefined as ((event: PointerEvent) => void) | undefined,
    onpointermove = undefined as ((event: PointerEvent) => void) | undefined,
    onpointerup = undefined as ((event: PointerEvent) => void) | undefined,
    onpointercancel = undefined as ((event: PointerEvent) => void) | undefined,
    ondblclick = undefined as ((event: MouseEvent) => void) | undefined,
    oncontextmenu = undefined as ((event: MouseEvent) => void) | undefined,
    onclick = undefined as ((event: MouseEvent) => void) | undefined,
    onpinch = undefined as ((ids: number[]) => void) | undefined,
    onfinger = undefined as (() => void) | undefined,
    sheet = $bindable<HTMLDivElement | null>(null),
    lens = $bindable<HTMLDivElement | null>(null),
    home = $bindable(true),
    fitZoom = $bindable<(() => void) | undefined>(undefined),
    scaleTo = $bindable<((ppm: number) => void) | undefined>(undefined),
    objectCenter = $bindable<(() => { x: number; y: number } | null) | undefined>(undefined),
    tilt = $bindable(0),
    children,
    overlay
  }: {
    ruled?: boolean;
    compact?: boolean;
    editing?: boolean;
    grabbing?: boolean;
    resetKey?: string;
    frameOf: (root: SVGSVGElement) => Frame | null;
    /** Axes d'un schéma : publics en mètres canoniques, caméra et règles en mètres affichés. */
    axesOf?: (root: SVGSVGElement) => FieldAxes | null;
    preset?: (root: SVGSVGElement, lensW: number, lensH: number) => Camera | null;
    onlook?: (point: { x: number; y: number; ppm?: number }) => void;
    onview?: () => void;
    onpointerdown?: (event: PointerEvent) => void;
    onpointermove?: (event: PointerEvent) => void;
    onpointerup?: (event: PointerEvent) => void;
    onpointercancel?: (event: PointerEvent) => void;
    ondblclick?: (event: MouseEvent) => void;
    oncontextmenu?: (event: MouseEvent) => void;
    onclick?: (event: MouseEvent) => void;
    /** Deux doigts : annule le geste d’objet déjà commencé. */
    onpinch?: (ids: number[]) => void;
    /** Un doigt : ferme le menu, sans sélectionner. */
    onfinger?: () => void;
    sheet?: HTMLDivElement | null;
    lens?: HTMLDivElement | null;
    /** Vrai quand le cadrage est déjà celui de Fit Zoom. */
    home?: boolean;
    /** Zoom pour voir tous les objets. La barre d’outils l’appelle. */
    fitZoom?: () => void;
    /** Pose le zoom optique sur ce nombre de pixels par mètre, en gardant le centre de la vue. */
    scaleTo?: (ppm: number) => void;
    /** Centre du rectangle dessiné, en mètres. */
    objectCenter?: () => { x: number; y: number } | null;
    /** Inclinaison de la page, de 0 à 60 degrés. */
    tilt?: number;
    children?: Snippet;
    overlay?: Snippet;
  } = $props();

  let rulerXEl = $state<HTMLCanvasElement | null>(null);
  let rulerYEl = $state<HTMLCanvasElement | null>(null);
  let zoom = $state(1);
  let cover = $state(1);
  let fitted = $state<{ w: number; h: number } | null>(null);
  let camera: Camera | null = null;
  let basePpm: number | null = null;
  let seenKey = '';
  let seenSpan = 0;
  let seenFrame = '';
  let seenAxes: FieldAxes | null = null;
  let told = '';
  let cursor: { x: number; y: number } | null = null;

  function rootOf(): SVGSVGElement | null {
    const root = sheet?.querySelector('svg');
    return root instanceof SVGSVGElement ? root : null;
  }

  function poseOf(): ViewPose {
    const host = lens;
    return { tilt, depth: perspectiveDepth(host?.clientWidth ?? 1, host?.clientHeight ?? 1) };
  }

  function paintPose(root: SVGSVGElement | null) {
    if (!root) return;
    const pose = poseOf();
    root.style.transformBox = 'border-box';
    root.style.transformOrigin = 'center center';
    if (!pose.tilt) {
      root.style.transform = '';
      return;
    }
    root.style.transform = `perspective(${pose.depth}px) rotateX(${pose.tilt}deg)`;
  }

  function liveBox(root: SVGSVGElement) {
    const box = root.viewBox.baseVal;
    return { x: box.x, y: box.y, width: box.width, height: box.height };
  }

  function publishLook(root: SVGSVGElement) {
    const cam = camera;
    const tell = untrack(() => onlook);
    if (!cam || !tell || !(cam.ppm > 0)) return;
    const ppm = cam.ppm;
    const near = (value: number) => (Math.abs(value) * ppm < 1.5 ? 0 : Math.round(value * 100) / 100);
    const center = canonicalPoint(axesOf?.(root) ?? null, { x: cam.worldX, y: cam.worldY });
    const x = near(center.x);
    const y = near(center.y);
    const key = `${x},${y},${Math.round(ppm * 1000)}`;
    if (key === told) return;
    told = key;
    tell({ x, y, ppm });
  }

  function applyCamera(root: SVGSVGElement, host: HTMLElement, frame: Frame) {
    const cam = camera;
    if (!cam) return;
    const width = host.clientWidth;
    const height = host.clientHeight;
    if (!(width > 20) || !(height > 20)) return;
    const scale = coverScale(width, height, poseOf());
    cover = scale;
    const box = viewOf(frame, cam, width * scale, height * scale);
    root.setAttribute('preserveAspectRatio', 'none');
    root.setAttribute('viewBox', `${box.x} ${box.y} ${box.width} ${box.height}`);
    publishLook(root);
  }

  function adoptCamera(root: SVGSVGElement, host: HTMLElement, frame: Frame) {
    const box = root.viewBox.baseVal;
    const width = host.clientWidth;
    const height = host.clientHeight;
    if (!(box.width > 0) || !(box.height > 0) || !(width > 20) || !(height > 20)) return;
    const chosen = preset?.(root, width, height) ?? fitCamera(frame, liveBox(root), width, height);
    camera = chosen;
    basePpm = chosen.ppm;
  }

  /** Position dans l'objectif d'un point canonique, et pixels par mètre. */
  export function project(worldX: number, worldY: number): { x: number; y: number; ppm: number } | null {
    const host = lens;
    const root = rootOf();
    const cam = camera;
    const frame = root ? frameOf(root) : null;
    if (!host || !root || !cam || !frame || !(cam.ppm > 0)) return null;
    const pose = poseOf();
    const scale = coverScale(host.clientWidth, host.clientHeight, pose);
    const shown = displayPoint(axesOf?.(root) ?? null, { x: worldX, y: worldY });
    const pre = planeOnLens(frame, liveBox(root), host.clientWidth, host.clientHeight, shown.x, shown.y, scale);
    const at = projectView(pre.x, pre.y, host.clientWidth, host.clientHeight, pose);
    return { x: at.x + host.scrollLeft, y: at.y + host.scrollTop, ppm: cam.ppm };
  }

  export function nudge(mark: Pin) {
    const host = lens;
    const root = rootOf();
    const cam = camera;
    const frame = root ? frameOf(root) : null;
    if (!host || !root || !cam || !frame) return;
    const box = liveBox(root);
    const pose = poseOf();
    const scale = coverScale(host.clientWidth, host.clientHeight, pose);
    const shown = displayPoint(axesOf?.(root) ?? null, { x: mark.worldX, y: mark.worldY });
    const pre = planeOnLens(frame, box, host.clientWidth, host.clientHeight, shown.x, shown.y, scale);
    const at = projectView(pre.x, pre.y, host.clientWidth, host.clientHeight, poseOf());
    const dx = at.x - mark.lx;
    const dy = at.y - mark.ly;
    if (Math.hypot(dx, dy) < 0.5) return;
    const shifted = panByScreen(cam, frame, host.clientWidth, host.clientHeight, dx, dy, poseOf());
    cam.worldX = shifted.worldX;
    cam.worldY = shifted.worldY;
    applyCamera(root, host, frame);
    paintRulers();
    rememberHome();
  }

  export function settle(retry = true) {
    if (resetKey !== seenKey) {
      seenKey = resetKey;
      camera = null;
      basePpm = null;
      seenSpan = 0;
      seenFrame = '';
      seenAxes = null;
      told = '';
      zoom = 1;
      fitted = null;
      cursor = null;
    }
    const host = lens;
    const root = rootOf();
    if (!ruled || !host || !root) return;
    const frame = frameOf(root);
    if (!frame) {
      camera = null;
      basePpm = null;
      home = true;
      return;
    }
    if (host.clientWidth < 20 || host.clientHeight < 20) {
      if (retry) requestAnimationFrame(() => settle(false));
      return;
    }
    const axes = axesOf?.(root) ?? null;
    const turned = seenFrame !== '' && (seenAxes?.turn ?? 0) !== (axes?.turn ?? 0);
    const originShifted = seenAxes?.turn === 90 && axes?.turn === 90 && seenAxes.length !== axes.length;
    const span = axes ? fieldLength(axes) : Number(root.dataset.length || 0);
    const nextFrame = `${root.dataset.left ?? ''}|${root.dataset.top ?? ''}|${root.dataset.width ?? ''}|${root.dataset.length ?? ''}`;
    const frameMoved = seenFrame !== '' && nextFrame !== seenFrame;
    seenFrame = nextFrame;
    if (((frameMoved || turned) && home) || (seenSpan > 0 && span > 0 && (span >= seenSpan * 2 || seenSpan >= span * 2))) {
      camera = null;
      basePpm = null;
    } else if (camera && (turned || originShifted)) {
      camera = reframeCamera(camera, seenAxes, axes);
    }
    seenAxes = axes;
    if (span > 0) seenSpan = span;
    if (!camera && root.querySelector('[data-fixed]')) fitObjects();
    if (!camera) adoptCamera(root, host, frame);
    if (!camera) return;
    paintPose(root);
    applyCamera(root, host, frame);
    paintRulers();
    rememberHome();
    untrack(() => onview?.());
  }

  function rulerContext(canvas: HTMLCanvasElement, cssW: number, cssH: number): CanvasRenderingContext2D | null {
    const dpr = window.devicePixelRatio || 1;
    const w = Math.max(1, Math.round(cssW * dpr));
    const h = Math.max(1, Math.round(cssH * dpr));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return ctx;
  }

  function paintRulers() {
    const host = lens;
    const root = rootOf();
    const horizontal = rulerXEl;
    const vertical = rulerYEl;
    const frame = root ? frameOf(root) : null;
    if (!ruled || !camera || !host || !root || !frame || !horizontal || !vertical) return;
    const width = horizontal.clientWidth;
    const height = vertical.clientHeight;
    const bandX = horizontal.clientHeight;
    const bandY = vertical.clientWidth;
    const ctxX = rulerContext(horizontal, width, bandX);
    const ctxY = rulerContext(vertical, bandY, height);
    if (!ctxX || !ctxY || !(width > 0) || !(height > 0)) return;
    const ink = document.documentElement.classList.contains('dark')
      ? { paper: '#1f2937', mark: '#e5e7eb', tick: '#9ca3af', edge: '#374151', cursor: '#60a5fa' }
      : { paper: '#f3f4f6', mark: '#4b5563', tick: '#9ca3af', edge: '#d1d5db', cursor: '#1d4ed8' };
    const box = liveBox(root);
    const pose = poseOf();
    const scale = coverScale(width, height, pose);
    const { step, minor } = rulerStep(camera.ppm);
    const majors = Math.round(step / minor);
    const major = (index: number) => ((index % majors) + majors) % majors === 0;
    const placed = (x: number, y: number) => worldOnPlane(frame, box, width, height, x, y, scale);
    const left = placed(0, 0);
    const right = placed(width, 0);
    const top = placed(0, 0);
    const bottom = placed(0, height);
    ctxX.fillStyle = ink.paper;
    ctxX.fillRect(0, 0, width, bandX);
    ctxY.fillStyle = ink.paper;
    ctxY.fillRect(0, 0, bandY, height);
    ctxX.strokeStyle = ink.tick;
    ctxX.fillStyle = ink.mark;
    ctxX.font = '10px sans-serif';
    ctxX.textAlign = 'center';
    ctxX.textBaseline = 'top';
    ctxX.lineWidth = 1;
    ctxY.strokeStyle = ink.tick;
    ctxY.fillStyle = ink.mark;
    ctxY.font = '10px sans-serif';
    ctxY.textAlign = 'right';
    ctxY.textBaseline = 'middle';
    ctxY.lineWidth = 1;
    const at = (worldX: number, worldY: number) => planeOnLens(frame, box, width, height, worldX, worldY, scale);
    if (pose.tilt) {
      const lensW = host.clientWidth;
      const lensH = host.clientHeight;
      const along = (t: number, horizontal: boolean) => {
        const u = horizontal ? (t / Math.max(width, 1)) * lensW : 0;
        const v = horizontal ? 0 : (t / Math.max(height, 1)) * lensH;
        const pre = unprojectView(u, v, lensW, lensH, pose);
        return worldOnPlane(frame, box, lensW, lensH, pre.x, pre.y, coverScale(lensW, lensH, pose));
      };
      const mark = (
        length: number,
        horizontal: boolean,
        draw: (spot: number, meter: number, isMajor: boolean) => void
      ) => {
        const start = along(0, horizontal);
        const end = along(length, horizontal);
        const useX = Math.abs(end.x - start.x) >= Math.abs(end.y - start.y);
        let previous = start;
        for (let t = 1; t <= length; t += 1) {
          const world = along(t, horizontal);
          const before = useX ? previous.x : previous.y;
          const value = useX ? world.x : world.y;
          if (value !== before) {
            const low = Math.min(before, value);
            const high = Math.max(before, value);
            const first = Math.ceil(low / minor - 1e-6);
            const last = Math.floor(high / minor + 1e-6);
            for (let index = first; index <= last; index += 1) {
              const meter = index * minor;
              const frac = (meter - before) / (value - before);
              draw(t - 1 + frac, meter, major(index));
            }
          }
          previous = world;
        }
      };
      mark(width, true, (spot, meter, isMajor) => {
        ctxX.beginPath();
        ctxX.moveTo(spot + 0.5, bandX);
        ctxX.lineTo(spot + 0.5, isMajor ? 11 : bandX - 5);
        ctxX.stroke();
        if (isMajor) ctxX.fillText(formatMeter(meter), spot, 1);
      });
      mark(height, false, (spot, meter, isMajor) => {
        ctxY.beginPath();
        ctxY.moveTo(bandY, spot + 0.5);
        ctxY.lineTo(isMajor ? 2 : bandY - 5, spot + 0.5);
        ctxY.stroke();
        if (isMajor) ctxY.fillText(formatMeter(meter), bandY - 8, spot);
      });
    } else if (left && right && top && bottom) {
      const i0 = Math.floor(Math.min(left.x, right.x) / minor);
      const i1 = Math.ceil(Math.max(left.x, right.x) / minor);
      for (let i = i0; i <= i1; i += 1) {
        const meter = i * minor;
        const spot = at(meter, left.y);
        const isMajor = major(i);
        ctxX.beginPath();
        ctxX.moveTo(spot.x + 0.5, bandX);
        ctxX.lineTo(spot.x + 0.5, isMajor ? 11 : bandX - 5);
        ctxX.stroke();
        if (isMajor) ctxX.fillText(formatMeter(meter), spot.x, 1);
      }
      const j0 = Math.floor(Math.min(top.y, bottom.y) / minor);
      const j1 = Math.ceil(Math.max(top.y, bottom.y) / minor);
      for (let i = j0; i <= j1; i += 1) {
        const meter = i * minor;
        const spot = at(top.x, meter);
        const isMajor = major(i);
        ctxY.beginPath();
        ctxY.moveTo(bandY, spot.y + 0.5);
        ctxY.lineTo(isMajor ? 2 : bandY - 5, spot.y + 0.5);
        ctxY.stroke();
        if (isMajor) ctxY.fillText(formatMeter(meter), bandY - 8, spot.y);
      }
    }
    if (cursor) {
      ctxX.strokeStyle = ink.cursor;
      ctxX.beginPath();
      ctxX.moveTo(cursor.x + 0.5, 0);
      ctxX.lineTo(cursor.x + 0.5, bandX);
      ctxX.stroke();
      ctxY.strokeStyle = ink.cursor;
      ctxY.beginPath();
      ctxY.moveTo(0, cursor.y + 0.5);
      ctxY.lineTo(bandY, cursor.y + 0.5);
      ctxY.stroke();
    }
    ctxX.strokeStyle = ink.edge;
    ctxX.beginPath();
    ctxX.moveTo(0, bandX - 0.5);
    ctxX.lineTo(width, bandX - 0.5);
    ctxX.stroke();
    ctxY.strokeStyle = ink.edge;
    ctxY.beginPath();
    ctxY.moveTo(bandY - 0.5, 0);
    ctxY.lineTo(bandY - 0.5, height);
    ctxY.stroke();
  }

  function trackCursor(event: PointerEvent) {
    const host = lens;
    if (!host) return;
    const rect = host.getBoundingClientRect();
    cursor = { x: event.clientX - rect.left, y: event.clientY - rect.top };
    paintRulers();
  }

  function clearCursor() {
    cursor = null;
    paintRulers();
  }

  function objectNodes(root: SVGSVGElement): SVGGraphicsElement[] {
    const picked = [...root.querySelectorAll('[data-pick], [data-fixed]')]
      .filter((node): node is SVGGraphicsElement => node instanceof SVGGraphicsElement && !node.closest('#svg-edit, #svg-selection'));
    if (picked.length) return picked;
    return [...root.querySelectorAll('path, circle, ellipse, rect, line, polyline, polygon, text, image, use')]
      .filter((node): node is SVGGraphicsElement => node instanceof SVGGraphicsElement && !node.closest('defs, #svg-edit, #svg-selection, .fc-ground'));
  }

  function objectExtent(root: SVGSVGElement, frame: Frame): { minX: number; minY: number; maxX: number; maxY: number } | null {
    const into = root.getScreenCTM()?.inverse();
    if (!into) return null;
    const axes = axesOf?.(root);
    const limit = Math.max(axes ? fieldLength(axes) : Number(root.dataset.length || 0), 1) * 4;
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const node of objectNodes(root)) {
      if (node.closest('defs')) continue;
      const from = node.getScreenCTM();
      if (!from) continue;
      let box: DOMRect;
      try { box = node.getBBox(); }
      catch { continue; }
      if (!(box.width > 0) && !(box.height > 0)) continue;
      let left = Infinity;
      let top = Infinity;
      let right = -Infinity;
      let bottom = -Infinity;
      const worlds: { x: number; y: number }[] = [];
      for (const [x, y] of [[box.x, box.y], [box.x + box.width, box.y], [box.x, box.y + box.height], [box.x + box.width, box.y + box.height]]) {
        const point = new DOMPoint(x, y).matrixTransform(from).matrixTransform(into);
        const world = worldPoint(frame, point.x, point.y);
        worlds.push(world);
        left = Math.min(left, world.x);
        right = Math.max(right, world.x);
        top = Math.min(top, world.y);
        bottom = Math.max(bottom, world.y);
      }
      if (Math.max(box.width, box.height) > 40 && Math.max(right - left, bottom - top) > limit) continue;
      for (const world of worlds) {
        minX = Math.min(minX, world.x);
        minY = Math.min(minY, world.y);
        maxX = Math.max(maxX, world.x);
        maxY = Math.max(maxY, world.y);
      }
    }
    if (!Number.isFinite(minX)) return null;
    return { minX, minY, maxX, maxY };
  }

  function drawnCenter(): { x: number; y: number } | null {
    const root = rootOf();
    const frame = root ? frameOf(root) : null;
    if (!root || !frame) return null;
    const extent = objectExtent(root, frame);
    if (!extent) return null;
    return canonicalPoint(axesOf?.(root) ?? null, { x: (extent.minX + extent.maxX) / 2, y: (extent.minY + extent.maxY) / 2 });
  }

  export function fitObjects() {
    const host = lens;
    const root = rootOf();
    const frame = root ? frameOf(root) : null;
    if (!host || !root || !frame) return;
    const extent = objectExtent(root, frame);
    if (!extent) return;
    const chosen = fitView(frame, extent, host.clientWidth, host.clientHeight, poseOf());
    if (!chosen) return;
    camera = chosen;
    basePpm = chosen.ppm;
    paintPose(root);
    applyCamera(root, host, frame);
    paintRulers();
    home = true;
    untrack(() => onview?.());
  }

  /** Zoom optique : 1 pixel du display devient `ppm` pixels d'écran, la zone visible reste au centre. */
  function scaleToPpm(ppm: number) {
    const host = lens;
    const root = rootOf();
    const frame = root ? frameOf(root) : null;
    if (!host || !root || !frame || !(ppm > 0)) return;
    const width = Number(root.dataset.width || 0);
    const length = Number(root.dataset.length || 0);
    camera = {
      worldX: camera?.worldX ?? (width > 0 ? width / 2 : 0),
      worldY: camera?.worldY ?? (length > 0 ? length / 2 : 0),
      ppm
    };
    paintPose(root);
    applyCamera(root, host, frame);
    paintRulers();
    rememberHome();
    untrack(() => onview?.());
  }

  $effect(() => {
    fitZoom = fitObjects;
    scaleTo = scaleToPpm;
    objectCenter = drawnCenter;
  });

  let posed = false;
  $effect(() => {
    tilt;
    const root = sheet?.querySelector('svg');
    if (root instanceof SVGSVGElement) paintPose(root);
    const active = tilt !== 0;
    if (!ruled || (!active && !posed)) return;
    posed = active;
    untrack(() => fitObjects());
  });

  function nearCamera(current: Camera, chosen: Camera): boolean {
    const shift = 3 / Math.max(chosen.ppm, 0.001);
    return Math.abs(current.worldX - chosen.worldX) < shift
      && Math.abs(current.worldY - chosen.worldY) < shift
      && Math.abs(current.ppm - chosen.ppm) <= Math.max(0.05, chosen.ppm * 0.02);
  }

  function rememberHome() {
    const host = lens;
    const root = rootOf();
    const frame = root ? frameOf(root) : null;
    const cam = camera;
    if (!host || !root || !frame || !cam) {
      home = true;
      return;
    }
    const extent = objectExtent(root, frame);
    const chosen = extent ? fitView(frame, extent, host.clientWidth, host.clientHeight, poseOf()) : null;
    home = !chosen || nearCamera(cam, chosen);
  }

  function contentNodes(root: SVGSVGElement): SVGGraphicsElement[] {
    const marked = [...root.querySelectorAll('[data-pick], [data-zone], [data-fixed]')]
      .filter((node): node is SVGGraphicsElement => node instanceof SVGGraphicsElement && !node.closest('#svg-edit, #svg-selection'));
    if (marked.length) return marked;
    return [...root.querySelectorAll('path, circle, ellipse, rect, line, polyline, polygon, text, image, use')]
      .filter((node): node is SVGGraphicsElement => node instanceof SVGGraphicsElement && !node.closest('defs, #svg-edit, #svg-selection, .fc-ground'));
  }

  function contentSolids(root: SVGSVGElement, frame: Frame): Solid[] {
    const into = root.getScreenCTM()?.inverse();
    if (!into) return [];
    const turned = axesOf?.(root)?.turn === 90;
    const solids: Solid[] = [];
    for (const node of contentNodes(root)) {
      const from = node.getScreenCTM();
      if (!from) continue;
      let box: DOMRect;
      try { box = node.getBBox(); }
      catch { continue; }
      if (!(box.width > 0) || !(box.height > 0)) continue;
      const at = (x: number, y: number) => {
        const point = new DOMPoint(x, y).matrixTransform(from).matrixTransform(into);
        return worldPoint(frame, point.x, point.y);
      };
      if (node instanceof SVGCircleElement || node instanceof SVGEllipseElement) {
        const center = at(box.x + box.width / 2, box.y + box.height / 2);
        const east = at(box.x + box.width, box.y + box.height / 2);
        const north = at(box.x + box.width / 2, box.y);
        solids.push({
          kind: 'disk',
          cx: center.x,
          cy: center.y,
          rx: turned ? Math.hypot(east.x - center.x, north.x - center.x) : Math.hypot(east.x - center.x, east.y - center.y),
          ry: turned ? Math.hypot(east.y - center.y, north.y - center.y) : Math.hypot(north.x - center.x, north.y - center.y)
        });
        continue;
      }
      const corners = [
        at(box.x, box.y),
        at(box.x + box.width, box.y),
        at(box.x, box.y + box.height),
        at(box.x + box.width, box.y + box.height)
      ];
      const minX = Math.min(...corners.map(corner => corner.x));
      const maxX = Math.max(...corners.map(corner => corner.x));
      const minY = Math.min(...corners.map(corner => corner.y));
      const maxY = Math.max(...corners.map(corner => corner.y));
      const owner = node.getAttribute('data-field') || '';
      const pitch = /(?:^|\/)pitch(?:\.|\/|$)/.test(owner);
      // Le terrain remplit son rectangle. Une ellipse inscrite laisserait ses coins hors de portée une fois zoomé.
      if (node instanceof SVGRectElement || pitch) solids.push({ kind: 'box', minX, minY, maxX, maxY });
      else solids.push({ kind: 'disk', cx: (minX + maxX) / 2, cy: (minY + maxY) / 2, rx: (maxX - minX) / 2, ry: (maxY - minY) / 2 });
    }
    return solids;
  }

  function worldAt(event: { clientX: number; clientY: number }): { x: number; y: number } | null {
    const host = lens;
    const root = rootOf();
    const frame = root ? frameOf(root) : null;
    if (!host || !root || !frame) return null;
    const rect = host.getBoundingClientRect();
    const box = liveBox(root);
    if (!(box.width > 0) || !(box.height > 0) || !(rect.width > 0)) return null;
    const pose = poseOf();
    const pre = unprojectView(event.clientX - rect.left, event.clientY - rect.top, rect.width, rect.height, pose);
    return worldOnPlane(frame, box, rect.width, rect.height, pre.x, pre.y, coverScale(rect.width, rect.height, pose));
  }

  function onWheel(event: WheelEvent) {
    if (event.ctrlKey || event.metaKey) {
      zoomAt(event);
      return;
    }
    if (!ruled || !camera) return;
    const host = lens;
    const root = rootOf();
    const frame = root ? frameOf(root) : null;
    if (!host || !root || !frame) return;
    event.preventDefault();
    const delta = wheelPixels(event, host.clientWidth, host.clientHeight);
    slideBy(delta.x, delta.y);
  }

  /** Décale la vue. Un déplacement écran positif pousse la caméra dans ce sens. */
  function slideBy(dx: number, dy: number) {
    if (!dx && !dy) return;
    const host = lens;
    const root = rootOf();
    const frame = root ? frameOf(root) : null;
    if (!host || !root || !frame || !ruled || !camera) {
      if (host && !ruled) {
        host.scrollLeft -= dx;
        host.scrollTop -= dy;
        untrack(() => onview?.());
      }
      return;
    }
    const next = limitPan(
      camera,
      { ...panByScreen(camera, frame, host.clientWidth, host.clientHeight, dx, dy, poseOf()), ppm: camera.ppm },
      host.clientWidth,
      host.clientHeight,
      contentSolids(root, frame),
      24 / camera.ppm
    );
    if (Math.abs(next.worldX - camera.worldX) < 1e-6 && Math.abs(next.worldY - camera.worldY) < 1e-6) return;
    camera.worldX = next.worldX;
    camera.worldY = next.worldY;
    applyCamera(root, host, frame);
    paintRulers();
    rememberHome();
    untrack(() => onview?.());
  }

  function zoomToward(clientX: number, clientY: number, nextPpm: number, world: { x: number; y: number } | null) {
    const host = lens;
    if (!host || !sheet) return;
    if (ruled && camera && basePpm) {
      const root = rootOf();
      const frame = root ? frameOf(root) : null;
      if (!root || !frame || !world) return;
      const ppm = nextPpm;
      if (!Number.isFinite(ppm) || ppm <= 0) return;
      const rect = host.getBoundingClientRect();
      const aimed = zoomAbout(camera, frame, rect.width, rect.height, clientX - rect.left, clientY - rect.top, world, ppm, poseOf());
      camera.ppm = aimed.ppm;
      camera.worldX = aimed.worldX;
      camera.worldY = aimed.worldY;
      applyCamera(root, host, frame);
      paintRulers();
      rememberHome();
      untrack(() => onview?.());
      return;
    }
    const origin = fitted ?? { w: sheet.clientWidth, h: sheet.clientHeight };
    if (!origin.w || !origin.h) return;
    const next = nextPpm;
    if (!Number.isFinite(next) || next <= 0) return;
    const ratio = next / zoom;
    const rect = host.getBoundingClientRect();
    const offsetX = clientX - rect.left;
    const offsetY = clientY - rect.top;
    const anchorX = offsetX + host.scrollLeft;
    const anchorY = offsetY + host.scrollTop;
    if (!fitted) fitted = origin;
    zoom = next;
    void tick().then(() => {
      host.scrollLeft = anchorX * ratio - offsetX;
      host.scrollTop = anchorY * ratio - offsetY;
      untrack(() => onview?.());
    });
  }

  function zoomAt(event: WheelEvent) {
    event.preventDefault();
    const host = lens;
    if (!host) return;
    let delta = event.deltaY;
    if (event.deltaMode === WheelEvent.DOM_DELTA_LINE) delta *= 16;
    else if (event.deltaMode === WheelEvent.DOM_DELTA_PAGE) delta *= host.clientHeight;
    const factor = Math.exp(-delta * 0.0018);
    const current = ruled && camera ? camera.ppm : zoom;
    zoomToward(event.clientX, event.clientY, current * factor, worldAt(event));
  }

  /** Un doigt sur un objet (pas le terrain) doit le saisir, pas faire défiler la vue. */
  function touchGrabs(root: ParentNode, event: PointerEvent): boolean {
    const target = event.target instanceof Element ? event.target : null;
    if (!target || !root.contains(target)) return false;
    if (target.closest('[data-locked]')) return false;
    if (target.closest('[data-knot="1"], [data-shape-ui], [data-box-handle], [data-rotate], [data-resize], #svg-selection')) return true;
    const kind = target.closest('[data-kind]')?.getAttribute('data-kind') || '';
    if (kind === 'player' || kind === 'arrow' || kind === 'zone' || kind === 'mark' || kind === 'svg') return true;
    const picked = target.closest('[data-pick], [data-zone], [data-field]');
    const ref = picked?.getAttribute('data-pick') || picked?.getAttribute('data-zone') || picked?.getAttribute('data-field') || '';
    if (ref && !/(?:^|\/)pitch(?:\.|\/|$)/.test(ref)) return true;
    const near = (selector: string, pad: number) => {
      for (const el of root.querySelectorAll(selector)) {
        if (!(el instanceof Element)) continue;
        if (el.closest('[data-knots]')?.getAttribute('display') === 'none') continue;
        const box = el.getBoundingClientRect();
        if (box.width < 1 && box.height < 1) continue;
        const reach = Math.max(box.width, box.height) / 2 + pad;
        if (Math.hypot(event.clientX - (box.left + box.width / 2), event.clientY - (box.top + box.height / 2)) <= reach) return true;
      }
      return false;
    };
    return near('[data-knot="1"]', 28) || near('[data-kind="player"]', 22);
  }

  function fingerSpan(points: Map<number, { x: number; y: number }>): { dist: number; x: number; y: number } | null {
    const all = [...points.values()];
    if (all.length < 2) return null;
    const [a, b] = all;
    const dist = Math.hypot(a.x - b.x, a.y - b.y);
    if (!(dist > 0)) return null;
    return { dist, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  }

  $effect(() => {
    resetKey;
    lens;
    sheet;
    rulerXEl;
    rulerYEl;
    settle();
  });

  $effect(() => {
    $uiDark;
    paintRulers();
  });

  $effect(() => {
    const host = lens;
    if (!host) return;
    const observer = new ResizeObserver(() => {
      if (ruled) settle(false);
    });
    observer.observe(host);
    return () => observer.disconnect();
  });

  $effect(() => {
    const host = lens;
    const live = editing;
    if (!host) return;
    const listen = (event: WheelEvent) => onWheel(event);
    host.addEventListener('wheel', listen, { passive: false });
    const points = new Map<number, { x: number; y: number }>();
    let pinch: { dist: number; ppm: number; world: { x: number; y: number } } | null = null;
    let slide: { id: number; x: number; y: number; moved: boolean } | null = null;
    let press: { id: number; x: number; y: number } | null = null;
    let hold = 0;
    let quiet = 0;
    const cancelHold = () => { window.clearTimeout(hold); hold = 0; quiet = 0; };
    const armHold = (id: number, x: number, y: number) => {
      cancelHold();
      quiet = id;
      hold = window.setTimeout(() => {
        hold = 0;
        if (quiet !== id) return;
        const target = document.elementFromPoint(x, y);
        if (!(target instanceof Element)) return;
        target.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: x, clientY: y }));
      }, 550);
    };
    const track = (event: PointerEvent) => {
      if (event.pointerType !== 'touch') return;
      points.set(event.pointerId, { x: event.clientX, y: event.clientY });
    };
    const down = (event: PointerEvent) => {
      if (!live || event.pointerType !== 'touch') return;
      const target = event.target instanceof Element ? event.target : null;
      if (target?.closest('[data-act]')) return;
      track(event);
      if (points.size >= 2) {
        slide = null;
        press = null;
        cancelHold();
        event.preventDefault();
        event.stopPropagation();
        untrack(() => onpinch)?.([...points.keys()]);
        const span = fingerSpan(points);
        const world = span ? worldAt({ clientX: span.x, clientY: span.y }) : null;
        const ppm = camera?.ppm ?? zoom;
        if (!span || !world || !(ppm > 0)) return;
        pinch = { dist: span.dist, ppm, world };
        return;
      }
      press = { id: event.pointerId, x: event.clientX, y: event.clientY };
      armHold(event.pointerId, event.clientX, event.clientY);
      if (touchGrabs(host, event)) return;
      slide = { id: event.pointerId, x: event.clientX, y: event.clientY, moved: false };
      if (!target?.closest('[data-locked]')) event.stopPropagation();
      untrack(() => onfinger)?.();
    };
    const move = (event: PointerEvent) => {
      if (!points.has(event.pointerId)) return;
      const previous = points.get(event.pointerId);
      track(event);
      if (pinch && points.size >= 2) {
        event.preventDefault();
        event.stopPropagation();
        const span = fingerSpan(points);
        if (!span) return;
        const floor = (basePpm || pinch.ppm) * 0.2;
        const ceil = (basePpm || pinch.ppm) * 12;
        const next = Math.min(ceil, Math.max(floor, pinch.ppm * (span.dist / pinch.dist)));
        zoomToward(span.x, span.y, next, pinch.world);
        return;
      }
      if (press?.id === event.pointerId && Math.hypot(event.clientX - press.x, event.clientY - press.y) >= 8) {
        press = null;
        cancelHold();
      }
      if (!slide || slide.id !== event.pointerId || points.size !== 1 || !previous) return;
      const dx = event.clientX - previous.x;
      const dy = event.clientY - previous.y;
      if (!slide.moved && Math.hypot(event.clientX - slide.x, event.clientY - slide.y) < 8) return;
      if (!slide.moved) {
        cancelHold();
        untrack(() => onfinger)?.();
      }
      slide.moved = true;
      event.preventDefault();
      event.stopPropagation();
      try { host.setPointerCapture(event.pointerId); } catch { /* pointeur déjà pris */ }
      slideBy(-dx, -dy);
    };
    const up = (event: PointerEvent) => {
      points.delete(event.pointerId);
      if (press?.id === event.pointerId) press = null;
      if (quiet === event.pointerId || slide?.id === event.pointerId) cancelHold();
      if (slide?.id === event.pointerId) {
        slide = null;
        try { if (host.hasPointerCapture(event.pointerId)) host.releasePointerCapture(event.pointerId); } catch { /* déjà lâché */ }
      }
      if (points.size < 2) pinch = null;
    };
    const blockGesture = (event: Event) => event.preventDefault();
    host.addEventListener('pointerdown', down, { capture: true });
    host.addEventListener('gesturestart', blockGesture);
    window.addEventListener('pointermove', move, { capture: true });
    window.addEventListener('pointerup', up, { capture: true });
    window.addEventListener('pointercancel', up, { capture: true });
    return () => {
      host.removeEventListener('wheel', listen);
      host.removeEventListener('pointerdown', down, { capture: true });
      host.removeEventListener('gesturestart', blockGesture);
      window.removeEventListener('pointermove', move, { capture: true });
      window.removeEventListener('pointerup', up, { capture: true });
      window.removeEventListener('pointercancel', up, { capture: true });
      cancelHold();
    };
  });
</script>

<div class="board" class:ruled>
  {#if ruled}
    <div class="ruler-corner" title="Mètres" aria-hidden="true">m</div>
    <canvas class="ruler-x" bind:this={rulerXEl} aria-label="Règle horizontale, en mètres"></canvas>
    <canvas class="ruler-y" bind:this={rulerYEl} aria-label="Règle verticale, en mètres"></canvas>
  {/if}
  <div
    class="lens"
    class:compact
    class:pinch={editing}
    bind:this={lens}
    role="presentation"
    onpointermove={ruled ? trackCursor : undefined}
    onpointerleave={ruled ? clearCursor : undefined}
    onscroll={() => onview?.()}
  >
    <div
      class="sheet"
      class:editing
      class:grabbing
      class:covered={cover > 1}
      style:width={ruled || !fitted ? `${cover * 100}%` : `${fitted.w * zoom * cover}px`}
      style:height={ruled || !fitted ? `${cover * 100}%` : `${fitted.h * zoom * cover}px`}
      style:left={cover > 1 ? (ruled || !fitted ? `${(1 - cover) / 2 * 100}%` : `${((lens?.clientWidth ?? 0) - fitted.w * zoom * cover) / 2}px`) : undefined}
      style:top={cover > 1 ? (ruled || !fitted ? `${(1 - cover) / 2 * 100}%` : `${((lens?.clientHeight ?? 0) - fitted.h * zoom * cover) / 2}px`) : undefined}
      bind:this={sheet}
      tabindex="-1"
      role="presentation"
      {onpointerdown}
      {onpointermove}
      {onpointerup}
      {onpointercancel}
      {ondblclick}
      {oncontextmenu}
      {onclick}
      onkeydown={() => {}}
    >{@render children?.()}</div>
    {@render overlay?.()}
  </div>
</div>

<style>
  .board {
    display: flex;
    flex: 1 1 auto;
    min-width: 0;
    min-height: 0;
  }
  .board.ruled {
    display: grid;
    grid-template-columns: 1.75rem minmax(0, 1fr);
    grid-template-rows: 1.35rem minmax(0, 1fr);
  }
  .ruler-corner {
    display: flex;
    align-items: center;
    justify-content: center;
    background: #f3f4f6;
    color: #6b7280;
    font-size: 0.65rem;
    border-right: 1px solid #d1d5db;
    border-bottom: 1px solid #d1d5db;
  }
  :global(html.dark) .ruler-corner {
    background: #1f2937;
    color: #e5e7eb;
    border-right-color: #374151;
    border-bottom-color: #374151;
  }
  .ruler-x { grid-column: 2; grid-row: 1; width: 100%; height: 100%; }
  .ruler-y { grid-column: 1; grid-row: 2; width: 100%; height: 100%; }
  .board.ruled .lens { grid-column: 2; grid-row: 2; overflow: hidden; }
  .lens {
    position: relative;
    flex: 1 1 auto;
    min-width: 0;
    min-height: 0;
    overflow: auto;
  }
  .lens.pinch { touch-action: none; }
  .lens.compact { flex: none; height: 7.5rem; margin: auto; }
  .sheet { width: 100%; height: 100%; }
  .sheet.covered { position: absolute; }
  .sheet:focus { outline: none; }
  .sheet :global(svg) { display: block; width: 100%; height: 100%; }
  .sheet.editing { touch-action: none; user-select: none; }
  .sheet.editing :global([data-box-handle="nw"]),
  .sheet.editing :global([data-box-handle="se"]) { cursor: nwse-resize; }
  .sheet.editing :global([data-box-handle="ne"]),
  .sheet.editing :global([data-box-handle="sw"]) { cursor: nesw-resize; }
  .sheet.editing :global([data-box-handle="n"]),
  .sheet.editing :global([data-box-handle="s"]) { cursor: ns-resize; }
  .sheet.editing :global([data-box-handle="e"]),
  .sheet.editing :global([data-box-handle="w"]) { cursor: ew-resize; }
  .sheet.editing :global(circle[data-handle]),
  .sheet.editing :global(rect[data-handle]),
  .sheet.editing :global([data-knot]) { cursor: grab; }
  .sheet.editing :global([data-knot][data-pinned]),
  .sheet.editing :global([data-end][data-pinned]) { cursor: default; }
  .sheet.editing :global([data-rotate] .fc-knob),
  .sheet.editing :global([data-shape-rotate]) { cursor: var(--cursor-rotate); }
  .sheet.editing :global([data-curve-hit]),
  .sheet.editing :global(path[data-kind="svg"][fill="none"]) { cursor: var(--cursor-add); }
  .sheet.editing :global([data-kind="svg"]),
  .sheet.editing :global([data-kind="player"]),
  .sheet.editing :global([data-kind="mark"]),
  .sheet.editing :global([data-kind="zone"]) { cursor: grab; }
  .sheet.editing :global([data-kind="arrow"]) { cursor: default; }
  .sheet.editing :global([data-locked]),
  .sheet.editing :global([data-locked] *) { cursor: default; }
  .sheet.editing :global([data-resize="x"]) { cursor: ew-resize; }
  .sheet.editing :global([data-resize="y"]) { cursor: ns-resize; }
  .sheet.editing :global([data-resize="xy"]) { cursor: nwse-resize; }
  .sheet.grabbing :global(svg),
  .sheet.grabbing :global([data-curve-hit]),
  .sheet.grabbing :global([data-line="1"]),
  .sheet.grabbing :global(path[data-kind="svg"][fill="none"]),
  .sheet.grabbing :global([data-kind="svg"]),
  .sheet.grabbing :global([data-kind="player"]),
  .sheet.grabbing :global([data-kind="mark"]),
  .sheet.grabbing :global([data-kind="zone"]) { cursor: grabbing; }
</style>
