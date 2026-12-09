import { json } from '@sveltejs/kit';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import type { RequestHandler } from './$types';
import { dataRoot } from '$lib/server/dataRoot';

const root = path.join(dataRoot(), 'templates');

function inside(file: string): string | null {
  const abs = path.resolve(root, file);
  const rel = path.relative(root, abs);
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) return null;
  return abs;
}

function mime(file: string): string {
  const ext = path.extname(file).toLowerCase();
  if (ext === '.ods') return 'application/vnd.oasis.opendocument.spreadsheet';
  if (ext === '.html') return 'text/html; charset=utf-8';
  if (ext === '.yaml' || ext === '.yml') return 'text/yaml; charset=utf-8';
  if (ext === '.png') return 'image/png';
  if (ext === '.svg') return 'image/svg+xml';
  if (ext === '.md') return 'text/markdown; charset=utf-8';
  return 'application/octet-stream';
}

async function stems(dir: string, ext: string): Promise<Set<string>> {
  try {
    const entries = await readdir(path.join(root, dir));
    return new Set(entries.filter(name => name.toLowerCase().endsWith(ext)).map(name => name.slice(0, -ext.length)));
  } catch {
    return new Set();
  }
}

export const GET: RequestHandler = async ({ url }) => {
  const file = url.searchParams.get('file');
  if (file) {
    const abs = inside(file);
    if (!abs) return json({ error: 'Chemin refusé' }, { status: 400 });
    try {
      const data = await readFile(abs);
      return new Response(new Uint8Array(data), {
        headers: {
          'Content-Type': mime(abs),
          'Content-Length': String(data.length),
          'Cache-Control': 'no-store'
        }
      });
    } catch {
      return json({ error: 'Fichier introuvable' }, { status: 404 });
    }
  }
  const [html, ods] = await Promise.all([stems('html', '.html'), stems('ods', '.ods')]);
  const names = [...new Set([...html, ...ods])].sort();
  const templates = names.map(name => ({
    name,
    formats: [
      ...(html.has(name) ? ['html'] : []),
      ...(ods.has(name) ? ['ods'] : [])
    ]
  }));
  return json({ templates });
};
