import { describe, expect, it } from 'vitest';
import { calculateTabBarLayout } from './tab-bar-layout';

describe('calculateTabBarLayout', () => {
  it('fits a long driver label at 320px phone width', () => {
    const layout = calculateTabBarLayout(296, 5, 80);

    expect(layout.inactiveSize).toBe(38);
    expect(layout.labelScale).toBeGreaterThanOrEqual(0.85);
    expect(80 * layout.labelScale).toBeLessThanOrEqual(layout.maxLabelWidth);
    expect(layout.activeWidth + 4 * (layout.inactiveSize + layout.rowGap)).toBe(284);
  });

  it('keeps passenger labels at full size on 320px screens', () => {
    const layout = calculateTabBarLayout(296, 4, 60);

    expect(layout.labelScale).toBe(1);
    expect(60).toBeLessThanOrEqual(layout.maxLabelWidth);
  });

  it('provides extra label room on wider phones', () => {
    const layout = calculateTabBarLayout(406, 5, 80);

    expect(layout.inactiveSize).toBe(44);
    expect(layout.labelScale).toBe(1);
    expect(80).toBeLessThanOrEqual(layout.maxLabelWidth);
  });
});
