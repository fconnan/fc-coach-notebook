import { elementScene } from '../src/lib/schema/scene';

const cell = {
  id: 'zone.rect', name: 'rect', type: 'zone', dir: 'elements/zones', file: 'zone.rect.yaml',
  doc: { fill: 'parent', box: 'full', wash: true, id: 'zone.rect', type: 'zone' },
  svgs: [{ when: {}, markup: '<rect width="100%" height="100%"/>', viewBox: '0 0 100 100' }]
};
const columns = {
  id: 'zone.columns', name: 'columns', type: 'zone', dir: 'elements/zones', file: 'zone.columns.yaml',
  doc: {
    fill: 'parent', box: 'full', wash: true, id: 'zone.columns', type: 'zone',
    items: [{ 'zone.rect': { x: 0, y: 0, w: 0.5, h: 1 } }, { 'zone.rect': { x: 0.5, y: 0, w: 0.5, h: 1 } }]
  },
  svgs: []
};
const library = new Map([[columns.id, columns], [cell.id, cell]]);
const grid = elementScene({ id: 'sample.zones', type: 'sample', items: ['zone.columns'] }, library, 0, 0, true);
console.log(grid);
