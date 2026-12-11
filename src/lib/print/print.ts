import { tick } from 'svelte';
import { writable } from 'svelte/store';
import type { SkillsMarker } from '$lib/workspace/evaluation';

export interface PrintSchemaRef {
  at: string;
  id: string;
  source?: string;
  element?: boolean;
  elementId?: string;
}

export interface PrintExercise extends PrintSchemaRef {
  name: string;
  html: string;
}

export type PrintDoc =
  | ({ kind: 'schema' } & PrintSchemaRef)
  | { kind: 'session'; theme: string; session: string; exercises: PrintExercise[] }
  | {
      kind: 'evaluation';
      name: string;
      photo: string;
      date: string;
      context: string;
      before: string;
      after: string;
      markdown: string;
      marker: SkillsMarker | null;
      logo: string;
      columns: number;
    };

export const printDoc = writable<PrintDoc | null>(null);
export const printLandscape = writable(false);

let left = 0;
let wake: (() => void) | null = null;

/** Nombre de schémas à attendre avant de copier la page. */
export function expectPrintParts(count: number) {
  left = count;
  if (left <= 0) wake?.();
}

export function markPrintReady() {
  left -= 1;
  if (left <= 0) wake?.();
}

const PAGE_STYLE = `
  @page { size: A4 portrait; margin: 12mm; }
  @page land { size: A4 landscape; margin: 12mm; }
  .print-land { page: land; }
  :root { --color-brand: #4b62d6; }
  html, body { margin: 0; color: #111; background: #fff; font: 11pt/1.45 "Segoe UI", system-ui, sans-serif; }
  .print-root { display: block; }
  h1, h2 { margin: 0 0 0.4rem; }
  h1, h2, h3 { break-after: avoid; page-break-after: avoid; }
  .print-card { margin-bottom: 6mm; }
  .print-fiche { margin-top: 8mm; }
  .print-player { display: flex; gap: 6mm; align-items: center; margin-bottom: 6mm; break-inside: avoid; page-break-inside: avoid; }
  .print-player img { width: 28mm; height: 28mm; object-fit: cover; }
  .print-player p { margin: 0.15rem 0; }
  .md h1 { font-size: 14pt; margin: 0 0 0.4rem; }
  .md h2 { font-size: 12pt; margin: 0.6rem 0 0.2rem; }
  .md h3 { font-size: 11pt; margin: 0.5rem 0 0.2rem; }
  .md p { margin: 0.2rem 0; }
  .md ul { margin: 0.2rem 0 0.4rem; padding-left: 1.1rem; }
  .print-schema {
    position: relative;
    width: min(100%, calc(250mm * var(--box-w, 1) / var(--box-h, 1)));
    margin: 4mm auto 0;
    break-inside: avoid;
    page-break-inside: avoid;
  }
  .print-land .print-schema {
    width: min(100%, calc(168mm * var(--box-w, 1) / var(--box-h, 1)));
  }
  .print-schema > .sheet > svg { display: block; width: 100%; height: auto; }
  .titles { position: absolute; inset: 0; pointer-events: none; }
  .title { position: absolute; font-weight: 600; line-height: 1.2; white-space: pre; color: #111; }
  .seat-center { transform: translate(-50%, -50%); }
  .seat-above { transform: translate(-50%, -100%); }
  .seat-top { transform: translate(-50%, 0); }
  .print-charts .charts, .charts {
    display: block;
    width: 100%;
    margin: 4mm 0;
    padding: 0;
    font-size: 0;
  }
  .chart-card {
    display: inline-block;
    vertical-align: top;
    box-sizing: border-box;
    width: calc(50% - 2mm);
    margin: 0 2mm 4mm 0;
    font-size: 11pt;
    break-inside: avoid;
    page-break-inside: avoid;
    border: 1px solid #d7dbe3;
    border-radius: 8px;
    background: #fff;
    overflow: hidden;
  }
  .chart-card header {
    border-bottom: 1px solid #d7dbe3;
    background: #f3f4f6;
    padding: 1mm 2mm;
    text-align: center;
    font-size: 9pt;
    font-weight: 600;
  }
  .chart-card svg { display: block; width: 100%; height: auto; }
  .bilan .graphs .charts {
    display: grid;
    grid-template-columns: repeat(var(--chart-cols, 3), minmax(0, 1fr));
    width: 100%;
    gap: 4mm;
    margin: 0;
    padding: 0;
    font-size: 11pt;
  }
  .bilan .chart-card {
    display: flex;
    flex-direction: column;
    width: auto;
    margin: 0;
  }
  .wait { margin: 2rem; }
  @media screen {
    body { background: #e6e8ee; }
    .print-root {
      width: 210mm;
      min-height: 297mm;
      margin: 12mm auto;
      padding: 12mm;
      background: #fff;
      box-shadow: 0 4px 24px rgba(16, 24, 40, 0.12);
      box-sizing: border-box;
    }
    .print-land {
      width: 297mm;
      min-height: 210mm;
    }
  }
  @media print {
    body { background: #fff; }
    .print-root { width: auto; min-height: 0; margin: 0; padding: 0; box-shadow: none; }
  }
`;

function pageHtml(title: string, body: string): string {
  const safe = title.replace(/[&<>]/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[char] || char);
  return `<!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="utf-8">
<title>${safe}</title>
<style>${PAGE_STYLE}</style>
</head>
<body>
${body}
</body>
</html>`;
}

function pageTitle(doc: PrintDoc): string {
  if (doc.kind === 'evaluation') return doc.name || 'Bilan';
  if (doc.kind === 'session') return 'Séance';
  return 'Schéma';
}

async function embedImages(root: Element) {
  const images = [...root.querySelectorAll('img')];
  await Promise.all(images.map(async img => {
    const src = img.getAttribute('src') || '';
    if (!src || src.startsWith('data:')) return;
    try {
      const response = await fetch(src);
      const blob = await response.blob();
      const data = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(blob);
      });
      if (data) img.setAttribute('src', data);
    } catch {
      /* L'adresse d'origine reste en place. */
    }
  }));
}

function cssColor(value: string): string {
  const color = value.trim();
  if (!color || color.length > 80 || !/^[#(),.%\w\s/+-]+$/.test(color)) return '';
  return color;
}

/** Page HTML autonome : le nœud est copié, et ses images sont incluses. */
export async function standalonePage(title: string, node: Element): Promise<string> {
  const clone = node.cloneNode(true) as Element;
  await embedImages(clone);
  const brand = cssColor(getComputedStyle(document.documentElement).getPropertyValue('--color-brand'));
  const paint = brand ? `<style>:root{--color-brand:${brand};}</style>` : '';
  return pageHtml(title, paint + clone.outerHTML);
}

function publishPage(html: string) {
  const channel = new BroadcastChannel('fccn-print');
  const id = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  let stop = false;
  const send = () => {
    if (stop) return;
    channel.postMessage({ id, html });
  };
  channel.onmessage = (event: MessageEvent) => {
    const data = event.data as { type?: string; id?: string } | null;
    if (data?.type !== 'ack' || data.id !== id) return;
    stop = true;
    window.clearInterval(timer);
    channel.close();
  };
  const timer = window.setInterval(send, 200);
  send();
  window.setTimeout(() => {
    if (stop) return;
    stop = true;
    window.clearInterval(timer);
    channel.close();
  }, 15000);
}

/** Pose le document, attend son rendu, puis l'ouvre dans un nouvel onglet. */
export async function printNow(doc: PrintDoc): Promise<void> {
  const page = window.open(`${location.origin}/impression`, '_blank');
  if (!page) return;
  const ready = new Promise<void>(resolve => { wake = resolve; });
  try {
    printLandscape.set(false);
    printDoc.set(doc);
    await tick();
    await Promise.race([
      ready,
      new Promise<void>(resolve => { setTimeout(resolve, 4000); })
    ]);
    await tick();
    const root = document.querySelector('.print-root');
    if (!root) return;
    await embedImages(root);
    publishPage(pageHtml(pageTitle(doc), root.outerHTML));
  } finally {
    wake = null;
    printDoc.set(null);
    printLandscape.set(false);
  }
}
