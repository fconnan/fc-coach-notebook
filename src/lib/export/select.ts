export function selectPages<T extends { id: string }>(pages: T[], only?: readonly string[]): T[] {
  if (!only?.length) return pages;
  const keep = new Set(only);
  return pages.filter(page => keep.has(page.id));
}
