import { Camera, CameraRef, GeoJSONSource, Layer, Map as NativeMap, Marker } from '@maplibre/maplibre-react-native';
import type { Feature, LineString } from 'geojson';
import React, { memo, useImperativeHandle, useMemo, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import { AppText } from '@/components/base';
import { useTheme } from '@/theme/provider';
import { MapUnavailable } from './MapUnavailable';
import { getMapStyleUrl } from './style-url';
import { AppMapHandle, AppMapProps, MapPin } from './types';

const PinMarker = memo(function PinMarker({ pin, selected, color, surface, text, white, muted, onPress }: { pin: MapPin; selected: boolean; color: string; surface: string; text: string; white: string; muted: boolean; onPress: () => void }) {
  return <Marker id={pin.id} lngLat={[pin.coordinate.longitude, pin.coordinate.latitude]} anchor="bottom" onPress={onPress}>
    <View accessible accessibilityRole="button" accessibilityLabel={`${pin.name}, ${pin.city}`} style={[styles.markerWrap,{opacity:muted?0.28:1}]}>
      {selected ? <View style={[styles.label, { backgroundColor: surface }]}><AppText variant="caption" numberOfLines={1} style={{ color: text }}>{pin.name}</AppText></View> : null}
      <View style={[styles.pinShape, { width: selected ? 32 : 26, height: selected ? 32 : 26, backgroundColor: color, borderBottomRightRadius: selected ? 5 : 4 }]}><View style={[styles.pinDot, { backgroundColor: white }]} /></View>
    </View>
  </Marker>;
});

function AppMapNativeImpl({ initialCenter, initialZoom, pins, selectedPinId, userLocation, driverLocation, route, theme, onPinPress, onMapPress }: AppMapProps, ref: React.ForwardedRef<AppMapHandle>) {
  const { colors } = useTheme();
  const styleUrl = getMapStyleUrl(theme);
  const cameraRef = useRef<CameraRef>(null);
  const currentZoom = useRef(initialZoom);
  const mapRoute = useMemo<Feature<LineString> | null>(() => route && route.length > 1 ? ({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: route.map(({ longitude, latitude }) => [longitude, latitude]) } }) : null, [route]);

  useImperativeHandle(ref, () => ({
    fitToCoordinates: (coordinates) => {
      if (coordinates.length < 2) return;
      const longitudes = coordinates.map((coordinate) => coordinate.longitude);
      const latitudes = coordinates.map((coordinate) => coordinate.latitude);
      cameraRef.current?.fitBounds([Math.min(...longitudes), Math.min(...latitudes), Math.max(...longitudes), Math.max(...latitudes)], { padding: { top: 80, right: 48, bottom: 320, left: 48 }, duration: 650 });
    },
    zoomIn: () => { currentZoom.current = Math.min(19, currentZoom.current + 1); cameraRef.current?.zoomTo(currentZoom.current, { duration: 250 }); },
    zoomOut: () => { currentZoom.current = Math.max(2, currentZoom.current - 1); cameraRef.current?.zoomTo(currentZoom.current, { duration: 250 }); },
    recenter: (coordinate) => { currentZoom.current = Math.max(currentZoom.current, 12); cameraRef.current?.easeTo({ center: [coordinate.longitude, coordinate.latitude], zoom: currentZoom.current, duration: 500 }); },
  }), []);

  const markers = useMemo(() => pins.map((pin) => <PinMarker key={pin.id} pin={pin} selected={pin.id === selectedPinId} color={colors.orange} surface={colors.surface} text={colors.text} white={colors.white} muted={Boolean(pin.muted)} onPress={() => onPinPress?.(pin)} />), [pins, selectedPinId, colors.orange, colors.surface, colors.text, colors.white, onPinPress]);
  if (!styleUrl) return <MapUnavailable />;

  return <NativeMap style={styles.map} mapStyle={styleUrl} attribution tintColor={colors.text} onPress={(event) => onMapPress?.({ latitude: event.nativeEvent.lngLat[1], longitude: event.nativeEvent.lngLat[0] })}>
    <Camera ref={cameraRef} initialViewState={{ center: [initialCenter.longitude, initialCenter.latitude], zoom: initialZoom }} />
    {mapRoute ? <GeoJSONSource id="selected-route-source" data={mapRoute}><Layer id="selected-route-line" type="line" source="selected-route-source" layout={{ 'line-cap': 'round', 'line-join': 'round' }} paint={{ 'line-color': colors.blue, 'line-width': 4 }} /></GeoJSONSource> : null}
    {userLocation ? <Marker id="user-location" lngLat={[userLocation.longitude, userLocation.latitude]} anchor="center"><View accessible accessibilityLabel="Votre position" style={[styles.userHalo, { backgroundColor: `${colors.blue}3D` }]}><View style={[styles.userDot, { backgroundColor: colors.blue, borderColor: colors.surface }]} /></View></Marker> : null}
    {driverLocation ? <Marker id="driver-location" lngLat={[driverLocation.longitude, driverLocation.latitude]} anchor="center"><View accessible accessibilityLabel="Position du conducteur" style={[styles.userHalo, { backgroundColor: `${colors.orange}45` }]}><View style={[styles.userDot, { backgroundColor: colors.orange, borderColor: colors.surface }]} /></View></Marker> : null}
    {markers}
  </NativeMap>;
}

export const AppMap = memo(React.forwardRef(AppMapNativeImpl));
AppMap.displayName = 'AppMapNative';

const styles = StyleSheet.create({ map: { flex: 1 }, markerWrap: { alignItems: 'center', minWidth: 28 }, label: { maxWidth: 160, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 6, marginBottom: 6, elevation: 5 }, pinShape: { borderRadius: 18, borderBottomLeftRadius: 18, alignItems: 'center', justifyContent: 'center', transform: [{ rotate: '45deg' }], elevation: 4 }, pinDot: { width: 8, height: 8, borderRadius: 4 }, userHalo: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' }, userDot: { width: 16, height: 16, borderRadius: 8, borderWidth: 3 } });
