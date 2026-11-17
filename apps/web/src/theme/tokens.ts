export const COLORS = {
  crypt: '#0B0A10',
  surface: '#16131F',
  raised: '#221D2E',
  bone: '#EDE6D6',
  mist: '#A9A1B8',
  ectoplasm: '#7CFFB2',
  pumpkin: '#FF8A3D',
  blood: '#E5484D',
  bloodText: '#FF6B6F',
} as const;

export type ColorToken = keyof typeof COLORS;

export const MOTION_MS = {
  materialize: 400,
  glowPulse: 600,
  candle: 600,
  fogDrift: 600,
} as const;

export const GLOW = {
  ectoplasm: '0 0 12px rgba(124, 255, 178, 0.45)',
  blood: '0 0 10px rgba(229, 72, 77, 0.4)',
  pumpkin: '0 0 8px rgba(255, 138, 61, 0.5)',
} as const;

export const FOG = {
  opacity: 0.3,
  tint: 'rgba(22, 19, 31, 0.55)',
} as const;

export interface TextPair {
  readonly text: ColorToken;
  readonly bg: ColorToken;
}

export const TEXT_PAIRS: readonly TextPair[] = [
  { text: 'bone', bg: 'crypt' },
  { text: 'bone', bg: 'surface' },
  { text: 'bone', bg: 'raised' },
  { text: 'mist', bg: 'crypt' },
  { text: 'mist', bg: 'surface' },
  { text: 'mist', bg: 'raised' },
  { text: 'ectoplasm', bg: 'crypt' },
  { text: 'ectoplasm', bg: 'surface' },
  { text: 'ectoplasm', bg: 'raised' },
  { text: 'pumpkin', bg: 'crypt' },
  { text: 'pumpkin', bg: 'surface' },
  { text: 'pumpkin', bg: 'raised' },
  { text: 'bloodText', bg: 'raised' },
  { text: 'blood', bg: 'surface' },
] as const;

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  return [r, g, b];
}

function relativeLuminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((c) =>
    c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4),
  ) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(foregroundHex: string, backgroundHex: string): number {
  const l1 = relativeLuminance(foregroundHex);
  const l2 = relativeLuminance(backgroundHex);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}
