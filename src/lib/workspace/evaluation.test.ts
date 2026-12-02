import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { splitSkills } from './evaluation';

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

console.log('evaluation split ok');
