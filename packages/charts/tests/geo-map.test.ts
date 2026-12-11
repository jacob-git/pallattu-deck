import { describe, expect, it } from 'vitest';
import { computeGeoMapLayout, projectGeoCoord } from '../src/geo-map.js';

describe('computeGeoMapLayout', () => {
  it('aggregates choropleth regions via aliases and tracks unmatched keys', () => {
    const data = [
      { region: 'USA', value: 420 },
      { region: 'EMEA', value: 310 },
      { region: 'Asia', value: 270 },
      { region: 'Antarctica', value: 15 },
    ];

    const layout = computeGeoMapLayout(
      data,
      { geoMap: { mode: 'choropleth', map: 'world', regionField: 'region', valueField: 'value' } },
      640,
      320
    );

    expect(layout.mode).toBe('choropleth');
    const northAmerica = layout.regions.find((r) => r.id === 'North America')!;
    const europe = layout.regions.find((r) => r.id === 'Europe')!;
    expect(northAmerica.matched).toBe(true);
    expect(northAmerica.value).toBe(420);
    expect(europe.matched).toBe(true);
    expect(europe.value).toBe(310);
    expect(layout.unmatchedRowCount).toBe(1);
    expect(layout.unmatchedKeys).toEqual(['Antarctica']);
  });

  it('plots coordinate points with scaled radii and counts missing or invalid coordinates', () => {
    const data = [
      { city: 'New York', lat: 40.71, lon: -74.0, revenue: 900 },
      { city: 'London', lat: 51.5, lon: -0.12, revenue: 300 },
      { city: 'Unknown Hub', lat: null, lon: null, revenue: 150 },
      { city: 'Bad Coord', lat: 140, lon: 10, revenue: 50 },
    ];

    const layout = computeGeoMapLayout(
      data,
      {
        geoMap: {
          mode: 'points',
          map: 'world',
          latField: 'lat',
          lonField: 'lon',
          valueField: 'revenue',
          labelField: 'city',
          minPointRadius: 5,
          maxPointRadius: 17,
        },
      },
      640,
      320
    );

    expect(layout.mode).toBe('points');
    expect(layout.points).toHaveLength(2);
    expect(layout.missingCoordCount).toBe(2);
    const ny = layout.points.find((p) => p.label === 'New York')!;
    const ldn = layout.points.find((p) => p.label === 'London')!;
    expect(ny.radius).toBeCloseTo(17, 2);
    expect(ldn.radius).toBeCloseTo(5, 2);
    expect(ny.x).toBeLessThan(ldn.x);
  });

  it('supports custom polygons and clamps mercator extreme latitudes without NaN', () => {
    const [x, yNorth] = projectGeoCoord(
      0,
      89,
      { minLon: -180, maxLon: 180, minY: -2, maxY: 2 },
      { x: 0, y: 0, width: 400, height: 200 },
      'mercator'
    );
    expect(Number.isFinite(x)).toBe(true);
    expect(Number.isFinite(yNorth)).toBe(true);

    const custom = computeGeoMapLayout(
      [{ zone: 'Z1', val: 80 }],
      {
        geoMap: {
          mode: 'choropleth',
          map: 'custom',
          regionField: 'zone',
          valueField: 'val',
          regions: [
            {
              id: 'Z1',
              name: 'Zone One',
              polygons: [[[0, 0], [10, 0], [10, 10], [0, 10], [0, 0]]],
            },
          ],
        },
      },
      300,
      200
    );
    expect(custom.regions).toHaveLength(1);
    expect(custom.regions[0]!.matched).toBe(true);
    expect(custom.regions[0]!.pathD).toContain('M ');
  });
});
