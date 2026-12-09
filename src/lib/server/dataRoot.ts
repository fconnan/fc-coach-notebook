import { env } from '$env/dynamic/private';
import path from 'node:path';

/** Dossier des données. `FC_DATA_DIR` en production, `data` sinon. */
export function dataRoot(): string {
  return path.resolve(env.FC_DATA_DIR || 'data');
}
