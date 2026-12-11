export const TEMPLATE_NAMES = ['practice', 'phase', 'principle', 'season', 'category', 'player', 'evaluation'] as const;

export type TemplateName = (typeof TEMPLATE_NAMES)[number];

export function fillTemplate(source: string, values: Record<string, string>): string {
  return source.replace(/\{\{\s*([A-Za-z0-9_]+)\s*\}\}/g, (_match, key: string) => values[key] ?? '');
}

async function readTemplateText(query: string): Promise<string> {
  const response = await fetch(`/api/workspace?template=${query}`);
  if (!response.ok) return '';
  const data = await response.json() as { markdown?: string };
  return data.markdown || '';
}

export function readTemplate(name: TemplateName): Promise<string> {
  return readTemplateText(name);
}

let practiceSchema: Promise<string> | null = null;

/** Schéma par défaut d’un procédé, lu dans data/templates/inputs/practice.yaml. */
export function readPracticeSchema(): Promise<string> {
  if (!practiceSchema) practiceSchema = readTemplateText('practice.yaml');
  return practiceSchema;
}
