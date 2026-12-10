import { Clock, Home, Map as MapIcon, MapPin, Settings, UserRound, Wallet } from 'lucide-react-native';
import type { BottomTabBarProps } from 'expo-router/build/layouts/Tabs';
import type { LucideIcon } from 'lucide-react-native';
import { useEffect, useMemo, useState } from 'react';
import { Platform, Pressable, StyleSheet, View, useWindowDimensions, type TextStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { AppText } from '@/components/base';
import { ICON_STROKE } from '@/components/ui-kit';
import { calculateTabBarLayout, TAB_BAR_SIZING } from '@/components/tab-bar-layout';
import { useTheme } from '@/theme/provider';
import { darkColors, lightColors, radius, spacing, type ThemeColors } from '@/theme/tokens';

type ThemeVariant = 'clair' | 'sombre';
type TabBarItem = { key: string; label: string; accessibilityLabel: string; Icon: LucideIcon };
type TabBarVisualProps = {
  items: TabBarItem[];
  activeIndex: number;
  bottomInset: number;
  onSelect: (item: TabBarItem) => void;
  capsuleTransparent?: boolean;
  colors?: ThemeColors;
};

const TAB_SWITCH_TIMING = { duration: 180, easing: Easing.out(Easing.cubic) };
const LABEL_FADE_TIMING = { duration: 120, easing: Easing.out(Easing.quad) };
type WebTextStyle = TextStyle & { whiteSpace: 'nowrap'; textOverflow: 'clip' };
const WEB_NO_WRAP_STYLE: WebTextStyle | null = Platform.OS === 'web'
  ? { whiteSpace: 'nowrap', textOverflow: 'clip' }
  : null;
const TAB_KEYS: Record<string, string> = {
  index: 'home',
  point: 'point',
  destinations: 'destinations',
  settings: 'settings',
  map: 'map',
  history: 'history',
  payments: 'payments',
  profile: 'profile',
};
const DRIVER_TABS = ['index', 'map', 'history', 'payments', 'profile'] as const;
const PASSENGER_TABS = ['index', 'point', 'destinations', 'settings'] as const;

function tabLabel(key: string, t: (key: string) => string): string {
  return t(`common.tabs.${TAB_KEYS[key] ?? key}`);
}

function tabAccessibilityLabel(key: string, t: (key: string) => string): string {
  return t(key === 'point' ? 'common.tabs.pointAccessibility' : `common.tabs.${TAB_KEYS[key] ?? key}`);
}

function TabBarItemView({
  item,
  expanded,
  pillWidth,
  circleSize,
  textWidth,
  textScale,
  labelMeasured,
  colors,
  reduceMotion,
  selectedIndex,
  index,
  onSelect,
}: {
  item: TabBarItem;
  expanded: boolean;
  pillWidth: number;
  circleSize: number;
  textWidth: number;
  textScale: number;
  labelMeasured: boolean;
  colors: ThemeColors;
  reduceMotion: boolean;
  selectedIndex: { value: number };
  index: number;
  onSelect: () => void;
}) {
  const Icon = item.Icon;
  const labelSlotWidth = textWidth + TAB_BAR_SIZING.activeLabelGap;
  const slotStyle = useAnimatedStyle(() => {
    const active = selectedIndex.value === index;
    const width = active ? pillWidth : circleSize;
    return { width: reduceMotion ? width : withTiming(width, TAB_SWITCH_TIMING) };
  }, [circleSize, index, pillWidth, reduceMotion]);
  const labelSlotStyle = useAnimatedStyle(() => {
    const active = selectedIndex.value === index;
    const width = active ? labelSlotWidth : 0;
    const paddingLeft = active ? TAB_BAR_SIZING.activeLabelGap : 0;
    return {
      width: reduceMotion ? width : withTiming(width, TAB_SWITCH_TIMING),
      paddingLeft: reduceMotion ? paddingLeft : withTiming(paddingLeft, TAB_SWITCH_TIMING),
    };
  }, [index, labelSlotWidth, reduceMotion]);
  const labelStyle = useAnimatedStyle(() => ({
    opacity: selectedIndex.value === index && labelMeasured
      ? reduceMotion
        ? 1
        : withTiming(1, LABEL_FADE_TIMING)
      : reduceMotion
        ? 0
        : withTiming(0, LABEL_FADE_TIMING),
  }), [index, labelMeasured, reduceMotion]);
  const pillBackgroundStyle = useAnimatedStyle(() => {
    const active = selectedIndex.value === index;
    const backgroundColor = active ? colors.tabBarAccent : colors.tabBarCircle;
    const borderColor = active ? colors.tabBarAccent : colors.tabBarRing;
    return {
      backgroundColor: reduceMotion ? backgroundColor : withTiming(backgroundColor, TAB_SWITCH_TIMING),
      borderColor: reduceMotion ? borderColor : withTiming(borderColor, TAB_SWITCH_TIMING),
    };
  }, [colors, index, reduceMotion]);

  return (
    <Animated.View
      style={[
        styles.buttonSlot,
        slotStyle,
        !expanded && { shadowColor: colors.shadow },
        !expanded && styles.inactiveShadow,
      ]}
    >
      <Pressable
        accessibilityRole="tab"
        accessibilityLabel={item.accessibilityLabel}
        accessibilityState={{ selected: expanded }}
        hitSlop={4}
        onPress={onSelect}
        style={({ pressed }) => [styles.pressable, pressed && styles.pressed]}
      >
        <Animated.View style={[styles.pill, { height: TAB_BAR_SIZING.itemHeight, borderRadius: radius.pill }]}>
          <Animated.View
            pointerEvents="none"
            style={[styles.pillBackground, pillBackgroundStyle]}
          />
          <View
            style={[
              styles.content,
              {
                paddingHorizontal: expanded ? TAB_BAR_SIZING.activeHorizontalPadding : 0,
                justifyContent: expanded ? 'flex-start' : 'center',
              },
            ]}
          >
            <View
              style={[
                styles.icon,
                {
                  width: expanded
                    ? TAB_BAR_SIZING.activeIconSize
                    : TAB_BAR_SIZING.inactiveIconSize,
                  height: TAB_BAR_SIZING.itemHeight,
                },
              ]}
            >
              <Icon
                size={expanded
                  ? TAB_BAR_SIZING.activeIconSize
                  : TAB_BAR_SIZING.inactiveIconSize}
                strokeWidth={ICON_STROKE}
                color={expanded ? colors.white : colors.text}
              />
            </View>
            <Animated.View
              pointerEvents="none"
              style={[
                styles.labelSlot,
                { height: TAB_BAR_SIZING.itemHeight },
                labelSlotStyle,
                labelStyle,
              ]}
            >
              <AppText
                variant="label"
                numberOfLines={1}
                ellipsizeMode="clip"
                allowFontScaling
                maxFontSizeMultiplier={TAB_BAR_SIZING.maxFontScale}
                style={[
                  styles.activeLabel,
                  {
                    color: colors.white,
                    width: textWidth,
                    fontSize: TAB_BAR_SIZING.baseLabelSize * textScale,
                  },
                  WEB_NO_WRAP_STYLE,
                ]}
              >
                {item.label}
              </AppText>
            </Animated.View>
          </View>
        </Animated.View>
      </Pressable>
    </Animated.View>
  );
}

function TabBarVisual({
  items,
  activeIndex,
  bottomInset,
  onSelect,
  capsuleTransparent = false,
  colors: previewColors,
}: TabBarVisualProps) {
  const { colors: themeColors } = useTheme();
  const colors = previewColors ?? themeColors;
  const { fontScale } = useWindowDimensions();
  const reduceMotion = useReducedMotion();
  const selectedTabIndex = useSharedValue(activeIndex);
  const [containerWidth, setContainerWidth] = useState(0);
  const [fontRevision, setFontRevision] = useState(0);
  const [measuredLabels, setMeasuredLabels] = useState<{
    context: string;
    widths: Record<string, number>;
  }>({ context: '', widths: {} });
  const measurementContext = `${fontScale}:${fontRevision}`;
  const labelWidths = measuredLabels.context === measurementContext ? measuredLabels.widths : {};

  useEffect(() => {
    if (selectedTabIndex.value !== activeIndex) selectedTabIndex.value = activeIndex;
  }, [activeIndex, selectedTabIndex]);

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined' || !document.fonts) return;
    let active = true;
    const remeasure = () => {
      if (active) setFontRevision((revision) => revision + 1);
    };
    document.fonts.addEventListener('loadingdone', remeasure);
    void document.fonts.ready.then(remeasure);
    return () => {
      active = false;
      document.fonts.removeEventListener('loadingdone', remeasure);
    };
  }, []);

  const activeItem = items[activeIndex];
  const activeLabelWidth = activeItem ? labelWidths[activeItem.key] ?? 0 : 0;
  const layout = calculateTabBarLayout(
    containerWidth,
    items.length,
    activeLabelWidth,
    fontScale,
  );

  return (
    <View
      onLayout={(event) => {
        const width = event.nativeEvent.layout.width;
        setContainerWidth((current) => current === width ? current : width);
      }}
      style={[styles.bar, { paddingBottom: Math.max(bottomInset + spacing.x3, spacing.x3) }]}
    >
      <View
        style={[
          styles.capsule,
          {
            backgroundColor: capsuleTransparent ? 'transparent' : colors.tabBarCapsule,
            shadowColor: colors.shadow,
          },
        ]}
      >
        {items.map((item) => (
          <AppText
            key={`measure-${item.key}-${measurementContext}`}
            accessible={false}
            pointerEvents="none"
            variant="label"
            numberOfLines={1}
            ellipsizeMode="clip"
            allowFontScaling
            maxFontSizeMultiplier={TAB_BAR_SIZING.maxFontScale}
            onLayout={(event) => {
              const width = Math.ceil(event.nativeEvent.layout.width);
              setMeasuredLabels((current) => {
                const widths = current.context === measurementContext ? current.widths : {};
                return widths[item.key] === width
                  ? current
                  : { context: measurementContext, widths: { ...widths, [item.key]: width } };
              });
            }}
            style={[styles.activeLabel, styles.measureLabel]}
          >
            {item.label}
          </AppText>
        ))}
        <View accessibilityRole="tablist" style={styles.row}>
          {items.map((item, index) => (
            <TabBarItemView
              key={item.key}
              item={item}
              expanded={index === activeIndex}
              pillWidth={layout.pillWidth}
              circleSize={layout.circleSize}
              textWidth={layout.textWidth}
              textScale={layout.textScale}
              labelMeasured={activeLabelWidth > 0}
              colors={colors}
              reduceMotion={reduceMotion}
              selectedIndex={selectedTabIndex}
              index={index}
              onSelect={() => {
                selectedTabIndex.value = index;
                onSelect(item);
              }}
            />
          ))}
        </View>
      </View>
    </View>
  );
}

export function FloatingTabBar({
  state,
  emitter,
  navigateToTab,
  icons,
  capsuleTransparent = false,
}: BottomTabBarProps & { icons: Record<string, LucideIcon>; capsuleTransparent?: boolean }) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const items = useMemo(
    () => state.routes
      .filter((route) => icons[route.name])
      .map((route) => ({
        key: route.key,
        label: tabLabel(route.name, t),
        accessibilityLabel: tabAccessibilityLabel(route.name, t),
        Icon: icons[route.name],
      })),
    [icons, state.routes, t],
  );
  const activeKey = state.routes[state.index]?.key;
  const activeIndex = items.findIndex((item) => item.key === activeKey);

  return (
    <TabBarVisual
      items={items}
      activeIndex={activeIndex}
      bottomInset={insets.bottom}
      capsuleTransparent={capsuleTransparent}
      onSelect={(item) => {
        const event = emitter.emit({ type: 'tabPress', target: item.key, canPreventDefault: true });
        if (item.key !== activeKey && !event.defaultPrevented) navigateToTab(item.key);
      }}
    />
  );
}

function getPreviewItems(keys: readonly string[], labelFor: (key: string) => string): TabBarItem[] {
  const icons: Record<string, LucideIcon> = {
    index: Home,
    point: MapPin,
    destinations: Clock,
    settings: Settings,
    map: MapIcon,
    history: Clock,
    payments: Wallet,
    profile: UserRound,
  };
  return keys.map((key) => ({
    key,
    label: labelFor(key),
    accessibilityLabel: key === 'point' ? labelFor('pointAccessibility') : labelFor(key),
    Icon: icons[key],
  }));
}

export function TabBarPreview({ variant, activeIndex, theme }: {
  variant: 'passenger' | 'driver';
  activeIndex: number;
  theme: ThemeVariant;
}) {
  const { t } = useTranslation();
  const keys = variant === 'passenger' ? PASSENGER_TABS : DRIVER_TABS;
  const items = useMemo(
    () => getPreviewItems(keys, (key) => t(`common.tabs.${key === 'index' ? 'home' : key}`)),
    [keys, t],
  );
  const [selectedIndex, setSelectedIndex] = useState(activeIndex);

  return (
    <TabBarVisual
      items={items}
      activeIndex={selectedIndex}
      bottomInset={0}
      onSelect={(item) => {
        const nextIndex = items.findIndex(({ key }) => key === item.key);
        if (nextIndex >= 0) setSelectedIndex(nextIndex);
      }}
      colors={theme === 'sombre' ? darkColors : lightColors}
    />
  );
}

export function TabBarGallery({ variant, theme }: { variant: 'passenger' | 'driver'; theme: ThemeVariant }) {
  const keys = variant === 'passenger' ? PASSENGER_TABS : DRIVER_TABS;
  return (
    <View style={styles.gallery}>
      {keys.map((key, index) => (
        <TabBarPreview key={`${theme}-${key}`} variant={variant} activeIndex={index} theme={theme} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    width: '100%',
    alignSelf: 'stretch',
    paddingHorizontal: TAB_BAR_SIZING.sideMargin,
  },
  capsule: {
    width: '100%',
    height: TAB_BAR_SIZING.barHeight,
    borderRadius: radius.pill,
    paddingHorizontal: TAB_BAR_SIZING.horizontalPadding,
    justifyContent: 'center',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.08,
    shadowRadius: 10,
    elevation: 2,
  },
  row: {
    width: '100%',
    height: TAB_BAR_SIZING.itemHeight,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    columnGap: TAB_BAR_SIZING.itemGap,
    flexWrap: 'nowrap',
  },
  buttonSlot: {
    height: TAB_BAR_SIZING.itemHeight,
    flexShrink: 0,
    borderRadius: radius.pill,
  },
  inactiveShadow: {
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.12,
    shadowRadius: 3,
    elevation: 2,
  },
  pressable: {
    width: '100%',
    height: TAB_BAR_SIZING.itemHeight,
    minHeight: TAB_BAR_SIZING.itemHeight,
    justifyContent: 'center',
  },
  pressed: { opacity: 0.88 },
  pill: {
    width: '100%',
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  pillBackground: {
    ...StyleSheet.absoluteFill,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.pill,
  },
  content: {
    width: '100%',
    height: TAB_BAR_SIZING.itemHeight,
    flexDirection: 'row',
    alignItems: 'center',
  },
  icon: {
    flexShrink: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  labelSlot: {
    flexShrink: 0,
    overflow: 'hidden',
    alignItems: 'flex-start',
    justifyContent: 'center',
  },
  measureLabel: {
    position: 'absolute',
    left: 0,
    top: 0,
    opacity: 0,
    flexShrink: 0,
    alignSelf: 'flex-start',
  },
  activeLabel: {
    fontSize: TAB_BAR_SIZING.baseLabelSize,
    lineHeight: 18,
    fontFamily: 'Outfit_600SemiBold',
    includeFontPadding: false,
    flexShrink: 0,
    overflow: 'hidden',
  },
  gallery: { gap: spacing.x2, marginHorizontal: -spacing.x4 },
});
