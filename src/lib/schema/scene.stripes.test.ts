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

const attack = pitch('pitch.attack', {
  frame: true,
  box: 'full',
  insert: 'field',
  'inherit-origin': true,
  width: 68,
  length: 52.5,
  origin: { x: 34, y: 52.5 },
  parameters: [{ lines: 8 }, { stripe: '#111111' }, { shade: '#222222' }]
}, grass);

function draw(id: string, entry: LibraryEntry, extra: LibraryEntry[] = []): string {
  return elementScene(
    { id: 'sample', type: 'sample', items: [id] } as SchemaDoc,
    new Map([[entry.id, entry], ...extra.map(item => [item.id, item] as const)])
  );
}

function stripes(svg: string): Array<{ y: number; h: number; fill: string }> {
  return [...svg.matchAll(/data-stripe="1"[^>]*y="([^"]+)"[^>]*height="([^"]+)"[^>]*fill="([^"]+)"/g)].map(match => ({
    y: Number(match[1]),
    h: Number(match[2]),
    fill: match[3]
  }));
}

const bands = draw('pitch.half', half);
const fills = stripes(bands).map(item => item.fill);
assert.deepEqual(fills, ['#111111', '#222222', '#111111', '#222222']);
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
const turned = pitch('pitch.attack', {
  frame: true,
  box: 'full',
  insert: 'field',
  width: 68,
  length: 52.5,
  around: '#6d7e50',
  parameters: [{ lines: 8 }, { stripe: '#111111' }, { shade: '#222222' }]
}, grass);
const mirrored = elementScene(turned.doc, new Map([[turned.id, turned]]));
assert.match(mirrored, /data-ground="#6d7e50"/);

const once = draw('pitch.full', full, [half]);
assert.equal(once.match(/data-stripe="1"/g)?.length, 4);
assert.ok(once.indexOf('stroke="#ffffff"') > once.indexOf('data-stripes'), 'les lignes passent au-dessus des bandes');
assert.match(once, /fill="#72a653"/);
assert.match(once, /fill="#5e9d44"/);
assert.match(once, /data-ground="#72a653"/);
assert.doesNotMatch(once, /fill="#111111"/);

const ranked = elementScene(
  { id: 'sample', type: 'sample', items: [{ 'pitch.full': { 'z-index': 1 } }] } as SchemaDoc,
  new Map([[full.id, full], [half.id, half]])
);
assert.ok(ranked.indexOf('stroke="#ffffff"') > ranked.indexOf('data-stripes'), 'les lignes du demi-terrain restent au-dessus des bandes');

const alone = elementScene(half.doc, new Map([[half.id, half]]));
assert.match(alone, /data-stripe="1"/);

const half13 = pitch('pitch.half', {
  ...half.doc,
  parameters: [{ lines: 13 }, { stripe: '#111111' }, { shade: '#222222' }]
}, grass);
const partial = draw('pitch.half', half13);
const partialRects = stripes(partial);
assert.equal(partialRects.length, 7);
assert.ok(Math.abs(partialRects[0].h - 105 / 13) < 0.02, `bande pleine ${partialRects[0].h}`);
assert.ok(Math.abs(partialRects[6].h - 105 / 26) < 0.02, `demi-bande ${partialRects[6].h}`);
assert.equal(partialRects[0].fill, '#111111');
assert.ok(partialRects[6].y < partialRects[0].y, 'la demi-bande est côté ligne médiane');

const attack13 = pitch('pitch.attack', {
  ...attack.doc,
  parameters: [{ lines: 13 }, { stripe: '#111111' }, { shade: '#222222' }]
});
const attackPartial = stripes(elementScene(attack13.doc, new Map([[attack13.id, attack13]])));
assert.equal(attackPartial.length, 7);
assert.ok(Math.abs(attackPartial[0].h - 105 / 26) < 0.02, `demi-bande attaque ${attackPartial[0].h}`);
assert.ok(Math.abs(attackPartial[6].h - 105 / 13) < 0.02, `bande pleine attaque ${attackPartial[6].h}`);
assert.equal(attackPartial[6].fill, '#111111', 'le but attaque a la même couleur que le but défense avec 13');
assert.ok(attackPartial[0].y < attackPartial[6].y, 'la demi-bande attaque est côté ligne médiane');

const half12 = pitch('pitch.half', {
  ...half.doc,
  parameters: [{ lines: 12 }, { stripe: '#111111' }, { shade: '#222222' }]
}, grass);
const attack12 = pitch('pitch.attack', {
  ...attack.doc,
  parameters: [{ lines: 12 }, { stripe: '#111111' }, { shade: '#222222' }]
});
const defense12 = stripes(draw('pitch.half', half12));
const attackBands12 = stripes(elementScene(attack12.doc, new Map([[attack12.id, attack12]])));
assert.equal(defense12.length, 6);
assert.equal(attackBands12.length, 6);
assert.equal(defense12[0].fill, '#111111');
assert.equal(attackBands12[5].fill, '#222222');
assert.notEqual(defense12[0].fill, attackBands12[5].fill);

const full13 = pitch('pitch.full', {
  ...full.doc,
  parameters: [{ lines: 13 }, { stripe: '#72a653' }, { shade: '#5e9d44' }]
});
const full13Rects = stripes(draw('pitch.full', full13, [half]));
assert.equal(full13Rects.length, 13);
assert.equal(full13Rects[0].fill, full13Rects[12].fill);

const full12 = pitch('pitch.full', {
  ...full.doc,
  parameters: [{ lines: 12 }, { stripe: '#72a653' }, { shade: '#5e9d44' }]
});
const full12Rects = stripes(draw('pitch.full', full12, [half]));
assert.equal(full12Rects.length, 12);
assert.notEqual(full12Rects[0].fill, full12Rects[11].fill);

const tinted = callPreview('pitch.half', { lines: 4, stripe: '#abcdef', shade: '#123456' }, new Map([[half.id, half]]));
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

const fromSettings = pitch('pitch.half', {
  ...half.doc,
  parameters: [{ lines: 8 }, { stripe: '#111111' }, { shade: '#222222' }]
}, grass);
const settingsBands = stripes(elementScene(
  { id: 'sample', type: 'sample', items: ['pitch.half'] } as SchemaDoc,
  new Map([[fromSettings.id, fromSettings]]),
  0, 0, false,
  { pitch: { styled: '1', around: '#6d7e50', stripe: '#111111', shade: '#222222', lines: '12', ink: '#ffffff' } }
));
assert.equal(settingsBands.length, 6);

const board = elementScene(
  { ...coat.doc, around: '#6d7e50' },
  new Map([[coat.id, { ...coat, doc: { ...coat.doc, around: '#6d7e50' } }]]),
  0, 0, false,
  { pitch: { styled: '1', around: '#d5ecc4', stripe: '#9ed67a', shade: '#86c765', lines: '0', ink: '#ffffff' } }
);
assert.match(board, /data-ground="#d5ecc4"/);

console.log('stripes ok');
