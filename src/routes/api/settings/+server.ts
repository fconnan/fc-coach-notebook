import { json } from '@sveltejs/kit';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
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
  const file = settingsFile();
  try {
    let source = await readFile(file, 'utf8');
    const parsed = parse(source);
    const settings = readSettings(parsed);
    if (!settings) return json({ error: 'Paramètres illisibles.' }, { status: 400 });
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed) || (parsed as { version?: unknown }).version !== 'fccn-settings:1') {
      source = formatSettings(settings);
      try { await writeFile(file, source, 'utf8'); } catch { /* lecture seule : le fichier sera réécrit à l’enregistrement */ }
    }
    if (url.searchParams.has('raw')) {
      return new Response(source, { headers: { 'content-type': 'text/yaml; charset=utf-8' } });
    }
    return json({ settings });
  } catch (error) {
    const missing = Boolean(error && typeof error === 'object' && 'code' in error && error.code === 'ENOENT');
    if (!missing) return json({ error: 'Pas de fichier de réglages.' }, { status: 404 });
    const settings = readSettings({});
    if (!settings) return json({ error: 'Pas de fichier de paramètres.' }, { status: 404 });
    const source = formatSettings(settings);
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, source, 'utf8');
    if (url.searchParams.has('raw')) {
      return new Response(source, { headers: { 'content-type': 'text/yaml; charset=utf-8' } });
    }
    return json({ settings });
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
    if (!settings) return json({ error: 'Paramètres invalides.' }, { status: 400 });
    const next = formatSettings(settings);
    await writeFile(file, next, 'utf8');
    return json({ settings });
  }
  const settings = readSettings(await request.json().catch(() => null));
  if (!settings) return json({ error: 'Paramètres invalides.' }, { status: 400 });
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
