// Colours of the screens (Verwaltung › Darstellung, from 0.90.0 shared by server and page):
// contrast after WCAG 2.2 against white and a suggestion for a colour that is too light –
// the same hue, darker in OKLCH until it reaches 4.5 : 1.

export const MIN_KONTRAST = 4.5;

const hexZuRgb = (hex: string): [number, number, number] => [
  parseInt(hex.slice(1, 3), 16) / 255,
  parseInt(hex.slice(3, 5), 16) / 255,
  parseInt(hex.slice(5, 7), 16) / 255,
];

const linear = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const gamma = (v: number) => (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);

/** Relative luminance (WCAG 2.2). */
export function luminanz(hex: string): number {
  const [r, g, b] = hexZuRgb(hex).map(linear) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Contrast of a colour against white – as text on white, or white text on it. */
export function kontrastZuWeiss(hex: string): number {
  return 1.05 / (luminanz(hex) + 0.05);
}

/** „5,6 : 1“ */
export function kontrastText(k: number): string {
  return `${(Math.floor(k * 10) / 10).toFixed(1).replace('.', ',')} : 1`;
}

/** #rrggbb from what was typed („2f5bd3“, „#2F5BD3“); null if it is no colour. */
export function farbeLesen(text: string): string | null {
  const t = text.trim().toLowerCase();
  const f = t.startsWith('#') ? t : `#${t}`;
  return /^#[0-9a-f]{6}$/.test(f) ? f : null;
}

function zuOklch(hex: string): [number, number, number] {
  const [r, g, b] = hexZuRgb(hex).map(linear) as [number, number, number];
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return [L, Math.hypot(A, B), Math.atan2(B, A)];
}

function ausOklch(L: number, C: number, h: number): string {
  const A = C * Math.cos(h);
  const B = C * Math.sin(h);
  const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3;
  const m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3;
  const s = (L - 0.0894841775 * A - 1.291485548 * B) ** 3;
  const rgb = [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
  return `#${rgb
    .map((v) =>
      Math.round(Math.min(1, Math.max(0, gamma(Math.min(1, Math.max(0, v))))) * 255)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;
}

/**
 * A darker colour of the same hue with at least 4.5 : 1 against white (the lightest such);
 * null when the colour is fine already.
 */
export function farbVorschlag(hex: string): string | null {
  if (kontrastZuWeiss(hex) >= MIN_KONTRAST) return null;
  const [L, C, h] = zuOklch(hex);
  for (let l = L; l > 0; l -= 0.005) {
    // a little less chroma when darker keeps the colour inside sRGB
    const f = ausOklch(l, C * Math.min(1, 0.4 + l), h);
    if (kontrastZuWeiss(f) >= MIN_KONTRAST + 0.05) return f;
  }
  return '#000000';
}
