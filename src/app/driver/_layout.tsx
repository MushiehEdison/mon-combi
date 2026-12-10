import { Stack } from 'expo-router';

export default function DriverLayout() {
  return (
    <Stack screenOptions={{ headerShown: false, animation: 'slide_from_right', animationDuration: 280 }}>
      <Stack.Screen name="(tabs)" />
      <Stack.Screen name="documents" />
      <Stack.Screen name="vehicle" />
      <Stack.Screen name="verification" />
      <Stack.Screen name="services" />
      <Stack.Screen name="trip/[id]" />
    </Stack>
  );
}
