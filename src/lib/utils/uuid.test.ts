import assert from 'node:assert/strict';
import { isUuid, newUuid } from './uuid';

const first = newUuid();
const second = newUuid();
assert.equal(isUuid(first), true);
assert.equal(isUuid(second), true);
assert.notEqual(first, second);

const original = globalThis.crypto.randomUUID;
Object.defineProperty(globalThis.crypto, 'randomUUID', { configurable: true, value: undefined });
try {
  const fallback = newUuid();
  assert.equal(isUuid(fallback), true);
} finally {
  Object.defineProperty(globalThis.crypto, 'randomUUID', { configurable: true, value: original });
}

console.log('uuid ok');
