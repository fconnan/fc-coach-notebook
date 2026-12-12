import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fillTemplate } from './template';
import { readSheetMap } from './map';
import { parseAddress } from '../ods/sheet';
import { markdownSections, seasonCategory, sessionFields } from '../workspace/sheetFields';
import { parseExerciseDocument } from '../workspace/exerciseFile';

const escaped = fillTemplate('<p>{{title}}</p>', { title: 'A < B & C' });
assert.equal(escaped, '<p>A &lt; B &amp; C</p>');
assert.equal(fillTemplate('{{{title}}}', { title: '<em>oui</em>' }), '<em>oui</em>');

const repeated = fillTemplate('{{#exercises}}[{{name}}]{{/exercises}}', {
  exercises: [{ name: 'Un' }, { name: 'Deux' }]
});
assert.equal(repeated, '[Un][Deux]');
assert.equal(fillTemplate('{{#exercises}}x{{/exercises}}', { exercises: [] }), '');
assert.equal(fillTemplate('{{^note}}vide{{/note}}', { note: '' }), 'vide');
assert.equal(fillTemplate('{{^note}}vide{{/note}}', { note: 'déjà' }), '');
assert.equal(fillTemplate('{{#moving}}X{{/moving}}{{^moving}}—{{/moving}}', { moving: 'course' }), 'X');
const portrait = fillTemplate('<html class="{{orientation}}"><b class="{{#portrait}}on{{/portrait}}" aria-pressed="{{#portrait}}true{{/portrait}}{{^portrait}}false{{/portrait}}">', {
  orientation: 'portrait',
  portrait: true,
  landscape: false
});
assert.equal(portrait, '<html class="portrait"><b class="on" aria-pressed="true">');
const landscape = fillTemplate('<b class="{{#landscape}}on{{/landscape}}" aria-pressed="{{#landscape}}true{{/landscape}}{{^landscape}}false{{/landscape}}">', {
  landscape: true,
  portrait: false
});
assert.equal(landscape, '<b class="on" aria-pressed="true">');
assert.equal(fillTemplate('{{#moving}}X{{/moving}}{{^moving}}—{{/moving}}', { moving: '' }), '—');
assert.equal(fillTemplate('{{#items}}{{label}}{{/items}}', { items: [{ label: 'a' }, { label: 'b' }] }), 'ab');
const sheet = fillTemplate('<body data-sheet="{{sheet}}">{{#exercises}}<article data-id="{{id}}"></article>{{/exercises}}', {
  sheet: 'session-1',
  exercises: [{ id: 'ex-1' }, { id: 'ex-2' }]
});
assert.equal(sheet, '<body data-sheet="session-1"><article data-id="ex-1"></article><article data-id="ex-2"></article>');
const bmf = readFileSync(path.resolve('data/templates/html/bmf.html'), 'utf8');
assert.match(bmf, /data-sheet="\{\{sheet\}\}"/);
assert.match(bmf, /data-id="\{\{id\}\}"/);
assert.match(bmf, /sessionStorage/);
assert.match(bmf, /bmf-turn:/);
assert.match(bmf, /Tourner le terrain/);
assert.match(bmf, /\{\{#bilan\}\}/);
assert.match(bmf, /\{\{title\}\}/);
assert.match(bmf, /\{\{\{html\}\}\}/);
assert.equal(bmf.includes("Évaluation de l'entraînement"), false);

const map = readSheetMap(readFileSync(path.resolve('data/templates/ods/bmf.yaml'), 'utf8'));
assert.equal(map.sheet, 'S1');
assert.equal(map.blocks.first, 4);
assert.equal(map.blocks.step, 23);
assert.equal(map.blocks.count, 4);
assert.deepEqual(parseAddress('G1'), { row: 0, col: 6 });
assert.deepEqual(parseAddress('X1'), { row: 0, col: 23 });
assert.deepEqual(parseAddress('A97'), { row: 96, col: 0 });
assert.deepEqual(parseAddress('W97'), { row: 96, col: 22 });
assert.deepEqual(parseAddress('K9'), { row: 8, col: 10 });
assert.deepEqual(parseAddress('AA7'), { row: 6, col: 26 });
assert.deepEqual(parseAddress('Z7'), { row: 6, col: 25 });
const kind = map.blocks.cells.find(cell => cell.value === 'kind');
assert.ok(kind);
const shifted = parseAddress(kind.at);
assert.equal(shifted.row + map.blocks.step, parseAddress('A7').row + 23);

const session = sessionFields(`# Conserver

- Phase : Offensive
- Principe : Conserver pour progresser
- Moyens : Passe avant

## Évaluation de l'entraînement

Le thème est passé.

## Observations - remédiations

Revoir la première touche.
`);
assert.equal(session.name, 'Conserver');
assert.equal(session.phase, 'Offensive');
assert.equal(session.principle, 'Conserver pour progresser');
assert.equal(session.means, 'Passe avant');
assert.equal(session.evaluation, 'Le thème est passé.');
assert.equal(session.observations, 'Revoir la première touche.');
const sections = markdownSections(`# Conserver

## Évaluation de l'entraînement

Le thème est passé.

## Observations - remédiations

Revoir la première touche.
`);
assert.equal(sections[0]?.title, "Évaluation de l'entraînement");
assert.equal(sections[0]?.body, 'Le thème est passé.');
assert.equal(sections[1]?.title, 'Observations - remédiations');
assert.equal(sections[1]?.body, 'Revoir la première touche.');
assert.equal(seasonCategory('# Saison\n\n- Catégorie : U14\n'), 'U14');
assert.equal(seasonCategory('# Saison\n'), '');

const exercise = parseExerciseDocument(`# Jeu

- Procédé: Jeu
- Déplacement: course
- Conduite:
- Tir ou passe: frappe
`);
assert.equal(exercise.drill.moving, 'course');
assert.equal(exercise.drill.dribbling, '');
assert.equal(exercise.drill.finishing, 'frappe');
assert.equal(exercise.drill.kind, 'Jeu');

console.log('export ok');
