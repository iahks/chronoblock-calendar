import { RGB } from '../types';

export interface NamedColor {
  name: string;
  rgb: RGB;
}

/**
 * 16 perceptually distinct colors ordered so adjacent entries maximize
 * visual separation in hue, lightness, and saturation.
 */
export const DISTINCT_PALETTE: NamedColor[] = [
  { name: '鈷藍', rgb: { r: 37, g: 99, b: 235 } },
  { name: '亮橘', rgb: { r: 234, g: 88, b: 12 } },
  { name: '翡翠綠', rgb: { r: 5, g: 150, b: 105 } },
  { name: '皇家紫', rgb: { r: 147, g: 51, b: 234 } },
  { name: '莓果紅', rgb: { r: 225, g: 29, b: 72 } },
  { name: '海洋青', rgb: { r: 8, g: 145, b: 178 } },
  { name: '琥珀黃', rgb: { r: 202, g: 138, b: 4 } },
  { name: '深靛藍', rgb: { r: 79, g: 70, b: 229 } },
  { name: '青蘋綠', rgb: { r: 101, g: 163, b: 13 } },
  { name: '桃粉紅', rgb: { r: 219, g: 39, b: 119 } },
  { name: '松石綠', rgb: { r: 13, g: 148, b: 136 } },
  { name: '焦糖棕', rgb: { r: 180, g: 83, b: 9 } },
  { name: '紫羅蘭', rgb: { r: 124, g: 58, b: 237 } },
  { name: '朱砂紅', rgb: { r: 220, g: 38, b: 38 } },
  { name: '天際藍', rgb: { r: 2, g: 132, b: 199 } },
  { name: '岩板灰', rgb: { r: 71, g: 85, b: 105 } },
];

export function clampByte(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(255, Math.round(value)));
}

export function normalizeRgb(rgb: RGB): RGB {
  return {
    r: clampByte(rgb.r),
    g: clampByte(rgb.g),
    b: clampByte(rgb.b),
  };
}

export function rgbToHex(rgb: RGB): string {
  const { r, g, b } = normalizeRgb(rgb);
  return (
    '#' +
    [r, g, b]
      .map((c) => c.toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase()
  );
}

export function hexToRgb(hex: string): RGB | null {
  const cleaned = hex.trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{3}$/.test(cleaned)) {
    const r = parseInt(cleaned[0] + cleaned[0], 16);
    const g = parseInt(cleaned[1] + cleaned[1], 16);
    const b = parseInt(cleaned[2] + cleaned[2], 16);
    return { r, g, b };
  }
  if (/^[0-9a-fA-F]{6}$/.test(cleaned)) {
    const r = parseInt(cleaned.slice(0, 2), 16);
    const g = parseInt(cleaned.slice(2, 4), 16);
    const b = parseInt(cleaned.slice(4, 6), 16);
    return { r, g, b };
  }
  return null;
}

export function rgbToCss(rgb: RGB): string {
  const { r, g, b } = normalizeRgb(rgb);
  return `rgb(${r}, ${g}, ${b})`;
}

export function rgbaToCss(rgb: RGB, alpha: number): string {
  const { r, g, b } = normalizeRgb(rgb);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/**
 * Relative luminance per WCAG 2.1 to pick crisp readable text color.
 */
export function getContrastTextColor(rgb: RGB): string {
  const toLinear = (c: number) => {
    const s = clampByte(c) / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  const lum = 0.2126 * toLinear(rgb.r) + 0.7152 * toLinear(rgb.g) + 0.0722 * toLinear(rgb.b);
  return lum > 0.36 ? '#0F172A' : '#FFFFFF';
}

export function mixWithWhite(rgb: RGB, ratio: number): RGB {
  const t = Math.max(0, Math.min(1, ratio));
  return {
    r: Math.round(rgb.r + (255 - rgb.r) * t),
    g: Math.round(rgb.g + (255 - rgb.g) * t),
    b: Math.round(rgb.b + (255 - rgb.b) * t),
  };
}

export function mixWithBlack(rgb: RGB, ratio: number): RGB {
  const t = Math.max(0, Math.min(1, ratio));
  return {
    r: Math.round(rgb.r * (1 - t)),
    g: Math.round(rgb.g * (1 - t)),
    b: Math.round(rgb.b * (1 - t)),
  };
}

function colorDistanceSq(a: RGB, b: RGB): number {
  const dr = a.r - b.r;
  const dg = a.g - b.g;
  const db = a.b - b.b;
  return dr * dr + dg * dg + db * db;
}

function hslToRgb(h: number, s: number, l: number): RGB {
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const hp = (((h % 360) + 360) % 360) / 60;
  const x = c * (1 - Math.abs((hp % 2) - 1));
  let r1 = 0,
    g1 = 0,
    b1 = 0;
  if (hp < 1) [r1, g1, b1] = [c, x, 0];
  else if (hp < 2) [r1, g1, b1] = [x, c, 0];
  else if (hp < 3) [r1, g1, b1] = [0, c, x];
  else if (hp < 4) [r1, g1, b1] = [0, x, c];
  else if (hp < 5) [r1, g1, b1] = [x, 0, c];
  else [r1, g1, b1] = [c, 0, x];
  const m = l - c / 2;
  return {
    r: Math.round((r1 + m) * 255),
    g: Math.round((g1 + m) * 255),
    b: Math.round((b1 + m) * 255),
  };
}

/**
 * Picks the next ordered distinct palette color not closely used yet.
 * Falls back to golden-angle hue stepping once all 16 presets are used.
 */
export function getNextDistinctColor(existingColors: RGB[]): RGB {
  for (const item of DISTINCT_PALETTE) {
    const tooClose = existingColors.some((c) => colorDistanceSq(c, item.rgb) < 900);
    if (!tooClose) {
      return { ...item.rgb };
    }
  }
  const index = existingColors.length;
  const hue = (index * 137.508 + 25) % 360;
  return hslToRgb(hue, 0.72, 0.45);
}
