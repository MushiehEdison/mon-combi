import { useEffect, useState } from 'react';
import { ArrowUp, ChevronDown, CornerDownRight, CornerUpLeft, CornerUpRight, Flag, Navigation, RotateCcw, RotateCw, Route as RouteIcon } from 'lucide-react-native';
import { Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { AppText, Badge, Button, Card } from '@/components/base';
import { distanceAlongRouteMeters, getNextRouteStep, getRouteDisplayState, type RouteOption } from '@/services/route-geometry';
import type { RouteResult } from '@/services/getRoute';
import type { MapCoordinate } from './types';
import { useTheme } from '@/theme/provider';
import { formatDistance, formatDuration, formatTime } from '@/utils/format';
import { spacing } from '@/theme/tokens';

type Props = {
  route: RouteResult | null;
  selectedAlternative: number;
  progressCoordinate?: MapCoordinate | null;
  onSelectAlternative: (index: number) => void;
  onRetry: () => void;
};

export function getSelectedRoute(route: RouteResult | null, selectedAlternative: number): RouteOption | null {
  if (!route) return null;
  return selectedAlternative === 0 ? route : route.alternatives[selectedAlternative - 1] ?? route;
}

export function getOtherRouteOptions(route: RouteResult | null, selectedAlternative: number): RouteOption[] {
  if (!route) return [];
  return [route, ...route.alternatives].filter((_, index) => index !== selectedAlternative);
}

export function RouteGuidance({ route, selectedAlternative, progressCoordinate, onSelectAlternative, onRetry }: Props) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const [stepsOpen, setStepsOpen] = useState(false);
  const selected = getSelectedRoute(route, selectedAlternative);
  const [currentTime, setCurrentTime] = useState(0);
  useEffect(() => {
    if (!selected) return;
    const timer = setTimeout(() => setCurrentTime(Date.now()), 0);
    return () => clearTimeout(timer);
  }, [selected, selectedAlternative]);
  if (!route || !selected) return null;
  const displayState = getRouteDisplayState(route.approximate);
  const arrivalAt = !route.approximate && currentTime && selected.durationSeconds > 0
    ? formatTime(new Date(currentTime + selected.durationSeconds * 1000))
    : null;
  const progressMeters = progressCoordinate ? distanceAlongRouteMeters(progressCoordinate, selected.coordinates) : 0;
  const nextStepInfo = getNextRouteStep(selected.steps, progressMeters);
  const nextStep = nextStepInfo?.step;
  return (
    <Card style={styles.card}>
      <View style={styles.heading}>
        <RouteIcon size={20} color={colors.blue} />
        <AppText variant="section" style={styles.flex}>{t('routing.summary')}</AppText>
        {displayState.approximate ? <Badge tone="warning">{t('routing.straightDistanceLabel')}</Badge> : null}
      </View>
      {route.approximate
        ? <AppText variant="label">{formatDistance(selected.distanceMeters)}</AppText>
        : <AppText variant="label">{t('routing.distanceAndDuration', {
            distance: formatDistance(selected.distanceMeters),
            duration: formatDuration(selected.durationSeconds),
          })}</AppText>}
      {arrivalAt ? <AppText variant="caption" style={{ color: colors.textMuted }}>{t('routing.arrival', { time: arrivalAt })}</AppText> : null}
      {nextStep ? (
        <View style={[styles.instruction, { backgroundColor: colors.blueTint }]}>
          <ManeuverIcon type={nextStep.maneuverType} color={colors.blue} />
          <View style={styles.flex}>
            <AppText variant="label">{nextStep.instruction}</AppText>
            {nextStep.streetName ? <AppText variant="caption" style={{ color: colors.textMuted }}>{nextStep.streetName}</AppText> : null}
          </View>
          <AppText variant="caption" style={{ color: colors.blue }}>{formatDistance(nextStepInfo?.remainingMeters ?? nextStep.distanceMeters)}</AppText>
        </View>
      ) : null}
      {route.alternatives.length ? (
        <View style={styles.alternatives}>
          <AlternativeChip selected={selectedAlternative === 0} label={t('routing.mainRoute')} onPress={() => onSelectAlternative(0)} />
          {route.alternatives.map((alternative, index) => (
            <AlternativeChip
              key={`${alternative.distanceMeters}-${index}`}
              selected={selectedAlternative === index + 1}
              label={t('routing.alternativeRoute', { number: index + 1 })}
              onPress={() => onSelectAlternative(index + 1)}
            />
          ))}
        </View>
      ) : null}
      {selected.steps.length ? (
        <>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ expanded: stepsOpen }}
            onPress={() => setStepsOpen((open) => !open)}
            style={styles.stepsToggle}
          >
            <AppText variant="label" style={{ color: colors.blue }}>{t(stepsOpen ? 'routing.hideSteps' : 'routing.showSteps')}</AppText>
            <ChevronDown size={18} color={colors.blue} style={stepsOpen ? styles.rotated : undefined} />
          </Pressable>
          {stepsOpen ? selected.steps.map((step, index) => (
            <View key={`${step.instruction}-${index}`} style={[styles.step, { borderTopColor: colors.border }]}>
              <ManeuverIcon type={step.maneuverType} color={colors.textMuted} size={18} />
              <View style={styles.flex}>
                <AppText variant="label">{step.instruction}</AppText>
                {step.streetName ? <AppText variant="caption" style={{ color: colors.textMuted }}>{step.streetName}</AppText> : null}
              </View>
              <AppText variant="caption" style={{ color: colors.textMuted }}>{formatDistance(step.distanceMeters)}</AppText>
            </View>
          )) : null}
        </>
      ) : route.approximate ? null : <AppText variant="caption" style={{ color: colors.textMuted }}>{t('routing.noInstructions')}</AppText>}
      {displayState.retryAvailable ? (
        <Button variant="secondary" onPress={onRetry}>
          <View style={styles.retryLabel}><RotateCcw size={16} color={colors.text} /><AppText variant="label">{t('routing.retry')}</AppText></View>
        </Button>
      ) : null}
    </Card>
  );
}

function ManeuverIcon({ type, color, size = 20 }: { type: string; color: string; size?: number }) {
  const Icon = ({
    '0': CornerUpLeft,
    '1': CornerUpRight,
    '2': CornerUpLeft,
    '3': CornerUpRight,
    '4': CornerUpLeft,
    '5': CornerUpRight,
    '6': ArrowUp,
    '7': RotateCw,
    '8': RotateCw,
    '9': RotateCcw,
    '10': Flag,
    '11': Navigation,
    '12': CornerUpLeft,
    '13': CornerUpRight,
  } as Record<string, typeof Navigation>)[type] ?? CornerDownRight;
  return <Icon size={size} color={color} />;
}

function AlternativeChip({ selected, label, onPress }: { selected: boolean; label: string; onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={[styles.alternativeChip, { backgroundColor: selected ? colors.blueTint : colors.surfaceMuted, borderColor: selected ? colors.blue : colors.border }]}
    >
      <AppText variant="caption" style={{ color: selected ? colors.blue : colors.text }}>{label}</AppText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing.x3 },
  heading: { minHeight: spacing.touchTarget, flexDirection: 'row', alignItems: 'center', gap: spacing.x2 },
  flex: { flex: 1 },
  instruction: { minHeight: spacing.touchTarget, flexDirection: 'row', alignItems: 'center', gap: spacing.x2, borderRadius: spacing.x3, paddingHorizontal: spacing.x3, paddingVertical: spacing.x2 },
  alternatives: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.x2 },
  alternativeChip: { minHeight: spacing.touchTarget, justifyContent: 'center', borderWidth: 1, borderRadius: spacing.x3, paddingHorizontal: spacing.x3 },
  stepsToggle: { minHeight: spacing.touchTarget, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  rotated: { transform: [{ rotate: '180deg' }] },
  step: { minHeight: spacing.touchTarget, flexDirection: 'row', alignItems: 'center', gap: spacing.x2, borderTopWidth: 1, paddingTop: spacing.x2 },
  retryLabel: { minHeight: spacing.touchTarget, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.x2 },
});
