import { describe, expect, it } from 'vitest';
import { COLORS, MOTION_MS, TEXT_PAIRS, contrastRatio } from './tokens';

describe('theme tokens', () => {
  it('ensures every declared text/background pair has a WCAG contrast ratio >= 4.5:1', () => {
    const requiredPairs = [
      ['bone', 'crypt'],
      ['bone', 'surface'],
      ['bone', 'raised'],
      ['mist', 'crypt'],
      ['mist', 'surface'],
      ['mist', 'raised'],
      ['ectoplasm', 'crypt'],
      ['ectoplasm', 'surface'],
      ['ectoplasm', 'raised'],
      ['pumpkin', 'crypt'],
      ['pumpkin', 'surface'],
      ['pumpkin', 'raised'],
      ['bloodText', 'raised'],
      ['blood', 'surface'],
    ] as const;

    for (const [fg, bg] of requiredPairs) {
      expect(TEXT_PAIRS).toContainEqual({ text: fg, bg });
    }

    for (const pair of TEXT_PAIRS) {
      const ratio = contrastRatio(COLORS[pair.text], COLORS[pair.bg]);
      expect(ratio, `${pair.text} on ${pair.bg}`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('does not declare blood on raised as a text pair (measured ~4.18:1)', () => {
    expect(TEXT_PAIRS).not.toContainEqual({ text: 'blood', bg: 'raised' });
    const ratio = contrastRatio(COLORS.blood, COLORS.raised);
    expect(ratio).toBeLessThan(4.5);
  });

  it('keeps every motion duration <= 600 ms', () => {
    for (const [name, duration] of Object.entries(MOTION_MS)) {
      expect(duration, name).toBeGreaterThan(0);
      expect(duration, name).toBeLessThanOrEqual(600);
    }
  });
});
