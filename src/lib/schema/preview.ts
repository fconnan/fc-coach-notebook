import type { ParamSession } from './parameters';
import { readSchema } from './layout';
import { buildScene, elementKind, elementScene, libraryFor, renderSvg } from './scene';
import type { LibraryEntry, SchemaDoc, TrajectorySpec } from './types';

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
  phases: { name: string; duration: number }[];
  render: (phase: number, progress: number, picks?: boolean, overlay?: TrajectoryOverlay, session?: ParamSession) => string;
}

function svgOf(scene: ReturnType<typeof buildScene>, picks = false): string {
  return renderSvg(scene, picks).replace(/<\?xml[\s\S]*?\?>\s*/, '');
}

export async function liveElementPreview(source: string, elementId = ''): Promise<ExercisePreview> {
  const library = await loadLibrary();
  const doc = readSchema(source);
  if (!doc || typeof doc !== 'object') throw new Error('YAML illisible');
  if (elementId) {
    doc.id = elementId;
    doc.type = elementKind(elementId);
  }
  const names = libraryFor('elements', library);
  const phases = (doc.phases || []).map(item => ({
    name: item.name || 'Phase',
    duration: typeof item.duration === 'number' && Number.isFinite(item.duration) ? item.duration : 4
  }));
  return {
    phases,
    render: (phase, progress, picks, overlay, session) => elementScene(withOverlay(doc, overlay), names, phase, progress, Boolean(picks), session)
  };
}

export async function liveExercisePreview(source: string, at = '', id = ''): Promise<ExercisePreview> {
  const library = await loadLibrary();
  const doc = readSchema(source || DEFAULT_SOURCE);
  if (!doc || typeof doc !== 'object') throw new Error('YAML illisible');
  const names = libraryFor(at || id, library, at ? `${at}/schema.yaml` : '');
  return {
    phases: buildScene(doc, names, 0, 0).phases,
    render: (phase, progress, picks, _overlay, session) => svgOf(buildScene(doc, names, phase, progress, session), picks)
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
  return {
    phases: buildScene(doc, names, 0, 0).phases,
    render: (phase, progress, picks, _overlay, session) => svgOf(buildScene(doc, names, phase, progress, session), picks)
  };
}
