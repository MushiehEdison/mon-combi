import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Animated, StyleSheet } from 'react-native';
import { LogoMark } from '@/components/LogoMark';
import { Screen } from '@/components/base';

export default function SplashRoute() {
  const [opacity] = useState(() => new Animated.Value(1));
  useEffect(() => {
    const fadeTimer = setTimeout(() => Animated.timing(opacity, { toValue: 0, duration: 250, useNativeDriver: true }).start(), 950);
    const routeTimer = setTimeout(() => router.replace('/intro-1'), 1200);
    return () => { clearTimeout(fadeTimer); clearTimeout(routeTimer); };
  }, [opacity]);
  return <Screen circles style={styles.screen}><Animated.View style={[styles.center, { opacity }]}><LogoMark /></Animated.View></Screen>;
}

const styles = StyleSheet.create({ screen: { justifyContent: 'center', overflow: 'hidden' }, center: { alignItems: 'center', justifyContent: 'center', flex: 1 } });
