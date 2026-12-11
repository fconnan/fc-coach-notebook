import { json } from '@sveltejs/kit';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { ACCOUNT_COOKIE } from '$lib/server/auth';
import { dataRoot } from '$lib/server/dataRoot';
import { requireAdmin } from '$lib/server/profiles';
import type { RequestHandler } from './$types';

const root = dataRoot();

function elementFile(file: string): string | null {
  const parts = file.split('/').filter(Boolean);
  if (parts[0] === 'elements') parts[0] = 'components';
  if (parts[0] !== 'components' || parts.length < 2) return null;
  if (parts.some(part => part === '.' || part === '..')) return null;
  if (!/\.(ya?ml|svg)$/i.test(parts[parts.length - 1] || '')) return null;
  const abs = path.resolve(root, ...parts);
  const home = path.resolve(root, 'components');
  if (abs !== home && !abs.startsWith(home + path.sep)) return null;
  return abs;
}

export const GET: RequestHandler = async ({ url, fetch }) => {
  const file = elementFile(url.searchParams.get('file') || '');
  if (!file) return json({ error: 'Chemin invalide.' }, { status: 400 });
  let source = '';
  try { source = await readFile(file, 'utf8'); }
  catch { return json({ error: 'Fichier introuvable.' }, { status: 404 }); }
  const library = await fetch('/api/schema?part=library').then(async response => {
    const body = await response.json() as { library?: unknown };
    return body.library || [];
  });
  return json({ source, library });
};

export const PUT: RequestHandler = async ({ request, cookies }) => {
  try { await requireAdmin(cookies.get(ACCOUNT_COOKIE)); }
  catch (error) {
    const message = error instanceof Error ? error.message : 'Réservé à l’administrateur';
    return json({ error: message }, { status: 403 });
  }
  const body = await request.json() as { file?: string; source?: string; create?: boolean };
  const file = elementFile(String(body.file || ''));
  if (!file) return json({ error: 'Chemin invalide.' }, { status: 400 });
  if (typeof body.source !== 'string') return json({ error: 'Contenu manquant.' }, { status: 400 });
  if (body.create) {
    try {
      await writeFile(file, body.source, { encoding: 'utf8', flag: 'wx' });
    } catch (err) {
      const code = err && typeof err === 'object' && 'code' in err ? String(err.code) : '';
      if (code === 'EEXIST') return json({ error: 'Ce fichier existe déjà.' }, { status: 409 });
      throw err;
    }
    return json({ ok: true });
  }
  await writeFile(file, body.source, 'utf8');
  return json({ ok: true });
};
