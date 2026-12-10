import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { router, type Href } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Compass, Crosshair, Minus, Navigation, Plus } from 'lucide-react-native';
import { Linking, Modal, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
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
import { SquareButton } from '@/components/ui-kit';
import { DriverServiceChip } from '@/features/driver/DriverServiceChip';
import { AppMap } from '@/features/map/AppMap';
import { MapBottomSheet } from '@/features/map/MapBottomSheet';
import { getOtherRouteOptions, getSelectedRoute, RouteGuidance } from '@/features/map/RouteGuidance';
import { useUserLocation } from '@/features/map/location';
import { DOUALA_CENTER } from '@/features/map/points';
import type { AppMapHandle, MapPin } from '@/features/map/types';
import { usePickupPoints } from '@/features/passenger/data';
import { useSession } from '@/providers/SessionProvider';
import { getRoute } from '@/services/getRoute';
import { startDriverTracking, subscribeToDriverPosition, type LiveDriverPosition } from '@/services/live-tracking';
import { supabase } from '@/services/supabase';
import { useTheme } from '@/theme/provider';
import { elevation, mapTokens, radius, spacing } from '@/theme/tokens';
import type { DriverRequestFeedItem, DriverTripItem, DriverTripPassenger } from '@/types/database';
import { formatDate, formatDistance, formatMoney, formatTime, getDoualaDay } from '@/utils/format';
import { distanceAlongRouteMeters, distanceToRouteMeters, getNextRouteStep, splitRouteAtCoordinate } from '@/services/route-geometry';
import { driverAction, useDriverProfile, useDriverRequestFeed, useDriverTripPassengers, useDriverTrips } from './data';
import { getWaitingCounts, groupNearbyDemand, isActiveDriverTrip } from './demand';
import { useUpdateReloadBlocker } from '@/services/update-reload-guard';

type DestinationFilter = 'Toutes' | 'Douala' | 'Yaoundé';
type TimeFilter = 'anytime' | 'today' | 'tomorrow';

export function DriverMapExperience() {
  const { t } = useTranslation();
  const { colors, resolved } = useTheme();
  const { user, fakeSession } = useSession();
  const client = useQueryClient();
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();
  const mapRef = useRef<AppMapHandle>(null);
  const fittedTrip = useRef('');
  const profile = useDriverProfile();
  const trips = useDriverTrips(false);
  const points = usePickupPoints();
  const verified = profile.data?.verification_status === 'valide';
  // DEV-BYPASS: remove before launch
  const location = useUserLocation(Boolean(verified && !fakeSession));
  const [trackedPosition, setTrackedPosition] = useState<LiveDriverPosition | null>(null);
  // DEV-BYPASS: remove before launch
  const driverCoordinate = trackedPosition?.coordinate ?? location.coordinate ?? (fakeSession ? DOUALA_CENTER : null);
  // DEV-BYPASS: remove before launch
  const requests = useDriverRequestFeed(
    location.coordinate,
    Boolean(verified && profile.data?.is_online && (fakeSession || location.coordinate)),
  );
  const activeTrip = useMemo(
    () => trips.data?.find(isActiveDriverTrip),
    [trips.data],
  );
  useEffect(() => {
    if (activeTrip?.status !== 'en_cours' || fakeSession) return;
    return subscribeToDriverPosition(setTrackedPosition);
  }, [activeTrip?.id, activeTrip?.status, fakeSession]);
  const passengers = useDriverTripPassengers(activeTrip?.id);
  const originPoint = points.data?.find((point) => point.id === activeTrip?.origin_point_id);
  const destinationCoordinate = useMemo(() => {
    if (!activeTrip || !points.data?.length) return null;
    const destinationPoints = points.data.filter((point) => point.city === activeTrip.destination_city);
    if (!destinationPoints.length) return null;
    return destinationPoints.reduce((center, point, index) => ({
      latitude: center.latitude + point.coordinate.latitude / destinationPoints.length,
      longitude: center.longitude + point.coordinate.longitude / destinationPoints.length,
    }), { latitude: 0, longitude: 0 });
  }, [activeTrip, points.data]);
  const routeOrigin = originPoint?.coordinate;
  const routeOriginRef = useRef(routeOrigin);
  useEffect(() => { routeOriginRef.current = routeOrigin; }, [routeOrigin]);
  // DEV-BYPASS: remove before launch
  const route = useQuery({
    queryKey: ['driver-map-route', activeTrip?.id, originPoint?.id, activeTrip?.destination_city],
    enabled: Boolean(activeTrip && originPoint && destinationCoordinate),
    queryFn: ({ signal }) => {
      if (!routeOriginRef.current || !destinationCoordinate) throw new Error('route_not_ready');
      return getRoute(routeOriginRef.current, destinationCoordinate, 'driving', signal);
    },
    staleTime: 5 * 60_000,
  });
  const routeContext = `${activeTrip?.id ?? ''}:${activeTrip?.status ?? ''}:${originPoint?.id ?? ''}`;
  const [routeSelection, setRouteSelection] = useState({ context: routeContext, index: 0 });
  const routeAlternative = routeSelection.context === routeContext ? routeSelection.index : 0;
  const selectRouteAlternative = (index: number) => setRouteSelection({ context: routeContext, index });
  const selectedRoute = getSelectedRoute(route.data ?? null, routeAlternative);
  const routeAlternatives = getOtherRouteOptions(route.data ?? null, routeAlternative).map((option) => option.coordinates);
  const nextRouteStep = selectedRoute
    ? getNextRouteStep(selectedRoute.steps, driverCoordinate ? distanceAlongRouteMeters(driverCoordinate, selectedRoute.coordinates) : 0)
    : null;
  const lastRouteRetryPosition = useRef<{ latitude: number; longitude: number } | null>(null);
  useEffect(() => { lastRouteRetryPosition.current = null; }, [activeTrip?.id]);
  const completedRoute = (() => {
    if (activeTrip?.status !== 'en_cours' || !driverCoordinate || !selectedRoute
      || distanceToRouteMeters(driverCoordinate, selectedRoute.coordinates) > mapTokens.offRouteThresholdMeters) return undefined;
    return splitRouteAtCoordinate(selectedRoute.coordinates, driverCoordinate).completed;
  })();
  useEffect(() => {
    if (activeTrip?.status !== 'en_cours' || !driverCoordinate || !route.data || route.data.approximate || route.isFetching) return;
    if (distanceToRouteMeters(driverCoordinate, route.data.coordinates) <= mapTokens.offRouteThresholdMeters) return;
    const previousRetry = lastRouteRetryPosition.current;
    if (previousRetry && distanceToRouteMeters(driverCoordinate, [previousRetry]) <= mapTokens.offRouteThresholdMeters) return;
    lastRouteRetryPosition.current = driverCoordinate;
    routeOriginRef.current = driverCoordinate;
    void route.refetch();
  }, [activeTrip?.status, driverCoordinate, route]);
  useEffect(() => {
    if (activeTrip?.status === 'en_cours' && driverCoordinate) mapRef.current?.follow(driverCoordinate, trackedPosition?.heading ?? undefined);
  }, [activeTrip?.status, driverCoordinate, trackedPosition?.heading]);
  const [sheetIndex, setSheetIndex] = useState(1);
  const [selectedPointId, setSelectedPointId] = useState<string | null>(null);
  const [pointFilter, setPointFilter] = useState('');
  const [destinationFilter, setDestinationFilter] = useState<DestinationFilter>('Toutes');
  const [timeFilter, setTimeFilter] = useState<TimeFilter>('anytime');
  const [pendingRequest, setPendingRequest] = useState<DriverRequestFeedItem | null>(null);
  const [selectedTrip, setSelectedTrip] = useState('');
  const [busy, setBusy] = useState(false);
  const [errorKey, setErrorKey] = useState('');
  const [success, setSuccess] = useState('');
  const [showCode, setShowCode] = useState(false);
  const [boardingCode, setBoardingCode] = useState('');
  useUpdateReloadBlocker(
    'active-driver-trip',
    trips.isLoading || activeTrip?.status === 'en_cours' || busy || showCode || Boolean(boardingCode),
  );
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
  const visibleRequests = useMemo(() => (requests.data ?? []).filter((request) => {
    if (pointFilter && request.point_id !== pointFilter) return false;
    if (destinationFilter !== 'Toutes' && request.destination_city !== destinationFilter) return false;
    if (timeFilter !== 'anytime') {
      const requestDay = getDoualaDay(0, new Date(request.depart_at)).key;
      const expectedDay = getDoualaDay(timeFilter === 'today' ? 0 : 1).key;
      if (requestDay !== expectedDay) return false;
    }
    return true;
  }), [destinationFilter, pointFilter, requests.data, timeFilter]);
  const demandGroups = useMemo(
    () => groupNearbyDemand(visibleRequests, points.data ?? []),
    [points.data, visibleRequests],
  );
  const linkedRequests = useMemo(
    () => visibleRequests.filter((request) => Boolean(request.trip_id)),
    [visibleRequests],
  );
  const estimatedTripEarnings = activeTrip && passengers.data
    ? passengers.data
      .filter((passenger) => passenger.paid)
      .reduce((total, passenger) => total + passenger.seats * activeTrip.price_per_seat, 0)
    : null;
  const destinationCity = activeTrip?.destination_city ?? '';
  const mapBottomPadding = useCallback(
    (index: number) => Math.round(windowHeight * mapTokens.sheetSnapFractions[index] + spacing.x8),
    [windowHeight],
  );
  const openTrips = useMemo(() => (trips.data ?? []).filter((trip) => trip.status === 'ouvert'), [trips.data]);
  const matchingTrips = pendingRequest
    ? openTrips.filter((trip) => trip.point_name === pendingRequest.point_name
      && trip.destination_city === pendingRequest.destination_city
      && trip.seats_total - trip.seats_taken >= pendingRequest.seats
      && getDoualaDay(0, new Date(trip.depart_at)).key === getDoualaDay(0, new Date(pendingRequest.depart_at)).key)
    : [];
  const canStart = Boolean(activeTrip?.status === 'confirme' && passengers.data?.some((passenger) => passenger.boarded));
  const canValidate = Boolean(activeTrip && ['confirme', 'en_cours'].includes(activeTrip.status)
    && passengers.data?.some((passenger) => passenger.paid && !passenger.boarded));
  const locationUnavailable = Boolean(verified && profile.data?.is_online && !fakeSession && !location.coordinate);

  useEffect(() => {
    if (!activeTrip || !originPoint || !destinationCoordinate) return;
    const fitKey = `${activeTrip.id}:${originPoint.id}:${destinationCity}:${sheetIndex}`;
    if (fittedTrip.current === fitKey) return;
    fittedTrip.current = fitKey;
    if (activeTrip.status === 'en_cours' && driverCoordinate) {
      mapRef.current?.follow(driverCoordinate, trackedPosition?.heading ?? undefined);
      return;
    }
    const coordinates = [originPoint.coordinate, destinationCoordinate, ...(driverCoordinate ? [driverCoordinate] : [])];
    const frame = requestAnimationFrame(() => mapRef.current?.fitToCoordinates(coordinates, mapBottomPadding(sheetIndex)));
    return () => cancelAnimationFrame(frame);
  }, [activeTrip, destinationCity, destinationCoordinate, driverCoordinate, mapBottomPadding, originPoint, sheetIndex, trackedPosition?.heading]);

  const invalidate = async () => {
    await Promise.all([
      client.invalidateQueries({ queryKey: ['driver-trips', user?.id ?? fakeSession?.profile.id] }),
      client.invalidateQueries({ queryKey: ['driver-passengers', activeTrip?.id] }),
      client.invalidateQueries({ queryKey: ['driver-requests', user?.id ?? fakeSession?.profile.id] }),
      client.invalidateQueries({ queryKey: ['driver-earnings', user?.id ?? fakeSession?.profile.id] }),
    ]);
  };

  const performAction = async (action: 'driver_arrived' | 'start_trip' | 'complete_trip') => {
    if (!activeTrip) return;
    setBusy(true);
    setErrorKey('');
    setSuccess('');
    try {
      // DEV-BYPASS: remove before launch
      if (!fakeSession && action === 'start_trip') await startDriverTracking(activeTrip.id);
      // DEV-BYPASS: remove before launch
      await driverAction(action, { p_trip_id: activeTrip.id });
      if (!fakeSession && action === 'driver_arrived') await startDriverTracking(activeTrip.id);
      setSuccess(fakeSession ? t('driver.homeMap.simulated') : t('driver.map.actionSuccess'));
      await invalidate();
    } catch (caught) {
      console.error('Impossible de mettre à jour le trajet.', caught);
      setErrorKey('driver.trips.actionError');
    } finally {
      setBusy(false);
    }
  };

  const validateBoarding = async () => {
    if (!activeTrip || boardingCode.length !== 6) return;
    setBusy(true);
    setErrorKey('');
    setSuccess('');
    try {
      // DEV-BYPASS: remove before launch
      const result = await driverAction('validate_boarding', { p_trip_id: activeTrip.id, p_code: boardingCode }) as { passenger_first_name: string; seats: number }[];
      const first = result?.[0];
      setSuccess(first
        ? `${t('driver.trips.codeSuccess', { name: first.passenger_first_name, count: first.seats })}${fakeSession ? ` ${t('driver.homeMap.simulated')}` : ''}`
        : t('driver.map.actionSuccess'));
      setBoardingCode('');
      setShowCode(false);
      await invalidate();
    } catch (caught) {
      console.error('Impossible de valider le code d’embarquement.', caught);
      const message = caught instanceof Error ? caught.message : '';
      setErrorKey(message.includes('Paiement non confirmé')
        ? 'driver.trips.codeUnpaid'
        : message.includes('déjà été validé')
          ? 'driver.trips.codeUsed'
          : 'driver.trips.codeIncorrect');
    } finally {
      setBusy(false);
    }
  };

  const callPassenger = async (requestId: string) => {
    // DEV-BYPASS: remove before launch
    if (fakeSession) {
      setErrorKey('driver.map.callUnavailable');
      return;
    }
    if (!supabase) {
      setErrorKey('driver.trips.actionError');
      return;
    }
    try {
      const { data, error } = await supabase.rpc('get_contact', { p_request_id: requestId });
      if (error || !data) throw error ?? new Error('contact_unavailable');
      await Linking.openURL(`tel:${data}`);
    } catch (caught) {
      console.error('Impossible d’ouvrir l’appel du passager.', caught);
      setErrorKey('driver.trips.actionError');
    }
  };

  const acceptRequest = async (request: DriverRequestFeedItem) => {
    if (request.trip_id) {
      setBusy(true);
      setErrorKey('');
      try {
        // DEV-BYPASS: remove before launch
        await driverAction('accept_request', { p_request_id: request.request_id, p_trip_id: request.trip_id });
        setSuccess(fakeSession ? t('driver.homeMap.simulated') : t('driver.map.actionSuccess'));
        await invalidate();
      } catch (caught) {
        console.error('Impossible d’accepter la demande.', caught);
        setErrorKey('driver.trips.requestError');
      } finally {
        setBusy(false);
      }
      return;
    }
    setPendingRequest(request);
    setSelectedTrip('');
  };

  const acceptSelectedRequest = async () => {
    if (!pendingRequest || !selectedTrip) return;
    setBusy(true);
    setErrorKey('');
    try {
      // DEV-BYPASS: remove before launch
      await driverAction('accept_request', { p_request_id: pendingRequest.request_id, p_trip_id: selectedTrip });
      setSuccess(fakeSession ? t('driver.homeMap.simulated') : t('driver.map.actionSuccess'));
      setPendingRequest(null);
      await invalidate();
    } catch (caught) {
      console.error('Impossible d’accepter la demande.', caught);
      setErrorKey('driver.trips.requestError');
    } finally {
      setBusy(false);
    }
  };

  const createDeparture = (request?: DriverRequestFeedItem) => {
    const encodedPoint = request ? `&point=${encodeURIComponent(request.point_id)}` : '';
    const encodedDestination = request ? `&destination=${encodeURIComponent(request.destination_city)}` : '';
    const encodedTime = request ? `&departAt=${encodeURIComponent(request.depart_at)}` : '';
    router.push(`/driver?createFromMap=1${encodedPoint}${encodedDestination}${encodedTime}` as Href);
  };

  const focusPoint = (point: { id: string; coordinate: { latitude: number; longitude: number } }) => {
    setSelectedPointId(point.id);
    mapRef.current?.recenter(point.coordinate, mapBottomPadding(sheetIndex));
  };

  const recenter = () => {
    if (activeTrip?.status === 'en_cours' && driverCoordinate) {
      mapRef.current?.follow(driverCoordinate);
      return;
    }
    const target = activeTrip ? originPoint?.coordinate : driverCoordinate;
    if (target) mapRef.current?.recenter(target, mapBottomPadding(sheetIndex));
  };

  const isLoading = profile.isLoading || trips.isLoading || points.isLoading;
  const hasError = profile.isError || trips.isError || points.isError;
  const mapCenter = activeTrip && originPoint ? originPoint.coordinate : driverCoordinate ?? DOUALA_CENTER;
  const mapZoom = activeTrip ? 10 : 6.5;

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <AppMap
        ref={mapRef}
        initialCenter={mapCenter}
        initialZoom={mapZoom}
        pins={activeTrip ? [] : pins}
        selectedPinId={activeTrip ? null : selectedPointId}
        driverLocation={driverCoordinate}
        driverHeading={trackedPosition?.heading}
        navigationActive={activeTrip?.status === 'en_cours'}
        route={selectedRoute?.coordinates}
        routeAlternatives={routeAlternatives}
        completedRoute={completedRoute}
        routeStops={activeTrip && originPoint && destinationCoordinate
          ? [{ coordinate: originPoint.coordinate, label: originPoint.name, order: 1 }, { coordinate: destinationCoordinate, label: destinationCity, destination: true }]
          : []}
        fitRoute={activeTrip?.status !== 'en_cours'}
        routeFitPadding={mapBottomPadding(sheetIndex)}
        theme={resolved}
        onPinPress={(pin) => focusPoint(pin)}
      />
      <View pointerEvents="box-none" style={styles.overlay}>
        <View style={[styles.topHeader, { top: insets.top + spacing.x3 }]}>
          <Card style={styles.titleCard}>
            <AppText variant="label">{activeTrip ? t('driver.map.activeTrip') : t('common.tabs.map')}</AppText>
            <AppText variant="caption" style={{ color: colors.textMuted }}>
              {activeTrip
                ? `${activeTrip.point_name} → ${destinationCity}`
                : t('driver.map.pickupPoints')}
            </AppText>
            <DriverServiceChip />
            {activeTrip?.status === 'en_cours' && nextRouteStep ? (
              <View style={styles.flexRow}>
                <Navigation size={16} color={colors.blue} />
                <View style={styles.flex}>
                  <AppText variant="caption" style={{ color: colors.textMuted }}>{t('routing.nextInstruction')}</AppText>
                  <AppText variant="label" numberOfLines={2}>{nextRouteStep.step.instruction}{nextRouteStep.step.streetName ? ` · ${nextRouteStep.step.streetName}` : ''}</AppText>
                </View>
                <AppText variant="caption" style={{ color: colors.blue }}>{formatDistance(nextRouteStep.remainingMeters)}</AppText>
              </View>
            ) : null}
          </Card>
          {!activeTrip
            ? <Button disabled={!verified} onPress={() => createDeparture()}>{t('driver.map.createDeparture')}</Button>
            : null}
        </View>
        <View style={[styles.mapControls, { top: insets.top + spacing.x8 * 4 + spacing.x3 }]}>
          <SquareButton Icon={Plus} label={t('common.map.zoomIn')} onPress={() => mapRef.current?.zoomIn()} floating />
          <SquareButton Icon={Minus} label={t('common.map.zoomOut')} onPress={() => mapRef.current?.zoomOut()} floating />
          <SquareButton Icon={Compass} label={t('common.map.resetNorth')} onPress={() => mapRef.current?.resetNorth()} floating />
          <SquareButton Icon={Crosshair} label={t('common.map.locateMe')} onPress={recenter} floating />
        </View>
      </View>

      <MapBottomSheet index={sheetIndex} onIndexChange={setSheetIndex}>
        <View style={styles.sheetContent}>
          {errorKey ? <AppText accessibilityRole="alert" style={{ color: colors.error }}>{t(errorKey)}</AppText> : null}
          {success ? <AppText accessibilityRole="text" style={{ color: colors.success }}>{success}</AppText> : null}
          {points.offline ? <OfflineBanner /> : null}
          {isLoading
            ? <View style={styles.loadingStack}><Skeleton height={spacing.x8 * 4} /><Skeleton height={spacing.x8 * 5} /></View>
            : hasError
              ? <ErrorState
                  title={t('driver.trips.actionError')}
                  onRetry={() => { void profile.refetch(); void trips.refetch(); void points.refetch(); }}
                />
              : activeTrip
                ? <ActiveTripSheet
                    trip={activeTrip}
                    pointName={originPoint?.name ?? activeTrip.point_name}
                    passengers={passengers.data ?? []}
                    passengersLoading={passengers.isLoading}
                    passengersError={passengers.isError}
                    estimatedEarnings={estimatedTripEarnings}
                    busy={busy}
                    canStart={canStart}
                    canValidate={canValidate}
                    hasArrived={Boolean(activeTrip.driver_arrived_at)}
                    status={activeTrip.status}
                    errorKey={errorKey}
                    demoMode={Boolean(fakeSession)}
                    route={route.data ?? null}
                    routeAlternative={routeAlternative}
                    routeProgress={activeTrip.status === 'en_cours' ? driverCoordinate : null}
                    onSelectRouteAlternative={selectRouteAlternative}
                    onRetryRoute={() => void route.refetch()}
                    onRetry={() => void passengers.refetch()}
                    onArrive={() => void performAction('driver_arrived')}
                    onStart={() => void performAction('start_trip')}
                    onFinish={() => void performAction('complete_trip')}
                    onValidate={() => setShowCode(true)}
                    onCall={(requestId) => void callPassenger(requestId)}
                  />
                : <View style={styles.noTripContent}>
                    <SectionTitle>{t('driver.map.noActiveTrip')}</SectionTitle>
                    <AppText variant="caption" style={{ color: colors.textMuted }}>{t('driver.map.noActiveBody')}</AppText>
                    <Button disabled={!verified} onPress={() => createDeparture()}>{t('driver.map.createDeparture')}</Button>
                    {!verified || !profile.data?.is_online
                      ? <EmptyState title={t('driver.online.inactive')} description={t('driver.map.goOnlineToSeeDemand')} />
                      : locationUnavailable && location.state === 'requesting'
                        ? <Skeleton height={spacing.x8 * 4} />
                        : locationUnavailable
                          ? <EmptyState title={t('driver.homeMap.locationUnavailable')} description={t('driver.trips.locationNeeded')} />
                          : requests.isLoading
                        ? <View style={styles.loadingStack}><Skeleton height={spacing.x8 * 4} /><Skeleton height={spacing.x8 * 4} /></View>
                        : requests.isError
                          ? <ErrorState title={t('driver.trips.actionError')} onRetry={() => void requests.refetch()} />
                          : <>
                              <SectionTitle>{t('driver.map.filters.title')}</SectionTitle>
                              <FilterGroup label={t('driver.map.filters.point')}>
                                <FilterOption selected={!pointFilter} onPress={() => setPointFilter('')}>{t('driver.map.filters.all')}</FilterOption>
                                {(points.data ?? []).map((point) => (
                                  <FilterOption key={point.id} selected={pointFilter === point.id} onPress={() => setPointFilter(point.id)}>
                                    {point.name}
                                  </FilterOption>
                                ))}
                              </FilterGroup>
                              <FilterGroup label={t('driver.map.filters.destination')}>
                                {(['Toutes', 'Douala', 'Yaoundé'] as const).map((city) => (
                                  <FilterOption key={city} selected={destinationFilter === city} onPress={() => setDestinationFilter(city)}>
                                    {city === 'Toutes' ? t('driver.map.filters.all') : city}
                                  </FilterOption>
                                ))}
                              </FilterGroup>
                              <FilterGroup label={t('driver.map.filters.time')}>
                                {(['anytime', 'today', 'tomorrow'] as const).map((filter) => (
                                  <FilterOption key={filter} selected={timeFilter === filter} onPress={() => setTimeFilter(filter)}>
                                    {t(`driver.map.filters.${filter}`)}
                                  </FilterOption>
                                ))}
                              </FilterGroup>
                              {demandGroups.length
                                ? demandGroups.map((group) => (
                                    <Card key={group.id}>
                                      <Pressable accessibilityRole="button" onPress={() => focusPoint(group)} style={styles.groupHeader}>
                                        <View style={styles.flex}>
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
                                        <RequestRow
                                          key={request.request_id}
                                          request={request}
                                          busy={busy}
                                          onPress={() => focusPoint(group)}
                                          onAccept={() => void acceptRequest(request)}
                                          onCreate={() => createDeparture(request)}
                                        />
                                      ))}
                                    </Card>
                                  ))
                                : null}
                              {linkedRequests.length
                                ? <>
                                    <SectionTitle>{t('driver.map.linkedRequests')}</SectionTitle>
                                    {linkedRequests.map((request) => (
                                      <Card key={request.request_id}>
                                        <RequestSummary request={request} />
                                        <Button
                                          disabled={busy}
                                          variant="secondary"
                                          onPress={() => request.trip_id && router.push(`/driver/trip/${request.trip_id}` as Href)}
                                        >
                                          {t('driver.map.openDeparture')}
                                        </Button>
                                      </Card>
                                    ))}
                                  </>
                                : null}
                              {!demandGroups.length && !linkedRequests.length
                                ? <EmptyState title={t('driver.map.noDemand')} description={t('driver.map.noDemandBody')} />
                                : null}
                            </>}
                  </View>}
        </View>
      </MapBottomSheet>

      <Modal visible={Boolean(pendingRequest)} transparent animationType="fade" onRequestClose={() => setPendingRequest(null)}>
        <View style={[styles.modalBackdrop, { backgroundColor: `${colors.overlay}99` }]}>
          <Card style={styles.dialog}>
            <SectionTitle>{t('driver.trips.chooseTrip')}</SectionTitle>
            <AppText>{t('driver.trips.chooseTripHelp')}</AppText>
            {matchingTrips.length
              ? matchingTrips.map((trip) => (
                  <FilterOption key={trip.id} selected={selectedTrip === trip.id} onPress={() => setSelectedTrip(trip.id)}>
                    {trip.point_name} · {formatTime(trip.depart_at)} · {trip.seats_total - trip.seats_taken}
                  </FilterOption>
                ))
              : <>
                  <EmptyState title={t('driver.map.noMatchingDeparture')} description={t('driver.map.createForRequest')} />
                  {pendingRequest
                    ? <Button variant="secondary" onPress={() => { const request = pendingRequest; setPendingRequest(null); createDeparture(request); }}>
                        {t('driver.map.createDeparture')}
                      </Button>
                    : null}
                </>}
            <Button loading={busy} disabled={!selectedTrip} onPress={() => void acceptSelectedRequest()}>{t('driver.trips.accept')}</Button>
            <Button variant="ghost" onPress={() => setPendingRequest(null)}>{t('common.annuler')}</Button>
          </Card>
        </View>
      </Modal>

      <Modal visible={showCode} transparent animationType="fade" onRequestClose={() => setShowCode(false)}>
        <View style={[styles.modalBackdrop, { backgroundColor: `${colors.overlay}99` }]}>
          <Card style={styles.dialog}>
            <SectionTitle>{t('driver.trips.codeTitle')}</SectionTitle>
            <TextField
              label={t('driver.trips.codeLabel')}
              value={boardingCode}
              onChangeText={(value) => setBoardingCode(value.replace(/\D/g, '').slice(0, 6))}
              keyboardType="number-pad"
              maxLength={6}
            />
            {errorKey ? <AppText accessibilityRole="alert" style={{ color: colors.error }}>{t(errorKey)}</AppText> : null}
            <Button loading={busy} disabled={boardingCode.length !== 6} onPress={() => void validateBoarding()}>
              {t('driver.trips.validate')}
            </Button>
            <Button variant="ghost" onPress={() => setShowCode(false)}>{t('common.annuler')}</Button>
          </Card>
        </View>
      </Modal>
    </View>
  );
}

function ActiveTripSheet({
  trip,
  pointName,
  passengers,
  passengersLoading,
  passengersError,
  estimatedEarnings,
  busy,
  canStart,
  canValidate,
  hasArrived,
  status,
  errorKey,
  demoMode,
  route,
  routeAlternative,
  routeProgress,
  onSelectRouteAlternative,
  onRetryRoute,
  onRetry,
  onArrive,
  onStart,
  onFinish,
  onValidate,
  onCall,
}: {
  trip: DriverTripItem;
  pointName: string;
  passengers: DriverTripPassenger[];
  passengersLoading: boolean;
  passengersError: boolean;
  estimatedEarnings: number | null;
  busy: boolean;
  canStart: boolean;
  canValidate: boolean;
  hasArrived: boolean;
  status: DriverTripItem['status'];
  errorKey: string;
  demoMode: boolean;
  route: import('@/services/getRoute').RouteResult | null;
  routeAlternative: number;
  routeProgress: import('@/features/map/types').MapCoordinate | null;
  onSelectRouteAlternative: (index: number) => void;
  onRetryRoute: () => void;
  onRetry: () => void;
  onArrive: () => void;
  onStart: () => void;
  onFinish: () => void;
  onValidate: () => void;
  onCall: (requestId: string) => void;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const statusLabel = t(`driver.trips.status.${status}`);
  const passengerCount = passengers.reduce((total, passenger) => total + passenger.seats, 0);
  return (
    <View style={styles.sheetContent}>
      <View style={styles.groupHeader}>
        <SectionTitle>{t('driver.map.tripSummary')}</SectionTitle>
        <Badge tone={status === 'en_cours' ? 'success' : 'warning'}>{statusLabel}</Badge>
      </View>
      <Card style={styles.summaryCard}>
        <AppText variant="label">{pointName} → {trip.destination_city}</AppText>
        <AppText variant="caption" style={{ color: colors.textMuted }}>
          {t('driver.map.departure')} · {formatDate(trip.depart_at)} · {formatTime(trip.depart_at)}
        </AppText>
        <AppText variant="caption" style={{ color: colors.textMuted }}>
          {t('driver.map.seatsFilled', { count: trip.seats_taken, taken: trip.seats_taken, total: trip.seats_total })}
          {' · '}
          {t('driver.map.passengerCount', { count: passengerCount })}
        </AppText>
        {estimatedEarnings === null && passengersLoading
          ? <Skeleton height={spacing.touchTarget} />
          : <AppText variant="label">{t('driver.map.tripEarnings', { amount: formatMoney(estimatedEarnings ?? 0) })}</AppText>}
      </Card>
      <RouteGuidance route={route} selectedAlternative={routeAlternative} progressCoordinate={routeProgress} onSelectAlternative={onSelectRouteAlternative} onRetry={onRetryRoute} />
      <SectionTitle>{t('driver.map.pickups')}</SectionTitle>
      <Card style={styles.pickupGroup}>
        <View style={styles.groupHeader}>
          <AppText variant="label">{pointName}</AppText>
          <Badge>{t('driver.map.passengerCount', { count: passengerCount })}</Badge>
        </View>
        {passengersLoading
          ? <Skeleton height={spacing.x8 * 3} />
          : passengersError
            ? <ErrorState title={t('driver.trips.actionError')} onRetry={onRetry} />
            : passengers.length
              ? passengers.map((passenger) => (
                  <View key={passenger.request_id} style={[styles.passenger, { borderTopColor: colors.border }]}>
                    <View style={styles.flex}>
                      <AppText variant="label">{passenger.passenger_first_name} · {t('driver.trips.seats', { count: passenger.seats })}</AppText>
                      <AppText variant="caption" style={{ color: colors.textMuted }}>
                        {t(passenger.boarded ? 'driver.trips.boarded' : 'driver.trips.notBoarded')}
                      </AppText>
                    </View>
                    <Badge tone={passenger.paid ? 'success' : 'warning'}>{t(passenger.paid ? 'driver.trips.paid' : 'driver.trips.unpaid')}</Badge>
                    <Button
                      variant="secondary"
                      disabled={demoMode || !passenger.paid || !passenger.phone}
                      accessibilityLabel={t(demoMode ? 'driver.map.callUnavailable' : 'driver.trips.call')}
                      onPress={() => onCall(passenger.request_id)}
                    >
                      {t(demoMode ? 'driver.map.callUnavailable' : 'driver.trips.call')}
                    </Button>
                  </View>
                ))
              : <EmptyState title={t('driver.trips.passengers')} description={t('driver.trips.noRequests')} />}
      </Card>
      {errorKey ? <AppText accessibilityRole="alert" style={{ color: colors.error }}>{t(errorKey)}</AppText> : null}
      <Button disabled={busy || !canStart} loading={busy} onPress={onStart}>{t('driver.trips.start')}</Button>
      <Button disabled={busy || hasArrived || !['ouvert', 'confirme'].includes(status)} loading={busy} onPress={onArrive}>
        {t('driver.trips.arrived')}
      </Button>
      <Button variant="secondary" disabled={busy || !canValidate} onPress={onValidate}>{t('driver.trips.validate')}</Button>
      <Button variant="secondary" disabled={busy || status !== 'en_cours'} loading={busy} onPress={onFinish}>{t('driver.trips.finish')}</Button>
    </View>
  );
}

function RequestRow({
  request,
  busy,
  onPress,
  onAccept,
  onCreate,
}: {
  request: DriverRequestFeedItem;
  busy: boolean;
  onPress: () => void;
  onAccept: () => void;
  onCreate: () => void;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  return (
    <View style={[styles.requestRow, { borderTopColor: colors.border }]}>
      <Pressable accessibilityRole="button" onPress={onPress} style={styles.flex}>
        <RequestSummary request={request} />
      </Pressable>
      <Button disabled={busy} onPress={onAccept}>{t('driver.trips.accept')}</Button>
      {!request.trip_id
        ? <Button variant="secondary" onPress={onCreate}>{t('driver.map.createDeparture')}</Button>
        : null}
    </View>
  );
}

function RequestSummary({ request }: { request: DriverRequestFeedItem }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  return (
    <View style={styles.requestSummary}>
      <AppText variant="label">{request.passenger_first_name} · {request.point_name}</AppText>
      <AppText variant="caption" style={{ color: colors.textMuted }}>
        {t('driver.trips.destination', { city: request.destination_city })} · {t('driver.trips.seats', { count: request.seats })}
      </AppText>
      <AppText variant="caption" style={{ color: colors.textMuted }}>
        {formatDate(request.depart_at)} · {formatTime(request.depart_at)} · {t('driver.trips.distance', { distance: formatDistance(request.distance_meters) })}
      </AppText>
    </View>
  );
}

function FilterGroup({ label, children }: { label: string; children: React.ReactNode }) {
  return <View style={styles.filterGroup}><AppText variant="caption">{label}</AppText><View style={styles.filterOptions}>{children}</View></View>;
}

function FilterOption({ children, selected, onPress }: { children: React.ReactNode; selected: boolean; onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={[
        styles.filterOption,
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
  titleCard: { flex: 1, minHeight: spacing.touchTarget, justifyContent: 'center', gap: spacing.x1, paddingVertical: spacing.x2, ...elevation.md },
  mapControls: { position: 'absolute', right: spacing.x4, gap: spacing.x2 },
  sheetContent: { gap: spacing.x3, paddingHorizontal: spacing.x4, paddingBottom: spacing.x8 },
  noTripContent: { gap: spacing.x3 },
  loadingStack: { gap: spacing.x3 },
  groupHeader: { minHeight: spacing.touchTarget, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.x2 },
  filterGroup: { gap: spacing.x1 },
  filterOptions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.x2 },
  filterOption: { minHeight: spacing.touchTarget, alignItems: 'center', justifyContent: 'center', borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.chip, paddingHorizontal: spacing.x3 },
  requestRow: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: spacing.x2, marginTop: spacing.x2, gap: spacing.x2 },
  requestSummary: { minHeight: spacing.touchTarget, justifyContent: 'center', gap: spacing.x1 },
  flex: { flex: 1 },
  summaryCard: { gap: spacing.x2 },
  flexRow: { minHeight: spacing.touchTarget, flexDirection: 'row', alignItems: 'center', gap: spacing.x2 },
  pickupGroup: { gap: spacing.x2 },
  passenger: { minHeight: spacing.touchTarget, borderTopWidth: StyleSheet.hairlineWidth, paddingTop: spacing.x2, marginTop: spacing.x2, gap: spacing.x2 },
  modalBackdrop: { flex: 1, justifyContent: 'center', padding: spacing.x4 },
  dialog: { gap: spacing.x3 },
});
