import { polarToCartesian } from './gauge.js';
import { computeLinearScale, parseNumericOrNull, type LinearScale } from './scales.js';
import type { ChartDatum, ChartOptions, ChartSeries } from './types.js';

export interface RadarAxisSpoke {
  index: number;
  category: unknown;
  label: string;
  angleDeg: number;
  outerX: number;
  outerY: number;
  labelX: number;
  labelY: number;
  textAnchor: 'start' | 'middle' | 'end';
  dominantBaseline: 'auto' | 'middle' | 'hanging';
}

export interface RadarSeriesVertex {
  axisIndex: number;
  category: unknown;
  datum: ChartDatum;
  value: number | null;
  missing: boolean;
  x: number;
  y: number;
}

export interface RadarSeriesPolygon {
  seriesKey: string;
  seriesLabel: string;
  color: string;
  vertices: RadarSeriesVertex[];
  pointsAttr: string;
  hasMissing: boolean;
  segmentPaths: string[];
}

export interface RadarRing {
  level: number;
  value: number;
  radius: number;
  polygonPoints: string;
}

export interface RadarLayoutResult {
  cx: number;
  cy: number;
  radius: number;
  gridShape: 'polygon' | 'circle';
  scale: LinearScale;
  rings: RadarRing[];
  spokes: RadarAxisSpoke[];
  seriesPolygons: RadarSeriesPolygon[];
}

/**
 * Computes zero-DOM radial spokes, concentric grid rings, and series polygon vertices
 * for multi-axis radar/spider charts.
 */
export function computeRadarLayout(
  data: readonly ChartDatum[],
  seriesList: readonly ChartSeries[],
  xField: string,
  width: number,
  height: number,
  options: ChartOptions,
  seriesColorMap: ReadonlyMap<string, string>,
  palette: readonly string[]
): RadarLayoutResult {
  const radarCfg = options.radar;
  const gridShape: 'polygon' | 'circle' = radarCfg?.gridShape === 'circle' ? 'circle' : 'polygon';
  const levels =
    typeof radarCfg?.levels === 'number' && Number.isFinite(radarCfg.levels)
      ? Math.max(2, Math.min(12, Math.round(radarCfg.levels)))
      : 4;

  const cx = width / 2;
  const cy = height / 2 + 2;
  const radius = Math.max(28, Math.min(width - 140, height - 76) / 2);

  let dataMin = Infinity;
  let dataMax = -Infinity;
  for (const row of data) {
    for (const s of seriesList) {
      const v = parseNumericOrNull(row[s.key]);
      if (v === null) continue;
      if (v < dataMin) dataMin = v;
      if (v > dataMax) dataMax = v;
    }
  }
  if (!Number.isFinite(dataMin) || !Number.isFinite(dataMax)) {
    dataMin = 0;
    dataMax = 100;
  }

  const minBound =
    typeof radarCfg?.min === 'number' && Number.isFinite(radarCfg.min)
      ? radarCfg.min
      : Math.min(0, dataMin);
  const maxBound =
    typeof radarCfg?.max === 'number' && Number.isFinite(radarCfg.max)
      ? radarCfg.max
      : undefined;

  const scale = computeLinearScale(minBound, dataMax, levels, {
    min: minBound,
    max: maxBound,
  });

  const axisCount = data.length;
  const spokes: RadarAxisSpoke[] = data.map((row, index) => {
    const angleDeg = -90 + (axisCount > 0 ? (index * 360) / axisCount : 0);
    const outer = polarToCartesian(cx, cy, radius, angleDeg);
    const labelPt = polarToCartesian(cx, cy, radius + 14, angleDeg);
    const cos = Math.cos((angleDeg * Math.PI) / 180);
    const sin = Math.sin((angleDeg * Math.PI) / 180);
    const textAnchor: 'start' | 'middle' | 'end' =
      Math.abs(cos) < 0.2 ? 'middle' : cos > 0 ? 'start' : 'end';
    const dominantBaseline: 'auto' | 'middle' | 'hanging' =
      Math.abs(sin) < 0.25 ? 'middle' : sin > 0 ? 'hanging' : 'auto';
    const category = xField ? row[xField] : index;
    return {
      index,
      category,
      label: String(category ?? ''),
      angleDeg,
      outerX: outer.x,
      outerY: outer.y,
      labelX: labelPt.x,
      labelY: labelPt.y,
      textAnchor,
      dominantBaseline,
    };
  });

  const [domainMin, domainMax] = scale.domain;
  const domainSpan = Math.max(1e-9, domainMax - domainMin);
  const mapRadius = (val: number): number => {
    const ratio = Math.max(0, Math.min(1, (val - domainMin) / domainSpan));
    return ratio * radius;
  };

  const effectiveRings = Array.from(
    { length: levels },
    (_, i) => domainMin + ((i + 1) / levels) * domainSpan
  );

  const rings: RadarRing[] = effectiveRings.map((value, idx) => {
    const r = mapRadius(value);
    const pts = spokes.map((sp) => {
      const p = polarToCartesian(cx, cy, r, sp.angleDeg);
      return `${Math.round(p.x * 100) / 100},${Math.round(p.y * 100) / 100}`;
    });
    return {
      level: idx + 1,
      value,
      radius: r,
      polygonPoints: pts.join(' '),
    };
  });

  const seriesPolygons: RadarSeriesPolygon[] = seriesList.map((series, sIdx) => {
    const color =
      seriesColorMap.get(series.key) ?? series.color ?? palette[sIdx % palette.length] ?? '#2563eb';
    const vertices: RadarSeriesVertex[] = spokes.map((sp, axisIndex) => {
      const row = data[axisIndex]!;
      const parsed = parseNumericOrNull(row[series.key]);
      if (parsed === null) {
        return {
          axisIndex,
          category: sp.category,
          datum: row,
          value: null,
          missing: true,
          x: cx,
          y: cy,
        };
      }
      const r = mapRadius(parsed);
      const pt = polarToCartesian(cx, cy, r, sp.angleDeg);
      return {
        axisIndex,
        category: sp.category,
        datum: row,
        value: parsed,
        missing: false,
        x: pt.x,
        y: pt.y,
      };
    });

    const hasMissing = vertices.some((v) => v.missing);
    const segmentPaths: string[] = [];
    if (hasMissing && vertices.length > 0) {
      const runs: RadarSeriesVertex[][] = [];
      let currentRun: RadarSeriesVertex[] = [];
      for (const v of vertices) {
        if (v.missing) {
          if (currentRun.length > 0) {
            runs.push(currentRun);
            currentRun = [];
          }
        } else {
          currentRun.push(v);
        }
      }
      if (currentRun.length > 0) runs.push(currentRun);
      if (runs.length > 1 && !vertices[0]!.missing && !vertices[vertices.length - 1]!.missing) {
        const last = runs.pop()!;
        runs[0] = [...last, ...runs[0]!];
      }
      for (const run of runs) {
        if (run.length >= 2) {
          const cmds = run.map(
            (pt, idx) =>
              `${idx === 0 ? 'M' : 'L'} ${Math.round(pt.x * 100) / 100} ${Math.round(pt.y * 100) / 100}`
          );
          segmentPaths.push(cmds.join(' '));
        }
      }
    }

    const presentVertices = vertices.filter((v) => !v.missing);
    return {
      seriesKey: series.key,
      seriesLabel: series.label ?? series.key,
      color,
      vertices,
      pointsAttr: presentVertices
        .map((v) => `${Math.round(v.x * 100) / 100},${Math.round(v.y * 100) / 100}`)
        .join(' '),
      hasMissing,
      segmentPaths,
    };
  });

  return {
    cx,
    cy,
    radius,
    gridShape,
    scale,
    rings,
    spokes,
    seriesPolygons,
  };
}
