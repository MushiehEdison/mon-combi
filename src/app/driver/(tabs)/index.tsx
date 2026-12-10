import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocalSearchParams, router, type Href } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { BriefcaseBusiness, CarFront, Compass, Crosshair, FileCheck2, Minus, Plus, ShieldCheck } from 'lucide-react-native';
import { Modal, Pressable, ScrollView, StyleSheet, Switch, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  AppText,
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  OfflineBanner,
  SectionTitle,
  Skeleton,
  TextField,
} from '@/components/base';
import { NotificationBell } from '@/components/NotificationBell';
import { SquareButton } from '@/components/ui-kit';
import { DriverServiceChip } from '@/features/driver/DriverServiceChip';
import {
  driverAction,
  publishDriverTrip,
  useDriverDocuments,
  useDriverProfile,
  useDriverRequestFeed,
  useDriverTrips,
  useDriverVehicle,
} from '@/features/driver/data';
import { getWaitingCounts, groupNearbyDemand } from '@/features/driver/demand';
import { getDriverSetupProgress } from '@/features/driver/setup-progress';
import { usePickupPoints, useConfig } from '@/features/passenger/data';
import { AppMap } from '@/features/map/AppMap';
import { MapBottomSheet } from '@/features/map/MapBottomSheet';
import { useUserLocation } from '@/features/map/location';
import { DOUALA_CENTER } from '@/features/map/points';
import type { AppMapHandle, MapPin } from '@/features/map/types';
import { useSession } from '@/providers/SessionProvider';
import { registerPushToken } from '@/services/push-notifications';
import { stopDriverTracking } from '@/services/live-tracking';
import { supabase } from '@/services/supabase';
import { useTheme } from '@/theme/provider';
import { componentSizes, elevation, mapTokens, radius, spacing } from '@/theme/tokens';
import type { DriverRequestFeedItem, ServiceType } from '@/types/database';
import { formatDate, formatDistance, formatMoney, formatTime, getDoualaDay } from '@/utils/format';
// DEV-BYPASS: remove before launch
import { updateDevDriverProfile } from '@/dev/auth-bypass';

type ModalState = 'publish' | 'accept' | 'cancel' | null;
type HomeParams = {
  createFromMap?: string;
  point?: string;
  destination?: string;
  departAt?: string;
};

const dateTimeLocal = (value: Date) => `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(value.getDate()).padStart(2, '0')} ${String(value.getHours()).padStart(2, '0')}:${String(value.getMinutes()).padStart(2, '0')}`;
const configNumber = (value: unknown) => typeof value === 'number' ? value : typeof value === 'string' ? Number(value) : 0;

export default function DriverHomeRoute() {
  const { t } = useTranslation();
  const { colors, resolved } = useTheme();
  const { user, fakeSession, profile: accountProfile } = useSession();
  const client = useQueryClient();
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();
  const params = useLocalSearchParams<HomeParams>();
  const mapRef = useRef<AppMapHandle>(null);
  const handledIntent = useRef('');
  const fittedInitialMap = useRef(false);
  const profile = useDriverProfile();
  // DEV-BYPASS: remove before launch
  const vehicle = useDriverVehicle();
  // DEV-BYPASS: remove before launch
  const documents = useDriverDocuments();
  const points = usePickupPoints();
  const config = useConfig();
  const trips = useDriverTrips(false);
  const verified = profile.data?.verification_status === 'valide';
  // DEV-BYPASS: remove before launch
  const location = useUserLocation(Boolean(verified && !fakeSession));
  const isOnline = Boolean(profile.data?.is_online);
  // DEV-BYPASS: remove before launch
  const requests = useDriverRequestFeed(
    location.coordinate,
    Boolean(verified && isOnline && (fakeSession || location.coordinate)),
  );
  // DEV-BYPASS: remove before launch
  const driverCoordinate = location.coordinate ?? (fakeSession ? DOUALA_CENTER : null);
  const [sheetIndex, setSheetIndex] = useState(1);
  const [topHeaderHeight, setTopHeaderHeight] = useState(0);
  const [selectedPointId, setSelectedPointId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [errorKey, setErrorKey] = useState('');
  const [pushFeedback, setPushFeedback] = useState(false);
  const [simulatedFeedback, setSimulatedFeedback] = useState(false);
  const [modal, setModal] = useState<ModalState>(null);
  const [pendingRequest, setPendingRequest] = useState<DriverRequestFeedItem | null>(null);
  const [pendingCancelTrip, setPendingCancelTrip] = useState('');
  const [selectedTrip, setSelectedTrip] = useState('');
  const [pushBusy, setPushBusy] = useState(false);
  const [service, setService] = useState<ServiceType>('pro');
  const [pointId, setPointId] = useState('');
  const [destination, setDestination] = useState('Yaoundé');
  const [departAt, setDepartAt] = useState('');
  const [seats, setSeats] = useState('4');
  const [price, setPrice] = useState('');

  const waitingCounts = useMemo(() => getWaitingCounts(requests.data ?? []), [requests.data]);
  const pins = useMemo<MapPin[]>(
    () => (points.data ?? []).map((point) => ({
      id: point.id,
      name: point.name,
      city: point.city,
      coordinate: point.coordinate,
      waitingCount: waitingCounts.get(point.id) ?? 0,
    })),
    [points.data, waitingCounts],
  );
  const addressedRequests = useMemo(
    () => (requests.data ?? []).filter((request) => Boolean(request.trip_id)),
    [requests.data],
  );
  const nearbyDemand = useMemo(
    () => groupNearbyDemand(requests.data ?? [], points.data ?? []),
    [points.data, requests.data],
  );
  const setupProgress = getDriverSetupProgress(profile.data, vehicle.data, documents.data);
  const shortcuts = [
    { key: 'vehicle', route: '/driver/vehicle' as Href, icon: CarFront, complete: setupProgress.vehicleComplete },
    { key: 'verification', route: '/driver/verification' as Href, icon: ShieldCheck, complete: setupProgress.verificationComplete },
    { key: 'services', route: '/driver/services' as Href, icon: BriefcaseBusiness, complete: setupProgress.servicesComplete },
    { key: 'documents', route: '/driver/documents' as Href, icon: FileCheck2, complete: setupProgress.documentsComplete },
  ];
  const missingVerificationItems = [
    { key: 'profile', complete: Boolean(accountProfile?.full_name.trim() && accountProfile.phone?.trim()), route: '/driver/profile' as Href },
    { key: 'vehicle', complete: setupProgress.vehicleComplete, route: '/driver/vehicle' as Href },
    { key: 'documents', complete: setupProgress.documentsComplete, route: '/driver/documents' as Href },
    { key: 'services', complete: setupProgress.servicesComplete, route: '/driver/services' as Href },
  ].filter((item) => !item.complete);
  const selectedPoint = points.data?.find((point) => point.id === selectedPointId);
  const services = profile.data?.services.map((item) => t(`driver.services.${item}.name`)).join(' · ');
  const nextDeparture = useMemo(
    () => [...(trips.data ?? [])]
      .filter((trip) => ['ouvert', 'confirme'].includes(trip.status))
      .sort((first, second) => first.depart_at.localeCompare(second.depart_at))[0],
    [trips.data],
  );
  const mapBottomPadding = useCallback(
    (index: number) => Math.round(windowHeight * mapTokens.sheetSnapFractions[index] + spacing.x8),
    [windowHeight],
  );
  const mapControlsTop = topHeaderHeight
    ? insets.top + spacing.x3 + topHeaderHeight + spacing.x3
    : insets.top + spacing.x8 * 4 + spacing.x3;
  const shareMin = configNumber(config.data?.partage_price_min);
  const shareMax = configNumber(config.data?.partage_price_max);
  const proPrice = configNumber(config.data?.price_per_seat_pro);
  const selectedOrigin = points.data?.find((point) => point.id === pointId);
  const allowedDestinations = selectedOrigin
    ? (['Douala', 'Yaoundé'] as const).filter((city) => city !== selectedOrigin.city)
    : (['Douala', 'Yaoundé'] as const);

  useEffect(() => {
    if (fittedInitialMap.current || profile.isLoading || points.isLoading || requests.isLoading) return;
    if (!driverCoordinate && verified && location.state === 'requesting') return;

    const waitingPoints = pins.filter((pin) => (pin.waitingCount ?? 0) > 0);
    const fallbackPoints = pins.filter((pin) => pin.city === 'Douala');
    const coordinates = driverCoordinate
      ? [driverCoordinate, ...waitingPoints.map((pin) => pin.coordinate)]
      : (waitingPoints.length ? waitingPoints : fallbackPoints).map((pin) => pin.coordinate);
    const uniqueCoordinates = coordinates.filter((coordinate, index) =>
      coordinates.findIndex((candidate) =>
        candidate.latitude === coordinate.latitude && candidate.longitude === coordinate.longitude,
      ) === index,
    );

    if (uniqueCoordinates.length > 1) mapRef.current?.fitToCoordinates(uniqueCoordinates, mapBottomPadding(sheetIndex));
    else if (uniqueCoordinates.length === 1) mapRef.current?.recenter(uniqueCoordinates[0], mapBottomPadding(sheetIndex));
    fittedInitialMap.current = true;
  }, [driverCoordinate, location.state, mapBottomPadding, pins, points.isLoading, profile.isLoading, requests.isLoading, sheetIndex, verified]);

  useEffect(() => {
    if (params.createFromMap !== '1') {
      handledIntent.current = '';
      return;
    }
    if (!points.data?.length) return;
    const intentKey = [params.createFromMap, params.point, params.destination, params.departAt].join('|');
    if (handledIntent.current === intentKey) return;
    handledIntent.current = intentKey;
    const point = points.data.find((item) => item.id === params.point) ?? points.data[0];
    setPointId(point.id);
    setDestination(params.destination === 'Douala' || params.destination === 'Yaoundé'
      ? params.destination
      : point.city === 'Douala' ? 'Yaoundé' : 'Douala');
    setDepartAt(params.departAt ? dateTimeLocal(new Date(params.departAt)) : dateTimeLocal(new Date(Date.now() + 2 * 60 * 60_000)));
    setModal('publish');
    router.setParams({ createFromMap: undefined, point: undefined, destination: undefined, departAt: undefined });
  }, [params.createFromMap, params.departAt, params.destination, params.point, points.data]);

  const invalidate = async () => {
    await Promise.all([
      client.invalidateQueries({ queryKey: ['driver-trips', user?.id ?? fakeSession?.profile.id] }),
      client.invalidateQueries({ queryKey: ['driver-requests', user?.id ?? fakeSession?.profile.id] }),
      client.invalidateQueries({ queryKey: ['driver-passengers'] }),
      client.invalidateQueries({ queryKey: ['driver-profile', user?.id ?? fakeSession?.profile.id] }),
    ]);
  };

  const toggleOnline = async (value: boolean) => {
    if (!verified || !profile.data) return;
    setBusy(true);
    setErrorKey('');
    setPushFeedback(false);
    setSimulatedFeedback(false);
    try {
      if (fakeSession) {
        // DEV-BYPASS: remove before launch
        updateDevDriverProfile({ is_online: value });
        setSimulatedFeedback(true);
        await client.invalidateQueries({ queryKey: ['driver-profile', fakeSession.profile.id] });
        await client.invalidateQueries({ queryKey: ['driver-requests', fakeSession.profile.id] });
        return;
      }
      if (!supabase || !user) throw new Error('session_required');
      const here = value ? await location.requestLocation(true) : null;
      if (value && !here) {
        setErrorKey('driver.trips.locationNeeded');
        return;
      }
      const { error: saveError } = await supabase
        .from('driver_profiles')
        .update({ is_online: value })
        .eq('user_id', user.id);
      if (saveError) throw saveError;
      if (value && here) {
        const { error: presenceError } = await supabase.rpc('set_driver_presence', {
          p_latitude: here.latitude,
          p_longitude: here.longitude,
        });
        if (presenceError) throw presenceError;
      } else {
        const { error: clearError } = await supabase.rpc('clear_driver_presence');
        if (clearError) throw clearError;
        void stopDriverTracking().catch((trackingError) => {
          console.error('Impossible d’arrêter le suivi du trajet.', trackingError);
        });
      }
      if (value) {
        try {
          setPushFeedback(await registerPushToken() === false);
        } catch (registrationError) {
          console.error('Impossible d’enregistrer les notifications.', registrationError);
          setPushFeedback(true);
        }
      }
      await invalidate();
    } catch (caught) {
      console.error('Impossible de modifier la disponibilité du conducteur.', caught);
      setErrorKey('driver.trips.actionError');
    } finally {
      setBusy(false);
    }
  };

  const enablePushNotifications = async () => {
    setPushBusy(true);
    try {
      setPushFeedback(await registerPushToken(true) !== true);
    } catch (registrationError) {
      console.error('Impossible d’enregistrer les notifications.', registrationError);
      setPushFeedback(true);
    } finally {
      setPushBusy(false);
    }
  };

  const runRequest = async (
    action: 'accept_request' | 'decline_request',
    request: DriverRequestFeedItem,
    tripId?: string,
  ) => {
    setBusy(true);
    setErrorKey('');
    setSimulatedFeedback(false);
    try {
      // DEV-BYPASS: remove before launch
      await driverAction(action, { p_request_id: request.request_id, p_trip_id: tripId });
      setModal(null);
      setPendingRequest(null);
      setSimulatedFeedback(Boolean(fakeSession));
      await invalidate();
    } catch (caught) {
      console.error('Impossible de traiter la demande du passager.', caught);
      setErrorKey('driver.trips.requestError');
    } finally {
      setBusy(false);
    }
  };

  const beginAccept = (request: DriverRequestFeedItem) => {
    if (request.trip_id) {
      void runRequest('accept_request', request, request.trip_id);
      return;
    }
    setPendingRequest(request);
    setSelectedTrip('');
    setModal('accept');
  };

  const publish = async () => {
    if (!pointId) return;
    setBusy(true);
    setErrorKey('');
    setSimulatedFeedback(false);
    try {
      const departure = new Date(departAt.replace(' ', 'T'));
      if (Number.isNaN(departure.getTime())) throw new Error('invalid_departure');
      // DEV-BYPASS: remove before launch
      await publishDriverTrip({
        service,
        originPointId: pointId,
        destinationCity: destination,
        departAt: departure.toISOString(),
        seats: Number(seats),
        price: service === 'pro' ? proPrice : Number(price),
      });
      setModal(null);
      setSimulatedFeedback(Boolean(fakeSession));
      await invalidate();
    } catch (caught) {
      console.error('Impossible de publier le départ.', caught);
      setErrorKey('driver.trips.tripError');
    } finally {
      setBusy(false);
    }
  };

  const confirmCancelTrip = async () => {
    setBusy(true);
    setErrorKey('');
    try {
      // DEV-BYPASS: remove before launch
      await driverAction('cancel_trip', { p_trip_id: pendingCancelTrip });
      setModal(null);
      setSimulatedFeedback(Boolean(fakeSession));
      await invalidate();
    } catch (caught) {
      console.error('Impossible d’annuler le départ.', caught);
      setErrorKey('driver.trips.actionError');
    } finally {
      setBusy(false);
    }
  };

  const startPublish = (point?: { id: string; city: string }, request?: DriverRequestFeedItem) => {
    const fallbackPoint = point ?? points.data?.[0];
    setPointId(fallbackPoint?.id ?? '');
    setDestination(request?.destination_city ?? (fallbackPoint?.city === 'Douala' ? 'Yaoundé' : 'Douala'));
    setDepartAt(request
      ? dateTimeLocal(new Date(request.depart_at))
      : dateTimeLocal(new Date(Date.now() + 2 * 60 * 60_000)));
    setSeats(String(Math.max(4, request?.seats ?? 4)));
    setService((profile.data?.services.find((item) => item !== 'cargo') ?? 'pro') as ServiceType);
    setPrice(String(shareMin || 5000));
    setModal('publish');
  };

  const focusPoint = (point: { id: string; coordinate: { latitude: number; longitude: number } }) => {
    setSelectedPointId(point.id);
    setSheetIndex(1);
    mapRef.current?.recenter(point.coordinate, mapBottomPadding(1));
  };

  const locateDriver = async () => {
    const coordinate = driverCoordinate ?? await location.requestLocation(true);
    if (coordinate) mapRef.current?.recenter(coordinate, mapBottomPadding(sheetIndex));
  };

  const serviceLabel = services || t('driver.homeMap.noService');
  const tripCards = trips.data ?? [];
  const driverUnavailable = !verified || !isOnline;
  const locationUnavailable = verified && isOnline && !fakeSession && !location.coordinate;

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <AppMap
        ref={mapRef}
        initialCenter={DOUALA_CENTER}
        initialZoom={11}
        pins={pins}
        selectedPinId={selectedPointId}
        driverLocation={driverCoordinate}
        theme={resolved}
        onPinPress={(pin) => focusPoint(pin)}
      />
      <View pointerEvents="box-none" style={styles.overlay}>
        <View
          onLayout={(event) => {
            const height = event.nativeEvent.layout.height;
            setTopHeaderHeight((current) => current === height ? current : height);
          }}
          style={[styles.topHeader, { top: insets.top + spacing.x3 }]}
        >
          <View style={{ flex: 1, gap: spacing.x2 }}>
          <DriverServiceChip />
          <Card style={styles.availabilityCard}>
            <View style={styles.availabilityText}>
              <AppText variant="caption" style={{ color: colors.textMuted }}>{t('driver.online.title')}</AppText>
              <Badge tone={profile.data?.verification_status === 'valide' ? 'success' : profile.data?.verification_status === 'refuse' ? 'error' : 'warning'}>
                {t(`driver.verification.${profile.data?.verification_status ?? 'non_soumis'}`)}
              </Badge>
              <AppText variant="label">{verified
                ? t(isOnline ? 'driver.homeMap.available' : 'driver.homeMap.unavailable')
                : t('driver.online.locked')}</AppText>
              {verified
                ? <AppText variant="caption" style={{ color: colors.textMuted }}>
                    {nextDeparture
                      ? t('driver.homeMap.nextService', { service: serviceLabel, time: formatTime(nextDeparture.depart_at) })
                      : t('driver.homeMap.serviceList', { services: serviceLabel })}
                  </AppText>
                : <AppText variant="caption" style={{ color: colors.textMuted }}>{t('driver.online.lockReason')}</AppText>}
            </View>
            {verified
              ? <Switch
                  accessibilityLabel={t('driver.online.toggle')}
                  value={isOnline}
                  disabled={busy}
                  onValueChange={(value) => void toggleOnline(value)}
                  trackColor={{ false: colors.chip, true: colors.orange }}
                  thumbColor={colors.surface}
                />
              : <Button variant="secondary" onPress={() => router.push('/driver/verification' as Href)}>
                  {t('driver.homeMap.verify')}
                </Button>}
          </Card>
          </View>
          <NotificationBell />
        </View>
        <View style={[styles.mapControls, { top: mapControlsTop }]}>
          <SquareButton Icon={Plus} label={t('common.map.zoomIn')} onPress={() => mapRef.current?.zoomIn()} floating />
          <SquareButton Icon={Minus} label={t('common.map.zoomOut')} onPress={() => mapRef.current?.zoomOut()} floating />
          <SquareButton Icon={Compass} label={t('common.map.resetNorth')} onPress={() => mapRef.current?.resetNorth()} floating />
          <SquareButton Icon={Crosshair} label={t('common.map.locateMe')} onPress={() => void locateDriver()} floating />
        </View>
        {location.state === 'denied' || location.state === 'unavailable'
          ? <View style={[styles.locationHint, elevation.sm, { top: mapControlsTop, backgroundColor: colors.surface, shadowColor: colors.shadow }]}>
              <AppText variant="caption" style={{ color: colors.textMuted }}>{t(location.state === 'denied' ? 'common.map.locationDenied' : 'common.map.locationUnavailable')}</AppText>
            </View>
          : null}
      </View>

      <MapBottomSheet index={sheetIndex} onIndexChange={setSheetIndex}>
        <View style={styles.sheetContent}>
          <View style={styles.sheetHeading}>
            <View style={styles.headingText}>
              <SectionTitle>{t('driver.homeMap.title')}</SectionTitle>
              <AppText variant="caption" style={{ color: colors.textMuted }}>
                {selectedPoint
                  ? t('driver.homeMap.selectedPoint', { point: selectedPoint.name })
                  : t('driver.homeMap.subtitle')}
              </AppText>
            </View>
            <Button disabled={!verified} onPress={() => startPublish()}>{t('driver.trips.publish')}</Button>
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.shortcutRow}>
            {shortcuts.map((shortcut) => {
              const Icon = shortcut.icon;
              return (
                <Pressable key={shortcut.key} accessibilityRole="button" onPress={() => router.push(shortcut.route)} style={styles.shortcutPressable}>
                  <Card style={styles.shortcutCard}>
                    <View style={styles.shortcutHeading}>
                      <Icon size={componentSizes.settingsGlyph} color={shortcut.complete ? colors.success : colors.orange} />
                      {shortcut.complete ? <Badge tone="success">{t('driver.checklist.done')}</Badge> : null}
                    </View>
                    <AppText variant="label">{t(`driver.shortcuts.${shortcut.key}`)}</AppText>
                    <AppText variant="caption" style={{ color: colors.textMuted }}>
                      {t('driver.checklist.progress', { done: setupProgress.completed, total: setupProgress.total })}
                    </AppText>
                  </Card>
                </Pressable>
              );
            })}
          </ScrollView>
          {!verified ? <Card style={{ gap: spacing.x2 }}>
            <AppText variant="label">{t('driver.online.missingItems')}</AppText>
            {profile.data?.verification_status === 'en_verification'
              ? <AppText variant="caption" style={{ color: colors.textMuted }}>{t('driver.online.reviewPending')}</AppText>
              : profile.data?.verification_status === 'refuse'
                ? <AppText variant="caption" style={{ color: colors.error }}>{t('driver.verification.reason', { reason: profile.data.rejection_reason ?? '' })}</AppText>
                : null}
            {missingVerificationItems.map((item) => (
              <View key={item.key} style={styles.shortcutHeading}>
                <AppText style={{ flex: 1 }}>{t(`driver.verification.steps.${item.key}`)}</AppText>
                <Button compact variant="secondary" onPress={() => router.push(item.route)}>{t('driver.verification.openStep')}</Button>
              </View>
            ))}
            {!missingVerificationItems.length && profile.data?.verification_status !== 'en_verification'
              ? <Button compact variant="secondary" onPress={() => router.push('/driver/verification' as Href)}>{t('driver.verification.submit')}</Button>
              : null}
          </Card> : null}
          {errorKey ? <AppText accessibilityRole="alert" style={{ color: colors.error }}>{t(errorKey)}</AppText> : null}
          {simulatedFeedback ? <AppText accessibilityRole="text" style={{ color: colors.textMuted }}>{t('driver.homeMap.simulated')}</AppText> : null}
          {pushFeedback ? <Card style={{ gap: spacing.x2 }}>
            <AppText variant="caption" style={{ color: colors.textMuted }}>{t('driver.trips.pushPermissionHint')}</AppText>
            <Button compact variant="secondary" loading={pushBusy} onPress={() => void enablePushNotifications()}>{t('settings.enablePush')}</Button>
          </Card> : null}
          {points.offline || config.offline || trips.offline ? <OfflineBanner /> : null}

          {profile.isLoading
            ? <Skeleton height={spacing.x8 * 4} />
            : profile.isError || !profile.data
              ? <ErrorState title={t('driver.error')} onRetry={() => void profile.refetch()} />
              : points.isLoading
                ? <Skeleton height={spacing.x8 * 4} />
                : points.isError
                  ? <ErrorState
                      title={t('driver.trips.actionError')}
                      onRetry={() => { void points.refetch(); void profile.refetch(); }}
                    />
                  : locationUnavailable && location.state === 'requesting'
                    ? <Skeleton height={spacing.x8 * 4} />
                    : locationUnavailable
                      ? <EmptyState title={t('driver.homeMap.locationUnavailable')} description={t('driver.trips.locationNeeded')} />
                      : driverUnavailable
            ? <EmptyState
                title={verified ? t('driver.homeMap.unavailableTitle') : t('driver.online.locked')}
                description={verified ? t('driver.homeMap.unavailableBody') : t('driver.online.lockReason')}
              />
            : requests.isLoading
              ? <View style={styles.loadingStack}><Skeleton height={spacing.x8 * 4} /><Skeleton height={spacing.x8 * 4} /></View>
              : requests.isError
                ? <ErrorState title={t('driver.trips.actionError')} onRetry={() => void requests.refetch()} />
                : <>
                    <SectionTitle>{t('driver.homeMap.addressed')}</SectionTitle>
                    {addressedRequests.length
                      ? addressedRequests.map((request) => (
                          <Card key={request.request_id}>
                            <Pressable
                              accessibilityRole="button"
                              onPress={() => focusPoint({ id: request.point_id, coordinate: { latitude: request.latitude, longitude: request.longitude } })}
                              style={styles.requestContent}
                            >
                              <View style={styles.requestTop}>
                                <AppText variant="label">{request.passenger_first_name}</AppText>
                                <Badge tone="warning">{t('driver.homeMap.forYou')}</Badge>
                              </View>
                              <AppText>{request.point_name} · {request.city}</AppText>
                              <AppText variant="caption" style={{ color: colors.textMuted }}>
                                {t('driver.trips.destination', { city: request.destination_city })} · {formatDate(request.depart_at)} · {formatTime(request.depart_at)}
                              </AppText>
                              <AppText variant="label">
                                {t('driver.trips.seats', { count: request.seats })}
                                {request.price_per_seat ? ` · ${formatMoney(request.price_per_seat)}` : ''}
                              </AppText>
                              <AppText variant="caption" style={{ color: colors.textMuted }}>
                                {t('driver.trips.distance', { distance: formatDistance(request.distance_meters) })}
                              </AppText>
                            </Pressable>
                            <View style={styles.actionRow}>
                              <Button disabled={busy} onPress={() => beginAccept(request)}>{t('driver.trips.accept')}</Button>
                              <Button disabled={busy} variant="secondary" onPress={() => void runRequest('decline_request', request)}>
                                {t('driver.trips.decline')}
                              </Button>
                            </View>
                          </Card>
                        ))
                      : <EmptyState title={t('driver.homeMap.noAddressed')} description={t('driver.homeMap.noAddressedBody')} />}

                    <SectionTitle>{t('driver.homeMap.nearby')}</SectionTitle>
                    {nearbyDemand.length
                      ? nearbyDemand.map((group) => (
                          <Card key={group.id}>
                            <Pressable
                              accessibilityRole="button"
                              onPress={() => focusPoint(group)}
                              style={styles.groupHeader}
                            >
                              <View style={styles.headingText}>
                                <AppText variant="label">{group.name} · {group.city}</AppText>
                                <AppText variant="caption" style={{ color: colors.textMuted }}>
                                  {t('driver.homeMap.passengersWaiting', { count: group.passengerCount })}
                                  {' · '}
                                  {t('driver.trips.distance', { distance: formatDistance(group.distanceMeters) })}
                                </AppText>
                              </View>
                              <Badge tone="warning">{group.passengerCount}</Badge>
                            </Pressable>
                            {group.requests.map((request) => (
                              <Pressable
                                key={request.request_id}
                                accessibilityRole="button"
                                onPress={() => focusPoint(group)}
                                style={[styles.demandRow, { borderTopColor: colors.border }]}
                              >
                                <AppText variant="label">{t('driver.trips.destination', { city: request.destination_city })}</AppText>
                                <AppText variant="caption" style={{ color: colors.textMuted }}>
                                  {t('driver.trips.seats', { count: request.seats })} · {formatTime(request.depart_at)}
                                </AppText>
                              </Pressable>
                            ))}
                          </Card>
                        ))
                      : <EmptyState title={t('driver.homeMap.noNearby')} description={t('driver.homeMap.noNearbyBody')} />}
                  </>}

          <View style={styles.departuresHeading}>
            <SectionTitle>{t('driver.trips.myDepartures')}</SectionTitle>
            <Button disabled={!verified} variant="secondary" onPress={() => startPublish()}>{t('driver.trips.publish')}</Button>
          </View>
          {trips.isLoading
            ? <Skeleton height={spacing.x8 * 5} />
            : trips.isError
              ? <ErrorState title={t('driver.trips.actionError')} onRetry={() => void trips.refetch()} />
              : tripCards.length
                ? tripCards.map((trip) => (
                    <Card key={trip.id}>
                      <View style={styles.requestTop}>
                        <AppText variant="label">{trip.point_name} · {t('driver.trips.destination', { city: trip.destination_city })}</AppText>
                        <Badge tone={trip.status === 'ouvert' ? 'warning' : 'success'}>{t(`driver.trips.status.${trip.status}`)}</Badge>
                      </View>
                      <AppText variant="caption" style={{ color: colors.textMuted }}>{formatDate(trip.depart_at)} · {formatTime(trip.depart_at)}</AppText>
                      <AppText variant="caption" style={{ color: colors.textMuted }}>
                        {t('driver.trips.seats', { count: trip.seats_taken })} / {trip.seats_total} · {formatMoney(trip.price_per_seat)}
                      </AppText>
                      <View style={styles.actionRow}>
                        <Button variant="secondary" onPress={() => router.push(`/driver/trip/${trip.id}` as Href)}>{t('driver.trips.detail')}</Button>
                        {trip.status !== 'en_cours'
                          ? <Button variant="ghost" onPress={() => { setPendingCancelTrip(trip.id); setModal('cancel'); }}>{t('driver.trips.cancel')}</Button>
                          : null}
                      </View>
                    </Card>
                  ))
                : <EmptyState title={t('driver.trips.myDepartures')} description={t('driver.trips.emptyTrips')} />}
        </View>
      </MapBottomSheet>

      <Modal visible={modal !== null} animationType="slide" transparent onRequestClose={() => setModal(null)}>
        <View style={[styles.backdrop, { backgroundColor: `${colors.overlay}99` }]}>
          <ScrollView style={[styles.modal, { backgroundColor: colors.background }]} contentContainerStyle={styles.modalContent}>
            {modal === 'publish'
              ? <>
                  <SectionTitle>{t('driver.trips.publishTitle')}</SectionTitle>
                  <SectionTitle>{t('driver.trips.service')}</SectionTitle>
                  <View style={styles.options}>
                    {profile.data?.services.filter((item) => item !== 'cargo').map((item) => (
                      <Option key={item} selected={service === item} onPress={() => setService(item)}>
                        {t(`driver.services.${item}.name`)}
                      </Option>
                    ))}
                  </View>
                  {profile.data?.services.includes('cargo')
                    ? <AppText variant="caption" style={{ color: colors.textMuted }}>{t('driver.trips.cargoInTest')}</AppText>
                    : null}
                  <SectionTitle>{t('driver.trips.origin')}</SectionTitle>
                  <View style={styles.options}>
                    {points.data?.map((point) => (
                      <Option key={point.id} selected={pointId === point.id} onPress={() => {
                        setPointId(point.id);
                        setDestination(point.city === 'Douala' ? 'Yaoundé' : 'Douala');
                      }}>
                        {point.name} · {point.city}
                      </Option>
                    ))}
                  </View>
                  <SectionTitle>{t('driver.trips.destinationLabel')}</SectionTitle>
                  <View style={styles.options}>
                    {allowedDestinations.map((city) => (
                      <Option key={city} selected={destination === city} onPress={() => setDestination(city)}>{city}</Option>
                    ))}
                  </View>
                  <TextField label={t('driver.trips.departAt')} value={departAt} onChangeText={setDepartAt} autoCapitalize="none" />
                  <TextField label={t('driver.trips.offeredSeats')} value={seats} onChangeText={setSeats} keyboardType="number-pad" />
                  {service === 'pro'
                    ? <AppText variant="caption" style={{ color: colors.textMuted }}>
                        {t('driver.trips.proPrice')} {proPrice ? formatMoney(proPrice) : ''}
                      </AppText>
                    : <>
                        <TextField label={t('driver.trips.price')} value={price} onChangeText={setPrice} keyboardType="number-pad" />
                        <AppText variant="caption" style={{ color: colors.textMuted }}>{formatMoney(shareMin)} – {formatMoney(shareMax)}</AppText>
                      </>}
                  {errorKey ? <AppText accessibilityRole="alert" style={{ color: colors.error }}>{t(errorKey)}</AppText> : null}
                  <Button loading={busy} disabled={!verified || !pointId || !profile.data?.services.some((item) => item !== 'cargo')} onPress={() => void publish()}>
                    {t('driver.trips.publishAction')}
                  </Button>
                  <Button variant="ghost" onPress={() => setModal(null)}>{t('common.annuler')}</Button>
                </>
              : null}
            {modal === 'accept' && pendingRequest
              ? <>
                  <SectionTitle>{t('driver.trips.chooseTrip')}</SectionTitle>
                  <AppText>{t('driver.trips.chooseTripHelp')}</AppText>
                  {tripCards.filter((trip) => trip.status === 'ouvert'
                    && trip.point_name === pendingRequest.point_name
                    && trip.destination_city === pendingRequest.destination_city
                    && trip.seats_total - trip.seats_taken >= pendingRequest.seats
                    && getDoualaDay(0, new Date(trip.depart_at)).key === getDoualaDay(0, new Date(pendingRequest.depart_at)).key)
                    .map((trip) => (
                      <Option key={trip.id} selected={selectedTrip === trip.id} onPress={() => setSelectedTrip(trip.id)}>
                        {trip.point_name} · {formatTime(trip.depart_at)} · {trip.seats_total - trip.seats_taken}
                      </Option>
                    ))}
                  {!tripCards.some((trip) => trip.status === 'ouvert'
                    && trip.point_name === pendingRequest.point_name
                    && trip.destination_city === pendingRequest.destination_city
                    && trip.seats_total - trip.seats_taken >= pendingRequest.seats
                    && getDoualaDay(0, new Date(trip.depart_at)).key === getDoualaDay(0, new Date(pendingRequest.depart_at)).key)
                    ? <Button variant="secondary" onPress={() => startPublish(points.data?.find((point) => point.id === pendingRequest.point_id), pendingRequest)}>
                        {t('driver.homeMap.createForRequest')}
                      </Button>
                    : null}
                  <Button loading={busy} disabled={!selectedTrip} onPress={() => void runRequest('accept_request', pendingRequest, selectedTrip)}>
                    {t('driver.trips.accept')}
                  </Button>
                  <Button variant="ghost" onPress={() => setModal(null)}>{t('common.annuler')}</Button>
                </>
              : null}
            {modal === 'cancel'
              ? <>
                  <SectionTitle>{t('driver.trips.cancel')}</SectionTitle>
                  <AppText>{t('driver.trips.cancelConfirm')}</AppText>
                  {errorKey ? <AppText accessibilityRole="alert" style={{ color: colors.error }}>{t(errorKey)}</AppText> : null}
                  <Button loading={busy} onPress={() => void confirmCancelTrip()}>{t('driver.trips.cancel')}</Button>
                  <Button variant="ghost" onPress={() => setModal(null)}>{t('common.annuler')}</Button>
                </>
              : null}
          </ScrollView>
        </View>
      </Modal>
    </View>
  );
}

function Option({ children, selected, onPress }: { children: React.ReactNode; selected: boolean; onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={[
        styles.option,
        { backgroundColor: selected ? colors.orangeTint : colors.surface, borderColor: selected ? colors.orange : colors.border },
      ]}
    >
      <AppText variant="label" style={{ color: selected ? colors.orangeText : colors.text }}>{children}</AppText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, position: 'relative' },
  overlay: { ...StyleSheet.absoluteFill },
  topHeader: { position: 'absolute', left: spacing.x4, right: spacing.x4, flexDirection: 'row', alignItems: 'center', gap: spacing.x2 },
  availabilityCard: { flex: 1, minHeight: spacing.touchTarget, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.x2, paddingVertical: spacing.x2, paddingHorizontal: spacing.x3, ...elevation.md },
  availabilityText: { flex: 1, gap: spacing.x1 },
  mapControls: { position: 'absolute', right: spacing.x4, gap: spacing.x2 },
  locationHint: { position: 'absolute', left: spacing.x4, right: spacing.x8 * 4, padding: spacing.x2, borderRadius: radius.inner },
  sheetContent: { gap: spacing.x3, paddingHorizontal: spacing.x4, paddingBottom: spacing.x8 },
  sheetHeading: { flexDirection: 'row', alignItems: 'center', gap: spacing.x2 },
  headingText: { flex: 1, gap: spacing.x1 },
  shortcutRow: { gap: spacing.x2, paddingVertical: spacing.x1 },
  shortcutPressable: { width: componentSizes.settingsContentMaxWidth / 2, minHeight: spacing.touchTarget },
  shortcutCard: { flex: 1, justifyContent: 'space-between', gap: spacing.x2 },
  shortcutHeading: { minHeight: spacing.touchTarget / 2, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  requestContent: { gap: spacing.x1, minHeight: spacing.touchTarget },
  requestTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.x2 },
  actionRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.x2, marginTop: spacing.x2 },
  groupHeader: { minHeight: spacing.touchTarget, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.x2 },
  demandRow: { minHeight: spacing.touchTarget, borderTopWidth: StyleSheet.hairlineWidth, paddingTop: spacing.x2, marginTop: spacing.x2, gap: spacing.x1 },
  departuresHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.x2, marginTop: spacing.x2 },
  loadingStack: { gap: spacing.x3 },
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.x2 },
  option: { minHeight: spacing.touchTarget, alignItems: 'center', justifyContent: 'center', borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.chip, paddingHorizontal: spacing.x3 },
  backdrop: { flex: 1, justifyContent: 'flex-end' },
  modal: { maxHeight: '92%', borderTopLeftRadius: radius.sheet, borderTopRightRadius: radius.sheet },
  modalContent: { padding: spacing.x4, paddingBottom: spacing.x8, gap: spacing.x3 },
});
