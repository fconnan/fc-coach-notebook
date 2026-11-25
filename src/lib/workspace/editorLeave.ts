import { browser } from '$app/environment';
import { writable } from 'svelte/store';

export type EditorGate = {
  dirty: () => boolean;
  save: () => Promise<boolean>;
  discard: () => void;
};

const gates: EditorGate[] = [];
let leaveGranted = false;
let denyUntil = 0;
let pending: ((choice: 'save' | 'discard' | 'stay') => void) | null = null;
let inflight: Promise<boolean> | null = null;
let savingChoice = false;

export const unsavedAsk = writable(false);
export const unsavedSaving = writable(false);
export const refreshAsk = writable(false);

/** Vrai tant qu’un éditeur ouvert a des modifications non enregistrées. */
export function editorsDirty(): boolean {
  return gates.some(gate => gate.dirty());
}

let refreshPending: ((ok: boolean) => void) | null = null;
let unloadAllowed = false;

/** Laisse passer le prochain rechargement de la page. */
export function permitUnload() {
  unloadAllowed = true;
}

/** Demande si l’actualisation peut effacer les modifications. Vrai sans question s’il n’y en a pas. */
export function confirmRefreshLoss(): Promise<boolean> {
  if (!editorsDirty()) return Promise.resolve(true);
  if (refreshPending) {
    return new Promise(resolve => {
      const previous = refreshPending;
      refreshPending = ok => {
        previous?.(ok);
        resolve(ok);
      };
    });
  }
  refreshAsk.set(true);
  return new Promise(resolve => {
    refreshPending = resolve;
  });
}

export function chooseRefresh(ok: boolean) {
  const resolve = refreshPending;
  refreshPending = null;
  refreshAsk.set(false);
  resolve?.(ok);
}

export function registerEditorGate(gate: EditorGate): () => void {
  gates.push(gate);
  return () => {
    const index = gates.indexOf(gate);
    if (index >= 0) gates.splice(index, 1);
  };
}

function askChoice(): Promise<'save' | 'discard' | 'stay'> {
  unsavedAsk.set(true);
  return new Promise(resolve => {
    pending = resolve;
  });
}

export function chooseUnsaved(choice: 'save' | 'discard' | 'stay') {
  const resolve = pending;
  pending = null;
  unsavedAsk.set(false);
  resolve?.(choice);
}

/** Enregistre les éditeurs ouverts qui ont des modifications. Sinon, rien à sauver. */
export async function saveDirtyEditors(): Promise<boolean> {
  const dirty = gates.filter(gate => gate.dirty());
  if (!dirty.length) return false;
  for (const gate of dirty) {
    if (!gate.dirty()) continue;
    if (!(await gate.save())) break;
  }
  return true;
}

/** true si les éditeurs ouverts, ou celui indiqué, peuvent être quittés. */
export function confirmLeaveEditors(scope?: EditorGate): Promise<boolean> {
  if (savingChoice || leaveGranted) return Promise.resolve(true);
  if (Date.now() < denyUntil) return Promise.resolve(false);
  if (inflight) return inflight;
  const dirty = (scope ? [scope] : gates).filter(gate => gates.includes(gate) && gate.dirty());
  if (!dirty.length) return Promise.resolve(true);
  inflight = (async () => {
    const choice = await askChoice();
    if (choice !== 'save' && choice !== 'discard') {
      denyUntil = Date.now() + 1000;
      return false;
    }
    if (choice === 'save') {
      unsavedSaving.set(true);
      savingChoice = true;
      try {
        for (const gate of dirty) {
          if (!gate.dirty()) continue;
          if (!(await gate.save())) {
            denyUntil = Date.now() + 1000;
            return false;
          }
        }
      } finally {
        savingChoice = false;
        unsavedSaving.set(false);
      }
    } else {
      for (const gate of dirty) gate.discard();
    }
    leaveGranted = true;
    setTimeout(() => { leaveGranted = false; }, 0);
    return true;
  })().finally(() => {
    inflight = null;
  });
  return inflight;
}

if (browser) {
  window.addEventListener('beforeunload', event => {
    if (unloadAllowed || !editorsDirty()) return;
    event.preventDefault();
    event.returnValue = '';
  });
}
