import { StyleSheet, View } from 'react-native';
import { AppText, SectionTitle } from '@/components/base';
import { spacing } from '@/theme/tokens';

export function ScreenHeader({ title, eyebrow }: { title: string; eyebrow?: string }) {
  return <View style={styles.wrap}>
    {eyebrow ? <AppText variant="caption">{eyebrow}</AppText> : null}
    <SectionTitle>{title}</SectionTitle>
  </View>;
}

const styles = StyleSheet.create({ wrap: { gap: spacing.x2, paddingBottom: spacing.x2 } });
