import type { Feature, LineString } from 'geojson';
import type { Map as MapLibreMap, Marker as MapLibreMarker } from 'maplibre-gl';
import React, { memo, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import 'maplibre-gl/dist/maplibre-gl.css';
import { useTheme } from '@/theme/provider';
import { MapUnavailable } from './MapUnavailable';
import { getMapStyleUrl } from './style-url';
import { AppMapHandle, AppMapProps, MapPin } from './types';

function AppMapWebImpl({ initialCenter, initialZoom, pins, selectedPinId, userLocation, driverLocation, route, theme, onPinPress, onMapPress }: AppMapProps, ref: React.ForwardedRef<AppMapHandle>) {
  const { colors } = useTheme();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const markerConstructor = useRef<typeof import('maplibre-gl').Marker | null>(null);
  const pinMarkers = useRef<MapLibreMarker[]>([]);
  const locationMarker = useRef<MapLibreMarker | null>(null);
  const driverMarker = useRef<MapLibreMarker | null>(null);
  const routeRef = useRef<Feature<LineString> | null>(null);
  const [ready, setReady] = useState(0);
  const styleUrl = getMapStyleUrl(theme);

  useImperativeHandle(ref, () => ({
    fitToCoordinates: (coordinates) => {
      if (coordinates.length < 2) return;
      const bounds: [number, number, number, number] = [
        Math.min(...coordinates.map((coordinate) => coordinate.longitude)),
        Math.min(...coordinates.map((coordinate) => coordinate.latitude)),
        Math.max(...coordinates.map((coordinate) => coordinate.longitude)),
        Math.max(...coordinates.map((coordinate) => coordinate.latitude)),
      ];
      mapRef.current?.fitBounds(bounds, { padding: { top: 80, right: 48, bottom: 320, left: 48 }, duration: 650, maxZoom: 13 });
    },
    zoomIn: () => mapRef.current?.zoomIn({ duration: 250 }),
    zoomOut: () => mapRef.current?.zoomOut({ duration: 250 }),
    recenter: (coordinate) => mapRef.current?.flyTo({ center: [coordinate.longitude, coordinate.latitude], zoom: 12, duration: 500 }),
  }), []);

  useEffect(() => {
    if (!styleUrl || !containerRef.current || mapRef.current) return;
    let cancelled = false;
    let mapInstance: MapLibreMap | null = null;
    let mapClick: ((event: import('maplibre-gl').MapMouseEvent) => void) | null = null;
    void import('maplibre-gl').then(({ Map, Marker }) => {
      if (cancelled || !containerRef.current) return;
      markerConstructor.current = Marker;
      const map = new Map({ container: containerRef.current, style: styleUrl, center: [initialCenter.longitude, initialCenter.latitude], zoom: initialZoom, attributionControl: {} });
      mapInstance = map;
      mapRef.current = map;
      mapClick = (event) => onMapPress?.({ latitude: event.lngLat.lat, longitude: event.lngLat.lng });
      map.on('click', mapClick);
      map.on('style.load', () => {
        setReady((value) => value + 1);
        const feature = routeRef.current;
        if (!feature || map.getSource('selected-route-source')) return;
        map.addSource('selected-route-source', { type: 'geojson', data: feature });
        map.addLayer({ id: 'selected-route-line', type: 'line', source: 'selected-route-source', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': colors.blue, 'line-width': 4 } });
      });
    }).catch(() => { /* The screen's clean fallback remains available if MapLibre cannot initialize. */ });
    return () => {
      cancelled = true;
      pinMarkers.current.forEach((marker) => marker.remove());
      pinMarkers.current = [];
      locationMarker.current?.remove();
      driverMarker.current?.remove();
      locationMarker.current = null;
      if (mapInstance && mapClick) mapInstance.off('click', mapClick);
      mapInstance?.remove();
      mapRef.current = null;
    };
    // Map style changes use setStyle below; keep the map instance mounted across theme and tab updates.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialCenter.latitude, initialCenter.longitude, initialZoom]);

  const routeFeature = useMemo<Feature<LineString> | null>(() => route && route.length > 1 ? ({
    type: 'Feature' as const,
    properties: {},
    geometry: { type: 'LineString' as const, coordinates: route.map(({ longitude, latitude }) => [longitude, latitude]) },
  }) : null, [route]);
  useEffect(() => { routeRef.current = routeFeature; }, [routeFeature]);
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !map.isStyleLoaded()) return;
    const existing = map.getSource('selected-route-source') as import('maplibre-gl').GeoJSONSource | undefined;
    if (!routeFeature) {
      if (map.getLayer('selected-route-line')) map.removeLayer('selected-route-line');
      if (existing) map.removeSource('selected-route-source');
      return;
    }
    if (existing) existing.setData(routeFeature);
    else {
      map.addSource('selected-route-source', { type: 'geojson', data: routeFeature });
      map.addLayer({ id: 'selected-route-line', type: 'line', source: 'selected-route-source', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': colors.blue, 'line-width': 4 } });
    }
  }, [routeFeature, colors.blue, ready]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleUrl) return;
    map.setStyle(styleUrl);
  }, [styleUrl]);

  const renderMarkers = useCallback(() => {
    const map = mapRef.current;
    const Marker = markerConstructor.current;
    if (!map || !Marker) return;
    pinMarkers.current.forEach((marker) => marker.remove());
    pinMarkers.current = pins.map((pin) => {
      const element = createPinElement(pin, pin.id === selectedPinId, colors.orange, colors.surface, colors.text, colors.white, () => onPinPress?.(pin));
      return new Marker({ element, anchor: 'bottom' }).setLngLat([pin.coordinate.longitude, pin.coordinate.latitude]).addTo(map);
    });
  }, [pins, selectedPinId, colors.orange, colors.surface, colors.text, colors.white, onPinPress]);

  useEffect(() => { renderMarkers(); }, [renderMarkers, ready]);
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
    element.setAttribute('aria-label', 'Votre position');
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
      const dot = element.firstElementChild as HTMLElement | null;
      element.style.backgroundColor = `${colors.orange}45`;
      if (dot) {
        dot.style.backgroundColor = colors.orange;
        dot.style.borderColor = colors.surface;
      }
      driverMarker.current.setLngLat([driverLocation.longitude, driverLocation.latitude]);
      return;
    }
    const element = document.createElement('div');
    element.setAttribute('aria-label', 'Position du conducteur');
    element.style.width = '40px'; element.style.height = '40px'; element.style.borderRadius = '50%'; element.style.backgroundColor = `${colors.orange}45`; element.style.display = 'grid'; element.style.placeItems = 'center';
    const dot = document.createElement('div'); dot.style.width = '20px'; dot.style.height = '20px'; dot.style.borderRadius = '50%'; dot.style.backgroundColor = colors.orange; dot.style.border = `3px solid ${colors.surface}`; dot.style.boxSizing = 'border-box'; element.appendChild(dot);
    driverMarker.current = new Marker({ element, anchor: 'center' }).setLngLat([driverLocation.longitude, driverLocation.latitude]).addTo(map);
  }, [driverLocation, colors.orange, colors.surface, ready]);

  if (!styleUrl) return <MapUnavailable />;
  return <View ref={(node) => { containerRef.current = node as unknown as HTMLDivElement | null; }} style={styles.map} />;
}

function createPinElement(pin: MapPin, selected: boolean, color: string, surface: string, text: string, white: string, onPress: () => void) {
  const root = document.createElement('button');
  root.type = 'button'; root.setAttribute('aria-label', `${pin.name}, ${pin.city}`); root.style.opacity = pin.muted ? '0.28' : '1'; root.style.border = '0'; root.style.padding = '0'; root.style.background = 'transparent'; root.style.display = 'flex'; root.style.flexDirection = 'column'; root.style.alignItems = 'center'; root.style.cursor = 'pointer'; root.addEventListener('click', (event) => { event.stopPropagation(); onPress(); });
  if (selected) {
    const label = document.createElement('span'); label.textContent = pin.name; label.style.background = surface; label.style.color = text; label.style.padding = '6px 10px'; label.style.borderRadius = '10px'; label.style.marginBottom = '6px'; label.style.font = '600 12px Inter, sans-serif'; label.style.whiteSpace = 'nowrap'; label.style.boxShadow = `0 4px 14px ${text}26`; root.appendChild(label);
  }
  const pinShape = document.createElement('span'); pinShape.style.width = selected ? '32px' : '26px'; pinShape.style.height = selected ? '32px' : '26px'; pinShape.style.borderRadius = '50% 50% 50% 4px'; pinShape.style.transform = 'rotate(-45deg)'; pinShape.style.background = color; pinShape.style.display = 'grid'; pinShape.style.placeItems = 'center'; pinShape.style.boxShadow = `0 2px 5px ${text}26`;
  const dot = document.createElement('span'); dot.style.width = '8px'; dot.style.height = '8px'; dot.style.background = white; dot.style.borderRadius = '50%'; pinShape.appendChild(dot); root.appendChild(pinShape);
  return root;
}

export const AppMap = memo(React.forwardRef(AppMapWebImpl));
AppMap.displayName = 'AppMapWeb';

const styles = StyleSheet.create({ map: { flex: 1, width: '100%', minHeight: 1 } });
