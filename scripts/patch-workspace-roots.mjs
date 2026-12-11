import fs from 'node:fs';

const file = 'src/routes/api/workspace/+server.ts';
let s = fs.readFileSync(file, 'utf8');

if (!s.includes("const root = dataRoot();")) {
  console.error('already patched or unexpected');
  process.exit(1);
}

s = s.replace(
  `import { dataRoot } from '$lib/server/dataRoot';\nimport { migrateDataRoot } from '$lib/workspace/migrate';`,
  `import { ACCOUNT_COOKIE, PROFILE_COOKIE, profileCookie } from '$lib/server/auth';\nimport { dataRoot } from '$lib/server/dataRoot';\nimport {\n  activeProfile,\n  contentRoot,\n  createProfile,\n  deleteProfile,\n  directoryEntries,\n  readAccount,\n  renameProfile,\n  requireAdmin,\n  requireEdit,\n  sharedRoot,\n  userRoot\n} from '$lib/server/profiles';\nimport { migrateDataRoot } from '$lib/workspace/migrate';`
);

const oldBlock = `const root = dataRoot();\nconst file = path.join(root, 'index.json');\nconst themesRoot = path.join(root, THEMES_DIR);\nconst categoriesRoot = path.join(themesRoot, 'categories');\nconst seasonRoot = path.join(root, SEASONS_DIR);\nconst libraryRoot = path.join(root, 'components');`;

const newBlock = `function root() { return contentRoot(); }\nfunction shared() { return sharedRoot(); }\nfunction indexFile() { return path.join(root(), 'index.json'); }\nfunction themesRoot() { return path.join(root(), THEMES_DIR); }\nfunction categoriesRoot() { return path.join(themesRoot(), 'categories'); }\nfunction seasonRoot() { return path.join(root(), SEASONS_DIR); }\nfunction libraryRoot() { return path.join(shared(), 'components'); }`;

if (!s.includes(oldBlock)) {
  console.error('OLD BLOCK NOT FOUND');
  process.exit(1);
}
s = s.replace(oldBlock, newBlock);

s = s.replace(
  `async function readIndex(): Promise<Record<string, unknown>> {
  try {
    return JSON.parse(await readFile(file, 'utf8')) as Record<string, unknown>;
  } catch {
    return { type: 'fccn-workspace:1' };
  }
}`,
  `async function readIndex(): Promise<Record<string, unknown>> {
  try {
    return JSON.parse(await readFile(indexFile(), 'utf8')) as Record<string, unknown>;
  } catch {
    return { type: 'fccn-workspace:1' };
  }
}`
);

function callify(src, name) {
  const re = new RegExp(String.raw`(?<![.\w])${name}(?!\s*\()`, 'g');
  return src.replace(re, `${name}()`);
}

for (const name of ['themesRoot', 'categoriesRoot', 'seasonRoot', 'libraryRoot', 'root']) {
  s = callify(s, name);
}

// Fix function definitions broken by callify
s = s.replace(/function root\(\) \{ return contentRoot\(\); \}/, 'function root() { return contentRoot(); }');
s = s.replace(/function shared\(\) \{ return sharedRoot\(\); \}/, 'function shared() { return sharedRoot(); }');
s = s.replace(
  /function indexFile\(\) \{ return path\.join\(root\(\), 'index\.json'\); \}/,
  "function indexFile() { return path.join(root(), 'index.json'); }"
);
s = s.replace(
  /function themesRoot\(\) \{ return path\.join\(root\(\), THEMES_DIR\); \}/,
  'function themesRoot() { return path.join(root(), THEMES_DIR); }'
);
s = s.replace(
  /function categoriesRoot\(\) \{ return path\.join\(themesRoot\(\), 'categories'\); \}/,
  "function categoriesRoot() { return path.join(themesRoot(), 'categories'); }"
);
s = s.replace(
  /function seasonRoot\(\) \{ return path\.join\(root\(\), SEASONS_DIR\); \}/,
  'function seasonRoot() { return path.join(root(), SEASONS_DIR); }'
);
s = s.replace(
  /function libraryRoot\(\) \{ return path\.join\(shared\(\), 'components'\); \}/,
  "function libraryRoot() { return path.join(shared(), 'components'); }"
);

s = s.replace(
  "return await readFile(path.join(root(), 'templates', 'inputs', file), 'utf8');",
  "return await readFile(path.join(shared(), 'templates', 'inputs', file), 'utf8');"
);

s = s.replace(/writeFile\(file,/g, 'writeFile(indexFile(),');
s = s.replace(/await readFile\(file,/g, 'await readFile(indexFile(),');

fs.writeFileSync(file, s);
console.log('patched ok');
console.log('doubles', s.match(/\w+\(\(\)\)/g));
console.log('bare root', (s.match(/(?<![.\w])root(?!\s*\()/g) || []).length);
