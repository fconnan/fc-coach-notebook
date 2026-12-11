import { readFile } from 'node:fs/promises';
import path from 'node:path';
import type { RequestHandler } from './$types';
import { dataRoot } from '$lib/server/dataRoot';
import { contentRoot } from '$lib/server/profiles';

/** Feuille nommée par `style` dans l’index du coach. Un nom inconnu retombe sur default.css. */
export const GET: RequestHandler = async () => {
  const root = dataRoot();
  let name = 'default';
  for (const file of [path.join(contentRoot(), 'index.json'), path.join(root, 'index.json')]) {
    try {
      const index = JSON.parse(await readFile(file, 'utf8')) as { style?: unknown };
      if (typeof index.style === 'string' && /^[\w-]+$/.test(index.style)) {
        name = index.style;
        break;
      }
    } catch { /* essayer la suite */ }
  }
  const asked = path.join(root, 'styles', `${name}.css`);
  const fallback = path.join(root, 'styles', 'default.css');
  let css = '';
  try {
    css = await readFile(asked, 'utf8');
  } catch {
    try { css = await readFile(fallback, 'utf8'); } catch { /* feuille absente */ }
  }
  return new Response(css, {
    headers: {
      'content-type': 'text/css; charset=utf-8',
      'cache-control': 'no-cache'
    }
  });
};
