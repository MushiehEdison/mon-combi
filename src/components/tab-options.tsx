import { Clock, Home, Map as MapIcon, MapPin, Settings, UserRound, Wallet } from 'lucide-react-native';
import type { BottomTabBarProps } from 'expo-router/build/layouts/Tabs';
import type { LucideIcon } from 'lucide-react-native';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';
import { AppText } from '@/components/base';
import { ICON_STROKE } from '@/components/ui-kit';
import { useTheme } from '@/theme/provider';
import { darkColors, lightColors, radius, spacing, type ThemeColors } from '@/theme/tokens';
import { calculateTabBarLayout } from '@/components/tab-bar-layout';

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

const CAPSULE_PADDING = 6;
const TAB_SWITCH_TIMING = { duration: 240, easing: Easing.out(Easing.cubic) };
const LABEL_FADE_TIMING = { duration: 160, easing: Easing.inOut(Easing.quad) };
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
  maxLabelWidth,
  maxActiveWidth,
  inactiveSize,
  horizontalPadding,
  iconLabelGap,
  labelScale,
  labelWidth,
  colors,
  reduceMotion,
  selectedIndex,
  index,
  onSelect,
}: {
  item: TabBarItem;
  expanded: boolean;
  maxLabelWidth: number;
  maxActiveWidth: number;
  inactiveSize: number;
  horizontalPadding: number;
  iconLabelGap: number;
  labelScale: number;
  labelWidth: number;
  colors: ThemeColors;
  reduceMotion: boolean;
  selectedIndex: { value: number };
  index: number;
  onSelect: () => void;
}) {
  const Icon = item.Icon;
  const fittedLabelWidth = Math.min(labelWidth * labelScale, maxLabelWidth);
  const labelFontSize = 14 * labelScale;
  const slotStyle = useAnimatedStyle(() => {
    const active = selectedIndex.value === index;
    const width = active ? maxActiveWidth : inactiveSize;
    return { width: reduceMotion ? width : withTiming(width, TAB_SWITCH_TIMING) };
  });
  const labelSlotStyle = useAnimatedStyle(() => {
    const width = selectedIndex.value === index ? fittedLabelWidth + iconLabelGap : 0;
    return { width: reduceMotion ? width : withTiming(width, TAB_SWITCH_TIMING) };
  }, [fittedLabelWidth, iconLabelGap]);
  const labelStyle = useAnimatedStyle(() => ({
    opacity: selectedIndex.value === index
      ? reduceMotion
        ? 1
        : withDelay(TAB_SWITCH_TIMING.duration, withTiming(1, LABEL_FADE_TIMING))
      : 0,
  }), [index, reduceMotion]);
  const pillBackgroundStyle = useAnimatedStyle(() => {
    const active = selectedIndex.value === index;
    const backgroundColor = active ? colors.tabBarAccent : colors.tabBarCircle;
    const borderColor = active ? colors.tabBarAccent : colors.tabBarRing;
    return {
      backgroundColor: reduceMotion ? backgroundColor : withTiming(backgroundColor, TAB_SWITCH_TIMING),
      borderColor: reduceMotion ? borderColor : withTiming(borderColor, TAB_SWITCH_TIMING),
    };
  });

  return (
    <Animated.View style={[styles.buttonSlot, slotStyle]}>
      <Pressable
        accessibilityRole="tab"
        accessibilityLabel={item.accessibilityLabel}
        accessibilityState={{ selected: expanded }}
        onPress={onSelect}
        style={({ pressed }) => [styles.pressable, pressed && styles.pressed]}
      >
        <Animated.View
          style={[
            styles.pill,
            { height: inactiveSize, borderRadius: inactiveSize / 2 },
          ]}
        >
          <Animated.View
            pointerEvents="none"
            style={[styles.pillBackground, pillBackgroundStyle]}
          />
          <View
            style={[
              styles.content,
              { paddingHorizontal: horizontalPadding },
            ]}
          >
            <View style={[styles.icon, { height: inactiveSize }]}>
              <Icon
                size={22}
                strokeWidth={ICON_STROKE}
                color={expanded ? colors.white : colors.text}
              />
            </View>
            <Animated.View
              pointerEvents="none"
              style={[
                styles.labelSlot,
                { height: inactiveSize },
                labelSlotStyle,
                labelStyle,
              ]}
            >
              <AppText
                variant="label"
                adjustsFontSizeToFit
                minimumFontScale={0.85}
                style={[
                  styles.activeLabel,
                  {
                    color: colors.white,
                    width: fittedLabelWidth,
                    fontSize: labelFontSize,
                    lineHeight: Math.ceil(labelFontSize * 18 / 14),
                    marginLeft: iconLabelGap,
                  },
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
  const reduceMotion = useReducedMotion();
  const selectedTabIndex = useSharedValue(activeIndex);
  const [rowWidth, setRowWidth] = useState(0);
  const [labelWidths, setLabelWidths] = useState<Record<string, number>>({});
  useEffect(() => {
    if (selectedTabIndex.value !== activeIndex) selectedTabIndex.value = activeIndex;
  }, [activeIndex, selectedTabIndex]);
  const activeItem = items[activeIndex];
  const activeLabelWidth = activeItem ? labelWidths[activeItem.key] ?? 0 : 0;
  const layout = calculateTabBarLayout(rowWidth, items.length, activeLabelWidth);
  return (
    <View style={[styles.bar, { paddingBottom: bottomInset + spacing.x3 }]}>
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
            key={`measure-${item.key}`}
            accessible={false}
            pointerEvents="none"
            variant="label"
            onLayout={(event) => {
              const width = Math.ceil(event.nativeEvent.layout.width);
              setLabelWidths((current) => current[item.key] === width ? current : { ...current, [item.key]: width });
            }}
            style={[styles.activeLabel, styles.measureLabel]}
          >
            {item.label}
          </AppText>
        ))}
        <View
          accessibilityRole="tablist"
          onLayout={(event) => setRowWidth(event.nativeEvent.layout.width)}
          style={[styles.row, { columnGap: layout.rowGap }]}
        >
          {items.map((item, index) => {
            const itemLayout = calculateTabBarLayout(rowWidth, items.length, labelWidths[item.key] ?? 0);
            return (
              <TabBarItemView
                key={item.key}
                item={item}
                expanded={index === activeIndex}
                maxActiveWidth={layout.activeWidth}
                inactiveSize={layout.inactiveSize}
                horizontalPadding={layout.horizontalPadding}
                iconLabelGap={layout.iconLabelGap}
                labelScale={itemLayout.labelScale}
                labelWidth={labelWidths[item.key] ?? 0}
                maxLabelWidth={itemLayout.maxLabelWidth}
                colors={colors}
                reduceMotion={reduceMotion}
                selectedIndex={selectedTabIndex}
                index={index}
                onSelect={() => {
                  selectedTabIndex.value = index;
                  onSelect(item);
                }}
              />
            );
          })}
        </View>
      </View>
    </View>
  );
}

export function FloatingTabBar({
  state,
  descriptors,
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
      .map((route) => {
        const label = tabLabel(route.name, t);
        return {
          key: route.key,
          label,
          accessibilityLabel: tabAccessibilityLabel(route.name, t),
          Icon: icons[route.name],
        };
      }),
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
    paddingHorizontal: spacing.x3,
    paddingTop: spacing.x2,
  },
  capsule: {
    width: '100%',
    borderRadius: radius.pill,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 8,
    elevation: 1,
  },
  row: {
    width: '100%',
    minHeight: 48,
    paddingHorizontal: CAPSULE_PADDING,
    paddingVertical: CAPSULE_PADDING,
    flexDirection: 'row',
    alignItems: 'center',
    columnGap: 0,
    flexWrap: 'nowrap',
  },
  buttonSlot: { height: 48, flexShrink: 0 },
  pressable: { flex: 1, minHeight: 48, justifyContent: 'center' },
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
    flexDirection: 'row',
    alignItems: 'center',
  },
  icon: {
    width: 22,
    flexShrink: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  labelSlot: {
    flexShrink: 0,
    alignItems: 'flex-start',
    justifyContent: 'center',
  },
  measureLabel: { position: 'absolute', left: 0, top: 0, opacity: 0, flexShrink: 0 },
  activeLabel: {
    fontSize: 14,
    lineHeight: 18,
    fontFamily: 'Outfit_600SemiBold',
    includeFontPadding: false,
    flexShrink: 0,
  },
  gallery: { gap: spacing.x2, marginHorizontal: -spacing.x4 },
});
