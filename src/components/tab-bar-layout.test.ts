import { describe, expect, it } from 'vitest';
import { calculateTabBarLayout } from './tab-bar-layout';

const widths = [320, 360, 390, 430, 480] as const;
const tabBars = [
  { name: 'passenger', count: 4, longestLabelWidth: 96 },
  { name: 'driver', count: 5, longestLabelWidth: 72 },
] as const;

describe('calculateTabBarLayout', () => {
  for (const width of widths) {
    for (const tabBar of tabBars) {
      it(`fits the ${tabBar.name} bar at ${width}px`, () => {
        const layout = calculateTabBarLayout(
          width,
          tabBar.count,
          tabBar.longestLabelWidth,
          1.15,
        );

        expect(layout.barInnerWidth).toBe(width - 40);
        expect(layout.fits).toBe(true);
        expect(layout.textWidth).toBeLessThanOrEqual(layout.availableTextWidth);
        expect(layout.pillWidth).toBeCloseTo(54 + layout.textWidth);
        const expectedCircleSize = Math.min(
          44,
          Math.max(
            36,
            (layout.barInnerWidth - layout.pillWidth - (tabBar.count - 1) * 6)
              / (tabBar.count - 1),
          ),
        );
        expect(layout.circleSize).toBeCloseTo(expectedCircleSize);
        expect(layout.circleSize).toBeGreaterThanOrEqual(36);
        expect(layout.circleSize).toBeLessThanOrEqual(44);
      });
    }
  }

  it('keeps the longest driver label at or above 12px at the narrowest width', () => {
    const layout = calculateTabBarLayout(320, 5, 72, 1.15);

    expect(13 * layout.textScale * 1.15).toBeGreaterThanOrEqual(12);
    expect(layout.fits).toBe(true);
    expect(layout.circleSize).toBeGreaterThanOrEqual(36);
  });
});
