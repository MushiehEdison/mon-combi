import { useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/services/supabase';
import { useSession } from '@/providers/SessionProvider';

export type AppNotification = { id: string; title: string; body: string; data: Record<string, unknown>; read_at: string | null; created_at: string };
export function useNotifications() {
  const { user } = useSession(); const userId=user?.id;const client = useQueryClient();
  const query = useQuery({ queryKey: ['notifications', userId], enabled: Boolean(userId && supabase), queryFn: async ({ signal }): Promise<AppNotification[]> => {
    if (!supabase) throw new Error('supabase_configuration');
    const { data, error } = await supabase.from('notifications').select('id,title,body,data,read_at,created_at').order('created_at', { ascending: false }).limit(100).abortSignal(signal);
    if (error) throw error; return (data ?? []) as AppNotification[];
  }});
  const unreadCount = useQuery({ queryKey: ['notifications-unread', userId], enabled: Boolean(userId && supabase), queryFn: async () => {
    if (!supabase) throw new Error('supabase_configuration');
    const { count, error } = await supabase.from('notifications').select('id', { count: 'exact', head: true }).is('read_at', null);
    if (error) throw error; return count ?? 0;
  }});
  useEffect(() => {
    if (!userId || !supabase) return;
    const channel = supabase.channel(`notifications-${userId}`).on('postgres_changes', { event: '*', schema: 'public', table: 'notifications', filter: `user_id=eq.${userId}` }, () => { void client.invalidateQueries({ queryKey: ['notifications', userId] }); void client.invalidateQueries({ queryKey: ['notifications-unread', userId] }); }).subscribe();
    return () => { void supabase?.removeChannel(channel); };
  }, [userId, client]);
  return { ...query, unreadCount };
}
export async function markNotificationRead(id: string) {
  if (!supabase) throw new Error('supabase_configuration');
  const { error } = await supabase.rpc('mark_notification_read', { p_notification_id: id }); if (error) throw error;
}
