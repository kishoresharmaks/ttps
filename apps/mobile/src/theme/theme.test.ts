import { describe, expect, it, vi } from 'vitest';

vi.mock('react-native', () => ({
  Platform: {
    OS: 'android',
    select: (spec: Record<string, unknown>) => spec['android'] ?? spec['default'],
  },
}));

import { colors, radius, sizes, spacing, typography } from './index';

describe('Vayal Organic Modernism design tokens', () => {
  it('defines exact brand palette and semantic tokens', () => {
    expect(colors.warmAlabaster).toBe('#FAF9F6');
    expect(colors.deepHarvestGreen).toBe('#133822');
    expect(colors.terracottaAccent).toBe('#D4652F');
    expect(colors.sandSurface).toBe('#F2ECE1');
    expect(colors.softSage).toBe('#E7EFE9');
    expect(colors.warmTerracottaTint).toBe('#FDF2EC');
    expect(colors.heroOverlay).toBe('rgba(19, 56, 34, 0.72)');
    expect(colors.error).toBeTruthy();
    expect(colors.success).toBeTruthy();
    expect(colors.warning).toBeTruthy();
    expect(colors.disabledBg).toBeTruthy();
  });

  it('enforces Android accessible touch targets and complete typography scale', () => {
    expect(sizes.minTouchTarget).toBeGreaterThanOrEqual(44);
    expect(sizes.buttonHeight).toBeGreaterThanOrEqual(44);
    expect(sizes.inputHeight).toBeGreaterThanOrEqual(44);
    expect(spacing.md).toBe(16);
    expect(radius.lg).toBeGreaterThan(radius.sm);
    expect(Object.keys(typography)).toEqual([
      'display',
      'h1',
      'h2',
      'h3',
      'body',
      'bodySmall',
      'label',
      'caption',
      'button',
    ]);
  });
});
