import { mapTokens } from '../../theme/tokens';
import type { MapCoordinate, MapPin } from './types';

export type MarkerPlacement = {
  coordinate: MapCoordinate;
  offset: [number, number];
};

export function getMarkerPlacements(pins: readonly MapPin[], zoom: number): Map<string, MarkerPlacement> {
  const placements = new Map<string, MarkerPlacement>(
    pins.map((pin) => [pin.id, { coordinate: pin.coordinate, offset: [0, 0] }]),
  );
  if (zoom >= mapTokens.separatePinsBelowZoom || pins.length < 2) return placements;

  const worldSize = 512 * 2 ** zoom;
  const projected = pins.map((pin) => {
    const latitude = Math.max(-85, Math.min(85, pin.coordinate.latitude));
    const sine = Math.sin((latitude * Math.PI) / 180);
    return {
      x: ((pin.coordinate.longitude + 180) / 360) * worldSize,
      y: (0.5 - Math.log((1 + sine) / (1 - sine)) / (4 * Math.PI)) * worldSize,
    };
  });
  const visited = new Set<number>();

  for (let start = 0; start < pins.length; start += 1) {
    if (visited.has(start)) continue;
    const group = [start];
    visited.add(start);
    for (let cursor = 0; cursor < group.length; cursor += 1) {
      const current = group[cursor];
      for (let candidate = 0; candidate < pins.length; candidate += 1) {
        if (visited.has(candidate)) continue;
        const distance = Math.hypot(
          projected[current].x - projected[candidate].x,
          projected[current].y - projected[candidate].y,
        );
        if (distance <= mapTokens.markerCollisionRadius) {
          visited.add(candidate);
          group.push(candidate);
        }
      }
    }

    if (group.length < 2) continue;
    const center = group.reduce((sum, index) => ({
      latitude: sum.latitude + pins[index].coordinate.latitude / group.length,
      longitude: sum.longitude + pins[index].coordinate.longitude / group.length,
    }), { latitude: 0, longitude: 0 });
    const radius = Math.max(
      mapTokens.markerSpreadRadius,
      mapTokens.markerSpreadRadius / Math.sin(Math.PI / group.length),
    );

    group.forEach((pinIndex, index) => {
      const angle = (2 * Math.PI * index) / group.length - Math.PI / 2;
      placements.set(pins[pinIndex].id, {
        coordinate: center,
        offset: [Math.cos(angle) * radius, Math.sin(angle) * radius],
      });
    });
  }

  return placements;
}
