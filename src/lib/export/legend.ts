/** Légende au-dessus du schéma : équipes, matériels, styles de flèches. */

const TEAM_COLOR: Record<string, string> = {
  blue: '#2563eb',
  red: '#dc2626',
  white: '#f8fafc',
  yellow: '#facc15',
  orange: '#f97316',
  black: '#111827',
  sky: '#38bdf8',
  navy: '#1e3a8a',
  purple: '#7c3aed',
  pink: '#ec4899',
  green: '#16a34a',
  teal: '#0d9488',
  maroon: '#9f1239',
  gray: '#6b7280',
  lime: '#a3e635',
  brown: '#92400e'
};

const SLOTS = 6;

export interface LegendPlayer {
  team?: string;
  params?: Record<string, string>;
  svg?: string;
}

export interface LegendMark {
  element?: string;
  svg?: string;
  /** Cadre du fichier. Le SVG posé n'embarque pas son viewBox. */
  viewBox?: string;
}

export interface LegendBall {
  svg?: string;
  viewBox?: string;
}

export interface LegendArrow {
  kind?: string;
  arrow?: string;
  motif?: string;
  dash?: string;
  ink?: string;
  width?: number;
  head?: string;
  svg?: string;
}

export interface LegendSource {
  players?: LegendPlayer[];
  marks?: LegendMark[];
  balls?: LegendBall[];
  arrows?: LegendArrow[];
}

export interface SheetLegend {
  teams: string[];
  materials: string[];
  /** Déplacement, conduite, tir ou passe. Chaîne vide si le schéma n'a pas ce geste. */
  arrows: [string, string, string];
  html: string;
}

export function blankLegend(): SheetLegend {
  return { teams: [], materials: [], arrows: ['', '', ''], html: '' };
}

function hexOf(value: string | undefined): string {
  const color = (value || '').trim();
  return /^#[0-9a-fA-F]{3,8}$/.test(color) ? color : '';
}

function safeColor(value: string | undefined, fallback: string): string {
  return hexOf(value) || fallback;
}

function bodyFill(svg: string | undefined): string {
  if (!svg) return '';
  const tagged = svg.match(/id="body"[^>]*\bfill="(#[0-9a-fA-F]{3,8})"/) || svg.match(/\bfill="(#[0-9a-fA-F]{3,8})"[^>]*\bid="body"/);
  if (tagged) return tagged[1];
  const found = svg.matchAll(/\bfill="(#[0-9a-fA-F]{3,8})"/g);
  for (const match of found) {
    if (match[1].toLowerCase() !== '#ffffff' && match[1].toLowerCase() !== '#fff') return match[1];
  }
  return '';
}

function teamColor(player: LegendPlayer): string {
  const known = TEAM_COLOR[(player.team || '').trim().toLowerCase()];
  if (known) return known;
  return bodyFill(player.svg) || hexOf(player.params?.color) || '#6b7280';
}

function chip(body: string, width: number, height: number): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}">${body}</svg>`;
}

function countText(count: number, x: number): string {
  return `<text x="${x}" y="12.2" font-size="11" font-family="Calibri, sans-serif" fill="#142033">${count}</text>`;
}

function teamSvg(color: string, count: number): string {
  const ink = safeColor(color, '#6b7280');
  return chip(`<circle cx="8" cy="8" r="6.1" fill="${ink}" stroke="#0f172a" stroke-width="0.4"/>${countText(count, 17)}`, 36, 16);
}

let serial = 0;

function scopeIds(markup: string, prefix: string): string {
  return markup
    .replace(/\bid="([^"]+)"/g, `id="${prefix}$1"`)
    .replace(/url\(#([^)]+)\)/g, `url(#${prefix}$1)`)
    .replace(/((?:xlink:)?href="#)([^"]+)/g, `$1${prefix}$2`);
}

function viewBoxOf(value: string): { x: number; y: number; w: number; h: number } {
  const parts = value.trim().split(/[\s,]+/).map(Number);
  if (parts.length !== 4 || parts.some(part => !Number.isFinite(part)) || parts[2] <= 0 || parts[3] <= 0) {
    return { x: 0, y: 0, w: 1, h: 1 };
  }
  return { x: parts[0], y: parts[1], w: parts[2], h: parts[3] };
}

function boundsOf(markup: string): { x: number; y: number; w: number; h: number } {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  const take = (x: number, y: number) => {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
  };
  for (const match of markup.matchAll(/points="([^"]+)"/g)) {
    const nums = match[1].trim().split(/[\s,]+/).map(Number);
    for (let i = 0; i + 1 < nums.length; i += 2) take(nums[i], nums[i + 1]);
  }
  for (const match of markup.matchAll(/<circle\b([^>]*)\/?>/g)) {
    const attr = (name: string) => Number(match[1].match(new RegExp(`\\b${name}="([^"]+)"`))?.[1]);
    const r = attr('r');
    if (!(r > 0)) continue;
    take(attr('cx') - r, attr('cy') - r);
    take(attr('cx') + r, attr('cy') + r);
  }
  for (const match of markup.matchAll(/<ellipse\b([^>]*)\/?>/g)) {
    const attr = (name: string) => Number(match[1].match(new RegExp(`\\b${name}="([^"]+)"`))?.[1]);
    const rx = attr('rx');
    const ry = attr('ry');
    if (!(rx > 0) || !(ry > 0)) continue;
    take(attr('cx') - rx, attr('cy') - ry);
    take(attr('cx') + rx, attr('cy') + ry);
  }
  for (const match of markup.matchAll(/<rect\b([^>]*)\/?>/g)) {
    const attr = (name: string) => Number(match[1].match(new RegExp(`\\b${name}="([^"]+)"`))?.[1]);
    const w = attr('width');
    const h = attr('height');
    if (!(w > 0) || !(h > 0)) continue;
    take(attr('x'), attr('y'));
    take(attr('x') + w, attr('y') + h);
  }
  for (const match of markup.matchAll(/<line\b([^>]*)\/?>/g)) {
    const attr = (name: string) => Number(match[1].match(new RegExp(`\\b${name}="([^"]+)"`))?.[1]);
    take(attr('x1'), attr('y1'));
    take(attr('x2'), attr('y2'));
  }
  if (!(maxX > minX) || !(maxY > minY)) return { x: 0, y: 0, w: 1, h: 1 };
  const padX = (maxX - minX) * 0.12 || 0.05;
  const padY = (maxY - minY) * 0.12 || 0.05;
  return { x: minX - padX, y: minY - padY, w: maxX - minX + padX * 2, h: maxY - minY + padY * 2 };
}

function iconSvg(svg: string | undefined, count: number, viewBox?: string): string {
  serial += 1;
  const raw = svg || '';
  const declared = (viewBox || raw.match(/viewBox="([^"]+)"/)?.[1] || '').trim();
  const box = declared ? viewBoxOf(declared) : boundsOf(raw);
  const body = scopeIds(raw.replace(/^[\s\S]*?<svg[^>]*>/, '').replace(/<\/svg>\s*$/, ''), `m${serial}`);
  const size = 14;
  const scale = size / Math.max(box.w, box.h);
  const ox = 0.5 + (size - box.w * scale) / 2;
  const oy = 1 + (size - box.h * scale) / 2;
  const icon = body.trim()
    ? `<g transform="translate(${ox.toFixed(2)} ${oy.toFixed(2)}) scale(${scale.toFixed(4)}) translate(${(-box.x).toFixed(3)} ${(-box.y).toFixed(3)})">${body}</g>`
    : `<rect x="2" y="3" width="10" height="10" rx="1" fill="#94a3b8"/>`;
  return chip(`${icon}${countText(count, 17)}`, 36, 16);
}

interface ArrowLook {
  motif: string;
  dash: string;
  ink: string;
  width: number;
  head: string;
}

function lookOf(arrow: LegendArrow): ArrowLook | null {
  if (arrow.arrow === 'none') return null;
  if (!arrow.svg && !arrow.ink && !arrow.dash && !arrow.motif && !arrow.head) return null;
  return {
    motif: arrow.motif || 'none',
    dash: arrow.dash || 'none',
    ink: safeColor(arrow.ink, '#111827'),
    width: arrow.width && arrow.width > 0 ? arrow.width : 0.1,
    head: arrow.head || 'end'
  };
}

function sameLook(a: ArrowLook, b: ArrowLook): boolean {
  return a.motif === b.motif && a.dash === b.dash && a.ink === b.ink && a.width === b.width && a.head === b.head;
}

function wavePath(motif: string): string {
  if (motif === 'zigzag') return 'M 3 12 L 12 5 L 21 19 L 30 5 L 39 19 L 48 5 L 57 12';
  const points: string[] = [];
  for (let i = 0; i <= 18; i++) {
    const x = 3 + i * 3.15;
    const y = 12 + Math.sin(i * 0.7) * 5;
    points.push(`${i ? 'L' : 'M'} ${x.toFixed(1)} ${y.toFixed(1)}`);
  }
  return points.join(' ');
}

function dashAttr(dash: string): string {
  if (!dash || dash === 'none' || dash === 'solid') return '';
  const parts = dash.trim().split(/[\s,]+/).map(Number).filter(part => part > 0);
  if (!parts.length) return '';
  const scale = Math.max(...parts) < 3 ? 8 : 1;
  return ` stroke-dasharray="${parts.map(part => (part * scale).toFixed(2)).join(' ')}"`;
}

function arrowsSvg(looks: ArrowLook[]): string {
  if (!looks.length) return '';
  const height = 24 * looks.length;
  const rows = looks.map((look, index) => {
    serial += 1;
    const id = `h${serial}`;
    const y = index * 24;
    const ink = look.ink;
    const stroke = Math.min(3.2, Math.max(1.2, look.width * 16));
    const path = look.motif === 'sine' || look.motif === 'zigzag' ? wavePath(look.motif) : 'M 3 12 H 58';
    const head = look.head;
    const start = head === 'start' || head === 'both' ? ` marker-start="url(#${id})"` : '';
    const end = head === 'none' ? '' : head === 'start' ? '' : ` marker-end="url(#${id})"`;
    return `<g transform="translate(0 ${y})">
      <defs><marker id="${id}" viewBox="0 0 10 8" markerWidth="7" markerHeight="5.2" refX="8" refY="4" orient="auto-start-reverse"><path d="M 0 0.8 L 10 4 L 0 7.2 Z" fill="${ink}"/></marker></defs>
      <path d="${path}" fill="none" stroke="${ink}" stroke-width="${stroke.toFixed(2)}" stroke-linecap="round" stroke-linejoin="round"${dashAttr(look.dash)}${start}${end}/>
    </g>`;
  });
  return chip(rows.join(''), 64, height);
}

const KINDS: Record<string, number> = { run: 0, dribble: 1, pass: 2, shoot: 2 };

function grouped<T>(items: T[], keyOf: (item: T) => string): { key: string; count: number; item: T }[] {
  const order: { key: string; count: number; item: T }[] = [];
  for (const item of items) {
    const key = keyOf(item);
    const found = order.find(entry => entry.key === key);
    if (found) found.count += 1;
    else order.push({ key, count: 1, item });
  }
  return order;
}

function groupHtml(label: string, svgs: string[]): string {
  const drawn = svgs.filter(Boolean);
  if (!drawn.length) return '';
  return `<div class="lg"><b>${label}</b>${drawn.join('')}</div>`;
}

/** Pastilles de la légende, dans l'ordre d'apparition sur le schéma. */
export function sheetLegend(source: LegendSource): SheetLegend {
  const teams = grouped(source.players || [], player => player.team || '')
    .slice(0, SLOTS)
    .map(entry => teamSvg(teamColor(entry.item), entry.count));
  const gear = [
    ...(source.marks || []).filter(mark => {
      const kind = (mark.element || '').split('.')[0];
      return kind !== 'pitch' && kind !== 'zone' && kind !== 'player' && kind !== 'arrow';
    }),
    ...(source.balls || []).map(ball => ({ element: 'ball', svg: ball.svg, viewBox: ball.viewBox }))
  ];
  const materials = grouped(gear, mark => (mark.element === 'equipement.ball' ? 'ball' : mark.element) || 'objet')
    .slice(0, SLOTS)
    .map(entry => iconSvg(entry.item.svg, entry.count, entry.item.viewBox));
  const buckets: ArrowLook[][] = [[], [], []];
  for (const arrow of source.arrows || []) {
    const slot = KINDS[arrow.kind || ''];
    const look = lookOf(arrow);
    if (slot === undefined || !look) continue;
    if (!buckets[slot].some(item => sameLook(item, look))) buckets[slot].push(look);
  }
  const arrows: [string, string, string] = [
    arrowsSvg(buckets[0].slice(0, 3)),
    arrowsSvg(buckets[1].slice(0, 3)),
    arrowsSvg(buckets[2].slice(0, 3))
  ];
  const html = [teams, materials, arrows].some(list => list.some(Boolean))
    ? `<div class="legend">${groupHtml('Effectif', teams)}${groupHtml('Matériels', materials)}${groupHtml('Déplacement', [arrows[0]])}${groupHtml('Conduite', [arrows[1]])}${groupHtml('Tir ou passe', [arrows[2]])}</div>`
    : '';
  return { teams, materials, arrows, html };
}
