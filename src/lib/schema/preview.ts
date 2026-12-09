import type { ActionSpeed } from './play';
import type { View } from './size';
import type { ParamSession } from './parameters';
import { readSchema } from './layout';
import { buildScene, elementKind, elementPicture, elementScene, libraryFor, renderSvg, type PaintMode } from './scene';
import type { PlacedTitle } from './title';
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

const DEFAULT_SOURCE = 'version: fccn-schema:1\nname: exercise\nitems:\n  - pitch.half-attack\n';

let libraryTask: Promise<LibraryEntry[]> | null = null;

export function refreshLibrary() {
  libraryTask = null;
}

function loadLibrary(): Promise<LibraryEntry[]> {
  if (!libraryTask) {
    libraryTask = fetch('/api/schema?part=library')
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
  measure: (session?: ParamSession, speed?: Partial<ActionSpeed>) => { duration: number };
  render: (time: number, picks?: boolean, overlay?: TrajectoryOverlay, session?: ParamSession, speed?: Partial<ActionSpeed>, view?: View) => string;
  picture: (time: number, picks?: boolean, overlay?: TrajectoryOverlay, session?: ParamSession, speed?: Partial<ActionSpeed>, view?: View) => { svg: string; titles: PlacedTitle[] };
  scene: (time?: number, session?: ParamSession, speed?: Partial<ActionSpeed>, view?: View, mode?: PaintMode) => Scene;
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

export async function liveElementPreview(source: string, elementId = '', mode: PaintMode = 'dark', thumb = false): Promise<ExercisePreview> {
  const library = await loadLibrary();
  const doc = readSchema(source);
  if (!doc || typeof doc !== 'object') throw new Error('YAML illisible');
  if (elementId) {
    doc.id = elementId;
    doc.type = elementKind(elementId);
  }
  const names = libraryFor('components', library);
  const scene = buildScene(doc, names, 0);
  return {
    duration: scene.duration,
    measure: measureOf(doc, names),
    picture: (time, picks, overlay, session, speed, view) => elementPicture(withOverlay(doc, overlay), names, time, Boolean(picks), session, speed, mode, thumb, view),
    render: (time, picks, overlay, session, speed, view) => elementScene(withOverlay(doc, overlay), names, time, 0, Boolean(picks), session, speed, mode, thumb, view),
    scene: (time = 0, session, speed, view, paint: PaintMode = mode) => buildScene(doc, names, time, session, speed, paint, thumb, view, paint === 'light')
  };
}

export async function liveExercisePreview(source: string, at = '', id = ''): Promise<ExercisePreview> {
  const library = await loadLibrary();
  const doc = readSchema(source || DEFAULT_SOURCE);
  if (!doc || typeof doc !== 'object') throw new Error('YAML illisible');
  const names = libraryFor(at || id, library, at ? `${at}/schema.yaml` : '');
  const scene = buildScene(doc, names, 0, 0);
  return {
    duration: scene.duration,
    measure: measureOf(doc, names),
    picture: (time, picks, _overlay, session, speed, view) => pictureOf(buildScene(doc, names, time, session, speed, 'dark', false, view), picks),
    render: (time, picks, _overlay, session, speed, view) => svgOf(buildScene(doc, names, time, session, speed, 'dark', false, view), picks),
    scene: (time = 0, session, speed, view, mode: PaintMode = 'dark') => buildScene(doc, names, time, session, speed, mode, false, view, mode === 'light')
  };
}

export async function loadExercisePreview(at: string, id = ''): Promise<ExercisePreview> {
  const query = new URLSearchParams({ part: 'source' });
  if (at) query.set('at', at);
  if (id) query.set('id', id);
  const [library, response] = await Promise.all([
    loadLibrary(),
    fetch(`/api/schema?${query}`)
  ]);
  const body = await response.json() as { source?: string; error?: string };
  if (!response.ok) throw new Error(body.error || 'Schéma illisible');
  const doc = readSchema(body.source || DEFAULT_SOURCE);
  const names = libraryFor(at || id, library, at ? `${at}/schema.yaml` : '');
  const scene = buildScene(doc, names, 0, 0);
  return {
    duration: scene.duration,
    measure: measureOf(doc, names),
    picture: (time, picks, _overlay, session, speed, view) => pictureOf(buildScene(doc, names, time, session, speed, 'dark', false, view), picks),
    render: (time, picks, _overlay, session, speed, view) => svgOf(buildScene(doc, names, time, session, speed, 'dark', false, view), picks),
    scene: (time = 0, session, speed, view, mode: PaintMode = 'dark') => buildScene(doc, names, time, session, speed, mode, false, view, mode === 'light')
  };
}
