import { describe, expect, it } from 'vitest';
import { coordinateFromLocation } from './data';

describe('coordinateFromLocation', () => {
  it('decodes the live PostGIS EWKB pickup point and still accepts GeoJSON', () => {
    expect(coordinateFromLocation('0101000020E6100000D578E92631882340A01A2FDD24061040')).toEqual({
      longitude: 9.766,
      latitude: 4.006,
    });
    expect(coordinateFromLocation({ type: 'Point', coordinates: [9.694, 4.049] })).toEqual({
      longitude: 9.694,
      latitude: 4.049,
    });
  });
});
