const CAPSULE_PADDING = 6;
const ICON_SIZE = 22;
const MIN_LABEL_SCALE = 0.85;

export type TabBarLayout = {
  inactiveSize: number;
  rowGap: number;
  horizontalPadding: number;
  iconLabelGap: number;
  activeWidth: number;
  maxLabelWidth: number;
  labelScale: number;
};

export function calculateTabBarLayout(
  rowWidth: number,
  itemCount: number,
  activeLabelWidth: number,
): TabBarLayout {
  const inactiveSize = rowWidth < 360 ? 38 : rowWidth < 400 ? 40 : 44;
  const rowGap = rowWidth < 360 ? 4 : rowWidth < 400 ? 6 : 8;
  const horizontalPadding = inactiveSize === 38 ? 8 : inactiveSize === 40 ? 9 : 10;
  const iconLabelGap = inactiveSize < 44 ? 6 : 8;
  const availableWidth = Math.max(0, rowWidth - CAPSULE_PADDING * 2);
  const activeWidth = Math.max(
    inactiveSize,
    availableWidth - Math.max(0, itemCount - 1) * (inactiveSize + rowGap),
  );
  const maxLabelWidth = Math.max(
    0,
    activeWidth - horizontalPadding * 2 - ICON_SIZE - iconLabelGap,
  );
  const labelScale = activeLabelWidth > maxLabelWidth && activeLabelWidth > 0
    ? Math.max(MIN_LABEL_SCALE, maxLabelWidth / activeLabelWidth)
    : 1;

  return {
    inactiveSize,
    rowGap,
    horizontalPadding,
    iconLabelGap,
    activeWidth,
    maxLabelWidth,
    labelScale,
  };
}
