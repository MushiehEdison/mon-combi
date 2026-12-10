import { useEffect, useRef, useState } from 'react';
import { Image, Linking, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import * as DocumentPicker from 'expo-document-picker';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Check, FileText, Image as ImageIcon, Square } from 'lucide-react-native';
import { router, type Href } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { AppText, Badge, Button, Card, ErrorState, OfflineBanner, Screen, Skeleton } from '@/components/base';
import { ScreenHeader } from '@/components/ScreenHeader';
// DEV-BYPASS: remove before launch
import { DriverVerificationSubmissionError, setSimulatedDriverDocuments, submitDriverVerification, useDriverDocuments, useDriverProfile, useDriverVehicle } from '@/features/driver/data';
import { errorMessageKey, prepareDriverUpload, type LocalUpload } from '@/features/driver/uploads';
import { REQUIRED_DRIVER_DOCUMENT_TYPES } from '@/features/driver/setup-progress';
import { supabase } from '@/services/supabase';
import { useSession } from '@/providers/SessionProvider';
import { useTheme } from '@/theme/provider';
import { componentSizes, lineWidth, radius, spacing } from '@/theme/tokens';
import type { DocumentType } from '@/types/database';
import { useUpdateReloadBlocker } from '@/services/update-reload-guard';

const consentKey=(id:string)=>`mon-combi.driver-documents-consent.${id}`;
// DEV-BYPASS: remove before launch
const simulatedDocumentPreviews=new Map<string,string>();
export default function DriverDocumentsRoute(){
 const{t}=useTranslation();const{colors}=useTheme();const{user,fakeSession,profile:accountProfile}=useSession();const client=useQueryClient();const documents=useDriverDocuments();const profile=useDriverProfile();const vehicle=useDriverVehicle();
 const[consentChecked,setConsentChecked]=useState(false);const[consented,setConsented]=useState(false);const[consentStorageError,setConsentStorageError]=useState(false);const[progress,setProgress]=useState<Record<string,number>>({});const[errors,setErrors]=useState<Record<string,string>>({});const[submitBusy,setSubmitBusy]=useState(false);const[submitError,setSubmitError]=useState('');
 useUpdateReloadBlocker('driver-documents-form', submitBusy || (!consented && consentChecked) || Object.values(progress).some(value => value > 0));
 const retryFiles=useRef(new Map<DocumentType,LocalUpload>());
 useEffect(()=>{if(!user)return;void AsyncStorage.getItem(consentKey(user.id)).then(value=>setConsented(value==='true')).catch(error=>{console.error('Unable to load driver document consent',error);setConsentStorageError(true);});},[user]);
 useEffect(()=>{if(documents.data?.length)setConsented(true);},[documents.data]);
 const latest=new Map<DocumentType,(typeof documents.data extends (infer T)[]|undefined?T:never)>();for(const row of documents.data??[])if(!latest.has(row.doc_type))latest.set(row.doc_type,row);
 const documentIsReady=(type:DocumentType)=>{const document=latest.get(type);return Boolean(document&&document.status!=='refuse');};
 const vehiclePhotoReady=Boolean(vehicle.data?.photo_url&&vehicle.data.review_status!=='refuse');
 const missingCount=REQUIRED_DRIVER_DOCUMENT_TYPES.filter(type=>!documentIsReady(type)).length+(vehiclePhotoReady?0:1);
 const allDocumentsUploaded=missingCount===0;
 const profileComplete=Boolean(accountProfile?.full_name.trim()&&accountProfile.phone?.trim());
 const vehicleComplete=Boolean(vehicle.data?.photo_url&&vehicle.data.year&&vehicle.data.brand.trim()&&vehicle.data.model.trim()&&vehicle.data.seats>0&&vehicle.data.review_status!=='refuse'&&(!profile.data?.services.includes('cargo')||vehicle.data.vehicle_type==='pick_up'||vehicle.data.vehicle_type==='camion'));
 const servicesComplete=Boolean(profile.data?.services.length);
 const missingRequirements=[
  !profileComplete?t('driver.documents.missingProfile'):null,
  !vehicleComplete?t('driver.documents.missingVehicle'):null,
  !servicesComplete?t('driver.documents.missingServices'):null,
  ...REQUIRED_DRIVER_DOCUMENT_TYPES.filter(type=>!documentIsReady(type)).map(type=>t(`driver.documents.types.${type}`)),
 ].filter((item):item is string=>item!==null);
 const canSubmit=Boolean(profile.data&&allDocumentsUploaded&&profileComplete&&vehicleComplete&&servicesComplete&&profile.data.verification_status!=='en_verification'&&profile.data.verification_status!=='valide');
 // DEV-BYPASS: remove before launch
 const storeFile=async(type:DocumentType,file:LocalUpload)=>{retryFiles.current.set(type,file);if(fakeSession){if(!consented&&!consentChecked){setErrors(current=>({...current,[type]:'consent_required'}));return;}const now=new Date().toISOString();const id=`demo-local-${type}-${Date.now()}`;const extension=file.name.split('.').pop()?.toLowerCase()??'jpg';for(const old of documents.data??[])if(old.doc_type===type)simulatedDocumentPreviews.delete(old.id);const next=(documents.data??[]).filter(row=>row.doc_type!==type).concat({id,driver_id:fakeSession.profile.id,doc_type:type,storage_path:`demo-local/${type}.${extension}`,status:'non_soumis' as const,reviewed_by:null,reviewed_at:null,rejection_reason:null,created_at:now,updated_at:now});simulatedDocumentPreviews.set(id,file.uri);setSimulatedDriverDocuments(fakeSession.profile.id,next);client.setQueryData(['driver-documents',fakeSession.profile.id],next);setConsented(true);setErrors(current=>({...current,[type]:''}));setProgress(current=>({...current,[type]:100}));setTimeout(()=>setProgress(current=>({...current,[type]:0})),700);return;}if(!user||!supabase){setErrors(current=>({...current,[type]:'upload_network_error'}));return;}if(!consented){if(!consentChecked){setErrors(current=>({...current,[type]:'consent_required'}));return;}try{await AsyncStorage.setItem(consentKey(user.id),'true');setConsented(true);setConsentStorageError(false);}catch(error){console.error('Unable to save driver document consent',error);setConsentStorageError(true);return;}}setErrors(current=>({...current,[type]:''}));let timer:ReturnType<typeof setInterval>|undefined;try{setProgress(current=>({...current,[type]:5}));timer=setInterval(()=>setProgress(current=>({...current,[type]:Math.min((current[type]??5)+7,90)})),180);const prepared=await prepareDriverUpload(file);const path=`${user.id}/${type}-${Date.now()}.${prepared.extension}`;const upload=await supabase.storage.from('driver-documents').upload(path,prepared.body,{contentType:prepared.contentType,upsert:false});if(upload.error)throw upload.error;const inserted=await supabase.from('documents').insert({driver_id:user.id,doc_type:type,storage_path:path}).select('id').single();if(inserted.error){await supabase.storage.from('driver-documents').remove([path]);throw inserted.error;}const oldRows=(documents.data??[]).filter(row=>row.doc_type===type&&row.id!==inserted.data.id);if(oldRows.length){await supabase.from('documents').delete().in('id',oldRows.map(row=>row.id));const paths=oldRows.map(row=>row.storage_path);if(paths.length)await supabase.storage.from('driver-documents').remove(paths);}setProgress(current=>({...current,[type]:100}));await client.invalidateQueries({queryKey:['driver-documents',user.id]});await client.invalidateQueries({queryKey:['driver-profile',user.id]});}catch(error){setErrors(current=>({...current,[type]:errorMessageKey(error)}));}finally{if(timer)clearInterval(timer);setTimeout(()=>setProgress(current=>({...current,[type]:0})),700);}};
 const chooseFile=async(type:DocumentType)=>{try{const result=await DocumentPicker.getDocumentAsync({type:['image/jpeg','image/png','application/pdf'],copyToCacheDirectory:true,multiple:false});if(result.canceled||!result.assets[0])return;const asset=result.assets[0];await storeFile(type,{uri:asset.uri,name:asset.name,mimeType:asset.mimeType,size:asset.size,file:asset.file});}catch(error){setErrors(current=>({...current,[type]:errorMessageKey(error)}));}};
 const takePhoto=async(type:DocumentType)=>{try{if(Platform.OS!=='web'){const permission=await ImagePicker.requestCameraPermissionsAsync();if(!permission.granted){setErrors(current=>({...current,[type]:'camera_denied'}));return;}}const result=await ImagePicker.launchCameraAsync({mediaTypes:['images'],quality:1});if(result.canceled||!result.assets[0])return;const asset=result.assets[0];await storeFile(type,{uri:asset.uri,name:asset.fileName??`${type}.jpg`,mimeType:asset.mimeType,size:asset.fileSize,file:asset.file});}catch(error){setErrors(current=>({...current,[type]:errorMessageKey(error)}));}};
 const submit=async()=>{
  if(!allDocumentsUploaded){setSubmitError(t('driver.documents.missingDocuments'));return;}
  const driverId=fakeSession?.profile.id??user?.id;
  if(!driverId){setSubmitError(t('driver.documents.submitError'));return;}
  setSubmitBusy(true);setSubmitError('');
  try{
   // DEV-BYPASS: remove before launch
   await submitDriverVerification(driverId);
   await client.invalidateQueries({queryKey:['driver-profile',driverId]});
   await client.invalidateQueries({queryKey:['driver-documents',driverId]});
   router.replace('/driver/verification' as Href);
  }catch(error){console.error('Unable to submit driver verification',error);setSubmitError(error instanceof DriverVerificationSubmissionError?error.message:t('driver.documents.submitError'));}
  finally{setSubmitBusy(false);}
 };
 const retryUpload=async(type:DocumentType)=>{const file=retryFiles.current.get(type);if(file)await storeFile(type,file);else await chooseFile(type);};
 const openPreview=async(type:DocumentType)=>{const doc=latest.get(type);if(!doc)return;try{if(fakeSession){const localPreview=simulatedDocumentPreviews.get(doc.id);if(localPreview)await Linking.openURL(localPreview);return;}if(!supabase)return;const{data,error}=await supabase.storage.from('driver-documents').createSignedUrl(doc.storage_path,300);if(error)throw error;if(data?.signedUrl)await Linking.openURL(data.signedUrl);}catch(error){console.error('Unable to open driver document preview',error);setErrors(current=>({...current,[type]:'preview_error'}));}};
 if(documents.isLoading||profile.isLoading||vehicle.isLoading)return <Screen style={styles.screen}><ScreenHeader back fallbackHref="/driver" title={t('driver.documents.title')}/><Skeleton height={125}/><Skeleton height={125}/><Skeleton height={125}/></Screen>;
 if(documents.isError||profile.isError||vehicle.isError)return <Screen style={styles.screen}><ScreenHeader back fallbackHref="/driver" title={t('driver.documents.title')}/><ErrorState title={t('driver.error')} onRetry={()=>{void documents.refetch();void profile.refetch();void vehicle.refetch();}}/><OfflineBanner/></Screen>;
 return <Screen style={styles.screen}><ScrollView contentContainerStyle={styles.content}><ScreenHeader back fallbackHref="/driver" title={t('driver.documents.title')}/>
   <Card style={styles.statusCard}><AppText variant="label">{t('driver.verification.title')}</AppText><Badge tone={profile.data?.verification_status==='valide'?'success':profile.data?.verification_status==='refuse'?'error':'warning'}>{t(`driver.verification.${profile.data?.verification_status??'non_soumis'}`)}</Badge>{profile.data?.rejection_reason?<AppText variant="caption" style={{color:colors.error}}>{t('driver.verification.reason',{reason:profile.data.rejection_reason})}</AppText>:null}<Button variant="ghost" onPress={()=>router.push('/driver/verification' as Href)}>{t('driver.documents.openVerification')}</Button></Card>
   <Card style={styles.statusCard}><AppText variant="label">{missingCount===0?t('driver.documents.allComplete'):t('driver.documents.missingCount',{count:missingCount})}</AppText><Badge tone={missingCount===0?'success':'warning'}>{missingCount===0?t('driver.documents.completeBadge'):t('driver.documents.missingBadge')}</Badge></Card>
   <VehiclePhotoStatus photoUrl={vehicle.data?.photo_url??null} reviewStatus={vehicle.data?.review_status??'non_soumis'} rejectionReason={vehicle.data?.review_rejection_reason??null}/>
   <AppText variant="caption" style={{color:colors.textMuted}}>{t('driver.documents.vehiclePhotoStatusNote')}</AppText>
   <AppText variant="caption" style={{color:colors.textMuted}}>{t('driver.documents.additionalRequirements')}</AppText>
   {!consented?<Pressable accessibilityRole="checkbox" accessibilityState={{checked:consentChecked}} onPress={()=>setConsentChecked(value=>!value)} style={[styles.consent,{backgroundColor:colors.surface,borderColor:consentChecked?colors.orange:colors.border}]}><View style={[styles.checkbox,{borderColor:consentChecked?colors.orange:colors.textMuted,backgroundColor:consentChecked?colors.orange:colors.surface}]}>{consentChecked?<Check size={componentSizes.settingsGlyphSmall} color={colors.onOrange}/>:<Square size={componentSizes.settingsGlyphSmall} color={colors.textMuted}/>}</View><AppText style={{flex:1}}>{t('driver.documents.consent')}</AppText></Pressable>:null}
   {/* DEV-BYPASS: remove before launch */}
   {REQUIRED_DRIVER_DOCUMENT_TYPES.map(type=><DocumentRow key={type} type={type} doc={latest.get(type)} progress={progress[type]??0} error={errors[type]??''} onCamera={()=>void takePhoto(type)} onPick={()=>void chooseFile(type)} onPreview={()=>void openPreview(type)} onRetry={()=>errors[type]==='preview_error'?void openPreview(type):void retryUpload(type)}/>)}
   {consentStorageError?<AppText accessibilityRole="alert" style={{color:colors.error}}>{t('driver.documents.consentStorageError')}</AppText>:null}
   {missingRequirements.length>0?<View style={styles.missingRequirements}><AppText variant="label">{t('driver.documents.missingRequirementsTitle')}</AppText>{missingRequirements.map(item=><AppText key={item} variant="caption" style={{color:colors.textMuted}}>- {item}</AppText>)}</View>:null}
   {submitError?<AppText accessibilityRole="alert" style={{color:colors.error}}>{submitError}</AppText>:null}<Button loading={submitBusy} disabled={!canSubmit||submitBusy} onPress={()=>void submit()}>{t('driver.documents.submit')}</Button>
 </ScrollView></Screen>;
}

function VehiclePhotoStatus({photoUrl,reviewStatus,rejectionReason}:{photoUrl:string|null;reviewStatus:'non_soumis'|'en_verification'|'valide'|'refuse';rejectionReason:string|null}){
 const{t}=useTranslation();const{colors}=useTheme();const status=!photoUrl?'todo':reviewStatus==='valide'?'valid':reviewStatus==='refuse'?'rejected':'pending';
 return <Card style={styles.documentCard}>
  <View style={styles.docHead}>
   {photoUrl?<Image source={{uri:photoUrl}} style={styles.vehiclePhotoThumb}/>:<View style={[styles.docIcon,{backgroundColor:colors.blueTint}]}><ImageIcon size={componentSizes.settingsGlyph} color={colors.blue}/></View>}
   <View style={{flex:1}}><AppText variant="label">{t('driver.documents.types.vehiclePhoto')}</AppText><Badge tone={status==='valid'?'success':status==='rejected'?'error':'warning'}>{t(`driver.documents.status.${status}`)}</Badge></View>
  </View>
  {rejectionReason?<AppText variant="caption" style={{color:colors.error}}>{t('driver.documents.reason',{reason:rejectionReason})}</AppText>:null}
  <Button variant="secondary" onPress={()=>router.push('/driver/vehicle' as Href)}>{t(photoUrl?'driver.documents.replaceVehiclePhoto':'driver.documents.addVehiclePhoto')}</Button>
 </Card>;
}

function DocumentRow({type,doc,progress,error,onCamera,onPick,onPreview,onRetry}:{type:DocumentType;doc?:NonNullable<ReturnType<typeof useDriverDocuments>['data']>[number];progress:number;error:string;onCamera:()=>void;onPick:()=>void;onPreview:()=>void;onRetry:()=>void}){
 const{t}=useTranslation();const{colors}=useTheme();const{fakeSession}=useSession();const[remotePreview,setRemotePreview]=useState<{storagePath:string;url:string|null;error:boolean}|null>(null);const pdf=doc?.storage_path.toLowerCase().endsWith('.pdf');
 const documentId=doc?.id;const storagePath=doc?.storage_path;
 const preview=doc?(fakeSession?simulatedDocumentPreviews.get(doc.id)??null:remotePreview?.storagePath===doc.storage_path?remotePreview.url:null):null;
 const previewError=Boolean(!fakeSession&&doc&&remotePreview?.storagePath===doc.storage_path&&remotePreview.error);
 // DEV-BYPASS: remove before launch
 useEffect(()=>{if(fakeSession||!documentId||!storagePath||pdf||!supabase)return;let live=true;void supabase.storage.from('driver-documents').createSignedUrl(storagePath,300).then(({data,error})=>{if(!live)return;if(error){console.error('Unable to load driver document preview',error);setRemotePreview({storagePath,url:null,error:true});return;}setRemotePreview({storagePath,url:data?.signedUrl??null,error:false});}).catch(error=>{console.error('Unable to load driver document preview',error);if(live)setRemotePreview({storagePath,url:null,error:true});});return()=>{live=false;};},[documentId,storagePath,pdf,fakeSession]);
 const status=!doc?'todo':doc.status==='valide'?'valid':doc.status==='refuse'?'rejected':'pending';
 return <Card style={styles.documentCard}><View style={styles.docHead}><View style={[styles.docIcon,{backgroundColor:colors.blueTint}]}><FileText size={componentSizes.documentGlyph} color={colors.blue}/></View><View style={{flex:1}}><AppText variant="label">{t(`driver.documents.types.${type}`)}</AppText><Badge tone={status==='valid'?'success':status==='rejected'?'error':'warning'}>{t(`driver.documents.status.${status}`)}</Badge></View></View>
   {doc?.rejection_reason?<AppText variant="caption" style={{color:colors.error}}>{t('driver.documents.reason',{reason:doc.rejection_reason})}</AppText>:null}
   {doc?<Pressable accessibilityRole="button" accessibilityLabel={t('driver.documents.preview')} onPress={onPreview} style={[styles.preview,{backgroundColor:colors.surfaceMuted}]}>{pdf?<><FileText size={componentSizes.settingsGlyph} color={colors.textMuted}/><AppText variant="caption">{t('driver.documents.pdfPreview')}</AppText></>:preview?<Image source={{uri:preview}} style={styles.previewImage}/>:<ImageIcon size={componentSizes.documentPreviewGlyph} color={colors.textMuted}/>}</Pressable>:null}
   {progress>0&&progress<100?<View style={[styles.progressTrack,{backgroundColor:colors.surfaceMuted}]}><View style={[styles.progressFill,{backgroundColor:colors.orange,width:`${progress}%`}]}/></View>:null}
   {error?<><AppText variant="caption" style={{color:colors.error}}>{t(`driver.documents.errors.${error}`)}</AppText><Button variant="secondary" onPress={onRetry}>{t('driver.documents.retry')}</Button></>:null}
   {previewError?<><AppText variant="caption" style={{color:colors.error}}>{t('driver.documents.previewError')}</AppText><Button variant="secondary" onPress={onPreview}>{t('driver.documents.retry')}</Button></>:null}
   {fakeSession&&doc?.storage_path.startsWith('demo-local/')?<AppText variant="caption" style={{color:colors.textMuted}}>{t('driver.documents.simulatedUpload')}</AppText>:null}
   <View style={styles.actions}><Button variant="secondary" disabled={progress>0} onPress={onCamera}>{t('driver.documents.takePhoto')}</Button><Button variant="secondary" disabled={progress>0} onPress={onPick}>{t(doc?'driver.documents.replace':'driver.documents.chooseFile')}</Button></View>
 </Card>;
}
const styles=StyleSheet.create({screen:{padding:spacing.x4},content:{gap:spacing.x3,paddingBottom:spacing.x8},statusCard:{gap:spacing.x2},missingRequirements:{gap:spacing.x2},consent:{padding:spacing.x4,borderRadius:radius.inner,borderWidth:lineWidth.strong,flexDirection:'row',gap:spacing.x3,alignItems:'center'},checkbox:{width:componentSizes.checkbox,height:componentSizes.checkbox,borderRadius:radius.chip,borderWidth:lineWidth.strong,alignItems:'center',justifyContent:'center'},documentCard:{gap:spacing.x3},docHead:{flexDirection:'row',alignItems:'center',gap:spacing.x3},docIcon:{width:componentSizes.documentIcon,height:componentSizes.documentIcon,borderRadius:radius.pill,alignItems:'center',justifyContent:'center'},vehiclePhotoThumb:{width:componentSizes.documentIcon,height:componentSizes.documentIcon,borderRadius:radius.chip},preview:{height:componentSizes.documentPreview,alignItems:'center',justifyContent:'center',borderRadius:radius.chip,overflow:'hidden',gap:spacing.x2},previewImage:{width:'100%',height:'100%',resizeMode:'contain'},actions:{flexDirection:'row',flexWrap:'wrap',gap:spacing.x2},progressTrack:{height:componentSizes.progressTrack,borderRadius:radius.chip,overflow:'hidden'},progressFill:{height:componentSizes.progressTrack,borderRadius:radius.chip}});
