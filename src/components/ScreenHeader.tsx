import React from 'react';
import { View } from 'react-native';
import type { Href } from 'expo-router';
import { PageHeader } from '@/components/ui-kit';

/**
 * Page title row. Tab roots show the brand tile on the left; pushed pages pass `back` to get the white back square.
 * (`padded` adds side padding for screens that don't pad their own content.)
 */
export function ScreenHeader({ title, back = false, right, padded = false, fallbackHref }: { title: string; eyebrow?: string; back?: boolean; right?: React.ReactNode; padded?: boolean; fallbackHref?: Href }) {
  const header = <PageHeader title={title} back={back} right={right} fallbackHref={fallbackHref} />;
  return padded ? <View style={{ paddingHorizontal: 16, paddingTop: 12 }}>{header}</View> : header;
}
