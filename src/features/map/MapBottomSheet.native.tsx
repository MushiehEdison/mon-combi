import BottomSheet, { BottomSheetScrollView } from '@gorhom/bottom-sheet';
import React, { useEffect, useMemo, useRef } from 'react';
import { useTheme } from '@/theme/provider';

export function MapBottomSheet({ index, onIndexChange, children }: { index: number; onIndexChange: (index: number) => void; children: React.ReactNode }) {
  const { colors } = useTheme();
  const sheetRef = useRef<BottomSheet>(null);
  const previousIndex = useRef(index);
  const snapPoints = useMemo(() => ['22%', '50%', '90%'], []);
  useEffect(() => { if (previousIndex.current !== index) { previousIndex.current = index; sheetRef.current?.snapToIndex(index); } }, [index]);
  return <BottomSheet ref={sheetRef} index={0} snapPoints={snapPoints} enableDynamicSizing={false} onChange={onIndexChange} handleIndicatorStyle={{ backgroundColor: colors.text, width: 42, height: 5 }} backgroundStyle={{ backgroundColor: colors.surface, borderTopLeftRadius: 24, borderTopRightRadius: 24 }} handleStyle={{ borderTopLeftRadius: 24, borderTopRightRadius: 24 }}>
    <BottomSheetScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>{children}</BottomSheetScrollView>
  </BottomSheet>;
}
