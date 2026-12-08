import assert from 'node:assert/strict';
import { callPreview, elementScene, thumbSvg } from './scene';
import type { LibraryEntry, SchemaDoc } from './types';

const grass = '<rect width="68" height="52.5" fill="{{fill|#2b6b39}}"/><line x1="0" y1="0" x2="68" y2="0" stroke="#ffffff"/>';

function pitch(id: string, doc: SchemaDoc, markup = ''): LibraryEntry {
  return {
    id,
    name: id,
    type: 'pitch',
    dir: 'elements/pitches',
    file: `${id}.yaml`,
    doc: { ...doc, id, type: 'pitch' },
    svgs: markup ? [{ when: {}, markup, viewBox: '0 0 68 52.5' }] : []
  };
}

const half = pitch('pitch.half', {
  frame: true,
  box: 'full',
  insert: 'field',
  width: 68,
  length: 52.5,
  parameters: [{ lines: 8 }, { stripe: '#111111' }, { shade: '#222222' }]
}, grass);

const plain = pitch('pitch.plain', {
  frame: true,
  box: 'full',
  insert: 'field',
  width: 68,
  length: 52.5,
  parameters: [{ lines: 0 }]
}, grass);

const full = pitch('pitch.full', {
  frame: true,
  box: 'full',
  insert: 'field',
  width: 68,
  length: 105,
  parameters: [{ lines: 4 }, { stripe: '#72a653' }, { shade: '#5e9d44' }],
  items: [{ 'pitch.half': { x: 0, y: 0 } }]
});

function draw(id: string, entry: LibraryEntry, extra: LibraryEntry[] = []): string {
  return elementScene(
    { id: 'sample', type: 'sample', items: [id] } as SchemaDoc,
    new Map([[entry.id, entry], ...extra.map(item => [item.id, item] as const)])
  );
}

const bands = draw('pitch.half', half);
const fills = [...bands.matchAll(/data-stripe="1"[^>]*fill="(#[0-9a-fA-F]+)"/g)].map(match => match[1]);
assert.deepEqual(fills, ['#111111', '#222222', '#111111', '#222222', '#111111', '#222222', '#111111', '#222222']);
assert.match(bands, /fill="none"/);
assert.match(bands, /stroke="#ffffff"/);
assert.match(bands, /data-ground="#111111"/);
assert.match(thumbSvg(bands), /data-ground="#111111"/);
assert.doesNotMatch(thumbSvg(bands), /fc-ground/);
const thumb = callPreview('pitch.half', {}, new Map([[half.id, half]]));
assert.match(thumb, /data-ground="#111111"/);
assert.doesNotMatch(thumb, /fc-ground/);

const solid = draw('pitch.plain', plain);
assert.equal(solid.includes('data-stripe'), false);
assert.match(solid, /fill="#2b6b39"/);
assert.match(solid, /data-ground="#2b6b39"/);

const khaki = pitch('pitch.half', { ...half.doc, around: '#6d7e50' }, grass);
const ring = draw('pitch.half', khaki);
assert.match(ring, /data-ground="#6d7e50"/);
assert.match(ring, /fill="#111111"/);
const turned = pitch('pitch.attack', { items: [{ 'pitch.half': { mirror: true } }] });
const mirrored = draw('pitch.attack', turned, [khaki]);
assert.match(mirrored, /data-ground="#6d7e50"/);

const once = draw('pitch.full', full, [half]);
assert.equal(once.match(/data-stripe="1"/g)?.length, 4);
assert.ok(once.indexOf('stroke="#ffffff"') > once.indexOf('data-stripes'), 'les lignes passent au-dessus des bandes');
assert.match(once, /fill="#72a653"/);
assert.match(once, /fill="#5e9d44"/);
assert.match(once, /data-ground="#72a653"/);
assert.doesNotMatch(once, /fill="#111111"/);

const alone = elementScene(half.doc, new Map([[half.id, half]]));
assert.match(alone, /data-stripe="1"/);

const tinted = callPreview('pitch.half', { lines: 2, stripe: '#abcdef', shade: '#123456' }, new Map([[half.id, half]]));
assert.match(tinted, /#abcdef/);
assert.match(tinted, /#123456/);

const coat = pitch('pitch.plain', {
  ...plain.doc,
  parameters: [{ lines: 0 }, { stripe: '#111111' }, { shade: '#222222' }]
}, grass);
const styled = elementScene(
  { id: 'sample', type: 'sample', items: ['pitch.plain'] } as SchemaDoc,
  new Map([[coat.id, coat]]),
  0, 0, false,
  { pitch: { styled: '1', around: '#d5ecc4', stripe: '#9ed67a', shade: '#86c765', lines: '0', ink: '#ffffff' } }
);
assert.match(styled, /data-ground="#d5ecc4"/);
assert.match(styled, /fill="#9ed67a"/);

const kept = elementScene(
  { id: 'sample', type: 'sample', around: '#112233', items: ['pitch.plain'] } as SchemaDoc,
  new Map([[coat.id, coat]]),
  0, 0, false,
  { pitch: { styled: '1', around: '#d5ecc4', stripe: '#9ed67a', shade: '#86c765', lines: '4', ink: '#ffffff' } }
);
assert.match(kept, /data-ground="#112233"/);

const board = elementScene(
  { ...coat.doc, around: '#6d7e50' },
  new Map([[coat.id, { ...coat, doc: { ...coat.doc, around: '#6d7e50' } }]]),
  0, 0, false,
  { pitch: { styled: '1', around: '#d5ecc4', stripe: '#9ed67a', shade: '#86c765', lines: '0', ink: '#ffffff' } }
);
assert.match(board, /data-ground="#d5ecc4"/);

console.log('stripes ok');
