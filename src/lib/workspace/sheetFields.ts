export interface SessionFields {
  name: string;
  phase: string;
  principle: string;
  means: string;
  evaluation: string;
  observations: string;
}

export const EMPTY_BILAN = '## Évaluation de l\'entraînement\n\n## Observations - remédiations\n';

export function bilanMarkdown(text: string): string {
  const trimmed = (text || '').replace(/\r\n/g, '\n').trim();
  return trimmed ? `${trimmed}\n` : EMPTY_BILAN;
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

export interface MarkdownSection {
  title: string;
  body: string;
}

/** Titres de niveau 2 et leur texte. Le titre est la clé qui remplit l’export. */
export function markdownSections(markdown: string): MarkdownSection[] {
  const sections: MarkdownSection[] = [];
  let title = '';
  let bucket: string[] = [];
  const flush = () => {
    if (!title) {
      bucket = [];
      return;
    }
    sections.push({ title, body: bucket.join('\n').trim() });
    title = '';
    bucket = [];
  };
  for (const line of (markdown || '').replace(/^\uFEFF/, '').split(/\r?\n/)) {
    const heading = /^#{2,6}\s+(.*)$/.exec(line);
    if (heading) {
      flush();
      title = heading[1].trim();
      continue;
    }
    if (title) bucket.push(line);
  }
  flush();
  return sections;
}

/** Catégorie écrite dans le texte de la saison. */
export function seasonCategory(markdown: string): string {
  for (const line of (markdown || '').split(/\r?\n/)) {
    const field = /^[-*]\s+([^:]+):\s*(.*)$/.exec(line);
    if (field && plain(field[1]) === 'categorie') return field[2].trim();
  }
  return '';
}
