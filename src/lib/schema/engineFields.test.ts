import assert from 'node:assert/strict';
import { ENGINE_PATHS } from './layout';
import { ENGINE_FIELDS, engineCategories } from './engineFields';

assert.equal(ENGINE_FIELDS.length, ENGINE_PATHS.length);
for (const row of ENGINE_PATHS) {
  const field = ENGINE_FIELDS.find(item => item.path === `${row.category}.${row.field}`);
  assert.ok(field, row.field);
  assert.equal(field?.internal, row.internal);
  assert.equal(field?.overridable, row.overridable);
  assert.ok(field?.label);
  assert.ok(field?.categoryLabel);
}
const names = engineCategories().map(group => group.id);
assert.deepEqual(names, ['insert', 'size', 'real', 'drawing', 'field', 'layout', 'layer', 'render', 'action', 'view', 'display', 'preview', 'block']);
console.log('engine fields ok');
