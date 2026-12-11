import { describe, expect, it } from 'vitest';
import {
  BUILTIN_US_STATES,
  BUILTIN_WORLD_COUNTRIES,
  computeGeoMapLayout,
  findPlacedGeoRegion,
  projectGeoCoord,
} from '../src/geo-map.js';
import {
  DEFAULT_GEO_ZOOM,
  clampGeoZoomState,
  computeGeoZoomForRegion,
  panGeoZoomState,
  zoomGeoAroundPoint,
} from '../src/geo-zoom.js';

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

  it('supports us-states (50 states + DC) and world-countries ISO-2/ISO-3 presets', () => {
    expect(BUILTIN_US_STATES).toHaveLength(51);
    const statesLayout = computeGeoMapLayout(
      [
        { state: 'CA', rev: 900 },
        { state: 'US-TX', rev: 700 },
        { state: 'New York', rev: 820 },
      ],
      { geoMap: { mode: 'choropleth', map: 'us-states', regionField: 'state', valueField: 'rev' } },
      640,
      360
    );
    expect(statesLayout.regions).toHaveLength(51);
    expect(findPlacedGeoRegion(statesLayout.regions, 'ca')?.matched).toBe(true);
    expect(findPlacedGeoRegion(statesLayout.regions, 'TX')?.matched).toBe(true);
    expect(findPlacedGeoRegion(statesLayout.regions, 'NY')?.value).toBe(820);

    expect(BUILTIN_WORLD_COUNTRIES.length).toBeGreaterThanOrEqual(45);
    const countriesLayout = computeGeoMapLayout(
      [
        { country: 'USA', value: 1200 },
        { country: 'DE', value: 640 },
        { country: 'United Kingdom', value: 590 },
      ],
      { geoMap: { mode: 'choropleth', map: 'world-countries', regionField: 'country', valueField: 'value' } },
      640,
      360
    );
    expect(findPlacedGeoRegion(countriesLayout.regions, 'US')?.value).toBe(1200);
    expect(findPlacedGeoRegion(countriesLayout.regions, 'DEU')?.value).toBe(640);
    expect(findPlacedGeoRegion(countriesLayout.regions, 'GBR')?.value).toBe(590);
  });

  it('computes clamped zoom, cursor-anchored zoom, pan, and region focus transforms', () => {
    const layout = computeGeoMapLayout(
      [{ state: 'CA', rev: 500 }],
      { geoMap: { map: 'us-states', regionField: 'state', valueField: 'rev' } },
      600,
      340
    );
    const ca = findPlacedGeoRegion(layout.regions, 'CA')!;
    const zoomed = zoomGeoAroundPoint(DEFAULT_GEO_ZOOM, 2, 300, 170, 600, 340, 1, 8);
    expect(zoomed.scale).toBe(2);

    const panned = panGeoZoomState(zoomed, 40, -25, 600, 340, 1, 8);
    expect(panned.translateX).not.toBe(zoomed.translateX);

    const resetClamp = clampGeoZoomState({ scale: 0.5, translateX: 99, translateY: -99 }, 600, 340, 1, 8);
    expect(resetClamp.scale).toBe(1);
    expect(resetClamp.translateX).toBe(0);

    const focused = computeGeoZoomForRegion(ca, layout.plotBox, 8);
    expect(focused.focusedRegionId).toBe('CA');
    expect(focused.scale).toBeGreaterThan(1.2);
  });
});
