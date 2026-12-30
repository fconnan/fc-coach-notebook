import type { ActionSpeed } from './play';
import type { DisplaySize } from './size';
import type { ParamSession } from './parameters';
import { readSchema } from './layout';
import { buildScene, elementKind, elementPicture, elementScene, libraryFor, previewTheme, renderSvg, type PaintMode } from './scene';
import type { PlacedTitle } from './title';
import { readPracticeSchema } from '$lib/workspace/templates';
import type { LibraryEntry, Scene, SchemaDoc, TrajectorySpec } from './types';

export interface TrajectoryOverlay {
  trajectory?: TrajectorySpec;
  params?: Record<string, string | number>;
}

function withOverlay(doc: SchemaDoc, overlay?: TrajectoryOverlay): SchemaDoc {
  if (!overlay) return doc;
  return {
    ...doc,
    trace: { ...doc.trace, ...doc.trajectory, ...overlay.trajectory },
    trajectory: { ...doc.trace, ...doc.trajectory, ...overlay.trajectory },
    params: { ...doc.params, ...overlay.params }
  };
}

/** Le YAML ouvert remplace la copie de bibliothèque, pour que l’aperçu suive la saisie. */
function withLiveDoc(names: Map<string, LibraryEntry>, doc: SchemaDoc): Map<string, LibraryEntry> {
  const id = doc.id || '';
  const current = id ? names.get(id) : undefined;
  if (!current || current.doc === doc) return names;
  const next = new Map(names);
  next.set(id, { ...current, doc });
  return next;
}

function resolvePreviewId(library: LibraryEntry[], elementId: string): string {
  if (!elementId) return '';
  if (library.some(item => item.id === elementId)) return elementId;
  const rel = elementId.replaceAll('\\', '/');
  const byFile = library.find(item => item.file === rel || item.file.endsWith(`/${rel}`));
  return byFile?.id || elementId;
}

let libraryTask: Promise<LibraryEntry[]> | null = null;

export function refreshLibrary() {
  libraryTask = null;
}

function loadLibrary(): Promise<LibraryEntry[]> {
  if (!libraryTask) {
    libraryTask = fetch('/api/schema?part=library', { cache: 'no-store' })
      .then(async response => {
        const body = await response.json() as { library?: LibraryEntry[]; error?: string };
        if (!response.ok) throw new Error(body.error || 'Bibliothèque illisible');
        return body.library || [];
      })
      .catch(err => {
        libraryTask = null;
        throw err;
      });
  }
  return libraryTask;
}

export interface ExercisePreview {
  duration: number;
  /** YAML chargé, pour `look.pitch` des vignettes compactes. */
  source?: string;
  measure: (session?: ParamSession, speed?: Partial<ActionSpeed>) => { duration: number };
  render: (time: number, picks?: boolean, overlay?: TrajectoryOverlay, session?: ParamSession, speed?: Partial<ActionSpeed>, display?: DisplaySize) => string;
  picture: (time: number, picks?: boolean, overlay?: TrajectoryOverlay, session?: ParamSession, speed?: Partial<ActionSpeed>, display?: DisplaySize) => { svg: string; titles: PlacedTitle[] };
  scene: (time?: number, session?: ParamSession, speed?: Partial<ActionSpeed>, display?: DisplaySize, mode?: PaintMode) => Scene;
}

function measureOf(doc: SchemaDoc, names: Map<string, LibraryEntry>): ExercisePreview['measure'] {
  return (session, speed) => {
    const scene = buildScene(doc, names, 0, session, speed);
    return { duration: scene.duration };
  };
}

function svgOf(scene: ReturnType<typeof buildScene>, picks = false): string {
  return renderSvg(scene, picks).replace(/<\?xml[\s\S]*?\?>\s*/, '');
}

function pictureOf(scene: ReturnType<typeof buildScene>, picks = false): { svg: string; titles: PlacedTitle[] } {
  return { svg: svgOf(scene, picks), titles: scene.titles || [] };
}

async function catalog(given?: LibraryEntry[]): Promise<LibraryEntry[]> {
  if (given?.length) return given;
  return loadLibrary();
}

export async function liveElementPreview(source: string, elementId = '', mode: PaintMode = 'dark', thumb = false, library?: LibraryEntry[], host?: SchemaDoc | null): Promise<ExercisePreview> {
  library = await catalog(library);
  const doc = readSchema(source);
  if (!doc || typeof doc !== 'object') throw new Error('YAML illisible');
  const resolved = resolvePreviewId(library, elementId);
  if (resolved) {
    doc.id = resolved;
    doc.type = elementKind(resolved);
  }
  const names = withLiveDoc(libraryFor('components', library), doc);
  const scene = buildScene(doc, names, 0);
  const paintOf = (fallback: PaintMode) => thumb ? previewTheme(doc, names, host) : fallback;
  return {
    duration: scene.duration,
    measure: measureOf(doc, names),
    picture: (time, picks, overlay, session, speed, display) => elementPicture(withOverlay(doc, overlay), names, time, Boolean(picks), session, speed, paintOf(mode), thumb, display, host),
    render: (time, picks, overlay, session, speed, display) => elementScene(withOverlay(doc, overlay), names, time, 0, Boolean(picks), session, speed, paintOf(mode), thumb, display, host),
    scene: (time = 0, session, speed, display, paint: PaintMode = mode) => {
      const next = paintOf(paint);
      return buildScene(doc, names, time, session, speed, next, thumb, display, thumb || next === 'light');
    }
  };
}

export async function liveExercisePreview(source: string, at = '', id = '', library?: LibraryEntry[]): Promise<ExercisePreview> {
  library = await catalog(library);
  const doc = readSchema(source || await readPracticeSchema());
  if (!doc || typeof doc !== 'object') throw new Error('YAML illisible');
  const names = libraryFor(at || id, library, at ? `${at}/schema.yaml` : '');
  const scene = buildScene(doc, names, 0, 0);
  return {
    duration: scene.duration,
    measure: measureOf(doc, names),
    picture: (time, picks, _overlay, session, speed, display) => pictureOf(buildScene(doc, names, time, session, speed, 'dark', false, display, false, Boolean(picks)), picks),
    render: (time, picks, _overlay, session, speed, display) => svgOf(buildScene(doc, names, time, session, speed, 'dark', false, display, false, Boolean(picks)), picks),
    scene: (time = 0, session, speed, display, mode: PaintMode = 'dark') => buildScene(doc, names, time, session, speed, mode, false, display, mode === 'light')
  };
}

export async function loadExercisePreview(at: string, id = '', library?: LibraryEntry[]): Promise<ExercisePreview> {
  const query = new URLSearchParams({ part: 'source' });
  if (at) query.set('at', at);
  if (id) query.set('id', id);
  const [loaded, response] = await Promise.all([
    catalog(library),
    fetch(`/api/schema?${query}`, { cache: 'no-store' })
  ]);
  library = loaded;
  const body = await response.json() as { source?: string; error?: string };
  if (!response.ok) throw new Error(body.error || 'Schéma illisible');
  const source = body.source || await readPracticeSchema();
  const doc = readSchema(source);
  const names = libraryFor(at || id, library, at ? `${at}/schema.yaml` : '');
  const scene = buildScene(doc, names, 0, 0);
  return {
    duration: scene.duration,
    source,
    measure: measureOf(doc, names),
    picture: (time, picks, _overlay, session, speed, display) => pictureOf(buildScene(doc, names, time, session, speed, 'dark', false, display, false, Boolean(picks)), picks),
    render: (time, picks, _overlay, session, speed, display) => svgOf(buildScene(doc, names, time, session, speed, 'dark', false, display, false, Boolean(picks)), picks),
    scene: (time = 0, session, speed, display, mode: PaintMode = 'dark') => buildScene(doc, names, time, session, speed, mode, false, display, mode === 'light')
  };
}
