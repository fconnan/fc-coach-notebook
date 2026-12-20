/** Taille, position et agrandissement mémorisés d'une boîte de dialogue. */
export interface DialogFrame {
  x: number;
  y: number;
  w: number;
  h: number;
  max: boolean;
}

const STORE = 'fctactics.dialog-frames';
const PAD = 8;
const MIN_W = 280;
const MIN_H = 160;

const MAX_ICON = '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><rect x="2.5" y="2.5" width="11" height="11" fill="none" stroke="currentColor" stroke-width="1.4"/></svg>';
const RESTORE_ICON = '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><rect x="5" y="2.5" width="8.5" height="8.5" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M2.5 5.5h8v8h-8z" fill="var(--color-neutral-primary-soft, #fff)" stroke="currentColor" stroke-width="1.4"/></svg>';

const STYLE = `
dialog.fc-dialog-frame {
  display: flex !important;
  flex-direction: column;
  overflow: hidden;
}
dialog.fc-dialog-frame [data-part="header"],
dialog.fc-dialog-frame [data-part="footer"] {
  flex: 0 0 auto;
}
dialog.fc-dialog-frame [data-part="header"] {
  cursor: grab;
  user-select: none;
}
dialog.fc-dialog-frame [data-part="header"] [data-part="title"] {
  flex: 1 1 auto;
  min-width: 0;
}
dialog.fc-dialog-frame [data-part="body"] {
  flex: 1 1 auto;
  min-height: 0;
  display: flex;
  flex-direction: column;
}
dialog.fc-dialog-frame .edit-element {
  flex: 1 1 auto;
  height: auto !important;
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}
dialog.fc-dialog-frame .edit-element > * {
  flex: 1 1 auto;
  min-height: 0;
  height: auto !important;
}
dialog.fc-dialog-max [data-part="header"] { cursor: default; }
dialog.fc-dialog-frame [data-part="footer"] { flex-wrap: wrap; row-gap: 0.5rem; }
.fc-dialog-max {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 2rem;
  height: 2rem;
  margin-inline-start: auto;
  margin-inline-end: 0.15rem;
  border: 0;
  border-radius: 0.4rem;
  background: transparent;
  color: var(--color-heading);
  cursor: pointer;
  flex: 0 0 auto;
}
.fc-dialog-max:hover { background: var(--color-neutral-secondary-medium, rgba(15, 23, 42, 0.08)); }
dialog [data-part="header"] .fc-dialog-max + [data-part="close"] { margin-inline-start: 0; }
.fc-dialog-grip {
  position: absolute;
  right: 1px;
  bottom: 1px;
  z-index: 5;
  width: 18px;
  height: 18px;
  cursor: nwse-resize;
  touch-action: none;
  border-right: 2px solid var(--color-heading);
  border-bottom: 2px solid var(--color-heading);
  opacity: 0.85;
}
dialog.fc-dialog-max .fc-dialog-grip { display: none; }
`;

const live = new WeakMap<HTMLDialogElement, DialogFrame>();
const armed = new Set<HTMLDialogElement>();

/** Clé stable : « Modifier · zone.columns-3 » partage l'état de « Modifier ». */
export function dialogKey(title: string): string {
  return title.split(' · ')[0].trim();
}

/** Décale et réduit une boîte selon sa profondeur, pour laisser voir celles du dessous. */
export function cascadeFrame(frame: DialogFrame, depth: number): DialogFrame {
  const step = Math.max(0, Math.floor(depth));
  if (!step || frame.max) return frame;
  const shift = step * 40;
  return {
    ...frame,
    x: frame.x + shift,
    y: frame.y + shift,
    w: Math.max(MIN_W, frame.w - shift),
    h: Math.max(MIN_H, frame.h - shift)
  };
}

/** Ramène le cadre dans la fenêtre, en gardant une taille minimale. */
export function clampFrame(frame: DialogFrame, width: number, height: number): DialogFrame {
  const maxW = Math.max(width - PAD * 2, 1);
  const maxH = Math.max(height - PAD * 2, 1);
  const minW = Math.min(MIN_W, maxW);
  const minH = Math.min(MIN_H, maxH);
  const w = Math.min(Math.max(frame.w, minW), maxW);
  const h = Math.min(Math.max(frame.h, minH), maxH);
  const x = Math.min(Math.max(frame.x, PAD), Math.max(PAD, width - PAD - w));
  const y = Math.min(Math.max(frame.y, PAD), Math.max(PAD, height - PAD - h));
  return { x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h), max: frame.max };
}

function titleOf(dialog: HTMLDialogElement): string {
  return dialog.querySelector('[data-part="title"]')?.textContent ?? '';
}

function readAll(): Record<string, DialogFrame> {
  try {
    const raw = JSON.parse(localStorage.getItem(STORE) || '{}') as unknown;
    if (!raw || typeof raw !== 'object') return {};
    const out: Record<string, DialogFrame> = {};
    for (const [key, value] of Object.entries(raw)) {
      const frame = asFrame(value);
      if (key && frame) out[key] = frame;
    }
    return out;
  } catch {
    return {};
  }
}

function asFrame(value: unknown): DialogFrame | null {
  if (!value || typeof value !== 'object') return null;
  const item = value as Record<string, unknown>;
  const x = Number(item.x);
  const y = Number(item.y);
  const w = Number(item.w);
  const h = Number(item.h);
  if (![x, y, w, h].every(Number.isFinite) || w < 40 || h < 40) return null;
  return { x, y, w, h, max: item.max === true };
}

function writeAll(map: Record<string, DialogFrame>) {
  try {
    localStorage.setItem(STORE, JSON.stringify(map));
  } catch { /* quota ou navigation privée */ }
}

function measure(dialog: HTMLDialogElement): DialogFrame {
  const rect = dialog.getBoundingClientRect();
  return { x: rect.left, y: rect.top, w: rect.width, h: rect.height, max: false };
}

function syncButton(dialog: HTMLDialogElement) {
  const button = dialog.querySelector<HTMLButtonElement>('.fc-dialog-max');
  if (!button) return;
  const max = live.get(dialog)?.max === true;
  button.setAttribute('aria-label', max ? 'Rétablir' : 'Agrandir');
  button.innerHTML = max ? RESTORE_ICON : MAX_ICON;
}

function apply(dialog: HTMLDialogElement, frame: DialogFrame) {
  const next = clampFrame(frame, window.innerWidth, window.innerHeight);
  live.set(dialog, next);
  dialog.classList.add('fc-dialog-frame');
  dialog.style.position = 'fixed';
  dialog.style.margin = '0';
  dialog.style.inset = 'auto';
  dialog.style.maxWidth = 'none';
  dialog.style.maxHeight = 'none';
  if (next.max) {
    dialog.classList.add('fc-dialog-max');
    dialog.style.left = '0px';
    dialog.style.top = '0px';
    dialog.style.width = '100vw';
    dialog.style.height = 'var(--vvh, 100dvh)';
    dialog.style.borderRadius = '0';
  } else {
    dialog.classList.remove('fc-dialog-max');
    dialog.style.left = `${next.x}px`;
    dialog.style.top = `${next.y}px`;
    dialog.style.width = `${next.w}px`;
    dialog.style.height = `${next.h}px`;
    dialog.style.borderRadius = '';
  }
  syncButton(dialog);
}

function persist(dialog: HTMLDialogElement) {
  const key = dialogKey(titleOf(dialog));
  const frame = live.get(dialog);
  if (!key || !frame) return;
  const all = readAll();
  all[key] = frame;
  writeAll(all);
}

function toggleMax(dialog: HTMLDialogElement) {
  const current = live.get(dialog) ?? measure(dialog);
  apply(dialog, { ...current, max: !current.max });
  persist(dialog);
}

function track(dialog: HTMLDialogElement, event: PointerEvent, kind: 'move' | 'resize') {
  if (event.button !== 0) return;
  const current = live.get(dialog);
  if (current?.max) return;
  if (kind === 'move' && event.target instanceof Element && event.target.closest('button, a, input, textarea, select, label')) return;
  event.preventDefault();
  event.stopPropagation();
  const base = current ?? measure(dialog);
  if (!current) apply(dialog, base);
  const startX = event.clientX;
  const startY = event.clientY;
  const previous = document.body.style.cursor;
  document.body.style.cursor = kind === 'resize' ? 'nwse-resize' : 'grabbing';
  const move = (ev: PointerEvent) => {
    const dx = ev.clientX - startX;
    const dy = ev.clientY - startY;
    apply(dialog, kind === 'resize'
      ? { ...base, w: base.w + dx, h: base.h + dy, max: false }
      : { ...base, x: base.x + dx, y: base.y + dy, max: false });
  };
  const up = () => {
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', up);
    document.body.style.cursor = previous;
    persist(dialog);
  };
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', up);
}

function ensureChrome(dialog: HTMLDialogElement) {
  const header = dialog.querySelector('[data-part="header"]');
  if (header && !header.querySelector('.fc-dialog-max')) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'fc-dialog-max';
    button.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      toggleMax(dialog);
    });
    const close = header.querySelector('[data-part="close"]');
    if (close) header.insertBefore(button, close);
    else header.append(button);
    header.addEventListener('pointerdown', (event) => track(dialog, event, 'move'));
    header.addEventListener('dblclick', (event) => {
      if (event.target instanceof Element && event.target.closest('button, a, input, textarea, select')) return;
      toggleMax(dialog);
    });
  }
  if (!dialog.querySelector(':scope > .fc-dialog-grip')) {
    const grip = document.createElement('div');
    grip.className = 'fc-dialog-grip';
    grip.setAttribute('aria-hidden', 'true');
    grip.addEventListener('pointerdown', (event) => track(dialog, event, 'resize'));
    dialog.append(grip);
  }
  syncButton(dialog);
}

function ensureStyle() {
  if (document.getElementById('fc-dialog-frame-style')) return;
  const style = document.createElement('style');
  style.id = 'fc-dialog-frame-style';
  style.textContent = STYLE;
  document.head.append(style);
}

function arm(dialog: HTMLDialogElement) {
  if (dialog.dataset.fcFrame === '1') return;
  dialog.dataset.fcFrame = '1';
  armed.add(dialog);
  dialog.addEventListener('keydown', (event) => {
    if (event.key !== 'Tab') return;
    const top = [...document.querySelectorAll('dialog[open]')].at(-1);
    if (top !== dialog) return;
    event.stopPropagation();
  });
  dialog.addEventListener('cancel', (event) => {
    event.stopPropagation();
  });
  const restore = () => {
    const key = dialogKey(titleOf(dialog));
    if (!key) return false;
    if (!dialog.open) return false;
    const depth = [...document.querySelectorAll('dialog[open]')].indexOf(dialog);
    if (depth < 0) return false;
    if (dialog.dataset.fcPlaced === '1') return true;
    const saved = readAll()[key];
    if (saved) {
      apply(dialog, cascadeFrame(saved, depth));
      dialog.dataset.fcPlaced = '1';
      return true;
    }
    if (depth < 1) {
      dialog.dataset.fcPlaced = '1';
      return true;
    }
    const base = measure(dialog);
    if (base.w < 80 || base.h < 80) return false;
    apply(dialog, cascadeFrame(base, depth));
    dialog.dataset.fcPlaced = '1';
    return true;
  };
  if (!restore()) {
    const wait = new MutationObserver(() => {
      if (!restore()) return;
      wait.disconnect();
    });
    wait.observe(dialog, { childList: true, subtree: true, characterData: true });
  }
  let tries = 0;
  const later = () => {
    if (!dialog.isConnected) return;
    ensureChrome(dialog);
    if (restore() || tries++ > 12) return;
    requestAnimationFrame(later);
  };
  requestAnimationFrame(later);
}

function scan(root: ParentNode) {
  for (const node of root.querySelectorAll('dialog')) {
    if (node instanceof HTMLDialogElement) arm(node);
  }
}

/** Observe les `<dialog>` ouverts et leur rend taille, déplacement et agrandissement. */
export function installDialogFrames(): () => void {
  ensureStyle();
  scan(document);
  const obs = new MutationObserver((records) => {
    for (const record of records) {
      for (const node of record.addedNodes) {
        if (!(node instanceof HTMLElement)) continue;
        if (node instanceof HTMLDialogElement) arm(node);
        else scan(node);
      }
    }
  });
  obs.observe(document.body, { childList: true, subtree: true });
  const onResize = () => {
    for (const dialog of armed) {
      if (!dialog.isConnected) {
        armed.delete(dialog);
        continue;
      }
      const frame = live.get(dialog);
      if (frame) apply(dialog, frame);
    }
  };
  window.addEventListener('resize', onResize);
  return () => {
    obs.disconnect();
    window.removeEventListener('resize', onResize);
  };
}
