type Bag = Record<string, unknown>;

interface Tag {
  kind: 'text' | 'raw' | 'value' | 'section' | 'inverted' | 'close';
  key: string;
  start: number;
  end: number;
}

function escapeText(text: string): string {
  return text.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch] || ch);
}

function truthy(value: unknown): boolean {
  if (value === null || value === undefined || value === false) return false;
  if (typeof value === 'string') return value.trim().length > 0;
  if (typeof value === 'number') return value !== 0;
  if (Array.isArray(value)) return value.length > 0;
  return true;
}

function lookup(stack: unknown[], key: string): unknown {
  const parts = key.split('.');
  for (const ctx of stack) {
    let cur: unknown = ctx;
    let found = true;
    for (const part of parts) {
      if (cur && typeof cur === 'object' && !Array.isArray(cur) && Object.prototype.hasOwnProperty.call(cur, part)) {
        cur = (cur as Bag)[part];
      } else {
        found = false;
        break;
      }
    }
    if (found) return cur;
  }
  return '';
}

function tokenize(source: string): Tag[] {
  const tags: Tag[] = [];
  const re = /\{\{\{([\w.]+)\}\}\}|\{\{([#^/])([\w.]+)\}\}|\{\{([\w.]+)\}\}/g;
  let cursor = 0;
  for (const match of source.matchAll(re)) {
    const index = match.index ?? 0;
    if (index > cursor) tags.push({ kind: 'text', key: '', start: cursor, end: index });
    const end = index + match[0].length;
    if (match[1]) tags.push({ kind: 'raw', key: match[1], start: index, end });
    else if (match[2] === '#') tags.push({ kind: 'section', key: match[3], start: index, end });
    else if (match[2] === '^') tags.push({ kind: 'inverted', key: match[3], start: index, end });
    else if (match[2] === '/') tags.push({ kind: 'close', key: match[3], start: index, end });
    else tags.push({ kind: 'value', key: match[4], start: index, end });
    cursor = end;
  }
  if (cursor < source.length) tags.push({ kind: 'text', key: '', start: cursor, end: source.length });
  return tags;
}

function renderTags(source: string, tags: Tag[], stack: unknown[], from: number): string {
  let html = '';
  let i = from;
  while (i < tags.length) {
    const tag = tags[i];
    if (tag.kind === 'text') {
      html += source.slice(tag.start, tag.end);
      i += 1;
      continue;
    }
    if (tag.kind === 'value') {
      html += escapeText(String(lookup(stack, tag.key) ?? ''));
      i += 1;
      continue;
    }
    if (tag.kind === 'raw') {
      html += String(lookup(stack, tag.key) ?? '');
      i += 1;
      continue;
    }
    if (tag.kind === 'close') {
      html += source.slice(tag.start, tag.end);
      i += 1;
      continue;
    }
    const body = sectionBody(source, tags, i);
    const value = lookup(stack, tag.key);
    if (tag.kind === 'inverted') {
      if (!truthy(value)) html += renderTemplate(body.body, stack[0] as Bag, stack);
    } else if (Array.isArray(value)) {
      for (const item of value) {
        const next = [item, ...stack];
        html += renderTemplate(body.body, (item && typeof item === 'object' ? item : {}) as Bag, next);
      }
    } else if (truthy(value)) {
      const next = value && typeof value === 'object' ? [value, ...stack] : stack;
      html += renderTemplate(body.body, (next[0] && typeof next[0] === 'object' ? next[0] : {}) as Bag, next);
    }
    i = body.next;
  }
  return html;
}

function sectionBody(source: string, tags: Tag[], openAt: number): { body: string; next: number } {
  const open = tags[openAt];
  let depth = 1;
  for (let j = openAt + 1; j < tags.length; j++) {
    const tag = tags[j];
    if (tag.kind === 'section' || tag.kind === 'inverted') depth += 1;
    else if (tag.kind === 'close') {
      depth -= 1;
      if (depth === 0) return { body: source.slice(open.end, tag.start), next: j + 1 };
    }
  }
  return { body: source.slice(open.end), next: tags.length };
}

function renderTemplate(source: string, _data: Bag, stack: unknown[]): string {
  return renderTags(source, tokenize(source), stack, 0);
}

/** Sous-ensemble Mustache : valeurs échappées, HTML brut, répétition, cas vide. */
export function fillTemplate(source: string, data: Bag): string {
  return renderTemplate(source, data, [data]);
}
