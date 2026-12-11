import {
  PallattuChart,
  type ChartOptions,
  type ChartRendererMode,
  type GeoMapPreset,
} from '@pallattu/charts';

function mountCanvasHighDensityDemo(): void {
  const host = document.getElementById('standalone-canvas-plot');
  if (!host) return;

  const typeSel = document.getElementById('canvas-demo-type') as HTMLSelectElement | null;
  const rendererSel = document.getElementById('canvas-demo-renderer') as HTMLSelectElement | null;
  const statusEl = document.getElementById('canvas-demo-status');

  const denseSeriesRows = Array.from({ length: 100_000 }, (_, i) => ({
    x: i * 0.05,
    signal: Math.round((Math.sin(i * 0.008) * 42 + ((i % 97) - 48) * 0.65 + 100) * 100) / 100,
    baseline: Math.round((Math.cos(i * 0.004) * 28 + 98) * 100) / 100,
  }));
  const heatRows: Array<{ x: string; y: string; value: number }> = [];
  for (let xi = 0; xi < 100; xi++) {
    for (let yi = 0; yi < 100; yi++) {
      heatRows.push({
        x: `C${xi}`,
        y: `R${yi}`,
        value: Math.round((Math.sin(xi * 0.14) * Math.cos(yi * 0.14) + 1) * 50),
      });
    }
  }

  let selectedCount = 0;
  let lastRenderMs = 1;

  const updateStatus = (t0?: number): void => {
    const meta = canvasChart.getRenderMeta();
    const svgNodes = host.querySelectorAll('svg *').length;
    if (typeof t0 === 'number') {
      lastRenderMs = Math.max(1, Math.round(performance.now() - t0));
    }
    const selNote = selectedCount > 0 ? ` | ${selectedCount.toLocaleString()} selected` : '';
    if (statusEl) {
      statusEl.textContent = `${meta.renderer ?? 'svg'} | ${meta.renderedCount.toLocaleString()} pts | ${svgNodes} SVG nodes | ${lastRenderMs} ms${selNote}`;
    }
  };

  const buildOptions = (): { opts: ChartOptions; t0: number } => {
    const type = (typeSel?.value as 'scatter' | 'line' | 'heatmap') || 'scatter';
    const renderer = (rendererSel?.value as ChartRendererMode) || 'canvas';
    const t0 = performance.now();
    if (type === 'heatmap') {
      return {
        t0,
        opts: {
          type: 'heatmap',
          renderer,
          canvasThreshold: 5000,
          xField: 'x',
          yField: 'y',
          valueField: 'value',
          data: renderer === 'svg' ? heatRows.slice(0, 900) : heatRows,
        },
      };
    }
    return {
      t0,
      opts: {
        type,
        renderer,
        canvasThreshold: 5000,
        interactiveZoom: true,
        showZoomControls: true,
        pointSelection: { enabled: true, mode: 'both' },
        xField: 'x',
        series: [
          { key: 'signal', label: 'Sensor A', color: '#2563eb' },
          ...(type === 'line' ? [{ key: 'baseline', label: 'Baseline', color: '#10b981' }] : []),
        ],
        data: renderer === 'svg' ? denseSeriesRows.slice(0, 2000) : denseSeriesRows,
        showLegend: true,
        onPointSelectionChange: (ev) => {
          selectedCount = ev.count;
          updateStatus();
        },
      },
    };
  };

  const initial = buildOptions();
  const canvasChart = new PallattuChart(host, initial.opts);
  updateStatus(initial.t0);

  const rerender = (): void => {
    selectedCount = 0;
    const next = buildOptions();
    canvasChart.update(next.opts);
    updateStatus(next.t0);
  };
  typeSel?.addEventListener('change', rerender);
  rendererSel?.addEventListener('change', rerender);

  document.getElementById('btn-canvas-reset')?.addEventListener('click', () => {
    canvasChart.resetZoom();
    canvasChart.clearSelection();
    selectedCount = 0;
    updateStatus();
  });

  document.getElementById('btn-canvas-export-svg')?.addEventListener('click', () => {
    canvasChart.downloadSvg('high-density-canvas.svg');
  });
  document.getElementById('btn-canvas-export-png')?.addEventListener('click', () => {
    void canvasChart.downloadPng('high-density-canvas.png');
  });
}

export function mountAdvancedChartDemos(): void {
  mountCanvasHighDensityDemo();
  const sankeyHost = document.getElementById('standalone-sankey');
  if (sankeyHost) {
    const showValuesChk = document.getElementById('sankey-show-values') as HTMLInputElement | null;
    const statusEl = document.getElementById('sankey-status');
    const summaryEl = document.getElementById('sankey-summary');
    const sankeyData = [
      { source: 'Organic', target: 'Enterprise', value: 420 },
      { source: 'Organic', target: 'Pro', value: 640 },
      { source: 'Paid', target: 'Enterprise', value: 280 },
      { source: 'Paid', target: 'Pro', value: 390 },
      { source: 'Paid', target: 'Starter', value: 310 },
      { source: 'Partner', target: 'Enterprise', value: 360 },
      { source: 'Enterprise', target: 'Renewed', value: 950 },
      { source: 'Enterprise', target: 'Churned', value: 110 },
      { source: 'Pro', target: 'Renewed', value: 860 },
      { source: 'Pro', target: 'Churned', value: 170 },
      { source: 'Starter', target: 'Renewed', value: 180 },
      { source: 'Starter', target: 'Churned', value: 130 },
    ];
    let selectedNode: string | undefined;

    const buildOpts = (): ChartOptions => ({
      type: 'sankey',
      data: sankeyData,
      xField: 'source',
      yField: 'value',
      valueFormat: 'compact',
      selectedCategory: selectedNode,
      sankey: {
        sourceField: 'source',
        targetField: 'target',
        valueField: 'value',
        showValues: showValuesChk ? showValuesChk.checked : true,
        linkOpacity: 0.44,
      },
      onSelect: (ev) => {
        selectedNode = ev.value !== undefined ? String(ev.value) : undefined;
        sankeyChart.update(buildOpts());
        if (summaryEl) {
          summaryEl.textContent = selectedNode
            ? `Selected stage flow: ${selectedNode}${ev.seriesKey ? ` -> ${String(ev.seriesKey)}` : ''}. Click again to clear.`
            : 'Click any ribbon or node to highlight downstream/upstream conversion paths.';
        }
        if (statusEl) {
          statusEl.textContent = selectedNode ? `Filter: ${selectedNode}` : '3 stages · 12 flows';
        }
      },
    });

    const sankeyChart = new PallattuChart(sankeyHost, buildOpts());
    showValuesChk?.addEventListener('change', () => sankeyChart.update(buildOpts()));
    document.getElementById('btn-export-sankey-svg')?.addEventListener('click', () => {
      sankeyChart.downloadSvg('sankey-conversion-flow.svg');
    });
    document.getElementById('btn-export-sankey-png')?.addEventListener('click', () => {
      void sankeyChart.downloadPng('sankey-conversion-flow.png');
    });
  }

  const geoHost = document.getElementById('standalone-geo-map');
  if (geoHost) {
    const presetSel = document.getElementById('geomap-preset') as HTMLSelectElement | null;
    const modeSel = document.getElementById('geomap-mode') as HTMLSelectElement | null;
    const labelsChk = document.getElementById('geomap-labels') as HTMLInputElement | null;
    const statusEl = document.getElementById('geomap-status');
    const summaryEl = document.getElementById('geomap-summary');

    const worldData = [
      { region: 'North America', revenue: 1420000 },
      { region: 'Europe', revenue: 980000 },
      { region: 'Asia', revenue: 1140000 },
      { region: 'South America', revenue: 430000 },
      { region: 'Africa', revenue: 290000 },
      { region: 'Oceania', revenue: 510000 },
      { region: 'Antarctica', revenue: 12000 },
    ];

    const worldCountriesData = [
      { region: 'US', revenue: 1420000 },
      { region: 'CA', revenue: 410000 },
      { region: 'GB', revenue: 590000 },
      { region: 'DE', revenue: 640000 },
      { region: 'FR', revenue: 480000 },
      { region: 'JP', revenue: 720000 },
      { region: 'IN', revenue: 560000 },
      { region: 'BR', revenue: 390000 },
      { region: 'AU', revenue: 440000 },
      { region: 'SG', revenue: 310000 },
    ];

    const usStatesData = [
      { region: 'CA', revenue: 940000 },
      { region: 'TX', revenue: 760000 },
      { region: 'NY', revenue: 820000 },
      { region: 'FL', revenue: 540000 },
      { region: 'WA', revenue: 490000 },
      { region: 'IL', revenue: 450000 },
      { region: 'MA', revenue: 410000 },
      { region: 'CO', revenue: 350000 },
      { region: 'GA', revenue: 380000 },
      { region: 'VA', revenue: 330000 },
    ];

    const usRegionsData = [
      { region: 'West', revenue: 1480000 },
      { region: 'Northeast', revenue: 1240000 },
      { region: 'South', revenue: 1190000 },
      { region: 'Midwest', revenue: 890000 },
    ];

    const pointData = [
      { city: 'New York', lat: 40.71, lon: -74.0, revenue: 920000 },
      { city: 'London', lat: 51.5, lon: -0.12, revenue: 680000 },
      { city: 'Tokyo', lat: 35.68, lon: 139.69, revenue: 740000 },
      { city: 'Sao Paulo', lat: -23.55, lon: -46.63, revenue: 390000 },
      { city: 'Sydney', lat: -33.86, lon: 151.2, revenue: 440000 },
      { city: 'Ungeocoded Hub', lat: null, lon: null, revenue: 150000 },
    ];

    let selectedGeo: string | undefined;

    const resolveDatasetForPreset = (preset: GeoMapPreset) => {
      if (preset === 'us-states') return usStatesData;
      if (preset === 'world-countries') return worldCountriesData;
      if (preset === 'us-regions') return usRegionsData;
      return worldData;
    };

    const defaultSummary = (mode: 'choropleth' | 'points', preset: GeoMapPreset) => {
      if (mode === 'points') {
        return '5 plotted hubs (1 row missing valid lat/lon flagged in diagnostics). Use +/-/Reset or wheel/arrows to pan and zoom.';
      }
      if (preset === 'us-states') {
        return '10 matched US states across 51 built-in state polygons (50 states + DC). Click any state to zoom and select.';
      }
      if (preset === 'world-countries') {
        return '10 matched ISO-2 countries across built-in world country outlines. Click any country to zoom and select.';
      }
      if (preset === 'us-regions') {
        return '4 matched US regions. Use zoom controls or click a region to zoom.';
      }
      return '6 matched world regions (1 unmatched key "Antarctica" flagged in diagnostics).';
    };

    const buildGeoOpts = (): ChartOptions => {
      const preset = (presetSel?.value || 'world') as GeoMapPreset;
      const mode = modeSel?.value === 'points' ? 'points' : 'choropleth';
      const showLabels = labelsChk ? labelsChk.checked : mode === 'choropleth';
      return {
        type: 'geoMap',
        data: mode === 'points' ? pointData : resolveDatasetForPreset(preset),
        valueFormat: 'currency',
        selectedCategory: selectedGeo,
        geoMap: {
          mode,
          map: preset,
          projection: 'equirectangular',
          regionField: 'region',
          labelField: mode === 'points' ? 'city' : 'region',
          valueField: 'revenue',
          colorScale: 'sequential',
          interactiveZoom: true,
          zoomOnSelect: mode === 'choropleth',
          showLegend: true,
          showLabels,
          showDiagnostics: true,
        },
        onSelect: (ev) => {
          selectedGeo = ev.value !== undefined ? String(ev.value) : undefined;
          geoChart.update(buildGeoOpts());
          if (summaryEl) {
            summaryEl.textContent = selectedGeo
              ? `Selected ${mode === 'points' ? 'hub' : 'region'}: ${selectedGeo}.`
              : defaultSummary(mode, preset);
          }
        },
      };
    };

    const geoChart = new PallattuChart(geoHost, buildGeoOpts());
    const syncGeoUi = (resetZoom = false) => {
      selectedGeo = undefined;
      if (resetZoom) geoChart.resetGeoZoom();
      const preset = (presetSel?.value || 'world') as GeoMapPreset;
      const mode = modeSel?.value === 'points' ? 'points' : 'choropleth';
      if (statusEl) {
        statusEl.textContent =
          mode === 'points'
            ? '5 hubs · 1 missing coords'
            : preset === 'us-states'
              ? '51 US states · zoom enabled'
              : preset === 'world-countries'
                ? '54 ISO-2 countries · zoom enabled'
                : preset === 'us-regions'
                  ? '4 US regions'
                  : '6 regions · 1 unmatched';
      }
      if (summaryEl) {
        summaryEl.textContent = defaultSummary(mode, preset);
      }
      geoChart.update(buildGeoOpts());
    };
    presetSel?.addEventListener('change', () => syncGeoUi(true));
    modeSel?.addEventListener('change', () => syncGeoUi(false));
    labelsChk?.addEventListener('change', () => geoChart.update(buildGeoOpts()));
    document.getElementById('btn-export-geomap-svg')?.addEventListener('click', () => {
      geoChart.downloadSvg('geographic-revenue-map.svg');
    });
    document.getElementById('btn-export-geomap-png')?.addEventListener('click', () => {
      void geoChart.downloadPng('geographic-revenue-map.png');
    });
  }
}
