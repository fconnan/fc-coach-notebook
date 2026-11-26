import assert from 'node:assert/strict';
import { paintArrow } from './arrowPaint';

const svg = `<svg><defs><marker id="filled" orient="auto-start-reverse"></marker></defs><path data-track="1" marker-end="url(#filled)" d="M 0 0 L 1 0"/></svg>`;

const end = paintArrow(svg, 'M 0 0 L 4 0', { head: 'end' });
assert.match(end, /marker-end="url\(#arrow\d+-filled\)"/);
assert.equal(/marker-start=/.test(end), false);

const both = paintArrow(svg, 'M 0 0 L 4 0', { head: 'both' });
assert.match(both, /marker-start="url\(#arrow\d+-filled\)"/);
assert.match(both, /marker-end="url\(#arrow\d+-filled\)"/);

const none = paintArrow(svg, 'M 0 0 L 4 0', { head: 'none' });
assert.equal(/marker-start=/.test(none), false);
assert.equal(/marker-end=/.test(none), false);

const start = paintArrow(svg, 'M 0 0 L 4 0', { head: 'start' });
assert.match(start, /marker-start=/);
assert.equal(/marker-end=/.test(start), false);

console.log('arrow head ok');
