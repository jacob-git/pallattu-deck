import type {
  ChartDatum,
  ChartGeoMapOptions,
  ChartOptions,
  GeoMapMode,
  GeoMapPreset,
  GeoMapProjection,
  GeoMapRegionFeature,
} from './types.js';

export interface GeoPlacedRegion {
  id: string;
  name: string;
  pathD: string;
  centroidX: number;
  centroidY: number;
  fill: string;
  value: number | null;
  matched: boolean;
  records: ChartDatum[];
}

export interface GeoPlacedPoint {
  label: string;
  lat: number;
  lon: number;
  x: number;
  y: number;
  radius: number;
  value: number;
  color: string;
  record: ChartDatum;
}

export interface GeoMapLayoutResult {
  mode: GeoMapMode;
  projection: GeoMapProjection;
  regions: GeoPlacedRegion[];
  points: GeoPlacedPoint[];
  unmatchedKeys: string[];
  unmatchedRowCount: number;
  missingCoordCount: number;
  domain: [number, number];
  legendStops: string[];
}

export const BUILTIN_WORLD_REGIONS: GeoMapRegionFeature[] = [
  {
    id: 'North America',
    name: 'North America',
    aliases: ['NA', 'US', 'USA', 'United States', 'Canada', 'Mexico', 'NAMER'],
    polygons: [[[-165, 70], [-55, 70], [-52, 47], [-80, 25], [-98, 16], [-115, 32], [-145, 58], [-165, 70]]],
  },
  {
    id: 'South America',
    name: 'South America',
    aliases: ['SA', 'LATAM', 'Brazil', 'Argentina', 'Chile', 'Colombia'],
    polygons: [[[-80, 12], [-35, -5], [-40, -24], [-66, -54], [-76, -45], [-81, -4], [-80, 12]]],
  },
  {
    id: 'Europe',
    name: 'Europe',
    aliases: ['EU', 'EMEA', 'UK', 'Germany', 'France', 'Spain', 'Italy', 'Western Europe'],
    polygons: [[[-10, 36], [42, 36], [48, 68], [22, 71], [-8, 59], [-10, 36]]],
  },
  {
    id: 'Africa',
    name: 'Africa',
    aliases: ['AF', 'MEA', 'South Africa', 'Nigeria', 'Egypt', 'Kenya'],
    polygons: [[[-17, 35], [40, 31], [51, 12], [32, -34], [14, -28], [6, 4], [-17, 15], [-17, 35]]],
  },
  {
    id: 'Asia',
    name: 'Asia',
    aliases: ['AS', 'APAC', 'China', 'India', 'Japan', 'Singapore', 'East Asia'],
    polygons: [[[42, 70], [168, 66], [145, 22], [104, 2], [75, 8], [48, 28], [42, 70]]],
  },
  {
    id: 'Oceania',
    name: 'Oceania',
    aliases: ['OC', 'ANZ', 'Australia', 'New Zealand'],
    polygons: [[[112, -12], [156, -12], [176, -46], [138, -42], [112, -32], [112, -12]]],
  },
];

export const BUILTIN_US_REGIONS: GeoMapRegionFeature[] = [
  {
    id: 'West',
    name: 'West',
    aliases: ['W', 'US-W', 'Pacific', 'Mountain'],
    polygons: [[[-125, 49], [-104, 49], [-104, 31], [-117, 32], [-125, 41], [-125, 49]]],
  },
  {
    id: 'Midwest',
    name: 'Midwest',
    aliases: ['MW', 'US-MW', 'Central'],
    polygons: [[[-104, 49], [-82, 47], [-84, 37], [-95, 36], [-104, 37], [-104, 49]]],
  },
  {
    id: 'South',
    name: 'South',
    aliases: ['S', 'US-S', 'Southeast', 'Southwest'],
    polygons: [[[-104, 37], [-75, 39], [-80, 25], [-98, 26], [-104, 31], [-104, 37]]],
  },
  {
    id: 'Northeast',
    name: 'Northeast',
    aliases: ['NE', 'US-NE', 'New England', 'Mid-Atlantic'],
    polygons: [[[-82, 45], [-67, 47], [-70, 41], [-75, 39], [-82, 40], [-82, 45]]],
  },
];

function mercatorY(lat: number): number {
  const clamped = Math.max(-85, Math.min(85, lat));
  const rad = (clamped * Math.PI) / 180;
  return Math.log(Math.tan(Math.PI / 4 + rad / 2));
}

function interpolateHexColor(hexA: string, hexB: string, t: number): string {
  const cleanA = hexA.replace('#', '');
  const cleanB = hexB.replace('#', '');
  if (cleanA.length !== 6 || cleanB.length !== 6) return hexB;
  const r1 = parseInt(cleanA.slice(0, 2), 16);
  const g1 = parseInt(cleanA.slice(2, 4), 16);
  const b1 = parseInt(cleanA.slice(4, 6), 16);
  const r2 = parseInt(cleanB.slice(0, 2), 16);
  const g2 = parseInt(cleanB.slice(2, 4), 16);
  const b2 = parseInt(cleanB.slice(4, 6), 16);
  const clampT = Math.max(0, Math.min(1, t));
  const r = Math.round(r1 + (r2 - r1) * clampT);
  const g = Math.round(g1 + (g2 - g1) * clampT);
  const b = Math.round(b1 + (b2 - b1) * clampT);
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
}

function resolveColorStops(scale: ChartGeoMapOptions['colorScale']): string[] {
  if (Array.isArray(scale) && scale.length >= 2) return scale;
  if (scale === 'diverging') return ['#dc2626', '#f8fafc', '#2563eb'];
  return ['#dbeafe', '#1d4ed8'];
}

function sampleColorScale(stops: string[], ratio: number): string {
  const t = Math.max(0, Math.min(1, ratio));
  if (stops.length === 2) return interpolateHexColor(stops[0]!, stops[1]!, t);
  if (t <= 0.5) return interpolateHexColor(stops[0]!, stops[1]!, t * 2);
  return interpolateHexColor(stops[1]!, stops[2]!, (t - 0.5) * 2);
}

/** Projects a [lon, lat] pair into pixel coordinates within box using the requested projection. */
export function projectGeoCoord(
  lon: number,
  lat: number,
  bounds: { minLon: number; maxLon: number; minY: number; maxY: number },
  box: { x: number; y: number; width: number; height: number },
  projection: GeoMapProjection
): [number, number] {
  const rawY = projection === 'mercator' ? mercatorY(lat) : lat;
  const lonSpan = Math.max(1e-6, bounds.maxLon - bounds.minLon);
  const ySpan = Math.max(1e-6, bounds.maxY - bounds.minY);
  const scale = Math.min(box.width / lonSpan, box.height / ySpan);
  const drawnW = lonSpan * scale;
  const drawnH = ySpan * scale;
  const offX = box.x + (box.width - drawnW) / 2;
  const offY = box.y + (box.height - drawnH) / 2;
  return [
    offX + (lon - bounds.minLon) * scale,
    offY + (bounds.maxY - rawY) * scale,
  ];
}

export function resolveGeoFeatures(preset: GeoMapPreset, customRegions?: GeoMapRegionFeature[]): GeoMapRegionFeature[] {
  if (preset === 'custom') return customRegions ?? [];
  const base = preset === 'us-regions' ? BUILTIN_US_REGIONS : BUILTIN_WORLD_REGIONS;
  return customRegions && customRegions.length > 0 ? [...base, ...customRegions] : base;
}

/** Computes region paths, point markers, scales, and diagnostic counts for a geoMap chart. */
export function computeGeoMapLayout(
  data: ChartDatum[],
  options: Pick<ChartOptions, 'xField' | 'yField' | 'valueField' | 'sizeField'> & {
    geoMap?: ChartGeoMapOptions;
  },
  width: number,
  height: number
): GeoMapLayoutResult {
  const gOpts = options.geoMap ?? {};
  const mode: GeoMapMode = gOpts.mode ?? 'choropleth';
  const preset: GeoMapPreset = gOpts.map ?? (gOpts.regions?.length ? 'custom' : 'world');
  const projection: GeoMapProjection = gOpts.projection ?? 'equirectangular';
  const regionField = gOpts.regionField ?? options.xField ?? 'region';
  const latField = gOpts.latField ?? 'lat';
  const lonField = gOpts.lonField ?? 'lon';
  const valueField = gOpts.valueField ?? options.yField ?? options.valueField ?? 'value';
  const sizeField = gOpts.sizeField ?? options.sizeField ?? valueField;
  const labelField = gOpts.labelField ?? regionField;

  const features = resolveGeoFeatures(preset, gOpts.regions);
  let minLon = Infinity;
  let maxLon = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;

  for (const feat of features) {
    for (const poly of feat.polygons) {
      for (const [lon, lat] of poly) {
        if (lon < minLon) minLon = lon;
        if (lon > maxLon) maxLon = lon;
        const y = projection === 'mercator' ? mercatorY(lat) : lat;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (!Number.isFinite(minLon)) {
    minLon = -180;
    maxLon = 180;
    minY = projection === 'mercator' ? mercatorY(-60) : -60;
    maxY = projection === 'mercator' ? mercatorY(75) : 75;
  }

  const bounds = { minLon, maxLon, minY, maxY };
  const showLegend = gOpts.showLegend !== false;
  const box = {
    x: 12,
    y: 12,
    width: Math.max(80, width - 24),
    height: Math.max(60, height - (showLegend ? 54 : 28)),
  };

  // Build alias lookup map
  const featureByKey = new Map<string, GeoMapRegionFeature>();
  for (const feat of features) {
    featureByKey.set(feat.id.toLowerCase(), feat);
    featureByKey.set(feat.name.toLowerCase(), feat);
    for (const alias of feat.aliases ?? []) {
      featureByKey.set(alias.toLowerCase(), feat);
    }
  }

  const regionValues = new Map<string, { value: number; records: ChartDatum[] }>();
  const unmatchedKeysSet = new Set<string>();
  let unmatchedRowCount = 0;

  if (mode === 'choropleth') {
    for (const row of data) {
      const rawKey = String(row[regionField] ?? '').trim();
      const feat = rawKey ? featureByKey.get(rawKey.toLowerCase()) : undefined;
      if (!feat) {
        unmatchedRowCount += 1;
        if (rawKey) unmatchedKeysSet.add(rawKey);
        continue;
      }
      const val = Number(row[valueField]);
      const addVal = Number.isFinite(val) ? val : 1;
      const prev = regionValues.get(feat.id);
      if (prev) {
        prev.value += addVal;
        prev.records.push(row);
      } else {
        regionValues.set(feat.id, { value: addVal, records: [row] });
      }
    }
  }

  const matchedVals = Array.from(regionValues.values()).map((r) => r.value);
  const stops = resolveColorStops(gOpts.colorScale);
  const emptyColor = gOpts.emptyColor ?? 'var(--pd-surface-subtle, #f1f5f9)';

  let minDom = gOpts.colorDomain?.[0] ?? (matchedVals.length > 0 ? Math.min(...matchedVals) : 0);
  let maxDom = gOpts.colorDomain?.[1] ?? (matchedVals.length > 0 ? Math.max(...matchedVals) : 100);
  if (minDom === maxDom) {
    minDom = minDom > 0 ? 0 : minDom - 1;
    maxDom = maxDom === 0 ? 1 : maxDom;
  }

  const regions: GeoPlacedRegion[] = features.map((feat) => {
    const pathParts: string[] = [];
    let sumX = 0;
    let sumY = 0;
    let ptCount = 0;
    for (const poly of feat.polygons) {
      if (poly.length === 0) continue;
      const coords = poly.map(([lon, lat]) => projectGeoCoord(lon, lat, bounds, box, projection));
      coords.forEach(([px, py]) => {
        sumX += px;
        sumY += py;
        ptCount += 1;
      });
      pathParts.push(
        `M ${coords[0]![0].toFixed(2)} ${coords[0]![1].toFixed(2)} ` +
          coords
            .slice(1)
            .map(([px, py]) => `L ${px.toFixed(2)} ${py.toFixed(2)}`)
            .join(' ') +
          ' Z'
      );
    }

    const match = regionValues.get(feat.id);
    const val = match ? match.value : null;
    const fill =
      val !== null
        ? sampleColorScale(stops, (val - minDom) / Math.max(1e-9, maxDom - minDom))
        : emptyColor;

    return {
      id: feat.id,
      name: feat.name,
      pathD: pathParts.join(' '),
      centroidX: ptCount > 0 ? sumX / ptCount : box.x + box.width / 2,
      centroidY: ptCount > 0 ? sumY / ptCount : box.y + box.height / 2,
      fill,
      value: val,
      matched: Boolean(match),
      records: match?.records ?? [],
    };
  });

  // Points mode parsing & scaling
  const points: GeoPlacedPoint[] = [];
  let missingCoordCount = 0;
  if (mode === 'points') {
    const validRows: Array<{
      row: ChartDatum;
      lat: number;
      lon: number;
      value: number;
      sizeVal: number;
      label: string;
    }> = [];
    for (const row of data) {
      const lat = typeof row[latField] === 'number' ? row[latField] : Number(row[latField]);
      const lon = typeof row[lonField] === 'number' ? row[lonField] : Number(row[lonField]);
      if (
        row[latField] === null ||
        row[latField] === undefined ||
        row[latField] === '' ||
        row[lonField] === null ||
        row[lonField] === undefined ||
        row[lonField] === '' ||
        !Number.isFinite(lat) ||
        !Number.isFinite(lon) ||
        lat < -90 ||
        lat > 90 ||
        lon < -180 ||
        lon > 180
      ) {
        missingCoordCount += 1;
        continue;
      }
      const rawV = Number(row[valueField]);
      const rawS = Number(row[sizeField]);
      const value = Number.isFinite(rawV) ? rawV : 1;
      const sizeVal = Number.isFinite(rawS) ? rawS : value;
      const label = String(row[labelField] ?? `${lat.toFixed(1)}, ${lon.toFixed(1)}`);
      validRows.push({ row, lat, lon, value, sizeVal, label });
    }
    const minS = validRows.length > 0 ? Math.min(...validRows.map((v) => v.sizeVal)) : 0;
    const maxS = validRows.length > 0 ? Math.max(...validRows.map((v) => v.sizeVal)) : 1;
    const minR = Math.max(2, gOpts.minPointRadius ?? 5);
    const maxR = Math.max(minR, gOpts.maxPointRadius ?? 18);
    if (validRows.length > 0) {
      minDom = Math.min(...validRows.map((v) => v.value));
      maxDom = Math.max(...validRows.map((v) => v.value));
    }

    for (const item of validRows) {
      const [px, py] = projectGeoCoord(item.lon, item.lat, bounds, box, projection);
      const t = maxS > minS ? (item.sizeVal - minS) / (maxS - minS) : 0.5;
      const radius = minR + t * (maxR - minR);
      points.push({
        label: item.label,
        lat: item.lat,
        lon: item.lon,
        x: px,
        y: py,
        radius,
        value: item.value,
        color: '#2563eb',
        record: item.row,
      });
    }
  }

  return {
    mode,
    projection,
    regions,
    points,
    unmatchedKeys: Array.from(unmatchedKeysSet),
    unmatchedRowCount,
    missingCoordCount,
    domain: [minDom, maxDom],
    legendStops: stops,
  };
}
