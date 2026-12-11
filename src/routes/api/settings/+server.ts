import { json } from '@sveltejs/kit';
import { readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { parse } from 'yaml';
import { formatSettings, readSettings } from '$lib/schema/viewStyles';
import type { RequestHandler } from './$types';
import { ACCOUNT_COOKIE } from '$lib/server/auth';
import { contentRoot, requireEdit } from '$lib/server/profiles';

function settingsFile(): string {
  return path.join(contentRoot(), 'settings.yaml');
}

export const GET: RequestHandler = async ({ url }) => {
  try {
    const source = await readFile(settingsFile(), 'utf8');
    if (url.searchParams.has('raw')) {
      return new Response(source, { headers: { 'content-type': 'text/yaml; charset=utf-8' } });
    }
    const settings = readSettings(parse(source));
    if (!settings) return json({ error: 'Réglages illisibles.' }, { status: 400 });
    return json({ settings });
  } catch {
    return json({ error: 'Pas de fichier de réglages.' }, { status: 404 });
  }
};

export const PUT: RequestHandler = async ({ request, cookies }) => {
  try { await requireEdit(cookies.get(ACCOUNT_COOKIE)); }
  catch (error) {
    const message = error instanceof Error ? error.message : 'Lecture seule';
    return json({ error: message }, { status: 403 });
  }
  const file = settingsFile();
  const type = request.headers.get('content-type') || '';
  if (type.includes('yaml') || type.includes('text/plain')) {
    const text = await request.text();
    let settings: ReturnType<typeof readSettings> = null;
    try { settings = readSettings(parse(text)); } catch { settings = null; }
    if (!settings) return json({ error: 'Réglages invalides.' }, { status: 400 });
    const next = text.endsWith('\n') ? text : `${text}\n`;
    await writeFile(file, next, 'utf8');
    return json({ settings });
  }
  const settings = readSettings(await request.json().catch(() => null));
  if (!settings) return json({ error: 'Réglages invalides.' }, { status: 400 });
  await writeFile(file, formatSettings(settings), 'utf8');
  return json({ settings });
};

export const DELETE: RequestHandler = async ({ cookies }) => {
  try { await requireEdit(cookies.get(ACCOUNT_COOKIE)); }
  catch (error) {
    const message = error instanceof Error ? error.message : 'Lecture seule';
    return json({ error: message }, { status: 403 });
  }
  await rm(settingsFile(), { force: true });
  return json({ ok: true });
};
