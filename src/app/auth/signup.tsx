import { Link, router, type Href } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { AppText, Button, Card, Screen, TextField } from '@/components/base';
import { CameroonPhoneField } from '@/components/CameroonPhoneField';
// DEV-BYPASS: remove before launch
import { DevBypassCard } from '@/dev/auth-bypass';
import { ScreenHeader } from '@/components/ScreenHeader';
import { useActiveRole } from '@/features/auth/active-role';
import { usePendingAuth } from '@/features/auth/pending-auth';
import { useTheme } from '@/theme/provider';
import { supabase } from '@/services/supabase';
import { normalizeCameroonPhone } from '@/utils/phone';
import { getAuthErrorKey } from '@/utils/auth-error';
import { spacing } from '@/theme/tokens';
import { useTranslation } from 'react-i18next';
import { useUpdateReloadBlocker } from '@/services/update-reload-guard';
export default function SignupScreen() {
  const { t } = useTranslation(); const { colors } = useTheme();
  const role = useActiveRole((s) => s.activeRole); const setPending = usePendingAuth((s) => s.set);
  const [name,setName]=useState(''); const [phone,setPhone]=useState(''); const [email,setEmail]=useState(''); const [consent,setConsent]=useState(false); const [busy,setBusy]=useState(false); const [error,setError]=useState('');
  useUpdateReloadBlocker('signup-form', busy || Boolean(name || phone || email || consent));
  const submit=async()=>{ setError(''); const normalized=normalizeCameroonPhone(phone); if(!name.trim()||!normalized||!consent||!role){setError(t('auth.signup.validation'));return;} if(email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)){setError(t('auth.signup.emailError'));return;} if(!supabase){setError(t('auth.configError'));return;} setBusy(true); try { const cleanEmail=email.trim()||undefined; const {error:requestError}=await supabase.auth.signInWithOtp({phone:normalized, options:{shouldCreateUser:true,data:{full_name:name.trim(),name:name.trim(),...(cleanEmail?{email:cleanEmail}:{})}}}); if(requestError) throw requestError; setPending({phone:normalized,flow:'signup',role,fullName:name.trim(),email:cleanEmail}); router.push('/auth/code' as Href); } catch (error) {setError(t(`auth.errors.${getAuthErrorKey(error)}`));} finally {setBusy(false);} };
  return <Screen style={styles.screen}><ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled"><ScreenHeader back title={t('auth.signup.title')} /><View style={styles.content}>{/* DEV-BYPASS: remove before launch */}<DevBypassCard/><Card>
    {!supabase?<AppText accessibilityRole="alert" style={{color:colors.error}}>{t('auth.configError')}</AppText>:null}
    <TextField label={t('auth.signup.name')} value={name} onChangeText={setName} autoCapitalize="words" autoComplete="name" />
    <CameroonPhoneField label={t('auth.signup.phone')} value={phone} onChangeText={setPhone} placeholder={t('auth.signup.phonePlaceholder')} autoComplete="tel" />
    <TextField label={t('auth.signup.email')} value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoComplete="email" /></Card>
    <View style={styles.consentRow}><Pressable hitSlop={10} accessibilityRole="checkbox" accessibilityState={{checked:consent}} accessibilityLabel={t('auth.signup.consentLabel')} onPress={()=>setConsent(!consent)} style={[styles.checkbox,{borderColor:consent?colors.orange:colors.chip,backgroundColor:consent?colors.orange:colors.surface}]}>{consent?<AppText style={{color:colors.onOrange,lineHeight:18}}>✓</AppText>:null}</Pressable><AppText style={styles.consent}>{t('auth.signup.agree')} <Link href={'/legal/conditions' as Href} style={{color:colors.blue}}>{t('legal.terms.title')}</Link> {t('auth.signup.and')} <Link href={'/legal/confidentialite' as Href} style={{color:colors.blue}}>{t('legal.privacy.title')}</Link>.</AppText></View>
    {error?<AppText style={{color:colors.error}} accessibilityRole="alert">{error}</AppText>:null}<Button loading={busy} onPress={()=>void submit()} accessibilityLabel={t('auth.signup.submit')}>{t('auth.signup.submit')}</Button>
  <Pressable accessibilityRole="link" onPress={()=>router.push('/auth/login' as Href)} style={styles.existing}><AppText variant="label" style={{color:colors.orangeText}}>{t('auth.login.existing')}</AppText></Pressable></View></ScrollView></Screen>;
}
const styles=StyleSheet.create({screen:{paddingHorizontal:spacing.x4,paddingTop:spacing.x3},scroll:{paddingBottom:spacing.x8},content:{gap:spacing.x4,width:'100%',maxWidth:440,alignSelf:'center',paddingTop:spacing.x5},existing:{minHeight:48,alignItems:'center',justifyContent:'center'},consentRow:{flexDirection:'row',alignItems:'center',gap:spacing.x3},checkbox:{width:28,height:28,minHeight:28,borderWidth:2,borderRadius:9,alignItems:'center',justifyContent:'center'},consent:{flex:1}});
