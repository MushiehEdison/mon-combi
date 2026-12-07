import { Link, router, type Href } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { AppText, Button, Screen, TextField } from '@/components/base';
import { ScreenHeader } from '@/components/ScreenHeader';
import { useActiveRole } from '@/features/auth/active-role';
import { usePendingAuth } from '@/features/auth/pending-auth';
import { useTheme } from '@/theme/provider';
import { supabase } from '@/services/supabase';
import { normalizeCameroonPhone } from '@/utils/phone';
import { spacing } from '@/theme/tokens';
import { useTranslation } from 'react-i18next';
export default function SignupScreen() {
  const { t } = useTranslation(); const { colors } = useTheme();
  const role = useActiveRole((s) => s.activeRole); const setPending = usePendingAuth((s) => s.set);
  const [name,setName]=useState(''); const [phone,setPhone]=useState(''); const [email,setEmail]=useState(''); const [consent,setConsent]=useState(false); const [busy,setBusy]=useState(false); const [error,setError]=useState('');
  const submit=async()=>{ setError(''); const normalized=normalizeCameroonPhone(phone); if(!name.trim()||!normalized||!consent||!role){setError(t('auth.signup.validation'));return;} if(email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)){setError(t('auth.signup.emailError'));return;} if(!supabase){setError(t('auth.configError'));return;} setBusy(true); try { const cleanEmail=email.trim()||undefined; const {error:requestError}=await supabase.auth.signInWithOtp({phone:normalized, options:{shouldCreateUser:true,data:{full_name:name.trim(),name:name.trim(),...(cleanEmail?{email:cleanEmail}:{})}}}); if(requestError) throw requestError; setPending({phone:normalized,flow:'signup',role,fullName:name.trim(),email:cleanEmail}); router.push('/auth/code' as Href); } catch {setError(t('auth.errors.connection'));} finally {setBusy(false);} };
  return <Screen style={styles.screen}><ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled"><ScreenHeader title={t('auth.signup.title')} />
    {!supabase?<AppText accessibilityRole="alert" style={{color:colors.error}}>{t('auth.configError')}</AppText>:null}
    <TextField label={t('auth.signup.name')} value={name} onChangeText={setName} autoCapitalize="words" autoComplete="name" />
    <TextField label={t('auth.signup.phone')} value={phone} onChangeText={setPhone} keyboardType="phone-pad" placeholder={t('auth.signup.phonePlaceholder')} autoComplete="tel" />
    <TextField label={t('auth.signup.email')} value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoComplete="email" />
    <View style={styles.consentRow}><Pressable hitSlop={10} accessibilityRole="checkbox" accessibilityState={{checked:consent}} accessibilityLabel={t('auth.signup.consentLabel')} onPress={()=>setConsent(!consent)} style={[styles.checkbox,{borderColor:consent?colors.blue:colors.border,backgroundColor:consent?colors.blue:colors.surface}]}>{consent?<AppText style={{color:colors.white}}>✓</AppText>:null}</Pressable><AppText style={styles.consent}>{t('auth.signup.agree')} <Link href={'/legal/conditions' as Href} style={{color:colors.blue}}>{t('legal.terms.title')}</Link> {t('auth.signup.and')} <Link href={'/legal/confidentialite' as Href} style={{color:colors.blue}}>{t('legal.privacy.title')}</Link>.</AppText></View>
    {error?<AppText style={{color:colors.error}} accessibilityRole="alert">{error}</AppText>:null}<Button loading={busy} onPress={()=>void submit()} accessibilityLabel={t('auth.signup.submit')}>{t('auth.signup.submit')}</Button>
  </ScrollView></Screen>;
}
const styles=StyleSheet.create({screen:{paddingHorizontal:spacing.x5,paddingTop:spacing.x5},content:{gap:spacing.x4,width:'100%',maxWidth:440,alignSelf:'center',paddingBottom:spacing.x8},consentRow:{flexDirection:'row',alignItems:'center',gap:spacing.x3},checkbox:{width:28,height:28,minHeight:28,borderWidth:1,borderRadius:6,alignItems:'center',justifyContent:'center'},consent:{flex:1}});
