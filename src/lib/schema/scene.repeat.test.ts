import assert from 'node:assert/strict';
import path from 'node:path';
import { writeArgToken } from './edit';
import { readSchema, SchemaLayoutError } from './layout';
import { loadLibrary } from './library';
import { declaredParams, listToken, parseNumbers, resolveParams } from './parameters';
import { expandRepeats, repeatGrid } from './repeat';
import { buildScene, renderSvg } from './scene';
import type { LibraryEntry } from './types';

const library = await loadLibrary(path.resolve('data'));
const names = new Map(library.map(entry => [entry.id, entry]));
const grid = names.get('zone.grid-3x6');
const cell = names.get('zone.cell');
assert.ok(grid, 'zone.grid-3x6');
assert.ok(cell, 'zone.cell');
assert.equal(cell.doc.hidden, true);
assert.equal(grid.doc.hidden, undefined);
assert.deepEqual(repeatGrid(grid, names, 'cells'), { columns: 3, rows: 6, select: 'cells' });
assert.equal(declaredParams(grid, names).find(item => item.key === 'cells')?.value, '[]');

const listed = readSchema(`version: fccn-schema:1
params:
  - cells: []
  - columns: 4
items:
  - $repeat:
      columns: columns
      rows: 2
      select: cells
      items:
        - zone:
            - cell: {}
`);
assert.deepEqual(listed.parameters?.find(item => 'cells' in item)?.cells, []);
assert.equal(listed.parameters?.find(item => 'columns' in item)?.columns, 4);
const repeated = listed.items?.[0] as { $repeat?: { columns?: unknown; rows?: unknown; select?: unknown; items?: unknown[] } };
assert.equal(repeated.$repeat?.columns, 'columns');
assert.equal(repeated.$repeat?.rows, 2);
assert.equal(repeated.$repeat?.select, 'cells');
assert.equal(repeated.$repeat?.items?.length, 1);

assert.throws(
  () => readSchema('version: fccn-schema:1\nitems:\n  - $repeat:\n      columns: 0\n      rows: 2\n      items: []\n'),
  (err: unknown) => err instanceof SchemaLayoutError && /columns/.test(err.message)
);
assert.throws(
  () => readSchema('version: fccn-schema:1\nparams:\n  - cells: [[1]]\n'),
  (err: unknown) => err instanceof SchemaLayoutError && /cells/.test(err.message)
);

const copies = expandRepeats(grid.doc.items, { cells: '[5, 8, 11]' });
assert.equal(copies.length, 18);
const first = copies[0] as Record<string, { x?: number; y?: number; number?: number; on?: boolean }>;
const last = copies[17] as Record<string, { x?: number; y?: number; number?: number; on?: boolean }>;
assert.equal(first['zone.cell']?.number, 1);
assert.equal(first['zone.cell']?.x, 0.5 / 3);
assert.equal(first['zone.cell']?.y, 0.5 / 6);
assert.equal(first['zone.cell']?.on, false);
assert.equal(last['zone.cell']?.number, 18);
assert.equal(last['zone.cell']?.x, 2.5 / 3);
assert.equal(last['zone.cell']?.y, 5.5 / 6);
assert.equal((copies[4] as Record<string, { on?: boolean }>)['zone.cell']?.on, true);
assert.equal((copies[7] as Record<string, { on?: boolean }>)['zone.cell']?.on, true);
assert.equal((copies[10] as Record<string, { on?: boolean }>)['zone.cell']?.on, true);

const named = expandRepeats(listed.items, { cells: '[2]', columns: '4' });
assert.equal(named.length, 8);
assert.equal((named[1] as Record<string, { number?: number; on?: boolean }>)['zone.cell']?.number, 2);
assert.equal((named[1] as Record<string, { on?: boolean }>)['zone.cell']?.on, true);

assert.deepEqual(parseNumbers('[5, 8, 11]'), [5, 8, 11]);
assert.equal(listToken([11, 5, 5, 8]), '[5, 8, 11]');

const resolved = resolveParams({
  entry: grid,
  library: names,
  callType: 'zone.grid-3x6',
  args: { cells: [5, 8, 11] }
});
assert.equal(resolved.cells, '[5, 8, 11]');

function sceneOf(cells: string) {
  return buildScene(readSchema(`version: fccn-schema:1
items:
  - pitch:
      - full
  - zone:
      - grid-3x6: { x: 34, y: 52, w: 30, h: 48${cells} }
`), names);
}

const empty = sceneOf('');
const emptySvg = renderSvg(empty, true);
assert.equal((emptySvg.match(/>1</g) || []).length >= 1, true);
assert.match(emptySvg, />18</);
assert.match(emptySvg, /data-element="zone.grid-3x6"/);
assert.match(emptySvg, /data-params="/);
assert.equal(emptySvg.includes('#facc15'), false);

const lit = sceneOf(', cells: [5, 8, 11, 99]');
const litSvg = renderSvg(lit, true);
assert.match(litSvg, /#facc15/);
assert.equal((litSvg.match(/#facc15/g) || []).length, 3);
assert.match(litSvg, /\[5, 8, 11, 99\]/);

const numbers = [...litSvg.matchAll(/>(\d+)</g)].map(item => Number(item[1])).filter(item => item >= 1 && item <= 18);
assert.deepEqual([...new Set(numbers)].sort((a, b) => a - b), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18]);

const cells = lit.zones.filter(zone => !zone.ref && zone.w > 0 && zone.w < 20);
assert.equal(cells.length, 18);
const bottom = cells.reduce((best, zone) => zone.y < best.y || (zone.y === best.y && zone.x < best.x) ? zone : best);
const top = cells.reduce((best, zone) => zone.y > best.y || (zone.y === best.y && zone.x > best.x) ? zone : best);
assert.ok(bottom.x < top.x);
assert.ok(bottom.y < top.y);

const written = writeArgToken(
  'version: fccn-schema:1\nitems:\n  - zone:\n      - grid-3x6: { x: 34, y: 52, w: 30, h: 48 }\n',
  'items/0/zone/0/grid-3x6',
  'cells',
  '[5, 8]'
);
assert.match(written, /cells: \[5, 8\]/);
const rewritten = writeArgToken(written, 'items/0/zone/0/grid-3x6', 'cells', '[5, 8, 11]');
assert.match(rewritten, /cells: \[5, 8, 11\]/);
assert.equal((rewritten.match(/cells:/g) || []).length, 1);

const plain: LibraryEntry | undefined = names.get('zone.grid-3');
assert.ok(plain);
const old = buildScene(readSchema(`version: fccn-schema:1
items:
  - pitch:
      - full
  - zone:
      - grid-3: { x: 34, y: 52, w: 30, h: 30 }
`), names);
assert.ok(old.zones.length >= 1);

console.log('scene repeat ok');
