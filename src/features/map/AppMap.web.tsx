import type { Feature, LineString } from 'geojson';
import type { Map as MapLibreMap, Marker as MapLibreMarker } from 'maplibre-gl';
import React, { memo, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import 'maplibre-gl/dist/maplibre-gl.css';
import i18n from '@/i18n';
import { useTheme } from '@/theme/provider';
import { mapTokens } from '@/theme/tokens';
import { MapUnavailable } from './MapUnavailable';
import { getLoadedMapStyle, getMapStyleUrl, isStyleLoadFailed, loadMapStyle, type StyleLoadState } from './style-url';
import { getMarkerPlacements } from './marker-layout';
import { AppMapHandle, AppMapProps, MapCoordinate, MapPin, MapRouteStop } from './types';

type WebMapStyleDefinition = NonNullable<ConstructorParameters<typeof MapLibreMap>[0]['style']>;
type PendingCameraCommand =
  | { type: 'fit'; coordinates: MapCoordinate[]; bottomPadding: number }
  | { type: 'recenter'; coordinate: MapCoordinate; bottomPadding: number }
  | { type: 'follow'; coordinate: MapCoordinate; heading?: number };

function AppMapWebImpl({
  initialCenter, initialZoom, pins, selectedPinId, userLocation, driverLocation, driverHeading, navigationActive, route,
  routeAlternatives, completedRoute, routeStops, fitRoute = true, routeFitPadding, theme, onPinPress, onMapPress,
}: AppMapProps, ref: React.ForwardedRef<AppMapHandle>) {
  const { colors } = useTheme();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const pendingCameraCommand = useRef<PendingCameraCommand | null>(null);
  const routeFitPaddingRef = useRef(routeFitPadding);
  useEffect(() => { routeFitPaddingRef.current = routeFitPadding; }, [routeFitPadding]);
  const markerConstructor = useRef<typeof import('maplibre-gl').Marker | null>(null);
  const pinMarkers = useRef<MapLibreMarker[]>([]);
  const routeStopMarkers = useRef<MapLibreMarker[]>([]);
  const locationMarker = useRef<MapLibreMarker | null>(null);
  const driverMarker = useRef<MapLibreMarker | null>(null);
  const styleUrl = getMapStyleUrl(theme);
  const [ready, setReady] = useState(0);
  const [retryAttempt, setRetryAttempt] = useState(0);
  const [styleState, setStyleState] = useState<StyleLoadState | null>(null);
  const styleLoadFailed = isStyleLoadFailed(styleState, styleUrl, retryAttempt);
  const mapStyle = getLoadedMapStyle(styleState, styleUrl, retryAttempt);
  const [zoom, setZoom] = useState(initialZoom);
  const markerPlacements = useMemo(() => getMarkerPlacements(pins, zoom), [pins, zoom]);

  const applyCameraCommand = useCallback((command: PendingCameraCommand) => {
    const map = mapRef.current;
    if (!map) {
      pendingCameraCommand.current = command;
      return;
    }
    if (command.type === 'fit') {
      const bounds: [number, number, number, number] = [
        Math.min(...command.coordinates.map((coordinate) => coordinate.longitude)),
        Math.min(...command.coordinates.map((coordinate) => coordinate.latitude)),
        Math.max(...command.coordinates.map((coordinate) => coordinate.longitude)),
        Math.max(...command.coordinates.map((coordinate) => coordinate.latitude)),
      ];
      map.fitBounds(bounds, {
        padding: {
          top: mapTokens.cameraEdgePadding,
          right: mapTokens.cameraEdgePadding,
          bottom: command.bottomPadding,
          left: mapTokens.cameraEdgePadding,
        },
        duration: mapTokens.fitDurationMs,
        maxZoom: mapTokens.routeFitMaxZoom,
      });
      return;
    }
    if (command.type === 'follow') {
      map.easeTo({
        center: [command.coordinate.longitude, command.coordinate.latitude],
        zoom: mapTokens.navigationZoom,
        bearing: command.heading ?? 0,
        pitch: mapTokens.navigationPitch,
        duration: mapTokens.recenterDurationMs,
      });
      return;
    }
    map.flyTo({
      center: [command.coordinate.longitude, command.coordinate.latitude],
      zoom: 12,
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

  useImperativeHandle(ref, () => ({
    fitToCoordinates: (coordinates, bottomPadding = mapTokens.cameraEdgePadding) => {
      if (coordinates.length < 2) return;
      applyCameraCommand({ type: 'fit', coordinates, bottomPadding });
    },
    zoomIn: () => mapRef.current?.zoomIn({ duration: mapTokens.zoomDurationMs }),
    zoomOut: () => mapRef.current?.zoomOut({ duration: mapTokens.zoomDurationMs }),
    recenter: (coordinate, bottomPadding = 0) => applyCameraCommand({ type: 'recenter', coordinate, bottomPadding }),
    follow: (coordinate, heading) => applyCameraCommand({ type: 'follow', coordinate, heading }),
    resetNorth: () => mapRef.current?.easeTo({ bearing: 0, duration: mapTokens.zoomDurationMs }),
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

  useEffect(() => {
    if (!styleUrl || !mapStyle || styleLoadFailed || mapRef.current) return;
    if (!containerRef.current) return;
    let cancelled = false;
    let mapInstance: MapLibreMap | null = null;
    let mapClick: ((event: import('maplibre-gl').MapMouseEvent) => void) | null = null;
    let mapError: (() => void) | null = null;
    let mapZoom: (() => void) | null = null;
    void import('maplibre-gl').then(({ Map, Marker, getVersion, setWorkerUrl }) => {
      if (cancelled || !containerRef.current) return;
      setWorkerUrl(`https://unpkg.com/maplibre-gl@${getVersion()}/dist/maplibre-gl-worker.mjs`);
      markerConstructor.current = Marker;
      const map = new Map({ container: containerRef.current, style: mapStyle as WebMapStyleDefinition, center: [initialCenter.longitude, initialCenter.latitude], zoom: initialZoom, attributionControl: {} });
      mapInstance = map;
      mapRef.current = map;
      mapClick = (event) => onMapPress?.({ latitude: event.lngLat.lat, longitude: event.lngLat.lng });
      map.on('click', mapClick);
      mapError = () => {
        if (styleUrl) setStyleState({ url: styleUrl, attempt: retryAttempt, status: 'failed' });
      };
      map.on('error', mapError);
      mapZoom = () => setZoom(map.getZoom());
      map.on('zoomend', mapZoom);
      map.on('style.load', () => {
        setReady((value) => value + 1);
        const pending = pendingCameraCommand.current;
        if (pending) {
          pendingCameraCommand.current = null;
          applyCameraCommand(pending);
        }
      });
    }).catch(() => {
      if (styleUrl) setStyleState({ url: styleUrl, attempt: retryAttempt, status: 'failed' });
    });
    return () => {
      cancelled = true;
      pinMarkers.current.forEach((marker) => marker.remove());
      pinMarkers.current = [];
      routeStopMarkers.current.forEach((marker) => marker.remove());
      routeStopMarkers.current = [];
      locationMarker.current?.remove();
      driverMarker.current?.remove();
      locationMarker.current = null;
      if (mapInstance && mapClick) mapInstance.off('click', mapClick);
      if (mapInstance && mapError) mapInstance.off('error', mapError);
      if (mapInstance && mapZoom) mapInstance.off('zoomend', mapZoom);
      mapInstance?.remove();
      mapRef.current = null;
    };
  }, [applyCameraCommand, initialCenter.latitude, initialCenter.longitude, initialZoom, mapStyle, onMapPress, retryAttempt, styleLoadFailed, styleUrl]);

  const routeFeature = useMemo<Feature<LineString> | null>(() => route && route.length > 1 ? ({
    type: 'Feature' as const,
    properties: {},
    geometry: { type: 'LineString' as const, coordinates: route.map(({ longitude, latitude }) => [longitude, latitude]) },
  }) : null, [route]);
  const alternativeFeatures = useMemo(() => (routeAlternatives ?? []).flatMap((coordinates, index): { id: string; feature: Feature<LineString> }[] =>
    coordinates.length < 2 ? [] : [{
      id: `alternative-route-${index}`,
      feature: { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: coordinates.map(({ longitude, latitude }) => [longitude, latitude]) } },
    }]), [routeAlternatives]);
  const completedFeature = useMemo<Feature<LineString> | null>(() => completedRoute && completedRoute.length > 1
    ? ({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: completedRoute.map(({ longitude, latitude }) => [longitude, latitude]) } })
    : null, [completedRoute]);
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !map.isStyleLoaded()) return;
    const lines = [
      ...alternativeFeatures.map(({ id, feature }) => ({ source: `${id}-source`, layer: `${id}-line`, feature, color: colors.blueSoft, width: mapTokens.routeAlternativeWidth })),
      ...(routeFeature ? [
        { source: 'selected-route-source', layer: 'selected-route-casing', feature: routeFeature, color: colors.white, width: mapTokens.routeCasingWidth },
        { source: 'selected-route-source', layer: 'selected-route-line', feature: routeFeature, color: colors.blue, width: mapTokens.routeLineWidth },
      ] : []),
      ...(completedFeature ? [{ source: 'completed-route-source', layer: 'completed-route-line', feature: completedFeature, color: colors.textMuted, width: mapTokens.routeLineWidth }] : []),
    ];
    const activeLayers = new Set(lines.map(({ layer }) => layer));
    const activeSources = new Set(lines.map(({ source }) => source));
    ['selected-route-line', 'selected-route-casing', 'completed-route-line', ...Array.from({ length: 10 }, (_, index) => `alternative-route-${index}-line`)]
      .filter((id) => !activeLayers.has(id)).forEach((id) => { if (map.getLayer(id)) map.removeLayer(id); });
    ['selected-route-source', 'completed-route-source', ...Array.from({ length: 10 }, (_, index) => `alternative-route-${index}-source`)]
      .filter((id) => !activeSources.has(id)).forEach((id) => { if (map.getSource(id)) map.removeSource(id); });
    for (const line of lines) {
      const source = map.getSource(line.source) as import('maplibre-gl').GeoJSONSource | undefined;
      if (source) source.setData(line.feature);
      else map.addSource(line.source, { type: 'geojson', data: line.feature });
      if (!map.getLayer(line.layer)) map.addLayer({
        id: line.layer,
        type: 'line',
        source: line.source,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': line.color, 'line-width': line.width },
      });
      else map.setPaintProperty(line.layer, 'line-color', line.color);
    }
  }, [alternativeFeatures, completedFeature, routeFeature, colors.blue, colors.blueSoft, colors.textMuted, colors.white, ready]);

  const renderMarkers = useCallback(() => {
    const map = mapRef.current;
    const Marker = markerConstructor.current;
    if (!map || !Marker) return;
    pinMarkers.current.forEach((marker) => marker.remove());
    pinMarkers.current = pins.map((pin) => {
      const element = createPinElement(pin, pin.id === selectedPinId, colors.orange, colors.surface, colors.text, colors.white, colors.onOrange, () => onPinPress?.(pin));
      const placement = markerPlacements.get(pin.id);
      const coordinate = placement?.coordinate ?? pin.coordinate;
      return new Marker({ element, anchor: 'bottom', offset: placement?.offset ?? [0, 0] }).setLngLat([coordinate.longitude, coordinate.latitude]).addTo(map);
    });
  }, [pins, selectedPinId, colors.orange, colors.surface, colors.text, colors.white, colors.onOrange, onPinPress, markerPlacements]);

  useEffect(() => { renderMarkers(); }, [renderMarkers, ready]);
  useEffect(() => {
    const map = mapRef.current;
    const Marker = markerConstructor.current;
    if (!map || !Marker) return;
    routeStopMarkers.current.forEach((marker) => marker.remove());
    routeStopMarkers.current = (routeStops ?? []).map((stop, index) => {
      const element = createRouteStopElement(stop, index, colors.blue, colors.orange, colors.white, colors.surface, colors.text);
      return new Marker({ element, anchor: 'bottom' }).setLngLat([stop.coordinate.longitude, stop.coordinate.latitude]).addTo(map);
    });
  }, [routeStops, colors.blue, colors.orange, colors.white, colors.surface, colors.text, ready]);
  useEffect(() => {
    const map = mapRef.current;
    const Marker = markerConstructor.current;
    if (!map || !Marker) return;
    if (!userLocation) {
      locationMarker.current?.remove();
      locationMarker.current = null;
      return;
    }
    if (locationMarker.current) {
      const element = locationMarker.current.getElement();
      const dot = element.firstElementChild as HTMLElement | null;
      element.style.backgroundColor = `${colors.blue}3D`;
      if (dot) {
        dot.style.backgroundColor = colors.blue;
        dot.style.borderColor = colors.surface;
      }
      locationMarker.current.setLngLat([userLocation.longitude, userLocation.latitude]);
      return;
    }
    const element = document.createElement('div');
    element.setAttribute('aria-label', i18n.t('common.map.userLocation'));
    element.style.width = '36px'; element.style.height = '36px'; element.style.borderRadius = '50%'; element.style.backgroundColor = `${colors.blue}3D`; element.style.display = 'grid'; element.style.placeItems = 'center';
    const dot = document.createElement('div');
    dot.style.width = '16px'; dot.style.height = '16px'; dot.style.borderRadius = '50%'; dot.style.backgroundColor = colors.blue; dot.style.border = `3px solid ${colors.surface}`; dot.style.boxSizing = 'border-box';
    element.appendChild(dot);
    locationMarker.current = new Marker({ element, anchor: 'center' }).setLngLat([userLocation.longitude, userLocation.latitude]).addTo(map);
  }, [userLocation, colors.blue, colors.surface, ready]);

  useEffect(() => {
    const map = mapRef.current;
    const Marker = markerConstructor.current;
    if (!driverLocation) {
      driverMarker.current?.remove();
      driverMarker.current = null;
      return;
    }
    if (!map || !Marker) return;
    if (driverMarker.current) {
      const element = driverMarker.current.getElement();
      element.style.backgroundColor = `${colors.orange}45`;
      const arrow = element.querySelector<HTMLElement>('.driver-arrow');
      if (arrow) arrow.style.transform = `rotate(${navigationActive ? 0 : driverHeading ?? 0}deg)`;
      driverMarker.current.setLngLat([driverLocation.longitude, driverLocation.latitude]);
      return;
    }
    const element = document.createElement('div');
    element.setAttribute('aria-label', i18n.t('common.map.driverLocation'));
    element.style.width = '40px'; element.style.height = '40px'; element.style.borderRadius = '50%'; element.style.backgroundColor = `${colors.orange}45`; element.style.display = 'grid'; element.style.placeItems = 'center';
    const arrow = document.createElement('span'); arrow.className = 'driver-arrow'; arrow.textContent = '↑'; arrow.style.width = '24px'; arrow.style.height = '24px'; arrow.style.display = 'grid'; arrow.style.placeItems = 'center'; arrow.style.borderRadius = '50%'; arrow.style.background = colors.orange; arrow.style.color = colors.white; arrow.style.font = '700 18px sans-serif'; arrow.style.transform = `rotate(${navigationActive ? 0 : driverHeading ?? 0}deg)`; arrow.style.border = `2px solid ${colors.surface}`; element.appendChild(arrow);
    driverMarker.current = new Marker({ element, anchor: 'center' }).setLngLat([driverLocation.longitude, driverLocation.latitude]).addTo(map);
  }, [driverLocation, driverHeading, navigationActive, colors.orange, colors.surface, colors.white, ready]);

  if (!styleUrl) return <MapUnavailable reason="missing-key" />;
  if (styleLoadFailed) return <MapUnavailable reason="style-load-failed" onRetry={() => setRetryAttempt((attempt) => attempt + 1)} />;
  if (!mapStyle) return <MapUnavailable reason="style-loading" />;
  return <View ref={(node) => { containerRef.current = node as unknown as HTMLDivElement | null; }} style={styles.map} />;
}

function createPinElement(pin: MapPin, selected: boolean, color: string, surface: string, text: string, white: string, onColor: string, onPress: () => void) {
  const root = document.createElement('button');
  root.type = 'button'; root.setAttribute('aria-label', `${pin.name}, ${pin.city}${pin.waitingCount ? `, ${i18n.t('common.map.waitingCount', { count: pin.waitingCount })}` : ''}`); root.style.opacity = pin.muted ? '0.28' : '1'; root.style.border = '0'; root.style.padding = '0'; root.style.background = 'transparent'; root.style.display = 'flex'; root.style.flexDirection = 'column'; root.style.alignItems = 'center'; root.style.justifyContent = 'center'; root.style.width = `${mapTokens.markerTapSize}px`; root.style.height = `${mapTokens.markerTapSize}px`; root.style.cursor = 'pointer'; root.style.position = 'relative'; root.addEventListener('click', (event) => { event.stopPropagation(); onPress(); });
  if (selected) {
    const label = document.createElement('span'); label.textContent = pin.name; label.style.background = surface; label.style.color = text; label.style.padding = '6px 10px'; label.style.borderRadius = '10px'; label.style.marginBottom = '6px'; label.style.font = '600 12px Inter, sans-serif'; label.style.whiteSpace = 'nowrap'; label.style.boxShadow = `0 4px 14px ${text}26`; root.appendChild(label);
  }
  const pinShape = document.createElement('span'); pinShape.style.width = selected ? '32px' : '26px'; pinShape.style.height = selected ? '32px' : '26px'; pinShape.style.borderRadius = '50% 50% 50% 4px'; pinShape.style.transform = 'rotate(-45deg)'; pinShape.style.background = color; pinShape.style.display = 'grid'; pinShape.style.placeItems = 'center'; pinShape.style.boxShadow = `0 2px 5px ${text}26`;
  const dot = document.createElement('span'); dot.style.width = '8px'; dot.style.height = '8px'; dot.style.background = white; dot.style.borderRadius = '50%'; pinShape.appendChild(dot); root.appendChild(pinShape);
  if (pin.waitingCount) {
    const badge = document.createElement('span');
    badge.textContent = String(pin.waitingCount);
    badge.style.position = 'absolute';
    badge.style.top = `-${mapTokens.markerBadgeOffset}px`;
    badge.style.right = `-${mapTokens.markerBadgeOffset}px`;
    badge.style.minWidth = `${mapTokens.markerBadgeSize}px`;
    badge.style.height = `${mapTokens.markerBadgeSize}px`;
    badge.style.padding = `0 ${mapTokens.markerBadgePadding}px`;
    badge.style.boxSizing = 'border-box';
    badge.style.borderRadius = `${mapTokens.markerBadgeRadius}px`;
    badge.style.background = color;
    badge.style.color = onColor;
    badge.style.display = 'grid';
    badge.style.placeItems = 'center';
    badge.style.font = `700 ${mapTokens.markerBadgeFontSize}px Inter, sans-serif`;
    badge.style.boxShadow = `0 2px 5px ${text}26`;
    root.appendChild(badge);
  }
  return root;
}

function createRouteStopElement(stop: MapRouteStop, index: number, blue: string, orange: string, white: string, surface: string, text: string) {
  const root = document.createElement('div');
  root.setAttribute('aria-label', stop.label);
  root.style.display = 'flex';
  root.style.flexDirection = 'column';
  root.style.alignItems = 'center';
  root.style.gap = '4px';
  const marker = document.createElement('span');
  marker.textContent = stop.destination ? '•' : String(stop.order ?? index + 1);
  marker.style.width = `${mapTokens.routeStopSize}px`;
  marker.style.height = `${mapTokens.routeStopSize}px`;
  marker.style.borderRadius = '50%';
  marker.style.border = `3px solid ${white}`;
  marker.style.background = stop.destination ? orange : blue;
  marker.style.color = white;
  marker.style.display = 'grid';
  marker.style.placeItems = 'center';
  marker.style.font = '700 13px sans-serif';
  marker.style.boxShadow = `0 2px 6px ${text}40`;
  root.appendChild(marker);
  const label = document.createElement('span');
  label.textContent = stop.label;
  label.style.maxWidth = `${mapTokens.routeStopLabelMaxWidth}px`;
  label.style.padding = '4px 8px';
  label.style.borderRadius = '10px';
  label.style.background = surface;
  label.style.color = text;
  label.style.font = '600 12px sans-serif';
  label.style.whiteSpace = 'nowrap';
  label.style.overflow = 'hidden';
  label.style.textOverflow = 'ellipsis';
  label.style.boxShadow = `0 2px 6px ${text}26`;
  root.appendChild(label);
  return root;
}

export const AppMap = memo(React.forwardRef(AppMapWebImpl));
AppMap.displayName = 'AppMapWeb';

const styles = StyleSheet.create({ map: { flex: 1, width: '100%', height: '100%', minHeight: 1 } });
