import { useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/services/supabase';
import { createRealtimeTopic } from '@/services/realtime-topic';
import { useSession } from '@/providers/SessionProvider';
// DEV-BYPASS: remove before launch
import {
  getDemoNotifications,
  getDevBypassSession,
  isDevBypassActive,
  markAllDemoNotificationsRead,
  markDemoNotificationRead,
} from '@/dev/auth-bypass';

export type AppNotification = { id: string; title: string; body: string; data: Record<string, unknown>; read_at: string | null; created_at: string };

export function useNotifications() {
  const { user, fakeSession } = useSession(); const userId=user?.id;const client = useQueryClient();
  const query = useQuery({ queryKey: ['notifications', userId ?? fakeSession?.profile.id], enabled: Boolean(fakeSession || (userId && supabase)), queryFn: async ({ signal }): Promise<AppNotification[]> => {
    // DEV-BYPASS: remove before launch
    if (fakeSession) return getDemoNotifications(fakeSession.role);
    if (!supabase) throw new Error('supabase_configuration');
    const { data, error } = await supabase.from('notifications').select('id,title,body,data,read_at,created_at').order('created_at', { ascending: false }).limit(100).abortSignal(signal);
    if (error) throw error; return (data ?? []) as AppNotification[];
  }});
  const unreadCount = useQuery({ queryKey: ['notifications-unread', userId ?? fakeSession?.profile.id], enabled: Boolean(fakeSession || (userId && supabase)), queryFn: async () => {
    // DEV-BYPASS: remove before launch
    if (fakeSession) return getDemoNotifications(fakeSession.role).filter((notification) => !notification.read_at).length;
    if (!supabase) throw new Error('supabase_configuration');
    const { count, error } = await supabase.from('notifications').select('id', { count: 'exact', head: true }).is('read_at', null);
    if (error) throw error; return count ?? 0;
  }});
  useEffect(() => {
    // DEV-BYPASS: remove before launch
    if (fakeSession) return;
    if (!userId || !supabase) return;
    const channel = supabase.channel(createRealtimeTopic(`notifications-${userId}`)).on('postgres_changes', { event: '*', schema: 'public', table: 'notifications', filter: `user_id=eq.${userId}` }, () => { void client.invalidateQueries({ queryKey: ['notifications', userId] }); void client.invalidateQueries({ queryKey: ['notifications-unread', userId] }); }).subscribe();
    return () => { void supabase?.removeChannel(channel); };
  }, [userId, client, fakeSession]);
  return { ...query, unreadCount };
}
export async function markNotificationRead(id: string) {
  // DEV-BYPASS: remove before launch
  if (isDevBypassActive()) {
    markDemoNotificationRead(id);
    return;
  }
  if (!supabase) throw new Error('supabase_configuration');
  const { error } = await supabase.rpc('mark_notification_read', { p_notification_id: id }); if (error) throw error;
}

export async function markAllNotificationsRead() {
  // DEV-BYPASS: remove before launch
  if (isDevBypassActive()) {
    const session = getDevBypassSession();
    if (session) markAllDemoNotificationsRead(session.role);
    return;
  }
  if (!supabase) throw new Error('supabase_configuration');
  const { error } = await supabase.rpc('mark_all_notifications_read');
  if (error) throw error;
}
