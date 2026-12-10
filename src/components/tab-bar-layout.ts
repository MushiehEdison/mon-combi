export const TAB_BAR_SIZING = {
  sideMargin: 12,
  horizontalPadding: 8,
  itemGap: 6,
  activeIconSize: 20,
  inactiveIconSize: 22,
  activeLabelGap: 6,
  activeHorizontalPadding: 14,
  minCircleSize: 36,
  maxCircleSize: 44,
  baseLabelSize: 13,
  minLabelSize: 12,
  maxFontScale: 1.15,
  itemHeight: 44,
  barHeight: 60,
} as const;

export type TabBarLayout = {
  barInnerWidth: number;
  circleSize: number;
  pillWidth: number;
  textWidth: number;
  textScale: number;
  availableTextWidth: number;
  fits: boolean;
};

export function calculateTabBarLayout(
  containerWidth: number,
  tabCount: number,
  measuredLabelWidth: number,
  fontScale = 1,
): TabBarLayout {
  const inactiveCount = Math.max(0, tabCount - 1);
  const barInnerWidth = Math.max(
    0,
    containerWidth - TAB_BAR_SIZING.sideMargin * 2 - TAB_BAR_SIZING.horizontalPadding * 2,
  );
  const gaps = Math.max(0, tabCount - 1) * TAB_BAR_SIZING.itemGap;
  const fixedPillWidth =
    TAB_BAR_SIZING.activeIconSize
      + TAB_BAR_SIZING.activeLabelGap
      + TAB_BAR_SIZING.activeHorizontalPadding * 2;
  const availableTextWidth = Math.max(
    0,
    barInnerWidth - gaps - inactiveCount * TAB_BAR_SIZING.minCircleSize - fixedPillWidth,
  );
  const cappedFontScale = Math.min(Math.max(fontScale, 1), TAB_BAR_SIZING.maxFontScale);
  const minimumTextScale = TAB_BAR_SIZING.minLabelSize
    / (TAB_BAR_SIZING.baseLabelSize * cappedFontScale);
  const requiredTextScale =
    measuredLabelWidth > 0
      ? Math.min(1, availableTextWidth / measuredLabelWidth)
      : 1;
  const textScale = Math.max(minimumTextScale, requiredTextScale);
  const textWidth = measuredLabelWidth * textScale;
  const pillWidth = fixedPillWidth + textWidth;
  const circleSize =
    inactiveCount > 0
      ? Math.min(
          TAB_BAR_SIZING.maxCircleSize,
          Math.max(
            TAB_BAR_SIZING.minCircleSize,
            (barInnerWidth - pillWidth - gaps) / inactiveCount,
          ),
        )
      : TAB_BAR_SIZING.maxCircleSize;

  return {
    barInnerWidth,
    circleSize,
    pillWidth,
    textWidth,
    textScale,
    availableTextWidth,
    fits: textWidth <= availableTextWidth + 0.001,
  };
}
