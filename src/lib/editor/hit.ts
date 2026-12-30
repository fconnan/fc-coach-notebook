/** Quand plusieurs tracés se recouvrent, le clic vise celui dont le trait est le plus proche. */
export function nearerStroke<T extends { ref: string }>(
  hits: T[],
  topRef: string,
  gapOf: (hit: T) => number | null
): T[] {
  const ranked = hits.flatMap(hit => {
    const gap = gapOf(hit);
    return gap == null || !Number.isFinite(gap) ? [] : [{ hit, gap }];
  });
  if (ranked.length < 2) return hits;
  if (!ranked.some(item => item.hit.ref === topRef)) return hits;
  let best = ranked[0];
  for (const item of ranked.slice(1)) {
    if (item.gap + 1e-4 < best.gap) best = item;
  }
  if (best.hit.ref === topRef) return hits;
  return [best.hit, ...hits.filter(hit => hit.ref !== best.hit.ref)];
}
