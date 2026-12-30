import assert from 'node:assert/strict';
import { parse } from 'yaml';
import { curvePath } from '../trajectory';
import { pathAnchors, pathKind, setPathKind } from '../editor/pathEdit';
import { insertShape } from './assist';
import { groupBlocksUngroup, groupChildRefs, groupItems, itemAt, movePoint, paintShape, readShape, removeItem, removeItems, retagShape, shapeColor, ungroupItems, writeShape } from './edit';
import { formatSchema } from './format';
import { fitShape, moveShapeKnot, rotateShape, shapeKnots, translateShape } from '../editor/shapeModel';

const source = 'version: fccn-schema:1\nitems:\n  - equipement:\n      - ball: { x: 0, y: 0 }\n';
const next = insertShape(source, 'circle', [], { x: 1, y: 2 });
const doc = parse(next) as {
  items: [
    { equipement: Array<{ ball: { x: number; y: number } }> },
    { $draw: Array<{ circle: { x: number; y: number; r: number; fill: string; cx?: number } }> }
  ];
};
assert.equal(doc.items[0].equipement[0].ball.x, 0);
assert.equal(doc.items[1].$draw[0].circle.x, 1);
assert.equal(doc.items[1].$draw[0].circle.y, 2);
assert.equal(doc.items[1].$draw[0].circle.cx, undefined);
assert.equal(doc.items[1].$draw[0].circle.r, 0.6);
assert.equal(doc.items[1].$draw[0].circle.fill, '#f59e0b');
assert.match(next, /ball: \{ x: 0, y: 0 \}/);
assert.equal(next.includes('object:'), false);

const painted = paintShape(next, 'items/1/$draw/0/circle', 'fill', '#112233');
assert.equal(shapeColor(painted, 'items/1/$draw/0/circle', 'fill'), '#112233');
const fadedPaint = paintShape(painted, 'items/1/$draw/0/circle', 'fill', '#11223380');
assert.equal(shapeColor(fadedPaint, 'items/1/$draw/0/circle', 'fill'), '#11223380');
assert.match(painted, /ball: \{ x: 0, y: 0 \}/);
assert.equal(paintShape(painted, 'items/0/equipement/0/ball', 'fill', '#112233'), painted);

const rect = insertShape(source, 'rect', [], { x: -1, y: 0 });
const box = parse(rect) as { items: [unknown, { $draw: Array<{ rect: { x: number; y: number; width: number; height: number } }> }] };
assert.equal(box.items[1].$draw[0].rect.x, -1);
assert.equal(box.items[1].$draw[0].rect.y, 0);
assert.equal(box.items[1].$draw[0].rect.width, 1.2);
assert.equal(box.items[1].$draw[0].rect.height, 0.84);
const wideView = insertShape(source, 'circle', [], { x: 0, y: 0, span: 100 });
const grownCircle = parse(wideView) as { items: [unknown, { $draw: Array<{ circle: { x: number; y: number; r: number } }> }] };
assert.equal(grownCircle.items[1].$draw[0].circle.x, 0);
assert.equal(grownCircle.items[1].$draw[0].circle.y, 0);
assert.equal(grownCircle.items[1].$draw[0].circle.r, 6);

const kept = removeItem(painted, 'items/1/$draw/0/circle');
const after = parse(kept) as { items: Array<{ equipement?: Array<{ ball?: { x: number } }> }> };
assert.equal(after.items.length, 1);
assert.equal(after.items[0].equipement?.[0].ball?.x, 0);

const cleared = removeItem(source, 'items/0/equipement/0/ball');
assert.equal(cleared.includes('object:'), false);
assert.equal((parse(cleared) as { object?: unknown }).object, undefined);
assert.match(cleared, /^version: fccn-schema:1\n?$/);

const beside = 'version: fccn-schema:1\nitems:\n  - equipement:\n      - ball: { x: 0, y: 0 }\n  - pitch:\n      - rect\n';
const clearedBeside = removeItem(beside, 'items/0/equipement/0/ball');
assert.equal(clearedBeside.includes('object:'), false);
assert.match(clearedBeside, /pitch:/);
assert.equal((parse(clearedBeside) as { items: Array<{ pitch?: string[] }> }).items[0].pitch?.[0], 'rect');

const flow = 'version: fccn-schema:1\nitems:\n  - equipement:\n      - ball: { x: 1, y: 2 }\n';
const clearedFlow = removeItem(flow, 'items/0/equipement/0/ball');
assert.equal(clearedFlow.includes('object:'), false);
assert.equal((parse(clearedFlow) as { object?: unknown }).object, undefined);

const trio = 'version: fccn-schema:1\nitems:\n  - equipement:\n      - ball: { x: 0, y: 0 }\n  - $draw:\n      - circle: { cx: 0, cy: 0, r: 1 }\n      - rect: { x: 2, y: 2, width: 1, height: 1 }\n';
const dropped = removeItems(trio, ['items/0/equipement/0/ball', 'items/1/$draw/1/rect']);
const left = parse(dropped) as { items: Array<{ $draw?: Array<{ circle?: { r: number } }> }> };
assert.equal(left.items.length, 1);
assert.equal(left.items[0].$draw?.[0].circle?.r, 1);
const none = removeItems(trio, ['items/0/equipement/0/ball', 'items/1/$draw/0/circle', 'items/1/$draw/1/rect']);
assert.equal(none.includes('object:'), false);
assert.equal((parse(none) as { object?: unknown }).object, undefined);
assert.throws(() => insertShape(source, 'image', []), /forme inconnue/);

const onlyItems = 'version: fccn-schema:1\nitems:\n  - equipement:\n      - ball: { x: 0, y: 0 }\n';
const clearedItems = removeItem(onlyItems, 'items/0/equipement/0/ball');
assert.equal(clearedItems.includes('items:'), false);
assert.equal((parse(clearedItems) as { items?: unknown }).items, undefined);

const formatted = formatSchema(`version: fccn-schema:1
items:
  - equipement:
      - ball: { x: 0.318, y: 0.24 }
  - player:
      - { name: 1, team: blue, x: -0.073, y: -0.02 }
      - { name: 8, team: blue, p: { x: 3, y: 13.2 } }
  - $draw:
      - rect: { x: -0.6, y: -0.42, width: 1.2, height: 0.84, fill: "#f59e0b", stroke: "#b45309", stroke-width: 0.04 }
  - arrow:
      - run: { p: { x: 1, y: 2 }, to: { x: 4, y: 2 } }
`);
assert.match(formatted, /^items:/m);
assert.match(formatted, /- ball: \{ x: 0\.318, y: 0\.24 \}/);
assert.match(formatted, /- \{ name: 1, team: blue/);
assert.match(formatted, /- rect: \{/);
assert.match(formatted, /- run: \{ p: \{ x: 1, y: 2 \}, to: \{ x: 4, y: 2 \} \}/);
assert.match(formatted, /name: 8/);
assert.match(formatted, /p: \{ x: 3, y: 13\.2 \}/);
assert.equal(formatted.includes('object:'), false);
assert.equal(formatSchema(formatted), formatted);

const straight = insertShape(source, 'line', [], { x: 0, y: 0 });
const lineItem = parse(straight) as { items: [unknown, { $draw: Array<{ line: { x1: number; y1: number; x2: number; y2: number; stroke: string } }> }] };
assert.equal(typeof lineItem.items[1].$draw[0].line.x1, 'number');
assert.equal(typeof lineItem.items[1].$draw[0].line.x2, 'number');
assert.equal(lineItem.items[1].$draw[0].line.stroke, '#ffffff');
assert.equal(straight.includes('arrow:'), false);
assert.equal(straight.includes('head:'), false);

const curved = insertShape(source, 'path', [], { x: 0, y: 0 });
const pathItem = parse(curved) as { items: [unknown, { $draw: Array<{ path: { d: string; curve: string } }> }] };
assert.equal(pathItem.items[1].$draw[0].path.curve, 'smooth');
assert.equal(pathKind(pathItem.items[1].$draw[0].path.d, 'smooth'), 'smooth');
assert.match(pathItem.items[1].$draw[0].path.d, / C /);
assert.equal(pathAnchors(pathItem.items[1].$draw[0].path.d).length, 3);
assert.match(setPathKind(pathItem.items[1].$draw[0].path.d, 'line'), / L /);
assert.equal(pathItem.items[1].$draw[0].path.d, curvePath(pathAnchors(pathItem.items[1].$draw[0].path.d)));
const smoothKnots = shapeKnots('path', { d: pathItem.items[1].$draw[0].path.d, curve: 'smooth' });
assert.equal(smoothKnots.length, 3);
assert.equal(smoothKnots.every(knot => knot.role === 'anchor'), true);
const freeKnots = shapeKnots('path', { d: pathItem.items[1].$draw[0].path.d, curve: 'free' });
assert.equal(freeKnots.some(knot => knot.role === 'control'), true);
const shifted = moveShapeKnot('path', { d: pathItem.items[1].$draw[0].path.d, curve: 'smooth' }, 1, 1, 1);
assert.equal(shifted.curve, 'smooth');
assert.equal(shifted.d, curvePath(pathAnchors(shifted.d || '')));

const moved = translateShape('rect', { x: '0', y: '0', width: '2', height: '1' }, 0.5, -0.25);
assert.equal(moved.x, '0.5');
assert.equal(moved.y, '-0.25');
assert.equal(moved.width, '2');
const stretched = moveShapeKnot('rect', moved, 2, 3, 2);
assert.equal(stretched.width, '2.5');
assert.equal(stretched.height, '2.25');
const turned = rotateShape('rect', stretched, 90);
assert.match(turned.transform || '', /^rotate\(90 /);
assert.equal(translateShape('rect', moved, Number.NaN, 1).x, '0.5');
assert.equal(rotateShape('rect', moved, Number.NaN).transform, undefined);

const written = writeShape(next, 'items/1/$draw/0/circle', { ...readShape(next, 'items/1/$draw/0/circle')!.attrs, cx: '1.5', cy: '2' });
assert.equal(readShape(written, 'items/1/$draw/0/circle')?.attrs.cx, '1.5');
assert.match(written, /x: 1\.5/);
assert.equal(written.includes('cx:'), false);
assert.match(written, /ball: \{ x: 0, y: 0 \}/);
const roundTrip = readShape(rect, 'items/1/$draw/0/rect')!.attrs;
assert.equal(roundTrip.x, '-1.6');
assert.equal(roundTrip.y, '-0.42');
const restored = parse(writeShape(rect, 'items/1/$draw/0/rect', roundTrip)) as { items: [unknown, { $draw: Array<{ rect: { x: number; y: number } }> }] };
assert.equal(restored.items[1].$draw[0].rect.x, -1);
assert.equal(restored.items[1].$draw[0].rect.y, 0);

const wide = fitShape('circle', { cx: '0', cy: '0', r: '1', fill: '#fff' }, -1, -1, 2, 1);
assert.equal(wide.tag, 'ellipse');
assert.equal(wide.attrs.rx, '2');
assert.equal(wide.attrs.ry, '1');
assert.equal(wide.attrs.fill, '#fff');
assert.equal(wide.attrs.r, undefined);
const grown = fitShape('rect', { x: '0', y: '0', width: '2', height: '1' }, 0, 0, 1.5, 2);
assert.equal(grown.tag, 'rect');
assert.equal(grown.attrs.width, '3');
assert.equal(grown.attrs.height, '2');
const turnedBox = rotateShape('rect', { x: '0', y: '0', width: '2', height: '1' }, 90);
const along = fitShape('rect', turnedBox, 0, 0.5, 2, 1);
assert.equal(along.attrs.width, '4');
assert.equal(along.attrs.height, '1');
assert.equal(along.attrs.x, '-1');
assert.equal(along.attrs.y, '1');
assert.equal(along.attrs.transform, 'rotate(90 1 1.5)');

const retagged = retagShape('version: fccn-schema:1\nitems:\n  - $draw:\n      - circle: { cx: 0, cy: 0, r: 1, fill: "#fff" }\n', 'items/0/$draw/0/circle', 'ellipse', wide.attrs);
assert.equal(retagged.ref, 'items/0/$draw/0/ellipse');
assert.match(retagged.source, /ellipse:/);
assert.equal(retagged.source.includes('r:'), false);
assert.equal((parse(retagged.source) as { items: Array<{ $draw: Array<{ ellipse: { rx: number; fill: string } }> }> }).items[0].$draw[0].ellipse.fill, '#fff');

const caption = 'version: fccn-schema:1\nitems:\n  - $draw:\n      - text: { x: 1, y: 2, value: "longueur double", fill: "#ffffff" }\n';
const keptText = retagShape(caption, 'items/0/$draw/0/text', 'text', { x: '3', y: '2', fill: '#ffffff' });
assert.equal((parse(keptText.source) as { items: Array<{ $draw: Array<{ text: { value: string; x: number } }> }> }).items[0].$draw[0].text.value, 'longueur double');
assert.equal((parse(keptText.source) as { items: Array<{ $draw: Array<{ text: { x: number } }> }> }).items[0].$draw[0].text.x, 3);

const pair = 'version: fccn-schema:1\nitems:\n  - player:\n      - { name: 2, x: 1, y: 2 }\n      - { name: 3, x: 4, y: 5 }\n  - equipement:\n      - cone: { x: 9, y: 9 }\n';
const grouped = groupItems(pair, ['items/0/player/0', 'items/0/player/1']);
assert.ok(grouped);
assert.equal(grouped.ref, 'items/1/$group/0');
assert.deepEqual(groupChildRefs(grouped.source, grouped.ref), ['items/1/player/0', 'items/1/player/1']);
assert.match(grouped.source, /cone: \{ x: 9, y: 9 \}/);
const same = ungroupItems(grouped.source, grouped.ref, {
  group: { x: 0, y: 0, w: 10, h: 10 },
  parent: { x: 0, y: 0, w: 10, h: 10 }
});
assert.ok(same);
const opened = parse(same) as {
  items: Array<{ equipement?: Array<{ cone?: { x: number } }>; player?: Array<{ x: number; y: number }> }>;
};
const players = opened.items.find(item => item.player)?.player || [];
assert.equal(players[0]?.x, 1);
assert.equal(players[0]?.y, 2);
assert.equal(players[1]?.x, 4);
assert.equal(opened.items.find(item => item.equipement)?.equipement?.[0].cone?.x, 9);

const boxed = 'version: fccn-schema:1\nitems:\n  - $group:\n      - x: 3\n        y: 4\n        items:\n          - player:\n              - { name: 2, x: 1, y: 2 }\n          - zone:\n              - rect: { title: duo }\n';
const cursor = boxed.indexOf('name: 2');
assert.equal(itemAt(boxed, cursor), 'items/0/$group/0/items/0/player/0');
const lifted = ungroupItems(boxed, 'items/0/$group/0', {
  group: { x: 10, y: 20, w: 40, h: 10 },
  parent: { x: 0, y: 0, w: 80, h: 40 }
});
assert.ok(lifted);
const flat = parse(lifted) as {
  items: Array<{ player?: Array<{ x: number; y: number }>; zone?: Array<{ rect: { x: number; y: number; w: number; h: number } }> }>;
};
assert.equal(flat.items.find(item => item.player)?.player?.[0].x, 4);
assert.equal(flat.items.find(item => item.player)?.player?.[0].y, 6);
const zone = flat.items.find(item => item.zone)?.zone?.[0].rect;
assert.equal(zone?.x, 0.375);
assert.equal(zone?.y, 0.625);
assert.equal(zone?.w, 0.5);
assert.equal(zone?.h, 0.25);

const doubled = 'version: fccn-schema:1\nitems:\n  - pitch:\n      - full\n  - $group:\n      - items:\n          - pitch:\n              - half-attack\n';
assert.equal(groupBlocksUngroup(doubled, 'items/1/$group/0'), true);
assert.equal(ungroupItems(doubled, 'items/1/$group/0', {
  group: { x: 0, y: 0, w: 1, h: 1 },
  parent: { x: 0, y: 0, w: 1, h: 1 }
}), null);

const bare = 'version: fccn-schema:1\nitems:\n  - $group:\n      - x: 2\n        y: 3\n        items:\n          - pitch:\n              - half-attack\n';
const shiftedGroup = movePoint(bare, 'items/0/$group/0', 8, 9);
assert.match(shiftedGroup, /x: 8/);
assert.match(shiftedGroup, /y: 9/);
assert.match(shiftedGroup, /half-attack/);

console.log('draw ok');
