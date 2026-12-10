import type { Session, User } from '@supabase/supabase-js';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppText, Screen } from '@/components/base';
import { useActiveRole } from '@/features/auth/active-role';
import { useTranslation } from 'react-i18next';
import { supabase, supabaseConfigError } from '@/services/supabase';
import type { Database } from '@/types/database';
import { removePushToken } from '@/services/push-notifications';
import { clearOfflineCache } from '@/services/offline-cache';
// DEV-BYPASS: remove before launch
import { clearDevBypass, DEV_AUTH_BYPASS_ENABLED, useDevBypassStore, type DevBypassSession } from '@/dev/auth-bypass';
type Profile = Database['public']['Tables']['profiles']['Row'];
type SessionState = { session: Session | null; user: User | null; profile: Profile | null; fakeSession: DevBypassSession | null; loading: boolean; profileLoading: boolean; configurationError: string | null; sessionExpired: boolean; refreshProfile: () => Promise<Profile | null | undefined>; signOut: () => Promise<void> };
const Context = createContext<SessionState | null>(null);
export function SessionProvider({ children }: React.PropsWithChildren) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(Boolean(supabase));
  const [profileLoading, setProfileLoading] = useState(Boolean(supabase));
  const [sessionExpired, setSessionExpired] = useState(false);
  // DEV-BYPASS: remove before launch
  const storedFakeSession = useDevBypassStore((state) => state.session);
  const fakeSession = DEV_AUTH_BYPASS_ENABLED ? storedFakeSession : null;
  const signingOut = useRef(false);
  const clearRole = useActiveRole((state) => state.clear);
  const fetchProfile = useCallback(async (userId?: string): Promise<Profile | null> => {
    if (!supabase || !userId) { setProfile(null); return null; }
    const { data } = await supabase.from('profiles').select('*').eq('id', userId).maybeSingle();
    const nextProfile = data ?? null;
    setProfile((previous) => previous && nextProfile && previous.id === nextProfile.id && previous.updated_at === nextProfile.updated_at ? previous : nextProfile);
    return nextProfile;
  }, []);
  useEffect(() => {
    // DEV-BYPASS: remove before launch
    if (!DEV_AUTH_BYPASS_ENABLED) useDevBypassStore.getState().setSession(null);
  }, []);
  useEffect(() => {
    if (!supabase) return;
    let previousSession: Session | null = null;
    let active = true;
    void supabase.auth.getSession().then(async ({ data }) => {
      if (!active) return;
      setSession(data.session);
      previousSession = data.session;
      try {
        await fetchProfile(data.session?.user.id);
      } finally {
        if (active) {
          setProfileLoading(false);
          setLoading(false);
        }
      }
    }).catch(() => {
      if (active) {
        setProfileLoading(false);
        setLoading(false);
      }
    });
    const { data: listener } = supabase.auth.onAuthStateChange((event, next) => {
      if (event === 'SIGNED_OUT' && previousSession && !signingOut.current) setSessionExpired(true);
      previousSession = next;
      setSession(next);
      if (next?.user.id) {
        setProfileLoading(true);
        queueMicrotask(() => {
          if (!active) return;
          void fetchProfile(next.user.id)
            .catch((error: unknown) => {
              console.error('Unable to load the signed-in profile', error);
              setProfile(null);
            })
            .finally(() => { if (active) setProfileLoading(false); });
        });
      } else {
        setProfile(null);
        setProfileLoading(false);
      }
      setLoading(false);
    });
    return () => { active = false; listener.subscription.unsubscribe(); };
  }, [fetchProfile]);
  const signOut = useCallback(async () => {
    // DEV-BYPASS: remove before launch
    if (fakeSession && DEV_AUTH_BYPASS_ENABLED) {
      clearDevBypass();
      setSessionExpired(false);
      return;
    }
    signingOut.current = true;
    try { await removePushToken(); if (supabase) await supabase.auth.signOut(); }
    finally { void clearOfflineCache().catch((error: unknown) => console.error('Impossible de vider le cache local.', error)); clearRole(); setSession(null); setProfile(null); setSessionExpired(false); signingOut.current = false; }
  }, [clearRole, fakeSession]);
  const effectiveProfile = fakeSession?.profile ?? profile;
  const value = useMemo(() => ({
    session: fakeSession ? null : session,
    user: fakeSession ? null : session?.user ?? null,
    profile: effectiveProfile,
    fakeSession,
    loading: fakeSession ? false : loading,
    profileLoading: fakeSession ? false : profileLoading,
    configurationError: fakeSession ? null : supabase ? null : supabaseConfigError,
    sessionExpired,
    refreshProfile: async () => {
      // DEV-BYPASS: remove before launch
      if (fakeSession && DEV_AUTH_BYPASS_ENABLED) return;
      return fetchProfile(session?.user.id);
    },
    signOut,
  }), [session, effectiveProfile, fakeSession, loading, profileLoading, sessionExpired, fetchProfile, signOut]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}
export function useSession() { const value = useContext(Context); if (!value) throw new Error('useSession doit être utilisé dans SessionProvider.'); return value; }
export function SessionLoadingScreen() { const { t } = useTranslation(); return <Screen style={{ alignItems: 'center', justifyContent: 'center' }}><AppText variant="body">{t('common.chargement')}</AppText></Screen>; }
