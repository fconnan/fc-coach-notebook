import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { sheetLegend } from './legend';
import { readSheetMap } from './map';

const legend = sheetLegend({
  players: [
    { team: 'blue', svg: '<circle fill="#2563eb"/>' },
    { team: 'blue', params: { color: '#2563eb' } },
    { team: 'red', svg: '<circle fill="#dc2626"/>' }
  ],
  marks: [
    { element: 'object.cone', svg: '<svg viewBox="0 0 1 1"><polygon fill="#f59e0b"/></svg>' },
    { element: 'object.cone', svg: '<svg viewBox="0 0 1 1"><polygon fill="#f59e0b"/></svg>' },
    { element: 'pitch.full', svg: '<svg viewBox="0 0 2 1"></svg>' }
  ],
  balls: [{ svg: '<svg viewBox="-1 -1 2 2"><circle id="ball" fill="url(#ball)"/></svg>' }],
  arrows: [
    { kind: 'run', svg: '<path/>', dash: '0.7 0.45', ink: '#111827', head: 'end' },
    { kind: 'run', svg: '<path/>', dash: '0.7 0.45', ink: '#111827', head: 'end' },
    { kind: 'dribble', svg: '<path/>', motif: 'sine', ink: '#111827' },
    { kind: 'pass', svg: '<path/>', ink: '#111827', head: 'end' },
    { kind: 'shoot', svg: '<path/>', ink: '#111827', width: 0.16, head: 'end' },
    { kind: 'run', arrow: 'none' }
  ]
});

assert.equal(legend.teams.length, 2);
assert.match(legend.teams[0], /#2563eb/);
assert.match(legend.teams[0], />2</);
assert.match(legend.teams[1], /#dc2626/);
assert.match(legend.teams[1], />1</);
const paintedBlack = sheetLegend({
  players: [{ team: 'blue', params: { color: 'black' }, svg: '<circle id="body" fill="#111827"/>' }]
});
assert.match(paintedBlack.teams[0], /#2563eb/);
assert.equal(legend.materials.length, 2);
assert.match(legend.materials[0], />2</);
assert.match(legend.materials[0], /<g transform=/);
assert.match(legend.materials[0], /polygon/);
assert.equal((legend.materials[0].match(/<svg/g) || []).length, 1);
const cone = sheetLegend({
  marks: [{
    element: 'object.cone',
    viewBox: '-0.5 -1.08 1 1.16',
    svg: '<polygon points="-0.35,0 0.35,0 0,-0.95" fill="#f59e0b" stroke="#b45309" stroke-width="0.06"/>'
  }]
});
assert.match(cone.materials[0], /translate\(0\.500 1\.080\)/);
assert.match(cone.materials[0], /#f59e0b/);
assert.match(legend.materials[1], /id="m\d+ball"/);
const ballIcon = sheetLegend({
  balls: [{ svg: readFileSync(path.resolve('data/components/equipment/ball.svg'), 'utf8') }]
}).materials[0];
const panels = ballIcon.match(/id="(m\d+)ball-panels"/)?.[1];
assert.ok(panels);
assert.match(ballIcon, new RegExp(`href="#${panels}ball-panels"`));
assert.match(ballIcon, new RegExp(`url\\(#${panels}ball-clip\\)`));
assert.match(legend.arrows[0], /stroke-dasharray/);
assert.match(legend.arrows[1], /L 6\.2/);
assert.match(legend.arrows[2], /translate\(0 24\)/);
assert.match(legend.html, /Effectif/);
assert.match(legend.html, /Matériels/);
assert.match(legend.html, /Tir ou passe/);
assert.equal(sheetLegend({}).html, '');

const map = readSheetMap(readFileSync(path.resolve('data/templates/ods/bmf.yaml'), 'utf8'));
assert.deepEqual(map.legend?.teams, ['K7', 'M7', 'O7', 'K8', 'M8', 'O8']);
assert.deepEqual(map.legend?.materials, ['Q7', 'S7', 'U7', 'Q8', 'S8', 'U8']);
assert.deepEqual(map.legend?.arrows, ['Z6', 'Z7', 'Z8']);
assert.equal(map.blocks.cells.some(cell => cell.value === 'moving'), false);

console.log('legend ok');
