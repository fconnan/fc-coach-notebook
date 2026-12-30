/** Couleurs d’équipe, plus le jaune du mannequin. */
export const TEAM_SWATCHES = [
  '#2563eb',
  '#dc2626',
  '#f8fafc',
  '#facc15',
  '#f97316',
  '#111827',
  '#38bdf8',
  '#1e3a8a',
  '#7c3aed',
  '#ec4899',
  '#16a34a',
  '#0d9488',
  '#9f1239',
  '#6b7280',
  '#a3e635',
  '#92400e'
];

export const MANNEQUIN_SWATCH = '#ffff00';

export const DEFAULT_SWATCHES = [...TEAM_SWATCHES, MANNEQUIN_SWATCH];

export function uniqueColors(list: string[] = []): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const color of list) {
    const key = color.trim().toLowerCase();
    if (!/^#(?:[0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/.test(key) || seen.has(key)) continue;
    seen.add(key);
    out.push(color.trim());
  }
  return out;
}

export function uniqueSwatches(extra: string[] = [], hidden: string[] = []): string[] {
  const seen = new Set<string>();
  const skip = new Set(hidden.map(color => color.trim().toLowerCase()));
  const out: string[] = [];
  for (const color of [...DEFAULT_SWATCHES, ...extra]) {
    const key = color.trim().toLowerCase();
    if (!/^#(?:[0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/.test(key) || seen.has(key) || skip.has(key)) continue;
    seen.add(key);
    out.push(color.trim());
  }
  return out;
}
