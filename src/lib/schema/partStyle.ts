export type PaintMode = 'dark' | 'light';

function escapeReg(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** `true` et `false` sur display ou visibility montrent ou cachent la partie. */
function partAttr(attr: string, value: string): string {
  if (value !== 'true' && value !== 'false') return value;
  if (attr === 'display') return value === 'true' ? 'inline' : 'none';
  if (attr === 'visibility') return value === 'true' ? 'visible' : 'hidden';
  return value;
}

function escapeAttr(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
}

/**
 * Attributs à poser. Une valeur qui nomme un param déclaré prend la valeur résolue de ce param.
 * Les autres valeurs sont des littéraux.
 */
export function partValues(
  parts: Record<string, Record<string, string>> | undefined,
  values: Record<string, string | undefined>,
  declared: ReadonlySet<string>
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [id, attrs] of Object.entries(parts || {})) {
    for (const [attr, raw] of Object.entries(attrs)) {
      const linked = declared.has(raw) ? values[raw] : undefined;
      out[`${id}.${attr}`] = partAttr(attr, linked !== undefined ? linked : raw);
    }
  }
  return out;
}

/** Pose `partie.attribut` sur chaque élément qui porte cet id. */
export function applyStyle(markup: string, styles: Record<string, string>): string {
  const byId = new Map<string, Array<[string, string]>>();
  for (const [key, value] of Object.entries(styles)) {
    const dot = key.indexOf('.');
    if (dot <= 0 || dot === key.length - 1) continue;
    const id = key.slice(0, dot);
    const list = byId.get(id) || [];
    list.push([key.slice(dot + 1), value]);
    byId.set(id, list);
  }
  let next = markup;
  for (const [id, attrs] of byId) {
    const re = new RegExp(`<([A-Za-z][\\w:.-]*)\\b([^<>]*\\bid\\s*=\\s*"${escapeReg(id)}"[^<>]*)\\/?>`, 'gi');
    next = next.replace(re, (full, tag: string, raw: string) => {
      const close = /\/\s*>$/.test(full) ? '/>' : '>';
      let body = raw.replace(/\s*\/\s*$/, '');
      for (const [name, value] of attrs) {
        const attr = new RegExp(`\\s${escapeReg(name)}\\s*=\\s*"[^"]*"`, 'i');
        const written = ` ${name}="${escapeAttr(value)}"`;
        body = attr.test(body) ? body.replace(attr, written) : `${body}${written}`;
      }
      return `<${tag}${body}${close}`;
    });
  }
  return next;
}
