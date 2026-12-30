import { readFile } from 'node:fs/promises';
import path from 'node:path';
import type { RequestHandler } from './$types';
import { dataRoot } from '$lib/server/dataRoot';

/** Une seule feuille : default.css. */
export const GET: RequestHandler = async () => {
  const file = path.join(dataRoot(), 'styles', 'default.css');
  let css = '';
  try { css = await readFile(file, 'utf8'); } catch { /* feuille absente */ }
  return new Response(css, {
    headers: {
      'content-type': 'text/css; charset=utf-8',
      'cache-control': 'no-cache'
    }
  });
};
