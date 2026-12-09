import { Link, router, type Href } from 'expo-router';
import { useState } from 'react';
import { Linking, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Eye, EyeOff } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { AppText, Button, Card, Screen, TextField } from '@/components/base';
import { CameroonPhoneField } from '@/components/CameroonPhoneField';
import { ScreenHeader } from '@/components/ScreenHeader';
import { useActiveRole } from '@/features/auth/active-role';
import { getAuthErrorKey } from '@/utils/auth-error';
import { normalizeCameroonPhone } from '@/utils/phone';
import { useSession } from '@/providers/SessionProvider';
import { useTheme } from '@/theme/provider';
import { spacing } from '@/theme/tokens';
import { useUpdateReloadBlocker } from '@/services/update-reload-guard';
import { supabase } from '@/services/supabase';
import { SUPPORT_CONTACT } from '@/config/support';
import { DevBypassCard } from '@/dev/auth-bypass';

export default function LoginScreen() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const role = useActiveRole((state) => state.activeRole);
  const setRole = useActiveRole((state) => state.setActiveRole);
  const { refreshProfile } = useSession();
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useUpdateReloadBlocker('login-form', busy || Boolean(phone || password));

  const submit = async () => {
    setError('');
    const normalized = normalizeCameroonPhone(phone);
    if (!normalized) {
      setError(t('auth.errors.phone'));
      return;
    }
    if (!password) {
      setError(t('auth.errors.passwordRequired'));
      return;
    }
    if (!supabase) {
      setError(t('auth.configError'));
      return;
    }

    setBusy(true);
    try {
      const { error: signInError } = await supabase.auth.signInWithPassword({
        phone: normalized,
        password,
      });
      if (signInError) {
        if (__DEV__) console.warn('[auth] signInWithPassword failed', { message: signInError.message, code: signInError.code });
        throw signInError;
      }

      const selectedRole = role ?? 'passenger';
      setRole(selectedRole);
      await refreshProfile();
      router.replace(selectedRole === 'driver' ? '/driver' : '/passenger');
    } catch (authError) {
      setError(t(`auth.errors.${getAuthErrorKey(authError)}`));
    } finally {
      setBusy(false);
    }
  };

  const supportContact = SUPPORT_CONTACT.whatsapp || SUPPORT_CONTACT.phone;

  return (
    <Screen style={styles.screen}>
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <ScreenHeader back title={t('auth.login.title')} />
        <View style={styles.content}>
          <AppText style={{ color: colors.textMuted }}>{t('auth.login.body')}</AppText>
          {/* DEV-BYPASS: remove before launch */}
          <DevBypassCard />
          <Card>
            {!supabase ? (
              <AppText accessibilityRole="alert" style={{ color: colors.error }}>
                {t('auth.configError')}
              </AppText>
            ) : null}
            <CameroonPhoneField
              label={t('auth.login.phone')}
              value={phone}
              onChangeText={setPhone}
              placeholder={t('auth.login.phonePlaceholder')}
              autoComplete="tel"
            />
            <TextField
              label={t('auth.password.label')}
              placeholder={t('auth.password.placeholder')}
              value={password}
              onChangeText={setPassword}
              secureTextEntry={!showPassword}
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="current-password"
              textContentType="password"
              rightAccessory={
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t(showPassword ? 'auth.password.hide' : 'auth.password.show')}
                  onPress={() => setShowPassword(!showPassword)}
                  hitSlop={8}
                  style={styles.passwordIconButton}
                >
                  {showPassword
                    ? <EyeOff size={20} color={colors.textMuted} />
                    : <Eye size={20} color={colors.textMuted} />}
                </Pressable>
              }
            />
          </Card>
          {error ? (
            <AppText accessibilityRole="alert" style={{ color: colors.error }}>
              {error}
            </AppText>
          ) : null}
          <Button onPress={submit} loading={busy} disabled={busy}>
            {t('auth.login.submit')}
          </Button>
          <View style={styles.supportLine}>
            <AppText style={{ color: colors.textMuted }}>{t('auth.login.forgotPassword')}</AppText>
            {supportContact ? (
              <Pressable
                accessibilityRole="link"
                onPress={() => void Linking.openURL(supportContact)}
              >
                <AppText style={{ color: colors.orangeText }}>
                  {t('auth.login.contactSupport')}
                </AppText>
              </Pressable>
            ) : (
              <AppText style={{ color: colors.orangeText }}>
                {t('auth.login.contactSupport')}
              </AppText>
            )}
          </View>
          <Link href="/auth/signup" asChild>
            <Pressable style={styles.signupLink}>
              <AppText style={{ color: colors.orangeText }}>{t('auth.login.signupLink')}</AppText>
            </Pressable>
          </Link>
        </View>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  screen: { paddingHorizontal: spacing.x4, paddingTop: spacing.x3 },
  scroll: { paddingBottom: spacing.x8 },
  content: {
    gap: spacing.x4,
    width: '100%',
    maxWidth: 440,
    alignSelf: 'center',
    paddingTop: spacing.x5,
  },
  passwordIconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  supportLine: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.x1 },
  signupLink: { minHeight: 48, alignItems: 'center', justifyContent: 'center' },
});
