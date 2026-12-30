import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadLibrary } from './library';
import { liveElementPreview } from './preview';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const library = await loadLibrary(path.join(root, 'data'));
const source = readFileSync(path.join(root, 'data/components/setups/gate.yaml'), 'utf8')
  .replace('#f59e0b', '#2563eb')
  .replace('stroke-width: 0.08', 'stroke-width: 0.3')
  .replace('to: { x: 1, y: 0 }', 'to: { x: 3, y: 0 }');

const preview = await liveElementPreview(source, 'setup.gate', 'light', false, library);
const svg = preview.render(0);
const line = svg.match(/<line[^>]+>/)?.[0] || '';
assert.match(line, /stroke="#2563eb"/);
assert.match(line, /stroke-width="0.3"/);
assert.match(line, /x2="3"/);
assert.doesNotMatch(line, /#f59e0b/);

console.log('preview live ok');
