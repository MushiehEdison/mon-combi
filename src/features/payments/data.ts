import AsyncStorage from '@react-native-async-storage/async-storage';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/services/supabase';
import type { DriverEarnings, PassengerPaymentDetails, PaymentContext } from '@/types/database';
import { useSession } from '@/providers/SessionProvider';

const paymentCacheKey = (requestId: string) => `mon-combi.payment-details.${requestId}`;

export function usePaymentContext(requestId?: string) {
  return useQuery({
    queryKey: ['payment-context', requestId],
    enabled: Boolean(requestId && supabase),
    queryFn: async ({ signal }): Promise<PaymentContext | null> => {
      if (!supabase || !requestId) throw new Error('supabase_configuration');
      const { data, error } = await supabase.rpc('get_my_payment_context', { p_request_id: requestId }).abortSignal(signal);
      if (error) throw error;
      return data?.[0] ?? null;
    },
  });
}

function isPaymentDetails(value: unknown): value is PassengerPaymentDetails {
  if (typeof value !== 'object' || value === null) return false;
  const row = value as Partial<PassengerPaymentDetails>;
  return typeof row.payment_id === 'string' && typeof row.amount === 'number'
    && ['en_attente', 'paye', 'echoue', 'rembourse'].includes(String(row.status))
    && typeof row.boarding_code !== 'undefined' && typeof row.origin_point === 'string';
}

export async function getCachedPaymentDetailsById(paymentId: string): Promise<PassengerPaymentDetails | null> {
  const stored = await AsyncStorage.getItem(`mon-combi.payment-details-id.${paymentId}`);
  if (!stored) return null;
  try {
    const parsed: unknown = JSON.parse(stored);
    return isPaymentDetails(parsed) ? parsed : null;
  } catch (error) {
    console.warn('Le reçu enregistré localement est illisible.', error);
    return null;
  }
}

export function usePassengerPaymentDetails(requestId?: string, enabled = true) {
  return useQuery({
    queryKey: ['passenger-payment-details', requestId],
    enabled: Boolean(enabled && requestId && supabase),
    staleTime: 30_000,
    queryFn: async ({ signal }): Promise<PassengerPaymentDetails | null> => {
      if (!supabase || !requestId) throw new Error('supabase_configuration');
      const key = paymentCacheKey(requestId);
      const stored = await AsyncStorage.getItem(key);
      let cached: PassengerPaymentDetails | null = null;
      if (stored) {
        try {
          const parsed: unknown = JSON.parse(stored);
          if (isPaymentDetails(parsed)) cached = parsed;
        } catch (error) {
          console.warn('Le reçu enregistré localement est illisible.', error);
        }
      }
      const { data, error } = await supabase.rpc('get_my_payment_details', { p_request_id: requestId }).abortSignal(signal);
      if (error) {
        if (cached) return cached;
        throw error;
      }
      const details = data?.[0] ?? null;
      if (details) {
        const serialized = JSON.stringify(details);
        await AsyncStorage.setItem(key, serialized);
        await AsyncStorage.setItem(`mon-combi.payment-details-id.${details.payment_id}`, serialized);
      }
      return details ?? cached;
    },
  });
}

export function useDriverEarnings(period: 'today' | 'week' | 'month' = 'month') {
  const { user } = useSession();
  return useQuery({
    queryKey: ['driver-earnings', user?.id, period],
    enabled: Boolean(user && supabase),
    queryFn: async ({ signal }): Promise<DriverEarnings> => {
      if (!supabase) throw new Error('supabase_configuration');
      const { data, error } = await supabase.rpc('get_driver_earnings', { p_period: period }).abortSignal(signal);
      if (error) throw error;
      return data;
    },
  });
}
