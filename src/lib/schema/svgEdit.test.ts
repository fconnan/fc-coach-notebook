import assert from 'node:assert/strict';
import { moveTag, removeAttr, setAttr } from './svgEdit';

const source = '<svg viewBox="0 0 10 10"><rect id="a" x="1" fill="#fff"/><circle id="b" cx="2" cy="2" r="1"/></svg>';
const cleared = removeAttr(source, 0, 'fill');
assert.equal(cleared.includes('fill='), false);
assert.match(cleared, /id="a"/);
const moved = moveTag(setAttr(source, 1, 'fill', '#000'), 1, -1);
assert.ok(moved.indexOf('<circle') < moved.indexOf('<rect'));
console.log('svg edit ok');
