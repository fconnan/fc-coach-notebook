import { hexForInput, isColorValue } from '$lib/schema/params';

/** Valid `#rrggbb` for `<input type="color">` (never empty). */
export function toColorInputValue(value: string | undefined | null, fallback: string): string {
  const fb = isColorValue(fallback) ? hexForInput(fallback).toLowerCase() : '#808080';
  if (!value || value === 'none' || !isColorValue(value)) return fb;
  return hexForInput(value).toLowerCase();
}
