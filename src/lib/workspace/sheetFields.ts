export interface SessionFields {
  name: string;
  phase: string;
  principle: string;
  means: string;
  evaluation: string;
  observations: string;
}

function plain(value: string): string {
  return value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
}

/** Phase, principe, moyens et bilan, lus dans le texte de la séance. */
export function sessionFields(markdown: string): SessionFields {
  const fields: SessionFields = { name: '', phase: '', principle: '', means: '', evaluation: '', observations: '' };
  let section: 'evaluation' | 'observations' | '' = '';
  const bucket: string[] = [];
  const flush = () => {
    const text = bucket.join('\n').trim();
    bucket.length = 0;
    if (section && text) fields[section] = fields[section] ? `${fields[section]}\n\n${text}` : text;
  };
  for (const line of (markdown || '').replace(/^\uFEFF/, '').split(/\r?\n/)) {
    const heading = /^(#{1,6})\s+(.*)$/.exec(line);
    if (heading) {
      flush();
      const title = plain(heading[2]);
      if (!fields.name && heading[1].length === 1) fields.name = heading[2].trim();
      if (title.includes('evaluation')) section = 'evaluation';
      else if (title.includes('observation')) section = 'observations';
      else section = '';
      continue;
    }
    if (section) {
      bucket.push(line);
      continue;
    }
    const field = /^[-*]\s+([^:]+):\s*(.*)$/.exec(line);
    if (!field) continue;
    const label = plain(field[1]);
    const value = field[2].trim();
    if (label === 'phase') fields.phase = value;
    else if (label === 'principe') fields.principle = value;
    else if (label === 'moyens') fields.means = value;
  }
  flush();
  return fields;
}

/** Catégorie écrite dans le texte de la saison. */
export function seasonCategory(markdown: string): string {
  for (const line of (markdown || '').split(/\r?\n/)) {
    const field = /^[-*]\s+([^:]+):\s*(.*)$/.exec(line);
    if (field && plain(field[1]) === 'categorie') return field[2].trim();
  }
  return '';
}
