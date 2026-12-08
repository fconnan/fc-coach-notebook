import { strFromU8, strToU8, unzipSync, zipSync, type Zippable } from 'fflate';

export const TABLE = 'urn:oasis:names:tc:opendocument:xmlns:table:1.0';
export const TEXT = 'urn:oasis:names:tc:opendocument:xmlns:text:1.0';
export const DRAW = 'urn:oasis:names:tc:opendocument:xmlns:drawing:1.0';
export const SVG = 'urn:oasis:names:tc:opendocument:xmlns:svg-compatible:1.0';
export const XLINK = 'http://www.w3.org/1999/xlink';
export const META = 'urn:oasis:names:tc:opendocument:xmlns:meta:1.0';
export const OFFICE = 'urn:oasis:names:tc:opendocument:xmlns:office:1.0';
export const MANIFEST = 'urn:oasis:names:tc:opendocument:xmlns:manifest:1.0';

export function attrNum(el: Element, name: string): number {
  const v = el.getAttributeNS(TABLE, name) || el.getAttribute(`table:${name}`);
  const n = parseInt(v || '1', 10);
  return Number.isFinite(n) && n > 0 ? n : 1;
}

export function setRep(el: Element, name: string, n: number) {
  if (n <= 1) {
    el.removeAttributeNS(TABLE, name);
    el.removeAttribute(`table:${name}`);
  } else {
    el.setAttributeNS(TABLE, `table:${name}`, String(n));
  }
}

export function tableRows(table: Element): Element[] {
  return [...table.children].filter(el => el.localName === 'table-row');
}

export function isolate(el: Element, offset: number, rep: number, attr: string): Element {
  if (rep === 1) return el;
  const parent = el.parentElement;
  if (!parent) return el;
  const before = offset;
  const after = rep - offset - 1;
  if (before > 0) {
    const pre = el.cloneNode(true) as Element;
    setRep(pre, attr, before);
    parent.insertBefore(pre, el);
  }
  setRep(el, attr, 1);
  if (after > 0) {
    const post = el.cloneNode(true) as Element;
    setRep(post, attr, after);
    parent.insertBefore(post, el.nextSibling);
  }
  return el;
}

export function takeRow(table: Element, index: number): Element | null {
  let i = 0;
  for (const row of tableRows(table)) {
    const rep = attrNum(row, 'number-rows-repeated');
    if (index < i + rep) return isolate(row, index - i, rep, 'number-rows-repeated');
    i += rep;
  }
  return null;
}

export function cellAt(row: Element, target: number): Element | null {
  let col = 0;
  for (const cell of [...row.children]) {
    if (cell.localName !== 'table-cell' && cell.localName !== 'covered-table-cell') continue;
    const rep = attrNum(cell, 'number-columns-repeated');
    if (cell.localName === 'covered-table-cell') {
      col += rep;
      continue;
    }
    if (target >= col && target < col + rep) {
      return isolate(cell, target - col, rep, 'number-columns-repeated');
    }
    col += rep;
  }
  return null;
}

export function readText(cell: Element | null): string {
  if (!cell) return '';
  const lines = [...cell.children].filter(c => c.localName === 'p').map(p => p.textContent || '');
  return lines.join('\n').trim();
}

export function setText(cell: Element | null, text: string) {
  if (!cell) return;
  const doc = cell.ownerDocument;
  if (!doc) return;
  for (const child of [...cell.children]) {
    if (child.localName === 'p') cell.removeChild(child);
  }
  cell.removeAttributeNS(OFFICE, 'value');
  cell.removeAttributeNS(OFFICE, 'date-value');
  cell.removeAttribute('office:value');
  cell.removeAttribute('office:date-value');
  cell.setAttributeNS(OFFICE, 'office:value-type', 'string');
  const lines = (text || '').split(/\r?\n/);
  for (const line of lines.length ? lines : ['']) {
    const p = doc.createElementNS(TEXT, 'text:p');
    p.textContent = line;
    cell.appendChild(p);
  }
}

/** Ajoute le texte sous les paragraphes déjà présents (libellé de bilan). */
export function appendText(cell: Element | null, text: string) {
  if (!cell || !text) return;
  const doc = cell.ownerDocument;
  if (!doc) return;
  const gap = doc.createElementNS(TEXT, 'text:p');
  cell.appendChild(gap);
  for (const line of text.split(/\r?\n/)) {
    const p = doc.createElementNS(TEXT, 'text:p');
    p.textContent = line;
    cell.appendChild(p);
  }
}

export function findTable(doc: Document, name: string): Element | null {
  const tables = doc.getElementsByTagNameNS(TABLE, 'table');
  for (const table of tables) {
    const n = table.getAttributeNS(TABLE, 'name') || table.getAttribute('table:name');
    if (n === name) return table;
  }
  return null;
}

export function textAt(table: Element, row: number, col: number): string {
  const found = takeRow(table, row);
  if (!found) return '';
  return readText(cellAt(found, col));
}

export function putText(table: Element, row: number, col: number, text: string) {
  const found = takeRow(table, row);
  if (!found) return;
  setText(cellAt(found, col), text);
}

export function framesOf(cell: Element): Element[] {
  return [...cell.getElementsByTagNameNS(DRAW, 'frame')];
}

/** Cadre déjà posé dans la cellule, ou plus bas dans la même colonne du bloc. */
export function findFrame(table: Element, row: number, col: number, span: number): Element | null {
  for (let r = row; r < row + Math.max(1, span); r++) {
    const found = takeRow(table, r);
    if (!found) continue;
    const cell = cellAt(found, col);
    const frame = cell ? framesOf(cell)[0] : undefined;
    if (frame) return frame;
  }
  return null;
}

export function retargetFrame(frame: Element, href: string) {
  const img = [...frame.getElementsByTagNameNS(DRAW, 'image')][0];
  if (!img) return;
  img.setAttributeNS(XLINK, 'xlink:href', href);
  if (!img.getAttributeNS(XLINK, 'type') && !img.getAttribute('xlink:type')) {
    img.setAttributeNS(XLINK, 'xlink:type', 'simple');
    img.setAttributeNS(XLINK, 'xlink:show', 'embed');
    img.setAttributeNS(XLINK, 'xlink:actuate', 'onLoad');
  }
}

/** `G1` → ligne 0, colonne 6. `AA7` → ligne 6, colonne 26. */
export function parseAddress(at: string): { row: number; col: number } {
  const match = /^([A-Z]+)(\d+)$/i.exec(at.trim());
  if (!match) throw new Error(`Adresse de cellule illisible : ${at}`);
  let col = 0;
  for (const ch of match[1].toUpperCase()) col = col * 26 + (ch.charCodeAt(0) - 64);
  const row = Number(match[2]);
  if (!row) throw new Error(`Adresse de cellule illisible : ${at}`);
  return { row: row - 1, col: col - 1 };
}

export function serialize(doc: Document): string {
  const body = new XMLSerializer().serializeToString(doc);
  if (body.startsWith('<?xml')) return body;
  return `<?xml version="1.0" encoding="UTF-8"?>\n${body}`;
}

export function unzip(bytes: Uint8Array): Record<string, Uint8Array> {
  return unzipSync(bytes);
}

export function rezip(files: Record<string, Uint8Array>): Uint8Array {
  const entries: Zippable = {};
  if (files['mimetype']) entries['mimetype'] = [files['mimetype'], { level: 0 }];
  for (const [name, data] of Object.entries(files)) {
    if (name !== 'mimetype') entries[name] = data;
  }
  return zipSync(entries);
}

export function ensureManifest(xml: string, paths: string[]): string {
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  const root = doc.documentElement;
  const existing = new Set<string>();
  for (const entry of doc.getElementsByTagNameNS(MANIFEST, 'file-entry')) {
    const file = entry.getAttributeNS(MANIFEST, 'full-path') || entry.getAttribute('manifest:full-path');
    if (file) existing.add(file);
  }
  for (const file of paths) {
    if (existing.has(file)) continue;
    const entry = doc.createElementNS(MANIFEST, 'manifest:file-entry');
    entry.setAttributeNS(MANIFEST, 'manifest:full-path', file);
    entry.setAttributeNS(MANIFEST, 'manifest:media-type', 'image/png');
    root.appendChild(entry);
  }
  return serialize(doc);
}

export function xmlText(bytes: Uint8Array): string {
  return strFromU8(bytes);
}

export function xmlBytes(xml: string): Uint8Array {
  return strToU8(xml);
}
