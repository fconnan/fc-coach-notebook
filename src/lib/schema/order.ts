export interface HitRank {
  ref: string;
  z: number;
}

/** Indices numériques du chemin, dans l’ordre : `items/2/…/items/0` donne `[2, 0]`. */
export function refIndices(ref: string): number[] {
  const out: number[] = [];
  for (const part of ref.split('/')) {
    if (/^\d+$/.test(part)) out.push(Number(part));
  }
  return out;
}

/** Positif si `a` est plus bas dans la liste que `b`. */
export function compareRef(a: string, b: string): number {
  const left = refIndices(a);
  const right = refIndices(b);
  const count = Math.min(left.length, right.length);
  for (let i = 0; i < count; i += 1) {
    if (left[i] !== right[i]) return left[i] - right[i];
  }
  return left.length - right.length;
}

/**
 * Cible du clic droit. Le focus Monaco l’emporte, puis le plus grand z-index,
 * puis le plus bas dans la liste.
 */
export function chooseTarget(hits: HitRank[], focus: string): string {
  if (!hits.length) return '';
  if (focus && hits.some(hit => hit.ref === focus)) return focus;
  return hits.reduce((best, hit) => {
    if (hit.z !== best.z) return hit.z > best.z ? hit : best;
    return compareRef(hit.ref, best.ref) > 0 ? hit : best;
  }).ref;
}
