import { describe, expect, it } from 'vitest';
import { normalizeMapStyle, type MapStyleDefinition } from './style-url';

const style: MapStyleDefinition = {
  version: 8,
  glyphs: 'https://example.test/fonts/{fontstack}/{range}.pbf',
  sprite: 'https://example.test/sprite',
  sources: {
    attribution: { type: 'vector', attribution: 'MapTiler & OpenStreetMap' },
    streets: { type: 'vector', tiles: ['https://example.test/tiles/{z}/{x}/{y}.pbf'] },
  },
  layers: [{ id: 'roads', type: 'line', source: 'streets' }],
};

describe('normalizeMapStyle', () => {
  it('removes unused attribution-only sources and keeps tile-backed sources', () => {
    const normalized = normalizeMapStyle(style);

    expect(normalized.sources).not.toHaveProperty('attribution');
    expect(normalized.sources).toHaveProperty('streets');
    expect(normalized.glyphs).toBe(style.glyphs);
    expect(normalized.sprite).toBe(style.sprite);
    expect(style.sources).toHaveProperty('attribution');
  });

  it('fails if a layer references a source without tiles', () => {
    const invalidStyle: MapStyleDefinition = {
      ...style,
      layers: [{ id: 'invalid-layer', type: 'line', source: 'attribution' }],
    };

    expect(() => normalizeMapStyle(invalidStyle)).toThrow('has no tile endpoint');
  });
});
