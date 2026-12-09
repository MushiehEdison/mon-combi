import { AppState } from 'react-native';
import { useEffect, useState } from 'react';
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { createRealtimeTopic } from '@/services/realtime-topic';
import { supabase } from '@/services/supabase';
import { useSession } from '@/providers/SessionProvider';
import type { RequestHistoryItem } from '@/types/database';
import { registerPushToken } from '@/services/push-notifications';
import { fetchWithOfflineCache } from '@/services/offline-cache';
// DEV-BYPASS: remove before launch
import { createDemoHistoryItem, createDemoRequest, getDemoRequest, isDevBypassActive } from '@/dev/auth-bypass';

const ACTIVE = ['en_attente', 'confirmee', 'payee', 'en_cours'] as const;
export function useActiveRequest(subscribe = true) {
  const { user, fakeSession } = useSession(); const client = useQueryClient();
  const query = useQuery({ queryKey: ['passenger-active-request', user?.id ?? fakeSession?.profile.id], enabled: Boolean((user && supabase) || fakeSession), queryFn: async ({ signal }) => {
    // DEV-BYPASS: remove before launch
    if (fakeSession) return getDemoRequest();
    if (!supabase || !user) throw new Error('session_required');
    const { data, error } = await supabase.from('requests').select('*').eq('passenger_id', user.id).in('status', [...ACTIVE]).order('created_at', { ascending: false }).limit(1).abortSignal(signal).maybeSingle();
    if (error) throw error; return data;
  }});
  useEffect(() => {
    // DEV-BYPASS: remove before launch
    if (fakeSession) return;
    if (!subscribe || !supabase || !user) return;
    let channel = supabase.channel(createRealtimeTopic(`passenger-requests-${user.id}`)).on('postgres_changes', { event: '*', schema: 'public', table: 'requests', filter: `passenger_id=eq.${user.id}` }, () => { void client.invalidateQueries({ queryKey: ['passenger-active-request', user.id] }); void client.invalidateQueries({ queryKey: ['passenger-history', user.id] }); void client.invalidateQueries({ queryKey: ['passenger-latest-cancelled', user.id] }); });
    if (query.data?.trip_id) channel = channel.on('postgres_changes', { event: '*', schema: 'public', table: 'trips', filter: `id=eq.${query.data.trip_id}` }, () => { void client.invalidateQueries({ queryKey: ['passenger-trip-state', query.data?.id] }); });
    channel.subscribe();
    const subscription = AppState.addEventListener('change', state => { if (state === 'active') { void client.invalidateQueries({ queryKey: ['passenger-active-request', user.id] }); void client.invalidateQueries({ queryKey: ['passenger-trip-state'] }); } });
    return () => { subscription.remove(); void supabase?.removeChannel(channel); };
  }, [client, user, fakeSession, subscribe, query.data?.id, query.data?.trip_id]);
  return query;
}

export function usePassengerHistory() {
  const { user, fakeSession } = useSession(); const [offline, setOffline] = useState(false);
  const query = useInfiniteQuery({ queryKey: ['passenger-history', user?.id ?? fakeSession?.profile.id], enabled: Boolean((user && supabase) || fakeSession), initialPageParam: 0, queryFn: async ({ pageParam, signal }): Promise<RequestHistoryItem[]> => {
    // DEV-BYPASS: remove before launch
    if (fakeSession) return pageParam === 0 ? [createDemoHistoryItem()] : [];
    const database = supabase;
    if (!database) throw new Error('supabase_configuration');
    const result = await fetchWithOfflineCache(`passenger-history.${user?.id}.${pageParam}`, async () => {
      const { data, error } = await database.rpc('get_my_request_history', { p_limit: 20, p_offset: pageParam }).abortSignal(signal);
      if (error) throw error;
      const rows = data ?? [];
      if (!rows.length) return rows;
      const totals = await database.rpc('get_my_request_totals', { p_request_ids: rows.map(row => row.id) }).abortSignal(signal);
      if (totals.error) throw totals.error;
      const amounts = new Map((totals.data ?? []).map(row => [row.request_id, row.total_amount]));
      return rows.map(row => ({ ...row, total_amount: amounts.get(row.id) ?? null }));
    });
    setOffline(result.offline);
    return result.value;
  }, getNextPageParam: (last, pages) => last.length === 20 ? pages.length * 20 : undefined });
  return { ...query, offline };
}

export function useLatestCancelledRequest() {
  const { user, fakeSession } = useSession();
  return useQuery({ queryKey: ['passenger-latest-cancelled', user?.id ?? fakeSession?.profile.id], enabled: Boolean((user && supabase) || fakeSession), queryFn: async ({ signal }) => {
    // DEV-BYPASS: remove before launch
    if (fakeSession) return null;
    if (!supabase || !user) throw new Error('session_required');
    const { data, error } = await supabase.from('requests').select('id,trip_id,updated_at').eq('passenger_id', user.id).eq('status', 'annulee').not('trip_id','is',null).gte('updated_at',new Date(Date.now()-7*24*60*60*1000).toISOString()).order('updated_at',{ascending:false}).limit(1).abortSignal(signal).maybeSingle();
    if (error) throw error; if (!data?.trip_id) return null;
    const result = await supabase.rpc('passenger_trip_state',{p_request_id:data.id}).abortSignal(signal);
    if (result.error) throw result.error;
    return { ...data, cancellation_reason: result.data?.[0]?.cancellation_reason ?? null };
  } });
}

export async function createPassengerRequest(input: { originPointId: string; destinationCity: string; departAt: string; seats: number; tripId?: string | null; destinationLabel?: string | null }) {
  // DEV-BYPASS: remove before launch
  if (isDevBypassActive()) return createDemoRequest(input);
  if (!supabase) throw new Error('supabase_configuration');
  const { data, error } = await supabase.rpc('create_request', { p_origin_point_id: input.originPointId, p_destination_city: input.destinationCity, p_depart_at: input.departAt, p_seats: input.seats, p_trip_id: input.tripId ?? null, p_destination_label: input.destinationLabel ?? null });
  if (error) throw error;
  void registerPushToken().catch(registrationError => console.error('Impossible d’enregistrer les notifications.', registrationError));
  return data;
}
