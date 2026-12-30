import assert from 'node:assert/strict';
import { canonicalColor, joinColor, parseColorText, splitColor, transparencyOf } from './color';

assert.deepEqual(splitColor('#2563eb'), { hex: '#2563eb', alpha: 1 });
assert.equal(joinColor('#2563eb', 1), '#2563eb');
assert.equal(joinColor('#2563eb', 0.5), '#2563eb80');
assert.equal(splitColor('#2563eb80').alpha, 128 / 255);
assert.equal(transparencyOf('#2563eb'), 0);
assert.equal(transparencyOf('#2563eb00'), 100);
assert.equal(joinColor('#abc', 1), '#aabbcc');
assert.equal(canonicalColor('#72A65399'), '#72a65399');
assert.equal(canonicalColor('#abc'), '#aabbcc');
assert.equal(canonicalColor('rouge'), null);
assert.equal(joinColor('#72a65399', 0.6), '#72a65399');
assert.equal(parseColorText('  #72A65399  '), '#72a65399');
assert.equal(parseColorText('2563eb'), '#2563eb');
assert.equal(parseColorText('rouge'), null);
assert.equal(parseColorText('#12'), null);

console.log('color ok');
