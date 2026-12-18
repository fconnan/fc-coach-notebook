import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { readSchema } from './layout';
import { loadLibrary } from './library';

async function yamlFiles(dir: string, out: string[]) {
  const entries = await readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    const next = path.join(dir, entry.name);
    if (entry.isDirectory()) await yamlFiles(next, out);
    else if (/\.ya?ml$/i.test(entry.name) && entry.name !== 'palette.yaml') out.push(next);
  }
}

async function schemas(dir: string, out: string[]) {
  let entries;
  try { entries = await readdir(dir, { withFileTypes: true }); }
  catch { return; }
  for (const entry of entries) {
    if (entry.name.startsWith('.') || entry.name.startsWith('_tmp') || entry.name.startsWith('data.bak')) continue;
    const next = path.join(dir, entry.name);
    if (entry.isDirectory()) await schemas(next, out);
    else if (entry.name === 'schema.yaml') out.push(next);
  }
}

const files: string[] = [];
await yamlFiles(path.resolve('data/components'), files);
await schemas(path.resolve('data/users'), files);
for (const file of files) readSchema(await readFile(file, 'utf8'));

const library = await loadLibrary(path.resolve('data'));
for (const entry of library) {
  for (const asset of entry.svgs) {
    for (const id of Object.keys(asset.parts || {})) {
      assert.match(asset.markup, new RegExp(`\\bid\\s*=\\s*"${id}"`), `${entry.id} sans partie ${id}`);
    }
  }
}

console.log(`params files ok (${files.length})`);
