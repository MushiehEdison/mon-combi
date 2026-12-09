import BottomSheet, { BottomSheetScrollView } from '@gorhom/bottom-sheet';
import React, { useCallback, useEffect, useMemo, useRef } from 'react';
import { useTheme } from '@/theme/provider';
import { mapTokens } from '@/theme/tokens';

export function MapBottomSheet({ index, onIndexChange, children }: { index: number; onIndexChange: (index: number) => void; children: React.ReactNode }) {
  const { colors } = useTheme();
  const sheetRef = useRef<BottomSheet>(null);
  const previousIndex = useRef(index);
  const snapPoints = useMemo(() => [...mapTokens.sheetSnapPoints], []);
  const handleIndicatorStyle = useMemo(() => ({
    backgroundColor: colors.text,
    width: mapTokens.sheetHandleWidth,
    height: mapTokens.sheetHandleHeight,
  }), [colors.text]);
  const backgroundStyle = useMemo(() => ({
    backgroundColor: colors.surface,
    borderTopLeftRadius: mapTokens.sheetCornerRadius,
    borderTopRightRadius: mapTokens.sheetCornerRadius,
  }), [colors.surface]);
  const handleStyle = useMemo(() => ({
    borderTopLeftRadius: mapTokens.sheetCornerRadius,
    borderTopRightRadius: mapTokens.sheetCornerRadius,
  }), []);
  const handleChange = useCallback((nextIndex: number) => {
    previousIndex.current = nextIndex;
    onIndexChange(nextIndex);
  }, [onIndexChange]);

  useEffect(() => {
    if (previousIndex.current === index) return;
    previousIndex.current = index;
    sheetRef.current?.snapToIndex(index);
  }, [index]);

  return <BottomSheet
    ref={sheetRef}
    index={index}
    snapPoints={snapPoints}
    enableDynamicSizing={false}
    onChange={handleChange}
    handleIndicatorStyle={handleIndicatorStyle}
    backgroundStyle={backgroundStyle}
    handleStyle={handleStyle}
  >
    <BottomSheetScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>{children}</BottomSheetScrollView>
  </BottomSheet>;
}
