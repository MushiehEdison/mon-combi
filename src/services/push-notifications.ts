import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import { Platform } from 'react-native';
import i18n from '@/i18n';
import { supabase } from '@/services/supabase';
import { stopTrackingForSignOut } from '@/services/live-tracking';
// DEV-BYPASS: remove before launch
import { isDevBypassActive } from '@/dev/auth-bypass';

const TOKEN_KEY = 'mon-combi.push-token';
let pushTokenSubscription: ReturnType<typeof Notifications.addPushTokenListener> | null = null;
if (Platform.OS !== 'web') {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });
}

export async function registerPushToken(requestPermission = false): Promise<boolean | null> {
  // DEV-BYPASS: remove before launch
  if (isDevBypassActive()) return null;
  if (Platform.OS === 'web' || !Device.isDevice || !supabase) return null;
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('default', {
      name: i18n.t('settings.notificationChannelName'),
      description: i18n.t('settings.notificationChannelDescription'),
      importance: AndroidImportance.DEFAULT,
      vibrationPattern: [0, 250, 250, 250],
    });
  }
  let permission = await Notifications.getPermissionsAsync();
  if (!permission.granted && requestPermission) permission = await Notifications.requestPermissionsAsync();
  if (!permission.granted) return false;
  const projectId = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
  if (!projectId) throw new Error('eas_project_id_missing');
  const token = (await Notifications.getExpoPushTokenAsync({ projectId })).data;
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;
  const previousToken = await AsyncStorage.getItem(TOKEN_KEY);
  if (previousToken && previousToken !== token) {
    const { error } = await supabase.from('push_tokens').delete().eq('user_id', user.id).eq('token', previousToken);
    if (error) throw error;
  }
  const { error } = await supabase.from('push_tokens').upsert(
    { user_id: user.id, token, platform: Platform.OS === 'ios' ? 'ios' : 'android' },
    { onConflict: 'token' },
  );
  if (error) throw error;
  await AsyncStorage.setItem(TOKEN_KEY, token);
  if (!pushTokenSubscription) {
    pushTokenSubscription = Notifications.addPushTokenListener(() => {
      void registerPushToken().catch(refreshError => console.error('Impossible de mettre à jour le jeton de notification.', refreshError));
    });
  }
  return true;
}

export async function removePushToken() {
  // DEV-BYPASS: remove before launch
  if (isDevBypassActive()) return;
  await stopTrackingForSignOut();
  pushTokenSubscription?.remove();
  pushTokenSubscription = null;
  const token = await AsyncStorage.getItem(TOKEN_KEY);
  if (token && supabase) {
    const { data: { user } } = await supabase.auth.getUser();
    if (user) {
      const { error } = await supabase.from('push_tokens').delete().eq('user_id', user.id).eq('token', token);
      if (error) throw error;
    }
  }
  await AsyncStorage.removeItem(TOKEN_KEY);
}
