import { Link, router, type Href } from 'expo-router';
import { useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Eye, EyeOff } from 'lucide-react-native';
import { AppText, Button, Card, Screen, TextField } from '@/components/base';
import { CameroonPhoneField } from '@/components/CameroonPhoneField';
// DEV-BYPASS: remove before launch
import { DevBypassCard } from '@/dev/auth-bypass';
import { ScreenHeader } from '@/components/ScreenHeader';
import { useActiveRole } from '@/features/auth/active-role';
import { useSession } from '@/providers/SessionProvider';
import { useTheme } from '@/theme/provider';
import { supabase } from '@/services/supabase';
import { normalizeCameroonPhone } from '@/utils/phone';
import { getAuthErrorKey } from '@/utils/auth-error';
import { spacing } from '@/theme/tokens';
import { useTranslation } from 'react-i18next';
import { useUpdateReloadBlocker } from '@/services/update-reload-guard';
export default function SignupScreen() {
  const { t } = useTranslation(); const { colors } = useTheme();
  const role = useActiveRole((s) => s.activeRole); const setRole = useActiveRole((s) => s.setActiveRole);
  const { refreshProfile } = useSession();
  const [name,setName]=useState(''); const [phone,setPhone]=useState(''); const [email,setEmail]=useState('');
  const [password,setPassword]=useState(''); const [confirmPassword,setConfirmPassword]=useState('');
  const [showPassword,setShowPassword]=useState(false); const [showConfirmPassword,setShowConfirmPassword]=useState(false);
  const [consent,setConsent]=useState(false); const [busy,setBusy]=useState(false); const [error,setError]=useState('');
  const [showLoginLink,setShowLoginLink]=useState(false); const [driverActivationPending,setDriverActivationPending]=useState(false);
  const submitting=useRef(false);
  useUpdateReloadBlocker('signup-form', busy || Boolean(name || phone || email || password || confirmPassword || consent));
  const activateDriver=async()=>{
    if(!supabase){setError(t('auth.configError'));return false;}
    try {
      const {error:driverError}=await supabase.rpc('become_driver');
      if(driverError) throw driverError;
      setDriverActivationPending(false);
      return true;
    } catch (activationError) {
      if(__DEV__) console.warn('[auth] become_driver failed', {message:activationError instanceof Error?activationError.message:String(activationError),code:typeof activationError==='object'&&activationError!==null&&'code' in activationError?activationError.code:undefined});
      setDriverActivationPending(true);
      setError(t('auth.errors.driverProfileActivationFailed'));
      return false;
    }
  };
  const retryDriverActivation=async()=>{
    if(submitting.current||!driverActivationPending)return;
    submitting.current=true;
    setBusy(true);
    setError('');
    try {
      if(!await activateDriver())return;
      const refreshedProfile=await refreshProfile();
      if(!refreshedProfile?.is_driver){
        setDriverActivationPending(true);
        setError(t('auth.errors.driverProfileActivationFailed'));
        return;
      }
      setRole('driver');
      router.replace('/driver');
    } catch (activationError) {
      setError(t(`auth.errors.${getAuthErrorKey(activationError)}`));
    } finally {
      submitting.current=false;
      setBusy(false);
    }
  };
  const submit=async()=>{
    if(submitting.current||driverActivationPending)return;
    setError('');
    setShowLoginLink(false);
    const normalized=normalizeCameroonPhone(phone);
    const cleanEmail=email.trim()||undefined;
    if(!name.trim()||!normalized||!consent||!role){setError(t('auth.signup.validation'));return;}
    if(password.length<6){setError(t('auth.errors.weakPassword'));return;}
    if(password!==confirmPassword){setError(t('auth.password.mismatch'));return;}
    if(cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)){setError(t('auth.signup.emailError'));return;}
    if(!supabase){setError(t('auth.configError'));return;}
    submitting.current=true;
    setBusy(true);
    try {
      const {data,error:signupError}=await supabase.auth.signUp({
        phone:normalized,
        password,
        options:{data:{full_name:name.trim(),name:name.trim(),...(cleanEmail?{email:cleanEmail}:{})}},
      });
      if(signupError){
        if(__DEV__) console.warn('[auth] signUp failed', {message:signupError.message,code:signupError.code});
        throw signupError;
      }
      if(!data.session){
        if(__DEV__) console.warn('[auth] signUp returned no session; phone confirmation may still be enabled in the Supabase project settings.');
        setError(t('auth.errors.accountActivationFailed'));
        return;
      }
      if(role==='driver'){
        if(!await activateDriver())return;
      }
      const refreshedProfile=await refreshProfile();
      if(role==='driver'&&!refreshedProfile?.is_driver){
        setDriverActivationPending(true);
        setError(t('auth.errors.driverProfileActivationFailed'));
        return;
      }
      setRole(role);
      router.replace(role==='driver'?'/driver':'/passenger');
    } catch (authError) {
      const errorKey=getAuthErrorKey(authError);
      setShowLoginLink(errorKey==='userAlreadyExists');
      setError(t(`auth.errors.${errorKey}`));
    } finally {
      submitting.current=false;
      setBusy(false);
    }
  };
  return <Screen style={styles.screen}><ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled"><ScreenHeader back title={t('auth.signup.title')} /><View style={styles.content}><AppText style={{color:colors.textMuted}}>{t('auth.signup.body')}</AppText>{/* DEV-BYPASS: remove before launch */}<DevBypassCard/><Card>
    {!supabase?<AppText accessibilityRole="alert" style={{color:colors.error}}>{t('auth.configError')}</AppText>:null}
    <TextField label={t('auth.signup.name')} value={name} onChangeText={setName} autoCapitalize="words" autoComplete="name" />
    <CameroonPhoneField label={t('auth.signup.phone')} value={phone} onChangeText={setPhone} placeholder={t('auth.signup.phonePlaceholder')} autoComplete="tel" />
    <TextField label={t('auth.signup.email')} value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoComplete="email" />
    <View style={styles.passwordGroup}>
      <TextField label={t('auth.password.label')} placeholder={t('auth.password.placeholder')} value={password} onChangeText={setPassword} secureTextEntry={!showPassword} autoCapitalize="none" autoCorrect={false} autoComplete="new-password" textContentType="newPassword"
        rightAccessory={<Pressable accessibilityRole="button" accessibilityLabel={t(showPassword?'auth.password.hide':'auth.password.show')} onPress={()=>setShowPassword(!showPassword)} hitSlop={8} style={styles.passwordIconButton}>{showPassword?<EyeOff size={20} color={colors.textMuted}/>:<Eye size={20} color={colors.textMuted}/>}</Pressable>} />
      <AppText variant="caption" style={{color:colors.textMuted}}>{t('auth.password.minimum')}</AppText>
    </View>
    <View style={styles.passwordGroup}>
      <TextField label={t('auth.password.confirmLabel')} placeholder={t('auth.password.confirmPlaceholder')} value={confirmPassword} onChangeText={setConfirmPassword} secureTextEntry={!showConfirmPassword} autoCapitalize="none" autoCorrect={false} autoComplete="new-password" textContentType="newPassword"
        rightAccessory={<Pressable accessibilityRole="button" accessibilityLabel={t(showConfirmPassword?'auth.password.hide':'auth.password.show')} onPress={()=>setShowConfirmPassword(!showConfirmPassword)} hitSlop={8} style={styles.passwordIconButton}>{showConfirmPassword?<EyeOff size={20} color={colors.textMuted}/>:<Eye size={20} color={colors.textMuted}/>}</Pressable>} />
    </View></Card>
    <View style={styles.consentRow}><Pressable hitSlop={10} accessibilityRole="checkbox" accessibilityState={{checked:consent}} accessibilityLabel={t('auth.signup.consentLabel')} onPress={()=>setConsent(!consent)} style={[styles.checkbox,{borderColor:consent?colors.orange:colors.chip,backgroundColor:consent?colors.orange:colors.surface}]}>{consent?<AppText style={{color:colors.onOrange,lineHeight:18}}>✓</AppText>:null}</Pressable><AppText style={styles.consent}>{t('auth.signup.agree')} <Link href={'/legal/conditions' as Href} style={{color:colors.blue}}>{t('legal.terms.title')}</Link> {t('auth.signup.and')} <Link href={'/legal/confidentialite' as Href} style={{color:colors.blue}}>{t('legal.privacy.title')}</Link>.</AppText></View>
    {error?<View style={styles.formError}><AppText style={{color:colors.error}} accessibilityRole="alert">{error}</AppText>{showLoginLink?<Link href="/auth/login" asChild><Pressable accessibilityRole="link" style={styles.loginLink}><AppText variant="label" style={{color:colors.orangeText}}>{t('auth.signup.loginLink')}</AppText></Pressable></Link>:null}</View>:null}
    {driverActivationPending?<Button variant="secondary" onPress={()=>void retryDriverActivation()} loading={busy} disabled={busy}>{t('auth.signup.retryDriverActivation')}</Button>:null}
    <Button loading={busy} disabled={busy||driverActivationPending} onPress={()=>void submit()} accessibilityLabel={t('auth.signup.submit')}>{t('auth.signup.submit')}</Button>
  <Pressable accessibilityRole="link" onPress={()=>router.push('/auth/login' as Href)} style={styles.existing}><AppText variant="label" style={{color:colors.orangeText}}>{t('auth.login.existing')}</AppText></Pressable></View></ScrollView></Screen>;
}
const styles=StyleSheet.create({screen:{paddingHorizontal:spacing.x4,paddingTop:spacing.x3},scroll:{paddingBottom:spacing.x8},content:{gap:spacing.x4,width:'100%',maxWidth:440,alignSelf:'center',paddingTop:spacing.x5},existing:{minHeight:48,alignItems:'center',justifyContent:'center'},consentRow:{flexDirection:'row',alignItems:'center',gap:spacing.x3},checkbox:{width:28,height:28,minHeight:28,borderWidth:2,borderRadius:9,alignItems:'center',justifyContent:'center'},consent:{flex:1},passwordGroup:{gap:spacing.x1},passwordIconButton:{width:44,height:44,alignItems:'center',justifyContent:'center'},formError:{gap:spacing.x2},loginLink:{minHeight:44,justifyContent:'center'}});
