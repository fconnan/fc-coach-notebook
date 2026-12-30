import { json } from '@sveltejs/kit';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { RequestHandler } from './$types';
import { ACCOUNT_COOKIE } from '$lib/server/auth';
import { contentRoot, requireEdit } from '$lib/server/profiles';

const LIMIT = 2 * 1024 * 1024;
const LOGO = 'club-logo.jpg';

function logoFile(): string {
  return path.join(contentRoot(), LOGO);
}

export const GET: RequestHandler = async () => {
  try {
    const bytes = await readFile(logoFile());
    return new Response(bytes, { headers: { 'content-type': 'image/jpeg', 'cache-control': 'no-store' } });
  } catch {
    return new Response(null, { status: 404 });
  }
};

export const PUT: RequestHandler = async ({ request, cookies }) => {
  try { await requireEdit(cookies.get(ACCOUNT_COOKIE)); }
  catch (error) {
    const message = error instanceof Error ? error.message : 'Lecture seule';
    return json({ error: message }, { status: 403 });
  }
  const bytes = new Uint8Array(await request.arrayBuffer());
  if (!bytes.length || bytes.length > LIMIT) return json({ error: 'Image trop lourde.' }, { status: 400 });
  await mkdir(contentRoot(), { recursive: true });
  await writeFile(logoFile(), bytes);
  return json({ logo: LOGO });
};
