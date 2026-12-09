import { describe, expect, it } from 'vitest';
import { getMarkerPlacements } from './marker-layout';
import type { MapPin } from './types';

const pins: MapPin[] = [
  { id: 'one', name: 'Point 1', city: 'Douala', coordinate: { latitude: 4.05, longitude: 9.72 } },
  { id: 'two', name: 'Point 2', city: 'Douala', coordinate: { latitude: 4.051, longitude: 9.721 } },
  { id: 'far', name: 'Point 3', city: 'Yaoundé', coordinate: { latitude: 3.866, longitude: 11.518 } },
];

describe('getMarkerPlacements', () => {
  it('spreads nearby points into a tappable cluster at city zoom', () => {
    const placements = getMarkerPlacements(pins, 8);

    expect(placements.get('one')?.coordinate).toEqual(placements.get('two')?.coordinate);
    expect(placements.get('one')?.offset).not.toEqual(placements.get('two')?.offset);
    expect(placements.get('far')?.coordinate).toEqual(pins[2].coordinate);
  });

  it('preserves exact point positions when zoomed in', () => {
    const placements = getMarkerPlacements(pins, 12);

    expect(placements.get('one')).toEqual({ coordinate: pins[0].coordinate, offset: [0, 0] });
    expect(placements.get('two')).toEqual({ coordinate: pins[1].coordinate, offset: [0, 0] });
  });
});
