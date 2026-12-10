import { router, type Href } from 'expo-router';
import React, { useState } from 'react';
import { Alert, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { BadgeCheck, Bell, CarFront, ChevronRight, FileText, Layers, LogOut, Moon, RefreshCw, Repeat, ShieldCheck, Smartphone, Star, Sun, Trash2, type LucideIcon } from 'lucide-react-native';
import { CircleHelp, History, Info, Languages, Wallet } from 'lucide-react-native';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { AppText, Badge, Button, Card, Screen, TextField } from '@/components/base';
import { ICON_STROKE, Segmented } from '@/components/ui-kit';
import { ScreenHeader } from '@/components/ScreenHeader';
import { DriverServiceChip } from '@/features/driver/DriverServiceChip';
import { useActiveRole, type ActiveRole } from '@/features/auth/active-role';
import { useSession } from '@/providers/SessionProvider';
import { supabase } from '@/services/supabase';
import { useTheme } from '@/theme/provider';
import { componentSizes, lineWidth, radius, spacing, type ThemeMode } from '@/theme/tokens';
import { useConfig } from '@/features/passenger/data';
import { useDriverProfile, useDriverTrips, useDriverVehicle } from '@/features/driver/data';
import { useDriverEarnings } from '@/features/payments/data';
import { formatMoney } from '@/utils/format';
import { useUpdateReloadBlocker } from '@/services/update-reload-guard';
import { useManualAppUpdateCheck } from '@/components/updates/AppUpdateNotices';
import type { UpdateCheckResult } from '@/services/app-updates';
// DEV-BYPASS: remove before launch
import { DevBypassExitButton, switchDevBypassRole, updateDevProfile } from '@/dev/auth-bypass';
const THEME_MODES: { mode: ThemeMode; Icon: LucideIcon }[] = [{ mode: 'clair', Icon: Sun }, { mode: 'sombre', Icon: Moon }, { mode: 'système', Icon: Smartphone }];
export function AccountSettings({role}:{role:ActiveRole}){
 const{t}=useTranslation();const{colors,mode,setMode}=useTheme();const{profile,refreshProfile,signOut,fakeSession}=useSession();const setRole=useActiveRole(s=>s.setActiveRole);const queryClient=useQueryClient();
 const[name,setName]=useState(profile?.full_name??'');const[email,setEmail]=useState(profile?.email??'');const[busy,setBusy]=useState(false);const[message,setMessage]=useState('');const[logoutConfirm,setLogoutConfirm]=useState(false);const[checkingUpdate,setCheckingUpdate]=useState(false);
 useUpdateReloadBlocker('account-settings-form', busy || name !== (profile?.full_name ?? '') || email !== (profile?.email ?? '') || logoutConfirm);
 const checkForAppUpdates=useManualAppUpdateCheck();
 const configQuery=useConfig();
 const runUpdateCheck=async()=>{
  if(checkingUpdate)return;
  setCheckingUpdate(true);
  try{
   const result=await checkForAppUpdates(true);
   const messageKey:Record<UpdateCheckResult,string>={downloaded:'checkDownloaded','up-to-date':'checkUpToDate',unavailable:'checkUnavailable',busy:'checkBusy',failed:'checkFailed'};
   Alert.alert(t('appUpdates.check'),t(`appUpdates.${messageKey[result]}`));
  }finally{
   setCheckingUpdate(false);
  }
 };
 // DEV-BYPASS: remove before launch
 const save=async()=>{if(!profile)return;setBusy(true);setMessage('');try{if(fakeSession){updateDevProfile({full_name:name.trim(),email:email.trim()||null});setMessage(t('auth.settings.savedSimulated'));return;}if(!supabase)return;const{error}=await supabase.from('profiles').update({full_name:name.trim(),email:email.trim()||null}).eq('id',profile.id);if(error)throw error;await refreshProfile();setMessage(t('auth.settings.saved'));}catch{setMessage(t('auth.errors.connection'));}finally{setBusy(false);}};
 const nextRole:ActiveRole=role==='passenger'?'driver':'passenger';
 // DEV-BYPASS: remove before launch
 const switchRole=async()=>{
  if(!profile)return;
  if(fakeSession){switchDevBypassRole(nextRole);setRole(nextRole);router.replace(nextRole==='driver'?'/driver':'/passenger');return;}
  if(busy)return;
  if(nextRole==='passenger'&&!profile.is_passenger)return;
  if(nextRole==='driver'&&!profile.is_driver){
   if(!supabase)return;
   setBusy(true);
   try{
    const{error}=await supabase.rpc('become_driver');
    if(error){setMessage(t('auth.errors.driverProfileActivationFailed'));return;}
    const refreshedProfile=await refreshProfile();
    if(!refreshedProfile?.is_driver){setMessage(t('auth.errors.driverProfileActivationFailed'));return;}
   }catch{
    setMessage(t('auth.errors.driverProfileActivationFailed'));
    return;
   }finally{
    setBusy(false);
   }
  }
  setMessage('');
  setRole(nextRole);
  router.replace(nextRole==='driver'?'/driver':'/passenger');
 };
 // DEV-BYPASS: remove before launch
 const logout=async()=>{const wasFake=Boolean(fakeSession);await signOut();queryClient.clear();router.replace(wasFake?'/auth/login':'/splash');};

 const initial=(profile?.full_name?.trim()||'M').charAt(0).toUpperCase();
 return <Screen style={styles.screen}><ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
  <ScreenHeader title={t(role==='passenger'?'common.tabs.settings':'common.tabs.profile')}/>

  {role==='driver'?<DriverServiceChip/>:null}
  <Card style={styles.profile}>
   <View style={[styles.avatar,{backgroundColor:colors.orange}]}><AppText variant="title" style={{color:colors.onOrange}}>{initial}</AppText><View style={[styles.avatarDot,{backgroundColor:colors.blue,borderColor:colors.surface}]}/></View>
   <View style={{flex:1,gap:spacing.x1}}><AppText variant="section" numberOfLines={1}>{profile?.full_name||t('auth.settings.name')}</AppText><AppText variant="caption" style={{color:colors.textMuted}} numberOfLines={1}>{profile?.phone??''}</AppText>{role==='driver'?<DriverProfileRating/>:null}</View>
   <Badge tone="success">{t(role==='passenger'?'common.role.passenger':'common.role.driver')}</Badge>
  </Card>

  <Section title={t('common.settings.themeTitle')} hint={t('common.settings.themeHint')}>
   <Segmented value={mode} onChange={setMode} options={THEME_MODES.map(({mode:item,Icon})=>({key:item,label:t(`common.themes.${item}`),Icon}))}/>
  </Section>

  <Section title={t('common.settings.accountTitle')}>
   <Card>
    <TextField label={t('auth.settings.name')} value={name} onChangeText={setName} autoCapitalize="words"/>
    <TextField label={t('auth.settings.phone')} value={profile?.phone??''} editable={false}/>
    <TextField label={t('auth.settings.email')} value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none"/>
    <Button loading={busy} onPress={()=>void save()}>{t('auth.settings.save')}</Button>
    {message?<AppText accessibilityRole="alert" variant="label" style={{color:colors.orangeText}}>{message}</AppText>:null}
   </Card>
  </Section>

  {role==='driver'?<DriverProfileSections/>:null}

  {profile?.is_admin?<Section title={t('admin.verification.title')}>
   <Group><Row Icon={ShieldCheck} label={t('admin.verification.open')} caption={t('admin.verification.pendingDescription')} onPress={()=>router.push('/admin/verifications' as Href)}/></Group>
  </Section>:null}

  {role==='passenger'?<Section title={t('common.settings.accountTitle')}>
   <Group>
    <Row Icon={History} label={t('common.tabs.history')} caption={t('settings.passengerHistory')} onPress={()=>router.push('/passenger/destinations' as Href)}/>
   </Group>
  </Section>:null}

  <Section title={t('common.settings.preferences')}>
   <Group>
    <Row Icon={Repeat} label={t(role==='passenger'?'common.settings.switchToDriver':'common.settings.switchToPassenger')} onPress={()=>void switchRole()} disabled={busy}/>
    <Row Icon={Languages} label={t('settings.language.title')} caption={t('settings.language.current')} onPress={()=>router.push('/settings/language' as Href)}/>
    <Row Icon={Bell} label={t('settings.notifications')} onPress={()=>router.push('/settings/notifications' as Href)}/>
   </Group>
  </Section>

  <Section title={t('common.settings.support')}>
   <Group>
    <Row Icon={CircleHelp} label={t('settings.helpContact')} onPress={()=>router.push('/settings/help' as Href)}/>
    <Row Icon={Info} label={t('settings.aboutTitle')} onPress={()=>router.push('/settings/about' as Href)}/>
     <Row Icon={RefreshCw} label={t('appUpdates.check')} onPress={()=>void runUpdateCheck()} disabled={checkingUpdate}/>
    <Row Icon={FileText} label={t('legal.terms.title')} onPress={()=>router.push('/legal/conditions' as Href)}/>
    <Row Icon={ShieldCheck} label={t('legal.privacy.title')} onPress={()=>router.push('/legal/confidentialite' as Href)}/>
   </Group>
   {configQuery.offline?<AppText variant="caption" style={{color:colors.textMuted,paddingHorizontal:spacing.x2}}>{t('common.offline')}</AppText>:null}
  </Section>

  <View style={styles.actions}>
   {/* DEV-BYPASS: remove before launch */}
   <DevBypassExitButton onExit={()=>setLogoutConfirm(true)}/>
   <Button variant="secondary" icon={<LogOut size={componentSizes.settingsGlyph} strokeWidth={ICON_STROKE} color={colors.text}/>} onPress={()=>setLogoutConfirm(true)}>{t('auth.settings.signOut')}</Button>
   <Button variant="danger" icon={<Trash2 size={componentSizes.settingsGlyph} strokeWidth={ICON_STROKE} color={colors.error}/>} onPress={()=>router.push('/settings/delete-account' as Href)}>{t('auth.settings.delete')}</Button>
  </View>
  <AppText variant="caption" style={{color:colors.textMuted,textAlign:'center'}}>{t('common.settings.brandFooter')}</AppText>
 </ScrollView>

 <Modal transparent visible={logoutConfirm} animationType="fade" onRequestClose={()=>setLogoutConfirm(false)}><View style={[styles.modalBackdrop,{backgroundColor:`${colors.overlay}99`}]}><View style={[styles.modal,{backgroundColor:colors.surface}]}>
  <AppText variant="title">{t('auth.settings.signOutConfirmTitle')}</AppText><AppText style={{color:colors.textMuted}}>{t('auth.settings.signOutConfirmBody')}</AppText>
  <Button variant="danger" onPress={()=>void logout()}>{t('auth.settings.signOutConfirmAction')}</Button>
  <Button variant="secondary" onPress={()=>setLogoutConfirm(false)}>{t('common.annuler')}</Button>
 </View></View></Modal>
 </Screen>;
}

function Section({title,hint,children}:React.PropsWithChildren<{title:string;hint?:string}>){const{colors}=useTheme();return <View style={styles.section}><View style={{gap:spacing.x1,paddingHorizontal:spacing.x1}}><AppText variant="section">{title}</AppText>{hint?<AppText variant="caption" style={{color:colors.textMuted}}>{hint}</AppText>:null}</View>{children}</View>;}
function Group({children}:React.PropsWithChildren){const{colors}=useTheme();const items=React.Children.toArray(children).filter(Boolean);return <Card style={styles.group}>{items.map((child,index)=><View key={index}>{index>0?<View style={[styles.sep,{backgroundColor:colors.border}]}/>:null}{child}</View>)}</Card>;}
function Row({Icon,label,caption,onPress,right,disabled,badge}:{Icon:LucideIcon;label:string;caption?:string;onPress?:()=>void;right?:React.ReactNode;disabled?:boolean;badge?:React.ReactNode}){
 const{colors}=useTheme();
 const content=<><View style={[styles.rowIcon,{backgroundColor:colors.surfaceMuted}]}><Icon size={componentSizes.settingsGlyph} strokeWidth={ICON_STROKE} color={colors.text}/></View><View style={{flex:1,gap:spacing.x1}}><AppText variant="label">{label}</AppText>{caption?<AppText variant="caption" style={{color:colors.textMuted}} numberOfLines={2}>{caption}</AppText>:null}</View>{badge}{right??(onPress?<ChevronRight size={componentSizes.settingsGlyph} strokeWidth={ICON_STROKE} color={colors.textMuted}/>:null)}</>;
 return onPress?<Pressable accessibilityRole="button" accessibilityLabel={label} disabled={disabled} onPress={onPress} style={({pressed})=>[styles.row,{backgroundColor:pressed?colors.surfaceMuted:'transparent',opacity:disabled?.5:1}]}>{content}</Pressable>:<View style={styles.row}>{content}</View>;
}

function DriverProfileSections(){
 const{t}=useTranslation();const profile=useDriverProfile();const vehicle=useDriverVehicle();const trips=useDriverTrips(true);const earnings=useDriverEarnings('month');const status=profile.data?.verification_status??'non_soumis';
 return <Section title={t('driver.profile.sectionTitle')}>
  <Group>
   <Row Icon={History} label={t('common.tabs.history')} caption={t('driver.profile.completedTrips',{count:trips.data?.length??0})} onPress={()=>router.push('/driver/history' as Href)}/>
   <Row Icon={Wallet} label={t('common.tabs.payments')} caption={earnings.data?t('driver.profile.monthlyEarnings',{due:formatMoney(earnings.data.amount_due),paid:formatMoney(earnings.data.amount_paid)}):undefined} onPress={()=>router.push('/driver/payments' as Href)}/>
   <Row Icon={CarFront} label={t('driver.profile.vehicle')} caption={vehicle.data?`${vehicle.data.brand} ${vehicle.data.model}`:t('driver.profile.vehicleMissing')} onPress={()=>router.push('/driver/vehicle' as Href)}/>
   <Row Icon={BadgeCheck} label={t('driver.profile.verification')} caption={profile.data?.rejection_reason??undefined} badge={<Badge tone={status==='valide'?'success':status==='refuse'?'error':'warning'}>{t(`driver.verification.${status}`)}</Badge>} onPress={()=>router.push('/driver/verification' as Href)}/>
   <Row Icon={Layers} label={t('driver.profile.services')} caption={profile.data?.services.length?profile.data.services.map(service=>t(`driver.services.${service}.name`)).join(', '):t('driver.profile.servicesMissing')} onPress={()=>router.push('/driver/services' as Href)}/>
   <Row Icon={FileText} label={t('driver.documents.title')} onPress={()=>router.push('/driver/documents' as Href)}/>
  </Group>
 </Section>;
}

function DriverProfileRating(){
 const{t}=useTranslation();const{colors}=useTheme();const profile=useDriverProfile();
 if(!profile.data)return null;
 return <View style={{flexDirection:'row',alignItems:'center',gap:spacing.x1}}><Star size={14} color={colors.warning} fill={colors.warning}/><AppText variant="caption" style={{color:colors.textMuted}}>{t('requests.rating',{rating:Number(profile.data.rating_avg).toFixed(1),count:profile.data.rating_count})}</AppText></View>;
}

const styles=StyleSheet.create({
 screen:{paddingHorizontal:spacing.x4,paddingTop:spacing.x3},
 content:{width:'100%',maxWidth:componentSizes.settingsContentMaxWidth,alignSelf:'center',gap:spacing.x5,paddingBottom:spacing.x6},
 profile:{flexDirection:'row',alignItems:'center'},
 avatar:{width:componentSizes.settingsAvatar,height:componentSizes.settingsAvatar,borderRadius:radius.inner,alignItems:'center',justifyContent:'center'},avatarDot:{position:'absolute',right:-spacing.x1,bottom:-spacing.x1,width:componentSizes.settingsAvatarDot,height:componentSizes.settingsAvatarDot,borderRadius:radius.pill,borderWidth:lineWidth.accent},
 section:{gap:spacing.x3},
 group:{padding:0,gap:0,overflow:'hidden'},sep:{height:StyleSheet.hairlineWidth,marginLeft:componentSizes.settingsSeparatorInset},
 row:{minHeight:componentSizes.settingsRow,flexDirection:'row',alignItems:'center',gap:spacing.x3,paddingHorizontal:spacing.x4,paddingVertical:spacing.x3},
 rowIcon:{width:componentSizes.settingsIcon,height:componentSizes.settingsIcon,borderRadius:radius.chip,alignItems:'center',justifyContent:'center'},
 actions:{gap:spacing.x3},
 modalBackdrop:{flex:1,justifyContent:'flex-end',padding:spacing.x3},modal:{borderRadius:radius.sheet,padding:spacing.x6,gap:spacing.x4},
});
