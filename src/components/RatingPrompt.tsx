import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Star } from 'lucide-react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { AppText, Button, Card, ErrorState } from '@/components/base';
import { supabase } from '@/services/supabase';
import { useSession } from '@/providers/SessionProvider';
import { useTheme } from '@/theme/provider';
import {
  DEMO_COMPLETED_REQUEST_ID,
  getDemoPendingRatingTargets,
  getDemoRating,
  submitDemoRating,
} from '@/dev/auth-bypass';

type RatingTarget = {
  request_id: string;
  trip_id: string;
  to_user_id: string;
  display_name: string;
  my_stars: number | null;
  my_tags: string[];
  my_comment: string | null;
};

const ratingTags = ['ponctuel', 'conduite_agreable', 'vehicule_propre', 'courtois'] as const;
type RatingTag = (typeof ratingTags)[number];
const maxCommentLength = 500;

export function RatingPrompt({ requestId }: { requestId?: string }) {
  const { t } = useTranslation();
  const { user, fakeSession } = useSession();
  const actorId = user?.id ?? fakeSession?.profile?.id;
  const { colors } = useTheme();
  const client = useQueryClient();
  const [stars, setStars] = useState(0);
  const [tags, setTags] = useState<RatingTag[]>([]);
  const [comment, setComment] = useState('');
  const [hiddenForKey, setHiddenForKey] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const [laterError, setLaterError] = useState(false);
  const queryKey = requestId
    ? ['rating-for-request', actorId, requestId]
    : ['rating-targets', actorId];
  const targetQuery = useQuery({
    queryKey,
    enabled: Boolean(fakeSession || (user && supabase)),
    queryFn: async ({ signal }): Promise<RatingTarget | null> => {
      if (fakeSession) {
        const demoTarget = requestId
          ? requestId === DEMO_COMPLETED_REQUEST_ID ? getDemoPendingRatingTargets()[0] : null
          : getDemoPendingRatingTargets()[0];
        if (!demoTarget) {
          if (requestId === DEMO_COMPLETED_REQUEST_ID) {
            const existing = getDemoRating(requestId);
            return existing ? {
              request_id: requestId,
              trip_id: 'dev-demo-trip',
              to_user_id: 'dev-driver-verified-driver',
              display_name: 'Alex Démo',
              my_stars: existing.stars,
              my_tags: existing.tags,
              my_comment: existing.comment,
            } : null;
          }
          return null;
        }
        const existing = getDemoRating(demoTarget.request_id);
        return { ...demoTarget, my_stars: existing?.stars ?? null, my_tags: existing?.tags ?? [], my_comment: existing?.comment ?? null };
      }
      if (!supabase) throw new Error('supabase_configuration');
      if (requestId) {
        const { data, error: loadError } = await supabase.rpc('get_my_rating_for_request', { p_request_id: requestId }).abortSignal(signal);
        if (loadError) throw loadError;
        return data?.[0] ?? null;
      }
      const { data, error: loadError } = await supabase.rpc('get_my_rating_targets').abortSignal(signal);
      if (loadError) throw loadError;
      const target = data?.[0];
      return target ? { ...target, my_stars: null, my_tags: [], my_comment: null } : null;
    },
  });
  const target = targetQuery.data;
  const laterStorageKey = !requestId && actorId && target?.request_id
    ? `mon-combi.rating-later.${actorId}.${target.request_id}`
    : null;

  useEffect(() => {
    let active = true;
    if (!laterStorageKey) return;
    void AsyncStorage.getItem(laterStorageKey)
      .then(value => { if (active && value === 'true') setHiddenForKey(laterStorageKey); })
      .catch(readError => console.error('Impossible de lire le rappel d’évaluation.', readError));
    return () => { active = false; };
  }, [laterStorageKey]);

  const hidden = Boolean(laterStorageKey && hiddenForKey === laterStorageKey);

  const later = async () => {
    try {
      if (laterStorageKey) {
        await AsyncStorage.setItem(laterStorageKey, 'true');
        setHiddenForKey(laterStorageKey);
      }
    } catch (saveError) {
      console.error('Impossible de différer le rappel d’évaluation.', saveError);
      setLaterError(true);
    }
  };

  const submit = async () => {
    if (!target || !stars) return;
    setBusy(true);
    setError(false);
    try {
      if (fakeSession) {
        submitDemoRating(target.request_id, { stars, tags, comment: comment.trim() || null, created_at: new Date().toISOString() });
      } else {
        if (!supabase) throw new Error('supabase_configuration');
        const { error: saveError } = await supabase.rpc('submit_rating', {
          p_request_id: target.request_id,
          p_stars: stars,
          p_tags: tags,
          p_comment: comment.trim() || null,
        });
        if (saveError) throw saveError;
      }
      client.setQueryData<RatingTarget | null>(queryKey, current => current ? {
        ...current,
        my_stars: stars,
        my_tags: tags,
        my_comment: comment.trim() || null,
      } : current);
      await Promise.all([
        client.invalidateQueries({ queryKey: ['rating-targets'] }),
        client.invalidateQueries({ queryKey: ['rating-for-request', actorId, target.request_id] }),
        client.invalidateQueries({ queryKey: ['driver-reviews'] }),
        client.invalidateQueries({ queryKey: ['driver-profile'] }),
        client.invalidateQueries({ queryKey: ['passenger-history'] }),
      ]);
    } catch (saveError) {
      console.error('Impossible d’envoyer l’évaluation.', saveError);
      setError(true);
    } finally {
      setBusy(false);
    }
  };

  const toggleTag = (tag: RatingTag) => {
    setTags(current => current.includes(tag) ? current.filter(value => value !== tag) : [...current, tag]);
  };

  if (targetQuery.isError) return <ErrorState title={t('ratings.loadError')} onRetry={() => void targetQuery.refetch()} />;
  if (targetQuery.isLoading || !target || hidden) return null;
  if (target.my_stars !== null) {
    return <Card>
      <AppText variant="section">{t('ratings.thankYou')}</AppText>
      <AppText>{t('ratings.savedRating', { count: target.my_stars })}</AppText>
    </Card>;
  }

  return <Card style={styles.card}>
    <AppText variant="section">{t('ratings.title', { name: target.display_name })}</AppText>
    <View style={styles.stars}>
      {[1, 2, 3, 4, 5].map(value => (
        <Pressable
          key={value}
          accessibilityRole="button"
          accessibilityLabel={t('ratings.starLabel', { count: value })}
          accessibilityState={{ selected: value <= stars }}
          onPress={() => setStars(value)}
          style={styles.starButton}
        >
          <Star size={26} color={value <= stars ? colors.warning : colors.textMuted} fill={value <= stars ? colors.warning : 'transparent'} />
        </Pressable>
      ))}
    </View>
    <View style={styles.tags}>
      {ratingTags.map(tag => {
        const selected = tags.includes(tag);
        return <Pressable
          key={tag}
          accessibilityRole="button"
          accessibilityState={{ selected }}
          onPress={() => toggleTag(tag)}
          style={[styles.tag, { backgroundColor: selected ? colors.orangeTint : colors.chip, borderColor: selected ? colors.orange : colors.border }]}
        >
          <AppText variant="caption" style={{ color: selected ? colors.orangeText : colors.text }}>{t(`ratings.tags.${tag}`)}</AppText>
        </Pressable>;
      })}
    </View>
    <AppText variant="label">{t('ratings.comment')}</AppText>
    <TextInput
      value={comment}
      onChangeText={setComment}
      maxLength={maxCommentLength}
      multiline
      accessibilityLabel={t('ratings.comment')}
      placeholder={t('ratings.commentPlaceholder')}
      placeholderTextColor={colors.textMuted}
      textAlignVertical="top"
      style={[styles.comment, { color: colors.text, backgroundColor: colors.surfaceMuted, borderColor: colors.border }]}
    />
    <AppText variant="caption" style={{ color: colors.textMuted, textAlign: 'right' }}>{comment.length}/{maxCommentLength}</AppText>
    <Button loading={busy} disabled={!stars} onPress={() => void submit()}>{t('ratings.send')}</Button>
    {error ? <AppText accessibilityRole="alert" style={{ color: colors.error }}>{t('ratings.error')}</AppText> : null}
    {laterError ? <AppText accessibilityRole="alert" style={{ color: colors.error }}>{t('ratings.laterError')}</AppText> : null}
    {!requestId ? <Button variant="ghost" onPress={() => void later()}>{t('ratings.later')}</Button> : null}
  </Card>;
}

const styles = StyleSheet.create({
  card: { gap: 12 },
  stars: { flexDirection: 'row', gap: 8 },
  starButton: { minWidth: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  tag: { minHeight: 40, justifyContent: 'center', paddingHorizontal: 12, borderWidth: 1, borderRadius: 999 },
  comment: { minHeight: 100, borderWidth: 1, borderRadius: 14, padding: 12, fontSize: 16 },
});
