import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { sheetLead, skillsHeading, splitSkills } from './evaluation';

const file = 'data/seasons/2026-2027-u14g/players/ilan-riaud-morice/evaluations/2026-11-17.md';
const sample = existsSync(file)
  ? readFileSync(file, 'utf8')
  : `# mardi 17 novembre 2026

Contexte: Entraînement
Poste: Milieu

## Compétences

- Technique
    - Contrôle du ballon: 4

## Plan de progression

### 1
Constat: tient le ballon
`;

const parts = splitSkills(sample, { heading: 'Compétences', title: 'Général' });
assert.equal(parts.before.includes('## Compétences'), false);
assert.match(parts.before, /Poste: Milieu/);
assert.ok(parts.after.startsWith('## Plan de progression'));
assert.equal(parts.after.includes('Contrôle du ballon'), false);

const lead = sheetLead(`# mardi 16 mars 2027

Contexte: Entraînement
Poste: Milieu

## Bilan

Il tient le ballon.

## Plan de progression

Jouer plus tôt.`);
assert.match(lead, /^## Bilan/);
assert.match(lead, /## Plan de progression/);
assert.equal(lead.includes('Poste:'), false);
assert.equal(lead.includes('mardi 16 mars'), false);
assert.equal(skillsHeading('# mardi\n\n## Compétences\n\n- Technique\n', { heading: 'Compétences', title: 'Général' }), 'Compétences');
assert.equal(skillsHeading('# mardi\n\n## Bilan\n', null), '');

console.log('evaluation split ok');
