import assert from 'node:assert/strict';
import { categoryEntries, componentCategories, folderPrefix, paletteReordered, paletteWithOrder } from './componentCatalog';
import type { LibraryItem } from './catalog';
import type { LibraryEntry } from '$lib/schema/types';
import type { ToolbarCategory } from '$lib/schema/viewStyles';

const items: LibraryItem[] = [
  { path: 'components/equipment', name: 'equipment', kind: 'folder' },
  { path: 'components/arrows', name: 'arrows', kind: 'folder' },
  { path: 'components/bandes', name: 'bandes', kind: 'folder' }
];
const palette: ToolbarCategory[] = [
  { name: 'Tracés', prefix: 'arrow', items: [] },
  { name: 'Matériel', prefix: 'equipement', items: [] }
];

assert.equal(folderPrefix('equipment'), 'equipement');
assert.deepEqual(componentCategories(items, palette).map(item => item.folder), ['arrows', 'equipment', 'bandes']);
assert.deepEqual(componentCategories(items, palette).map(item => item.name), ['Tracés', 'Matériel', 'Bandes']);
assert.deepEqual(paletteReordered(palette, ['equipement', 'arrow']).map(item => item.prefix), ['equipement', 'arrow']);

const library: LibraryEntry[] = [
  { id: 'equipement.plot', name: 'plot', type: 'equipement', file: 'components/equipment/plot.yaml', dir: 'components/equipment', doc: {}, svgs: [] },
  { id: 'equipement.ball', name: 'ball', type: 'equipement', file: 'components/equipment/ball.yaml', dir: 'components/equipment', doc: {}, svgs: [] }
];
assert.deepEqual(categoryEntries('equipment', library, palette).map(item => item.id), ['equipement.ball', 'equipement.plot']);
const ordered = paletteWithOrder(palette, 'equipement', ['equipement.plot', 'equipement.ball']);
assert.deepEqual(categoryEntries('equipment', library, ordered).map(item => item.id), ['equipement.plot', 'equipement.ball']);

console.log('component catalog ok');
