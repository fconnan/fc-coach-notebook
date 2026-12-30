import { copyFile, mkdir, readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { parse } from 'yaml';
import { loadLibrary } from '$lib/schema/library';
import { readSchema } from '$lib/schema/layout';
import { svgFiles } from '$lib/schema/items';
import { DEFAULT_TOOLBAR, formatPalette, readPalette, type ToolbarCategory } from '$lib/schema/viewStyles';
import { folderPrefix } from '$lib/workspace/componentCatalog';
import { sharedRoot } from '$lib/server/profiles';

const FORBIDDEN = /[<>:"/\\|?*\u0000-\u001f]/;

function libraryRoot() {
  return path.join(sharedRoot(), 'components');
}

function paletteFile() {
  return path.join(libraryRoot(), 'palette.yaml');
}

async function exists(target: string): Promise<boolean> {
  try {
    await stat(target);
    return true;
  } catch {
    return false;
  }
}

function nameIssue(raw: string): string | null {
  const name = raw.trim();
  if (!name) return 'Indique un nom.';
  if (name === '.' || name === '..' || FORBIDDEN.test(name) || /[. ]$/.test(name)) {
    return 'Ce nom ne peut pas être un dossier.';
  }
  return null;
}

async function readPaletteFile(): Promise<ToolbarCategory[]> {
  try {
    return readPalette(parse(await readFile(paletteFile(), 'utf8'))) || DEFAULT_TOOLBAR;
  } catch {
    return DEFAULT_TOOLBAR;
  }
}

async function writePaletteFile(toolbar: ToolbarCategory[]) {
  await writeFile(paletteFile(), formatPalette(toolbar), 'utf8');
}

function yamlAbs(file: string): string | null {
  const parts = file.replaceAll('\\', '/').split('/').filter(Boolean);
  if (parts[0] === 'elements') parts[0] = 'components';
  if (parts[0] !== 'components' || parts.length < 3) return null;
  if (parts.some(part => part === '.' || part === '..' || FORBIDDEN.test(part))) return null;
  if (!/\.ya?ml$/i.test(parts[parts.length - 1] || '')) return null;
  const abs = path.resolve(sharedRoot(), ...parts);
  const home = path.resolve(libraryRoot());
  if (!abs.startsWith(home + path.sep)) return null;
  return abs;
}

function relOf(abs: string): string {
  return path.relative(sharedRoot(), abs).replaceAll('\\', '/');
}

async function citedSvgs(yamlFile: string): Promise<string[]> {
  try {
    const source = await readFile(path.join(sharedRoot(), yamlFile), 'utf8');
    return svgFiles(readSchema(source).items, yamlFile);
  } catch {
    return [];
  }
}

async function svgUsers(): Promise<Map<string, Set<string>>> {
  const users = new Map<string, Set<string>>();
  const library = await loadLibrary(sharedRoot());
  for (const entry of library) {
    for (const svg of await citedSvgs(entry.file)) {
      const set = users.get(svg) || new Set<string>();
      set.add(entry.file);
      users.set(svg, set);
    }
  }
  return users;
}

function uniqueName(dir: string, stem: string, ext: string, taken: Set<string>): string {
  let name = `${stem}${ext}`;
  let n = 2;
  while (taken.has(name.toLowerCase()) ) {
    name = `${stem}-${n}${ext}`;
    n += 1;
  }
  taken.add(name.toLowerCase());
  return name;
}

async function dirNames(dir: string): Promise<Set<string>> {
  try {
    return new Set((await readdir(dir)).map(name => name.toLowerCase()));
  } catch {
    return new Set();
  }
}

function rewritePaths(source: string, moves: Array<{ from: string; to: string }>): string {
  let next = source;
  const ordered = [...moves].sort((a, b) => b.from.length - a.from.length);
  for (const move of ordered) {
    next = next.split(move.from).join(move.to);
  }
  return next;
}

function relativeSvg(fromYaml: string, svgFile: string): string {
  const fromDir = path.posix.dirname(fromYaml);
  return path.posix.relative(fromDir, svgFile) || path.posix.basename(svgFile);
}

export async function createComponentCategory(folder: string, name: string, prefix: string): Promise<{ folder: string } | { error: string; status: number }> {
  const issue = nameIssue(folder);
  if (issue) return { error: issue, status: 400 };
  const label = name.trim();
  const key = prefix.trim() || folderPrefix(folder.trim());
  if (!label) return { error: 'Indique un nom.', status: 400 };
  if (!/^[\w.-]+$/.test(key)) return { error: 'Préfixe invalide.', status: 400 };
  const dir = path.join(libraryRoot(), folder.trim());
  if (await exists(dir)) return { error: 'Ce dossier existe déjà.', status: 409 };
  await mkdir(dir, { recursive: true });
  const palette = await readPaletteFile();
  if (!palette.some(category => category.prefix === key)) {
    palette.push({ name: label, prefix: key, items: [] });
    await writePaletteFile(palette);
  }
  return { folder: folder.trim() };
}

export async function deleteComponentCategory(folder: string): Promise<{ ok: true } | { error: string; status: number }> {
  const issue = nameIssue(folder);
  if (issue) return { error: issue, status: 400 };
  const dir = path.join(libraryRoot(), folder.trim());
  if (!(await exists(dir))) return { error: 'Cette catégorie n’existe pas.', status: 404 };
  await rm(dir, { recursive: true, force: true });
  const prefix = folderPrefix(folder.trim());
  const palette = (await readPaletteFile()).filter(category => category.prefix !== prefix);
  await writePaletteFile(palette);
  return { ok: true };
}

export async function createComponentObject(folder: string, name: string): Promise<{ file: string; id: string } | { error: string; status: number }> {
  const issue = nameIssue(folder);
  if (issue) return { error: issue, status: 400 };
  const stem = name.trim().replace(/\.ya?ml$/i, '');
  if (!stem || FORBIDDEN.test(stem) || stem.includes('.')) return { error: 'Indique un nom de fichier.', status: 400 };
  const dir = path.join(libraryRoot(), folder.trim());
  if (!(await exists(dir))) return { error: 'Cette catégorie n’existe pas.', status: 404 };
  const taken = await dirNames(dir);
  const fileName = uniqueName(dir, stem, '.yaml', taken);
  const prefix = folderPrefix(folder.trim());
  const yaml = `version: fccn-schema:1\nparams:\n  - $base: ${prefix}\nitems: []\n`;
  const abs = path.join(dir, fileName);
  await writeFile(abs, yaml, 'utf8');
  const file = relOf(abs);
  const short = fileName.replace(/\.ya?ml$/i, '');
  return { file, id: `${prefix}.${short}` };
}

export async function duplicateComponentObject(file: string): Promise<{ file: string; id: string } | { error: string; status: number }> {
  const abs = yamlAbs(file.startsWith('components/') ? file : `components/${file}`);
  if (!abs || !(await exists(abs))) return { error: 'Cet objet n’existe pas.', status: 404 };
  const yamlFile = relOf(abs);
  const dir = path.dirname(abs);
  const stem = path.basename(abs).replace(/\.ya?ml$/i, '');
  const taken = await dirNames(dir);
  const nextYamlName = uniqueName(dir, `${stem}-copie`, '.yaml', taken);
  const nextStem = nextYamlName.replace(/\.ya?ml$/i, '');
  const nextAbs = path.join(dir, nextYamlName);
  const cited = await citedSvgs(yamlFile);
  const moves: Array<{ from: string; to: string }> = [];
  for (const svg of cited) {
    const svgAbs = path.join(sharedRoot(), svg);
    if (!(await exists(svgAbs))) continue;
    const svgStem = path.basename(svgAbs).replace(/\.svg$/i, '');
    const copyName = uniqueName(dir, svgStem === stem ? nextStem : `${svgStem}-copie`, '.svg', taken);
    await copyFile(svgAbs, path.join(dir, copyName));
    const fromRel = path.posix.relative(path.posix.dirname(yamlFile), svg);
    moves.push({ from: fromRel, to: copyName });
    if (fromRel !== path.posix.basename(svg)) moves.push({ from: path.posix.basename(svg), to: copyName });
  }
  const source = rewritePaths(await readFile(abs, 'utf8'), moves);
  await writeFile(nextAbs, source, 'utf8');
  const folder = path.basename(dir);
  const prefix = folderPrefix(folder);
  return { file: relOf(nextAbs), id: `${prefix}.${nextStem}` };
}

export async function moveComponentObject(file: string, folder: string): Promise<{ file: string; id: string } | { error: string; status: number }> {
  const issue = nameIssue(folder);
  if (issue) return { error: issue, status: 400 };
  const abs = yamlAbs(file.startsWith('components/') ? file : `components/${file}`);
  if (!abs || !(await exists(abs))) return { error: 'Cet objet n’existe pas.', status: 404 };
  const destDir = path.join(libraryRoot(), folder.trim());
  if (!(await exists(destDir))) return { error: 'Cette catégorie n’existe pas.', status: 404 };
  const yamlFile = relOf(abs);
  const destYaml = relOf(path.join(destDir, path.basename(abs)));
  if (path.dirname(abs) === destDir) return { error: 'L’objet est déjà dans cette catégorie.', status: 400 };
  if (await exists(path.join(destDir, path.basename(abs)))) return { error: 'Ce fichier existe déjà.', status: 409 };
  const cited = await citedSvgs(yamlFile);
  const users = await svgUsers();
  const moves: Array<{ from: string; to: string; absFrom: string; absTo: string; exclusive: boolean }> = [];
  for (const svg of cited) {
    const owners = users.get(svg) || new Set<string>();
    const exclusive = [...owners].every(owner => owner === yamlFile);
    const destSvg = exclusive
      ? relOf(path.join(destDir, path.basename(svg)))
      : svg;
    if (exclusive && destSvg !== svg && await exists(path.join(sharedRoot(), destSvg))) {
      return { error: 'Un dessin du même nom existe déjà dans la catégorie.', status: 409 };
    }
    moves.push({
      from: path.posix.relative(path.posix.dirname(yamlFile), svg) || path.posix.basename(svg),
      to: relativeSvg(destYaml, destSvg),
      absFrom: path.join(sharedRoot(), svg),
      absTo: path.join(sharedRoot(), destSvg),
      exclusive
    });
  }
  let source = await readFile(abs, 'utf8');
  source = rewritePaths(source, moves.map(move => ({ from: move.from, to: move.to })));
  await writeFile(path.join(destDir, path.basename(abs)), source, 'utf8');
  await rm(abs, { force: true });
  for (const move of moves) {
    if (!move.exclusive || move.absFrom === move.absTo) continue;
    if (await exists(move.absFrom)) await rename(move.absFrom, move.absTo);
  }
  const prefix = folderPrefix(folder.trim());
  const stem = path.basename(destYaml).replace(/\.ya?ml$/i, '');
  return { file: destYaml, id: `${prefix}.${stem}` };
}
