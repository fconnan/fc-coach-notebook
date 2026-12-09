import path from 'node:path';
import { migrateDataRoot } from '../src/lib/workspace/migrate.ts';

const root = path.resolve(process.argv[2] || 'data');
const changed = await migrateDataRoot(root);
console.log(changed ? `Espace migré : ${root}` : `Déjà à jour : ${root}`);
