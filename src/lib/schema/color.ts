import { hexForInput, isColorValue } from './params';

export interface SplitColor {
  hex: string;
  /** 0 opaque clair, 1 opaque. */
  alpha: number;
}

function expand(value: string): string {
  const text = value.trim();
  if (/^#[0-9a-fA-F]{3}$/.test(text)) {
    return `#${text[1]}${text[1]}${text[2]}${text[2]}${text[3]}${text[3]}ff`;
  }
  if (/^#[0-9a-fA-F]{6}$/.test(text)) return `${text}ff`;
  if (/^#[0-9a-fA-F]{8}$/.test(text)) return text;
  return '#000000ff';
}

/** Décompose une couleur `#rgb`, `#rrggbb` ou `#rrggbbaa`. */
export function splitColor(value: string): SplitColor {
  const full = expand(isColorValue(value) ? value : '#000000');
  return {
    hex: full.slice(0, 7).toLowerCase(),
    alpha: Number.parseInt(full.slice(7, 9), 16) / 255
  };
}

/** `#rrggbb` si opaque, sinon `#rrggbbaa`. */
export function joinColor(hex: string, alpha: number): string {
  const rgb = hexForInput(hex).toLowerCase();
  const clamped = Math.max(0, Math.min(1, alpha));
  if (clamped >= 0.999) return rgb;
  const byte = Math.round(clamped * 255).toString(16).padStart(2, '0');
  return `${rgb}${byte}`;
}

/** Pourcentage 0–100 affiché pour la transparence. 0 = opaque. */
export function transparencyOf(value: string): number {
  return Math.round((1 - splitColor(value).alpha) * 100);
}

/** `#rrggbb` ou `#rrggbbaa` en minuscules, sinon `null`. */
export function canonicalColor(value: string): string | null {
  if (!isColorValue(value)) return null;
  const split = splitColor(value);
  return joinColor(split.hex, split.alpha);
}

/** Texte collé : `#rgb`, `rgb`, `#rrggbb` ou `#rrggbbaa`. */
export function parseColorText(raw: string): string | null {
  const text = raw.trim();
  if (!text) return null;
  return canonicalColor(text.startsWith('#') ? text : `#${text}`);
}
