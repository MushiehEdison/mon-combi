import type { Feature, LineString } from 'geojson';
import { Navigation } from 'lucide-react-native';
import React, { memo, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { NativeModules, StyleSheet, View } from 'react-native';
import i18n from '@/i18n';
import { AppText } from '@/components/base';
import { useTheme } from '@/theme/provider';
import { mapTokens, spacing } from '@/theme/tokens';
import { MapUnavailable } from './MapUnavailable';
import { getLoadedMapStyle, getMapStyleUrl, isStyleLoadFailed, loadMapStyle, type StyleLoadState } from './style-url';
import { getMarkerPlacements } from './marker-layout';
import { AppMapHandle, AppMapProps, MapCoordinate, MapPin, MapRouteStop } from './types';

type PendingCameraCommand =
  | { type: 'fit'; coordinates: MapCoordinate[]; bottomPadding: number }
  | { type: 'recenter'; coordinate: MapCoordinate; bottomPadding: number }
  | { type: 'follow'; coordinate: MapCoordinate; heading?: number };

const PinMarker = memo(function PinMarker({ pin, selected, color, surface, text, white, onColor, muted, offset, coordinate, onPress, MarkerComponent }: { pin: MapPin; selected: boolean; color: string; surface: string; text: string; white: string; onColor: string; muted: boolean; offset: [number, number]; coordinate: MapPin['coordinate']; onPress: () => void; MarkerComponent: typeof import('@maplibre/maplibre-react-native').Marker }) {
  return <MarkerComponent id={pin.id} lngLat={[coordinate.longitude, coordinate.latitude]} offset={offset} anchor="bottom" onPress={onPress}>
    <View accessible accessibilityRole="button" accessibilityLabel={`${pin.name}, ${pin.city}${pin.waitingCount ? `, ${i18n.t('common.map.waitingCount', { count: pin.waitingCount })}` : ''}`} style={[styles.markerWrap,{opacity:muted?0.28:1}]}>
      {selected ? <View style={[styles.label, { backgroundColor: surface }]}><AppText variant="caption" numberOfLines={1} style={{ color: text }}>{pin.name}</AppText></View> : null}
      <View style={[styles.pinShape, { width: selected ? 32 : 26, height: selected ? 32 : 26, backgroundColor: color, borderBottomRightRadius: selected ? 5 : 4 }]}><View style={[styles.pinDot, { backgroundColor: white }]} /></View>
      {pin.waitingCount ? <View style={[styles.countBadge, { backgroundColor: color }]}><AppText variant="caption" style={[styles.countText, { color: onColor }]}>{pin.waitingCount}</AppText></View> : null}
    </View>
  </MarkerComponent>;
});

function AppMapNativeImpl({
  initialCenter, initialZoom, pins, selectedPinId, userLocation, driverLocation, driverHeading, navigationActive, route,
  routeAlternatives, completedRoute, routeStops, fitRoute = true, routeFitPadding, theme, onPinPress, onMapPress,
}: AppMapProps, ref: React.ForwardedRef<AppMapHandle>) {
  const { colors } = useTheme();
  const styleUrl = getMapStyleUrl(theme);
  const maplibre = useMemo<typeof import('@maplibre/maplibre-react-native') | null>(() => {
    const hasNativeModule = Boolean(NativeModules.MLRNCameraModule)
      || Object.keys(NativeModules).some((name) => name.startsWith('MLRN'));
    if (!hasNativeModule) return null;
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      return require('@maplibre/maplibre-react-native') as typeof import('@maplibre/maplibre-react-native');
    } catch {
      return null;
    }
  }, []);
  const cameraRef = useRef<import('@maplibre/maplibre-react-native').CameraRef>(null);
  const currentZoom = useRef(initialZoom);
  const pendingCameraCommand = useRef<PendingCameraCommand | null>(null);
  const routeFitPaddingRef = useRef(routeFitPadding);
  useEffect(() => { routeFitPaddingRef.current = routeFitPadding; }, [routeFitPadding]);
  const [retryAttempt, setRetryAttempt] = useState(0);
  const [styleState, setStyleState] = useState<StyleLoadState | null>(null);
  const styleLoadFailed = isStyleLoadFailed(styleState, styleUrl, retryAttempt);
  const mapStyle = getLoadedMapStyle(styleState, styleUrl, retryAttempt);
  const [zoom, setZoom] = useState(initialZoom);
  const mapRoute = useMemo<Feature<LineString> | null>(() => route && route.length > 1 ? ({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: route.map(({ longitude, latitude }) => [longitude, latitude]) } }) : null, [route]);
  const mapAlternatives = useMemo(() => (routeAlternatives ?? []).flatMap((coordinates, index): { id: string; feature: Feature<LineString> }[] => coordinates.length < 2 ? [] : [{
    id: `alternative-route-${index}`,
    feature: { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: coordinates.map(({ longitude, latitude }) => [longitude, latitude]) } },
  }]), [routeAlternatives]);
  const mapCompletedRoute = useMemo<Feature<LineString> | null>(() => completedRoute && completedRoute.length > 1
    ? ({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: completedRoute.map(({ longitude, latitude }) => [longitude, latitude]) } })
    : null, [completedRoute]);
  const markerPlacements = useMemo(() => getMarkerPlacements(pins, zoom), [pins, zoom]);

  useLayoutEffect(() => {
    if (!__DEV__ || !maplibre) return;
    maplibre.LogManager.onLog(({ level, tag, message }) => {
      if (level !== 'error' || tag !== 'Mbgl') return false;
      console.log(`MapLibre Native [ERROR] [${tag}] ${message}`);
      return true;
    });
  }, [maplibre]);

  const applyCameraCommand = useCallback((command: PendingCameraCommand) => {
    const camera = cameraRef.current;
    if (!camera) {
      pendingCameraCommand.current = command;
      return;
    }
    if (command.type === 'fit') {
      const longitudes = command.coordinates.map((coordinate) => coordinate.longitude);
      const latitudes = command.coordinates.map((coordinate) => coordinate.latitude);
      camera.fitBounds(
        [Math.min(...longitudes), Math.min(...latitudes), Math.max(...longitudes), Math.max(...latitudes)],
        {
          padding: {
            top: mapTokens.cameraEdgePadding,
            right: mapTokens.cameraEdgePadding,
            bottom: command.bottomPadding,
            left: mapTokens.cameraEdgePadding,
          },
          duration: mapTokens.fitDurationMs,
        },
      );
      return;
    }
    if (command.type === 'follow') {
      currentZoom.current = mapTokens.navigationZoom;
      camera.easeTo({
        center: [command.coordinate.longitude, command.coordinate.latitude],
        zoom: mapTokens.navigationZoom,
        bearing: command.heading ?? 0,
        pitch: mapTokens.navigationPitch,
        duration: mapTokens.recenterDurationMs,
      });
      return;
    }
    currentZoom.current = Math.max(currentZoom.current, 12);
    camera.easeTo({
      center: [command.coordinate.longitude, command.coordinate.latitude],
      zoom: currentZoom.current,
      duration: mapTokens.recenterDurationMs,
      padding: {
        top: mapTokens.cameraEdgePadding,
        right: mapTokens.cameraEdgePadding,
        bottom: command.bottomPadding,
        left: mapTokens.cameraEdgePadding,
      },
    });
  }, []);

  useEffect(() => {
    if (fitRoute && route && route.length > 1) {
      applyCameraCommand({ type: 'fit', coordinates: [...route], bottomPadding: routeFitPaddingRef.current ?? mapTokens.cameraEdgePadding });
    }
  }, [applyCameraCommand, fitRoute, route]);

  useEffect(() => {
    const pending = pendingCameraCommand.current;
    if (!pending || !cameraRef.current) return;
    pendingCameraCommand.current = null;
    applyCameraCommand(pending);
  }, [applyCameraCommand, mapStyle]);

  useEffect(() => {
    if (!styleUrl && __DEV__) console.warn('[AppMap] MapTiler style URL missing.');
    else if (!maplibre && __DEV__) console.warn('[AppMap] MapLibre native module missing.');
  }, [maplibre, styleUrl]);

  useImperativeHandle(ref, () => ({
    fitToCoordinates: (coordinates, bottomPadding = mapTokens.cameraEdgePadding) => {
      if (coordinates.length < 2) return;
      applyCameraCommand({ type: 'fit', coordinates, bottomPadding });
    },
    zoomIn: () => { currentZoom.current = Math.min(19, currentZoom.current + 1); cameraRef.current?.zoomTo(currentZoom.current, { duration: mapTokens.zoomDurationMs }); },
    zoomOut: () => { currentZoom.current = Math.max(2, currentZoom.current - 1); cameraRef.current?.zoomTo(currentZoom.current, { duration: mapTokens.zoomDurationMs }); },
    recenter: (coordinate, bottomPadding = 0) => applyCameraCommand({ type: 'recenter', coordinate, bottomPadding }),
    follow: (coordinate, heading) => applyCameraCommand({ type: 'follow', coordinate, heading }),
    resetNorth: () => { void cameraRef.current?.setStop({ bearing: 0, duration: mapTokens.zoomDurationMs }); },
  }), [applyCameraCommand]);

  useEffect(() => {
    let cancelled = false;
    if (!styleUrl) return () => { cancelled = true; };

    void loadMapStyle(theme).then((style) => {
      if (!cancelled) setStyleState({ url: styleUrl, attempt: retryAttempt, status: 'ready', style });
    }).catch(() => {
      if (!cancelled) setStyleState({ url: styleUrl, attempt: retryAttempt, status: 'failed' });
    });
    return () => { cancelled = true; };
  }, [retryAttempt, styleUrl, theme]);

  if (!styleUrl) return <MapUnavailable reason="missing-key" />;
  if (!maplibre) return <MapUnavailable reason="native-module-missing" />;
  const { Camera, GeoJSONSource, Layer, Map: NativeMap, Marker } = maplibre;
  if (styleLoadFailed) return <MapUnavailable reason="style-load-failed" onRetry={() => setRetryAttempt((attempt) => attempt + 1)} />;
  if (!mapStyle) return <MapUnavailable reason="style-loading" />;
  const markers = pins.map((pin) => {
    const placement = markerPlacements.get(pin.id);
    return <PinMarker key={pin.id} pin={pin} selected={pin.id === selectedPinId} color={colors.orange} surface={colors.surface} text={colors.text} white={colors.white} onColor={colors.onOrange} muted={Boolean(pin.muted)} offset={placement?.offset ?? [0, 0]} coordinate={placement?.coordinate ?? pin.coordinate} onPress={() => onPinPress?.(pin)} MarkerComponent={Marker} />;
  });
  const stopMarkers = (routeStops ?? []).map((stop: MapRouteStop, index) => (
    <Marker key={`route-stop-${index}`} id={`route-stop-${index}`} lngLat={[stop.coordinate.longitude, stop.coordinate.latitude]} anchor="bottom">
      <>
        <View style={[styles.routeStop, { width: mapTokens.routeStopSize, height: mapTokens.routeStopSize, borderRadius: mapTokens.routeStopSize / 2, backgroundColor: stop.destination ? colors.orange : colors.blue, borderColor: colors.white }]}>
          <AppText variant="caption" style={[styles.routeStopText, { color: colors.white }]}>
            {stop.destination ? '•' : String(stop.order ?? index + 1)}
          </AppText>
        </View>
        <View style={[styles.routeStopLabel, { backgroundColor: colors.surface }]}><AppText variant="caption" numberOfLines={1}>{stop.label}</AppText></View>
      </>
    </Marker>
  ));

  return <NativeMap key={retryAttempt} style={styles.map} mapStyle={mapStyle} attribution tintColor={colors.text} onDidFailLoadingMap={() => { if (__DEV__) console.warn('[AppMap] Map style failed to load.'); if (styleUrl) setStyleState({ url: styleUrl, attempt: retryAttempt, status: 'failed' }); }} onRegionDidChange={(event) => { currentZoom.current = event.nativeEvent.zoom; setZoom(event.nativeEvent.zoom); }} onPress={(event) => onMapPress?.({ latitude: event.nativeEvent.lngLat[1], longitude: event.nativeEvent.lngLat[0] })}>
    <Camera ref={cameraRef} initialViewState={{ center: [initialCenter.longitude, initialCenter.latitude], zoom: initialZoom }} />
    {mapAlternatives.map(({ id, feature }) => <GeoJSONSource key={id} id={`${id}-source`} data={feature}><Layer id={`${id}-line`} type="line" source={`${id}-source`} layout={{ 'line-cap': 'round', 'line-join': 'round' }} paint={{ 'line-color': colors.blueSoft, 'line-width': mapTokens.routeAlternativeWidth }} /></GeoJSONSource>)}
    {mapRoute ? <GeoJSONSource id="selected-route-source" data={mapRoute}>
      <Layer id="selected-route-casing" type="line" source="selected-route-source" layout={{ 'line-cap': 'round', 'line-join': 'round' }} paint={{ 'line-color': colors.white, 'line-width': mapTokens.routeCasingWidth }} />
      <Layer id="selected-route-line" type="line" source="selected-route-source" layout={{ 'line-cap': 'round', 'line-join': 'round' }} paint={{ 'line-color': colors.blue, 'line-width': mapTokens.routeLineWidth }} />
    </GeoJSONSource> : null}
    {mapCompletedRoute ? <GeoJSONSource id="completed-route-source" data={mapCompletedRoute}><Layer id="completed-route-line" type="line" source="completed-route-source" layout={{ 'line-cap': 'round', 'line-join': 'round' }} paint={{ 'line-color': colors.textMuted, 'line-width': mapTokens.routeLineWidth }} /></GeoJSONSource> : null}
    {userLocation ? <Marker id="user-location" lngLat={[userLocation.longitude, userLocation.latitude]} anchor="center"><View accessible accessibilityLabel={i18n.t('common.map.userLocation')} style={[styles.userHalo, { backgroundColor: `${colors.blue}3D` }]}><View style={[styles.userDot, { backgroundColor: colors.blue, borderColor: colors.surface }]} /></View></Marker> : null}
    {driverLocation ? <Marker id="driver-location" lngLat={[driverLocation.longitude, driverLocation.latitude]} anchor="center"><View accessible accessibilityLabel={i18n.t('common.map.driverLocation')} style={[styles.userHalo, { backgroundColor: `${colors.orange}45` }]}><View style={{ transform: [{ rotate: `${navigationActive ? 0 : driverHeading ?? 0}deg` }] }}><Navigation size={18} color={colors.orange} fill={colors.surface} /></View></View></Marker> : null}
    {stopMarkers}
    {markers}
  </NativeMap>;
}

export const AppMap = memo(React.forwardRef(AppMapNativeImpl));
AppMap.displayName = 'AppMapNative';

const styles = StyleSheet.create({ map: { flex: 1, width: '100%', height: '100%' }, markerWrap: { alignItems: 'center', justifyContent: 'center', width: mapTokens.markerTapSize, height: mapTokens.markerTapSize, position: 'relative' }, label: { maxWidth: 160, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 6, marginBottom: 6, elevation: 5 }, pinShape: { borderRadius: 18, borderBottomLeftRadius: 18, alignItems: 'center', justifyContent: 'center', transform: [{ rotate: '45deg' }], elevation: 4 }, pinDot: { width: 8, height: 8, borderRadius: 4 }, countBadge: { position: 'absolute', top: -mapTokens.markerBadgeOffset, right: -mapTokens.markerBadgeOffset, minWidth: mapTokens.markerBadgeSize, height: mapTokens.markerBadgeSize, borderRadius: mapTokens.markerBadgeRadius / 2, alignItems: 'center', justifyContent: 'center', paddingHorizontal: mapTokens.markerBadgePadding, elevation: 5 }, countText: { fontWeight: '700', textAlign: 'center' }, userHalo: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' }, userDot: { width: 16, height: 16, borderRadius: 8, borderWidth: 3 }, routeStop: { borderWidth: 3, alignItems: 'center', justifyContent: 'center', elevation: 4 }, routeStopText: { fontWeight: '700' }, routeStopLabel: { maxWidth: mapTokens.routeStopLabelMaxWidth, borderRadius: 10, paddingHorizontal: spacing.x2, paddingVertical: spacing.x1, marginTop: spacing.x1, elevation: 4 } });
