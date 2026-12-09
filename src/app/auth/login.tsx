import { Link, router, type Href } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { AppText, Button, Card, Screen } from '@/components/base';
import { CameroonPhoneField } from '@/components/CameroonPhoneField';
// DEV-BYPASS: remove before launch
import { DevBypassCard } from '@/dev/auth-bypass';
import { ScreenHeader } from '@/components/ScreenHeader';
import { useTheme } from '@/theme/provider';
import { useActiveRole } from '@/features/auth/active-role';
import { usePendingAuth } from '@/features/auth/pending-auth';
import { supabase } from '@/services/supabase';
import { normalizeCameroonPhone } from '@/utils/phone';
import { getAuthErrorKey } from '@/utils/auth-error';
import { spacing } from '@/theme/tokens';
import { useTranslation } from 'react-i18next';
import { useUpdateReloadBlocker } from '@/services/update-reload-guard';
export default function LoginScreen(){const{t}=useTranslation();const{colors}=useTheme();const role=useActiveRole(s=>s.activeRole);const setPending=usePendingAuth(s=>s.set);const[phone,setPhone]=useState('');const[busy,setBusy]=useState(false);const[error,setError]=useState('');useUpdateReloadBlocker('login-form', busy || Boolean(phone));const submit=async()=>{setError('');const normalized=normalizeCameroonPhone(phone);if(!normalized){setError(t('auth.errors.phone'));return;}if(!supabase){setError(t('auth.configError'));return;}setBusy(true);try{const{error:e}=await supabase.auth.signInWithOtp({phone:normalized,options:{shouldCreateUser:false}});if(e)throw e;setPending({phone:normalized,flow:'login',role:role??'passenger'});router.push('/auth/code' as Href);}catch(error){setError(t(`auth.errors.${getAuthErrorKey(error)}`));}finally{setBusy(false);}};return <Screen style={styles.screen}><ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled"><ScreenHeader back title={t('auth.login.title')}/><View style={styles.content}><AppText style={{color:colors.textMuted}}>{t('auth.login.body')}</AppText>{/* DEV-BYPASS: remove before launch */}<DevBypassCard/><Card>{!supabase?<AppText accessibilityRole="alert" style={{color:colors.error}}>{t('auth.configError')}</AppText>:null}<CameroonPhoneField label={t('auth.signup.phone')} value={phone} onChangeText={setPhone} placeholder={t('auth.login.phonePlaceholder')} autoComplete="tel"/>{error?<AppText style={{color:colors.error}} accessibilityRole="alert">{error}</AppText>:null}</Card><Button loading={busy} onPress={()=>void submit()}>{t('auth.login.submit')}</Button><Link href={'/auth/signup' as Href} asChild><AppText accessibilityRole="link" variant="label" style={{textAlign:'center',color:colors.orangeText,paddingVertical:spacing.x3}}>{t('auth.login.signupLink')}</AppText></Link></View></ScrollView></Screen>};
const styles=StyleSheet.create({screen:{paddingHorizontal:spacing.x4,paddingTop:spacing.x3},scroll:{paddingBottom:spacing.x8},content:{gap:spacing.x4,width:'100%',maxWidth:440,alignSelf:'center',paddingTop:spacing.x5}});
