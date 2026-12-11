import { PallattuChart, type ChartOptions } from '@pallattu/charts';

export function mountAdvancedChartDemos(): void {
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
    const modeSel = document.getElementById('geomap-mode') as HTMLSelectElement | null;
    const labelsChk = document.getElementById('geomap-labels') as HTMLInputElement | null;
    const statusEl = document.getElementById('geomap-status');
    const summaryEl = document.getElementById('geomap-summary');

    const choroplethData = [
      { region: 'North America', revenue: 1420000 },
      { region: 'Europe', revenue: 980000 },
      { region: 'Asia', revenue: 1140000 },
      { region: 'South America', revenue: 430000 },
      { region: 'Africa', revenue: 290000 },
      { region: 'Oceania', revenue: 510000 },
      { region: 'Antarctica', revenue: 12000 },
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

    const buildGeoOpts = (): ChartOptions => {
      const mode = modeSel?.value === 'points' ? 'points' : 'choropleth';
      const showLabels = labelsChk ? labelsChk.checked : mode === 'choropleth';
      return {
        type: 'geoMap',
        data: mode === 'points' ? pointData : choroplethData,
        valueFormat: 'currency',
        selectedCategory: selectedGeo,
        geoMap: {
          mode,
          map: 'world',
          projection: 'equirectangular',
          regionField: 'region',
          labelField: mode === 'points' ? 'city' : 'region',
          valueField: 'revenue',
          colorScale: 'sequential',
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
              : mode === 'points'
                ? '5 plotted hubs (1 row missing valid lat/lon flagged in diagnostics).'
                : '6 matched world regions (1 unmatched key "Antarctica" flagged in diagnostics).';
          }
        },
      };
    };

    const geoChart = new PallattuChart(geoHost, buildGeoOpts());
    const syncGeoUi = () => {
      selectedGeo = undefined;
      const mode = modeSel?.value === 'points' ? 'points' : 'choropleth';
      if (statusEl) {
        statusEl.textContent = mode === 'points' ? '5 hubs · 1 missing coords' : '6 regions · 1 unmatched';
      }
      if (summaryEl) {
        summaryEl.textContent =
          mode === 'points'
            ? '5 plotted hubs (1 row missing valid lat/lon flagged in diagnostics).'
            : '6 matched world regions (1 unmatched key "Antarctica" flagged in diagnostics).';
      }
      geoChart.update(buildGeoOpts());
    };
    modeSel?.addEventListener('change', syncGeoUi);
    labelsChk?.addEventListener('change', () => geoChart.update(buildGeoOpts()));
    document.getElementById('btn-export-geomap-svg')?.addEventListener('click', () => {
      geoChart.downloadSvg('geographic-revenue-map.svg');
    });
    document.getElementById('btn-export-geomap-png')?.addEventListener('click', () => {
      void geoChart.downloadPng('geographic-revenue-map.png');
    });
  }
}
