import type { DocApiRow, DocPage } from './docs-types.js';

interface FrameworkProductMeta {
  prefix: 'studio' | 'table' | 'charts' | 'ingest' | 'schedule' | 'flow' | 'query' | 'diff' | 'forms';
  productTitle: string;
  pkg: string;
  parentTitle: string;
  cssNote?: string;
  reactComponent: string;
  reactSubpath: string;
  reactExample: string;
  vueComponent: string;
  vueSubpath: string;
  vueExample: string;
  angularComponent: string;
  angularSelector: string;
  angularSubpath: string;
  angularExample: string;
  svelteAction: string;
  svelteSubpath: string;
  svelteExample: string;
  wcTag: string;
  wcClass: string;
  wcRegister: string;
  wcEvents: string;
  wcExample: string;
}

const FRAMEWORK_PRODUCTS: FrameworkProductMeta[] = [
  {
    prefix: 'studio',
    productTitle: 'Studio',
    pkg: '@pallattu/deck',
    parentTitle: 'Studio API',
    cssNote: "Import '@pallattu/deck/style.css' once at your application root.",
    reactComponent: 'PallattuDeckView',
    reactSubpath: '@pallattu/react/deck',
    reactExample: `import '@pallattu/deck/style.css';
import { useRef } from 'react';
import { PallattuDeckView } from '@pallattu/react/deck';
import { createDefaultConfig, type PallattuDeck } from '@pallattu/deck';

const config = createDefaultConfig({ id: 'sales', title: 'Sales Overview' });

export function SalesDashboard() {
  const deckRef = useRef<PallattuDeck | null>(null);
  return (
    <PallattuDeckView
      ref={deckRef}
      config={config}
      datasets={[{ id: 'orders', rows: [{ region: 'North', revenue: 42000 }] }]}
      mode="view"
      theme="light"
    />
  );
}`,
    vueComponent: 'PallattuDeckView',
    vueSubpath: '@pallattu/vue/deck',
    vueExample: `<script setup lang="ts">
import '@pallattu/deck/style.css';
import { ref } from 'vue';
import { PallattuDeckView } from '@pallattu/vue/deck';
import { createDefaultConfig } from '@pallattu/deck';

const deckView = ref<InstanceType<typeof PallattuDeckView> | null>(null);
const config = createDefaultConfig({ id: 'sales', title: 'Sales Overview' });
</script>

<template>
  <PallattuDeckView
    ref="deckView"
    :config="config"
    :datasets="[{ id: 'orders', rows: [{ region: 'North', revenue: 42000 }] }]"
    mode="view"
    theme="light"
  />
</template>`,
    angularComponent: 'PallattuDeckComponent',
    angularSelector: '<pallattu-deck-view>',
    angularSubpath: '@pallattu/angular/deck',
    angularExample: `// Also import '@pallattu/deck/style.css' in angular.json styles or styles.css
import { Component, ViewChild } from '@angular/core';
import { PallattuDeckComponent } from '@pallattu/angular/deck';
import { createDefaultConfig } from '@pallattu/deck';

@Component({
  selector: 'app-sales-dashboard',
  standalone: true,
  imports: [PallattuDeckComponent],
  template: '<pallattu-deck-view #deck [config]="config" mode="view" theme="light" />',
})
export class SalesDashboardComponent {
  @ViewChild('deck') deckCmp?: PallattuDeckComponent;
  config = createDefaultConfig({ id: 'sales', title: 'Sales Overview' });
}`,
    svelteAction: 'pallattuDeck',
    svelteSubpath: '@pallattu/svelte/deck',
    svelteExample: `<script lang="ts">
  import '@pallattu/deck/style.css';
  import { createDefaultConfig } from '@pallattu/deck';
  import { pallattuDeck } from '@pallattu/svelte/deck';

  let mode = $state<'view' | 'edit'>('view');
  const config = createDefaultConfig({ id: 'sales', title: 'Sales Overview' });
</script>

<div
  use:pallattuDeck={{
    config,
    datasets: [{ id: 'orders', rows: [{ region: 'North', revenue: 42000 }] }],
    mode,
    theme: 'light',
    onModeChange: (next) => (mode = next),
  }}
></div>`,
    wcTag: 'pallattu-deck',
    wcClass: 'PallattuDeckElement',
    wcRegister: 'registerPallattuDeckElement',
    wcEvents: 'pd-state-change, pd-save, pd-error',
    wcExample: `<pallattu-deck mode="view" theme="light" density="comfortable">
  <script type="application/json">
    { "version": 1, "id": "sales", "title": "Sales Overview", "layout": { "columns": 12, "rowHeight": 72, "gap": 12 }, "widgets": [], "filters": [] }
  </script>
</pallattu-deck>

<script type="module">
  import '@pallattu/deck/style.css';
  import { registerPallattuDeckElement } from '@pallattu/deck';
  registerPallattuDeckElement();
</script>`,
  },
  {
    prefix: 'table',
    productTitle: 'Table',
    pkg: '@pallattu/table',
    parentTitle: 'Table API',
    reactComponent: 'PallattuTableView',
    reactSubpath: '@pallattu/react/table',
    reactExample: `import { useRef } from 'react';
import { PallattuTableView } from '@pallattu/react/table';
import type { PallattuTable } from '@pallattu/table';

export function OrdersGrid({ rows }: { rows: Record<string, unknown>[] }) {
  const tableRef = useRef<PallattuTable | null>(null);
  return (
    <div style={{ height: 420 }}>
      <PallattuTableView ref={tableRef} rows={rows} rowKey="id" searchable columnFilters pinnedTotals />
    </div>
  );
}`,
    vueComponent: 'PallattuTableView',
    vueSubpath: '@pallattu/vue/table',
    vueExample: `<script setup lang="ts">
import { ref } from 'vue';
import { PallattuTableView } from '@pallattu/vue/table';

const tableView = ref<InstanceType<typeof PallattuTableView> | null>(null);
</script>

<template>
  <div style="height: 420px;">
    <PallattuTableView
      ref="tableView"
      :options="{
        rows: [{ id: '1', account: 'Northwind', arr: 142000 }],
        rowKey: 'id',
        searchable: true,
        exportable: true,
      }"
    />
  </div>
</template>`,
    angularComponent: 'PallattuTableComponent',
    angularSelector: '<pallattu-table-view>',
    angularSubpath: '@pallattu/angular/table',
    angularExample: `import { Component, ViewChild } from '@angular/core';
import type { TableOptions } from '@pallattu/table';
import { PallattuTableComponent } from '@pallattu/angular/table';

@Component({
  selector: 'app-orders-grid',
  standalone: true,
  imports: [PallattuTableComponent],
  template: '<div style="height: 420px"><pallattu-table-view #grid [options]="tableOptions" /></div>',
})
export class OrdersGridComponent {
  @ViewChild('grid') gridCmp?: PallattuTableComponent;
  tableOptions: TableOptions = {
    rows: [{ id: '1', account: 'Northwind', arr: 142000 }],
    rowKey: 'id',
    searchable: true,
    exportable: true,
  };
}`,
    svelteAction: 'pallattuTable',
    svelteSubpath: '@pallattu/svelte/table',
    svelteExample: `<script lang="ts">
  import { pallattuTable } from '@pallattu/svelte/table';
  import type { PallattuTable } from '@pallattu/table';

  let grid = $state<PallattuTable | null>(null);
  const rows = [{ id: '1', account: 'Northwind', arr: 142000 }];
</script>

<div
  style="height: 420px;"
  use:pallattuTable={{
    rows,
    rowKey: 'id',
    searchable: true,
    exportable: true,
    onInstance: (inst) => (grid = inst),
  }}
></div>`,
    wcTag: 'pallattu-table',
    wcClass: 'PallattuTableElement',
    wcRegister: 'registerPallattuTableElement',
    wcEvents: 'pt-state-change, pt-sort-change, pt-selection-change, pt-cell-edit, pt-row-click',
    wcExample: `<pallattu-table searchable="true" exportable="true" density="comfortable" style="height: 360px;">
  <script type="application/json">
    { "rows": [{ "id": "1", "account": "Northwind", "arr": 142000 }] }
  </script>
</pallattu-table>

<script type="module">
  import { registerPallattuTableElement } from '@pallattu/table';
  registerPallattuTableElement();
</script>`,
  },
  {
    prefix: 'charts',
    productTitle: 'Charts',
    pkg: '@pallattu/charts',
    parentTitle: 'Charts API',
    reactComponent: 'BarChartView',
    reactSubpath: '@pallattu/react/charts/cartesian',
    reactExample: `// Recommended: import only the chart family you need (@pallattu/react/charts/<family>),
// or use PallattuChartCoreView (@pallattu/react/charts/core) / PallattuChartView (@pallattu/react/charts).
import { useRef } from 'react';
import { BarChartView } from '@pallattu/react/charts/cartesian';
import type { PallattuChartCore } from '@pallattu/charts/core';

export function RevenueChart({ data }: { data: Record<string, unknown>[] }) {
  const chartRef = useRef<PallattuChartCore | null>(null);
  return (
    <div style={{ height: 320 }}>
      <BarChartView ref={chartRef} xField="quarter" yField="revenue" data={data} valueFormat="currency" />
    </div>
  );
}`,
    vueComponent: 'PallattuChartView',
    vueSubpath: '@pallattu/vue/charts',
    vueExample: `<script setup lang="ts">
import { PallattuChartView } from '@pallattu/vue/charts';
</script>

<template>
  <div style="height: 320px;">
    <PallattuChartView
      :options="{
        type: 'bar',
        xField: 'quarter',
        yField: 'revenue',
        valueFormat: 'currency',
        data: [{ quarter: 'Q1', revenue: 42000 }, { quarter: 'Q2', revenue: 58000 }],
      }"
    />
  </div>
</template>`,
    angularComponent: 'PallattuChartComponent',
    angularSelector: '<pallattu-chart-view>',
    angularSubpath: '@pallattu/angular/charts',
    angularExample: `import { Component } from '@angular/core';
import type { ChartOptions } from '@pallattu/charts';
import { PallattuChartComponent } from '@pallattu/angular/charts';

@Component({
  selector: 'app-revenue-chart',
  standalone: true,
  imports: [PallattuChartComponent],
  template: '<div style="height: 320px"><pallattu-chart-view [options]="chartOptions" /></div>',
})
export class RevenueChartComponent {
  chartOptions: ChartOptions = {
    type: 'bar',
    xField: 'quarter',
    yField: 'revenue',
    valueFormat: 'currency',
    data: [{ quarter: 'Q1', revenue: 42000 }, { quarter: 'Q2', revenue: 58000 }],
  };
}`,
    svelteAction: 'pallattuChart',
    svelteSubpath: '@pallattu/svelte/charts',
    svelteExample: `<script lang="ts">
  import { pallattuChart } from '@pallattu/svelte/charts';
</script>

<div
  style="height: 320px;"
  use:pallattuChart={{
    type: 'bar',
    xField: 'quarter',
    yField: 'revenue',
    valueFormat: 'currency',
    data: [{ quarter: 'Q1', revenue: 42000 }, { quarter: 'Q2', revenue: 58000 }],
  }}
></div>`,
    wcTag: 'pallattu-chart',
    wcClass: 'PallattuChartElement',
    wcRegister: 'registerPallattuChartElement',
    wcEvents: 'pc-select, pc-hover, pc-zoom-change',
    wcExample: `<pallattu-chart type="bar" theme="light" style="height: 320px;">
  <script type="application/json">
    { "type": "bar", "xField": "quarter", "yField": "revenue", "data": [{ "quarter": "Q1", "revenue": 42000 }] }
  </script>
</pallattu-chart>

<script type="module">
  import { registerPallattuChartElement } from '@pallattu/charts';
  registerPallattuChartElement();
</script>`,
  },
  {
    prefix: 'ingest',
    productTitle: 'Ingest',
    pkg: '@pallattu/ingest',
    parentTitle: 'Ingest API',
    reactComponent: 'PallattuIngestView',
    reactSubpath: '@pallattu/react/ingest',
    reactExample: `import { useRef } from 'react';
import { PallattuIngestView } from '@pallattu/react/ingest';
import type { IngestSchema, PallattuIngest } from '@pallattu/ingest';

const schema: IngestSchema = {
  fields: [
    { key: 'orderId', label: 'Order ID', type: 'string', required: true, unique: true, aliases: ['Order #'] },
    { key: 'amount', label: 'Amount', type: 'number', required: true, min: 0, aliases: ['Total ($)'] },
  ],
};

export function OrdersImporter() {
  const ingestRef = useRef<PallattuIngest | null>(null);
  return (
    <PallattuIngestView
      ref={ingestRef}
      schema={schema}
      batchSize={200}
      onCommit={async ({ rows, rowIndexes, signal }) => {
        const res = await fetch('/api/orders/import', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ rows, rowIndexes }),
          signal,
        });
        return res.json();
      }}
    />
  );
}`,
    vueComponent: 'PallattuIngestView',
    vueSubpath: '@pallattu/vue/ingest',
    vueExample: `<script setup lang="ts">
import { ref } from 'vue';
import { PallattuIngestView } from '@pallattu/vue/ingest';

const ingestView = ref<InstanceType<typeof PallattuIngestView> | null>(null);
</script>

<template>
  <PallattuIngestView
    ref="ingestView"
    :options="{
      schema: { fields: [{ key: 'orderId', type: 'string', required: true }, { key: 'amount', type: 'number', min: 0 }] },
      batchSize: 200,
    }"
  />
</template>`,
    angularComponent: 'PallattuIngestComponent',
    angularSelector: '<pallattu-ingest-view>',
    angularSubpath: '@pallattu/angular/ingest',
    angularExample: `import { Component, ViewChild } from '@angular/core';
import type { PallattuIngestOptions } from '@pallattu/ingest';
import { PallattuIngestComponent } from '@pallattu/angular/ingest';

@Component({
  selector: 'app-orders-importer',
  standalone: true,
  imports: [PallattuIngestComponent],
  template: '<pallattu-ingest-view #wizard [options]="ingestOptions" />',
})
export class OrdersImporterComponent {
  @ViewChild('wizard') wizardCmp?: PallattuIngestComponent;
  ingestOptions: PallattuIngestOptions = {
    schema: { fields: [{ key: 'orderId', type: 'string', required: true }] },
    batchSize: 200,
  };
}`,
    svelteAction: 'pallattuIngest',
    svelteSubpath: '@pallattu/svelte/ingest',
    svelteExample: `<script lang="ts">
  import { pallattuIngest } from '@pallattu/svelte/ingest';
</script>

<div
  use:pallattuIngest={{
    schema: { fields: [{ key: 'orderId', type: 'string', required: true }] },
    batchSize: 200,
  }}
></div>`,
    wcTag: 'pallattu-ingest',
    wcClass: 'PallattuIngestElement',
    wcRegister: 'registerPallattuIngestElement',
    wcEvents: 'pi-step-change, pi-parse, pi-validation-change, pi-progress, pi-complete, pi-error',
    wcExample: `<pallattu-ingest theme="light" dir="ltr" batch-size="200">
  <script type="application/json">
    { "schema": { "fields": [{ "key": "orderId", "type": "string", "required": true }] } }
  </script>
</pallattu-ingest>

<script type="module">
  import { registerPallattuIngestElement } from '@pallattu/ingest';
  registerPallattuIngestElement();
</script>`,
  },
  {
    prefix: 'schedule',
    productTitle: 'Schedule',
    pkg: '@pallattu/schedule',
    parentTitle: 'Schedule API',
    reactComponent: 'PallattuScheduleView',
    reactSubpath: '@pallattu/react/schedule',
    reactExample: `import { useRef } from 'react';
import { PallattuScheduleView } from '@pallattu/react/schedule';
import type { PallattuSchedule } from '@pallattu/schedule';

export function RoadmapTimeline() {
  const scheduleRef = useRef<PallattuSchedule | null>(null);
  return (
    <div style={{ height: 340 }}>
      <PallattuScheduleView
        ref={scheduleRef}
        zoom="day"
        showCriticalPath
        resources={[{ id: 'r1', label: 'Platform Team' }]}
        tasks={[{ id: 't1', resourceId: 'r1', title: 'API Schema', start: '2026-03-02T00:00:00Z', end: '2026-03-05T00:00:00Z' }]}
      />
    </div>
  );
}`,
    vueComponent: 'PallattuScheduleView',
    vueSubpath: '@pallattu/vue/schedule',
    vueExample: `<script setup lang="ts">
import { ref } from 'vue';
import { PallattuScheduleView } from '@pallattu/vue/schedule';

const scheduleView = ref<InstanceType<typeof PallattuScheduleView> | null>(null);
</script>

<template>
  <div style="height: 340px">
    <PallattuScheduleView
      ref="scheduleView"
      :options="{
        zoom: 'day',
        resources: [{ id: 'r1', label: 'Platform Team' }],
        tasks: [{ id: 't1', resourceId: 'r1', title: 'API Schema', start: '2026-03-02T00:00:00Z', end: '2026-03-05T00:00:00Z' }],
      }"
    />
  </div>
</template>`,
    angularComponent: 'PallattuScheduleComponent',
    angularSelector: '<pallattu-schedule-view>',
    angularSubpath: '@pallattu/angular/schedule',
    angularExample: `import { Component, ViewChild } from '@angular/core';
import type { PallattuScheduleOptions } from '@pallattu/schedule';
import { PallattuScheduleComponent } from '@pallattu/angular/schedule';

@Component({
  selector: 'app-roadmap-timeline',
  standalone: true,
  imports: [PallattuScheduleComponent],
  template: '<div style="height:340px"><pallattu-schedule-view #sched [options]="scheduleOptions" /></div>',
})
export class RoadmapTimelineComponent {
  @ViewChild('sched') scheduleCmp?: PallattuScheduleComponent;
  scheduleOptions: PallattuScheduleOptions = {
    zoom: 'day',
    resources: [{ id: 'r1', label: 'Platform Team' }],
    tasks: [{ id: 't1', resourceId: 'r1', title: 'API Schema', start: '2026-03-02T00:00:00Z', end: '2026-03-05T00:00:00Z' }],
  };
}`,
    svelteAction: 'pallattuSchedule',
    svelteSubpath: '@pallattu/svelte/schedule',
    svelteExample: `<script lang="ts">
  import { pallattuSchedule } from '@pallattu/svelte/schedule';
</script>

<div
  style="height: 340px"
  use:pallattuSchedule={{
    zoom: 'day',
    resources: [{ id: 'r1', label: 'Platform Team' }],
    tasks: [{ id: 't1', resourceId: 'r1', title: 'API Schema', start: '2026-03-02T00:00:00Z', end: '2026-03-05T00:00:00Z' }],
  }}
></div>`,
    wcTag: 'pallattu-schedule',
    wcClass: 'PallattuScheduleElement',
    wcRegister: 'registerPallattuScheduleElement',
    wcEvents: 'ps-task-select, ps-task-change, ps-zoom-change',
    wcExample: `<pallattu-schedule theme="light" zoom="day" show-critical-path="true" style="height: 340px">
  <script type="application/json">
    {
      "resources": [{ "id": "r1", "label": "Platform Team" }],
      "tasks": [{ "id": "t1", "resourceId": "r1", "title": "API Schema", "start": "2026-03-02T00:00:00Z", "end": "2026-03-05T00:00:00Z" }]
    }
  </script>
</pallattu-schedule>

<script type="module">
  import { registerPallattuScheduleElement } from '@pallattu/schedule';
  registerPallattuScheduleElement();
</script>`,
  },
  {
    prefix: 'flow',
    productTitle: 'Flow',
    pkg: '@pallattu/flow',
    parentTitle: 'Flow API',
    reactComponent: 'PallattuFlowView',
    reactSubpath: '@pallattu/react/flow',
    reactExample: `import { useRef } from 'react';
import { PallattuFlowView } from '@pallattu/react/flow';
import type { PallattuFlow } from '@pallattu/flow';

export function PipelineEditor() {
  const flowRef = useRef<PallattuFlow | null>(null);
  return (
    <div style={{ height: 380 }}>
      <PallattuFlowView
        ref={flowRef}
        direction="LR"
        showMinimap
        nodes={[
          { id: 'n1', label: 'Source', x: 40, y: 80, ports: [{ id: 'out', direction: 'out', dataType: 'table' }] },
          { id: 'n2', label: 'Sink', x: 300, y: 80, ports: [{ id: 'in', direction: 'in', dataType: 'table' }] },
        ]}
        edges={[{ id: 'e1', sourceNodeId: 'n1', sourcePortId: 'out', targetNodeId: 'n2', targetPortId: 'in' }]}
      />
    </div>
  );
}`,
    vueComponent: 'PallattuFlowView',
    vueSubpath: '@pallattu/vue/flow',
    vueExample: `<script setup lang="ts">
import { ref } from 'vue';
import { PallattuFlowView } from '@pallattu/vue/flow';

const flowView = ref<InstanceType<typeof PallattuFlowView> | null>(null);
</script>

<template>
  <div style="height: 380px">
    <PallattuFlowView
      ref="flowView"
      :options="{
        direction: 'LR',
        nodes: [
          { id: 'n1', label: 'Source', x: 40, y: 80, ports: [{ id: 'out', direction: 'out' }] },
          { id: 'n2', label: 'Sink', x: 300, y: 80, ports: [{ id: 'in', direction: 'in' }] },
        ],
        edges: [{ id: 'e1', sourceNodeId: 'n1', sourcePortId: 'out', targetNodeId: 'n2', targetPortId: 'in' }],
      }"
    />
  </div>
</template>`,
    angularComponent: 'PallattuFlowComponent',
    angularSelector: '<pallattu-flow-view>',
    angularSubpath: '@pallattu/angular/flow',
    angularExample: `import { Component, ViewChild } from '@angular/core';
import type { PallattuFlowOptions } from '@pallattu/flow';
import { PallattuFlowComponent } from '@pallattu/angular/flow';

@Component({
  selector: 'app-pipeline-editor',
  standalone: true,
  imports: [PallattuFlowComponent],
  template: '<div style="height:380px"><pallattu-flow-view #flowCmp [options]="flowOptions" /></div>',
})
export class PipelineEditorComponent {
  @ViewChild('flowCmp') flowCmp?: PallattuFlowComponent;
  flowOptions: PallattuFlowOptions = {
    direction: 'LR',
    nodes: [
      { id: 'n1', label: 'Source', x: 40, y: 80 },
      { id: 'n2', label: 'Sink', x: 300, y: 80 },
    ],
    edges: [{ id: 'e1', sourceNodeId: 'n1', targetNodeId: 'n2' }],
  };
}`,
    svelteAction: 'pallattuFlow',
    svelteSubpath: '@pallattu/svelte/flow',
    svelteExample: `<script lang="ts">
  import { pallattuFlow } from '@pallattu/svelte/flow';
</script>

<div
  style="height: 380px"
  use:pallattuFlow={{
    direction: 'LR',
    nodes: [
      { id: 'n1', label: 'Source', x: 40, y: 80 },
      { id: 'n2', label: 'Sink', x: 300, y: 80 },
    ],
    edges: [{ id: 'e1', sourceNodeId: 'n1', targetNodeId: 'n2' }],
  }}
></div>`,
    wcTag: 'pallattu-flow',
    wcClass: 'PallattuFlowElement',
    wcRegister: 'registerPallattuFlowElement',
    wcEvents: 'pf-select, pf-change, pf-connect, pf-viewport',
    wcExample: `<pallattu-flow theme="light" direction="LR" show-minimap="true" style="height: 380px">
  <script type="application/json">
    {
      "nodes": [
        { "id": "n1", "label": "Source", "x": 40, "y": 80, "ports": [{ "id": "out", "direction": "out" }] },
        { "id": "n2", "label": "Sink", "x": 300, "y": 80, "ports": [{ "id": "in", "direction": "in" }] }
      ],
      "edges": [{ "id": "e1", "sourceNodeId": "n1", "sourcePortId": "out", "targetNodeId": "n2", "targetPortId": "in" }]
    }
  </script>
</pallattu-flow>

<script type="module">
  import { registerPallattuFlowElement } from '@pallattu/flow';
  registerPallattuFlowElement();
</script>`,
  },
  {
    prefix: 'query',
    productTitle: 'Query',
    pkg: '@pallattu/query',
    parentTitle: 'Query API',
    reactComponent: 'PallattuQueryView',
    reactSubpath: '@pallattu/react/query',
    reactExample: `import { useRef } from 'react';
import { PallattuQueryView } from '@pallattu/react/query';
import type { PallattuQuery } from '@pallattu/query';

export function FilterToolbar() {
  const queryRef = useRef<PallattuQuery | null>(null);
  return (
    <PallattuQueryView
      ref={queryRef}
      schema={[
        { name: 'status', label: 'Status', type: 'enum', options: [{ value: 'open', label: 'Open' }] },
        { name: 'amount', label: 'Amount', type: 'number' },
      ]}
      onChange={(ev) => console.log(ev.summary)}
    />
  );
}`,
    vueComponent: 'PallattuQueryView',
    vueSubpath: '@pallattu/vue/query',
    vueExample: `<script setup lang="ts">
import { ref } from 'vue';
import { PallattuQueryView } from '@pallattu/vue/query';

const queryView = ref<InstanceType<typeof PallattuQueryView> | null>(null);
</script>

<template>
  <PallattuQueryView
    ref="queryView"
    :options="{
      schema: [{ name: 'amount', label: 'Amount', type: 'number' }],
    }"
  />
</template>`,
    angularComponent: 'PallattuQueryComponent',
    angularSelector: '<pallattu-query-view>',
    angularSubpath: '@pallattu/angular/query',
    angularExample: `import { Component, ViewChild } from '@angular/core';
import type { PallattuQueryOptions } from '@pallattu/query';
import { PallattuQueryComponent } from '@pallattu/angular/query';

@Component({
  selector: 'app-filter-toolbar',
  standalone: true,
  imports: [PallattuQueryComponent],
  template: '<pallattu-query-view #queryCmp [options]="queryOptions" />',
})
export class FilterToolbarComponent {
  @ViewChild('queryCmp') queryCmp?: PallattuQueryComponent;
  queryOptions: PallattuQueryOptions = {
    schema: [{ name: 'amount', label: 'Amount', type: 'number' }],
  };
}`,
    svelteAction: 'pallattuQuery',
    svelteSubpath: '@pallattu/svelte/query',
    svelteExample: `<script lang="ts">
  import { pallattuQuery } from '@pallattu/svelte/query';
</script>

<div
  use:pallattuQuery={{
    schema: [{ name: 'amount', label: 'Amount', type: 'number' }],
  }}
></div>`,
    wcTag: 'pallattu-query',
    wcClass: 'PallattuQueryElement',
    wcRegister: 'registerPallattuQueryElement',
    wcEvents: 'pq-change, pq-error',
    wcExample: `<pallattu-query theme="light" view-mode="builder">
  <script type="application/json">
    {
      "schema": [{ "name": "amount", "label": "Amount", "type": "number" }]
    }
  </script>
</pallattu-query>

<script type="module">
  import { registerPallattuQueryElement } from '@pallattu/query';
  registerPallattuQueryElement();
</script>`,
  },
  {
    prefix: 'diff',
    productTitle: 'Diff',
    pkg: '@pallattu/diff',
    parentTitle: 'Diff API',
    reactComponent: 'PallattuDiffView',
    reactSubpath: '@pallattu/react/diff',
    reactExample: `import { useRef } from 'react';
import { PallattuDiffView } from '@pallattu/react/diff';
import { diffTable, type PallattuDiff } from '@pallattu/diff';

const tableDiff = diffTable([{ id: 1, price: 25 }], [{ id: 1, price: 30 }], { keyField: 'id' });

export function ImportApprovalPanel() {
  const diffRef = useRef<PallattuDiff | null>(null);
  return <PallattuDiffView ref={diffRef} diff={tableDiff} layout="side-by-side" showApprovals />;
}`,
    vueComponent: 'PallattuDiffView',
    vueSubpath: '@pallattu/vue/diff',
    vueExample: `<script setup lang="ts">
import { PallattuDiffView } from '@pallattu/vue/diff';
import { diffJson } from '@pallattu/diff';

const diff = diffJson({ theme: 'light' }, { theme: 'dark' });
</script>

<template>
  <PallattuDiffView :options="{ diff, layout: 'side-by-side', showApprovals: true }" />
</template>`,
    angularComponent: 'PallattuDiffComponent',
    angularSelector: '<pallattu-diff-view>',
    angularSubpath: '@pallattu/angular/diff',
    angularExample: `import { Component } from '@angular/core';
import { diffJson, type PallattuDiffOptions } from '@pallattu/diff';
import { PallattuDiffComponent } from '@pallattu/angular/diff';

@Component({
  selector: 'app-approval-viewer',
  standalone: true,
  imports: [PallattuDiffComponent],
  template: '<pallattu-diff-view [options]="diffOptions" />',
})
export class ApprovalViewerComponent {
  diffOptions: PallattuDiffOptions = {
    diff: diffJson({ theme: 'light' }, { theme: 'dark' }),
    layout: 'side-by-side',
    showApprovals: true,
  };
}`,
    svelteAction: 'pallattuDiff',
    svelteSubpath: '@pallattu/svelte/diff',
    svelteExample: `<script lang="ts">
  import { pallattuDiff } from '@pallattu/svelte/diff';
  import { diffJson } from '@pallattu/diff';
</script>

<div use:pallattuDiff={{ diff: diffJson({ a: 1 }, { a: 2 }), showApprovals: true }}></div>`,
    wcTag: 'pallattu-diff',
    wcClass: 'PallattuDiffElement',
    wcRegister: 'registerPallattuDiffElement',
    wcEvents: 'pdiff-decision, pdiff-layout, pdiff-filter',
    wcExample: `<pallattu-diff layout="side-by-side" show-approvals="true"></pallattu-diff>
<script type="module">
  import { diffTable, registerPallattuDiffElement } from '@pallattu/diff';
  registerPallattuDiffElement();
  const el = document.querySelector('pallattu-diff');
  el.diff = diffTable([{ id: 1, price: 25 }], [{ id: 1, price: 30 }], { keyField: 'id' });
</script>`,
  },
  {
    prefix: 'forms',
    productTitle: 'Forms',
    pkg: '@pallattu/forms',
    parentTitle: 'Forms API',
    reactComponent: 'PallattuFormView',
    reactSubpath: '@pallattu/react/forms',
    reactExample: `import { useRef } from 'react';
import { PallattuFormView } from '@pallattu/react/forms';
import { FORMS_SCHEMA_VERSION, type PallattuForm } from '@pallattu/forms';

const schema = {
  schemaVersion: FORMS_SCHEMA_VERSION,
  fields: [{ name: 'email', label: 'Work Email', type: 'email' as const, required: true }],
};

export function OnboardingForm() {
  const formRef = useRef<PallattuForm | null>(null);
  return <PallattuFormView ref={formRef} schema={schema} onSubmit={({ values }) => console.log(values)} />;
}`,
    vueComponent: 'PallattuFormView',
    vueSubpath: '@pallattu/vue/forms',
    vueExample: `<script setup lang="ts">
import { PallattuFormView } from '@pallattu/vue/forms';
import { FORMS_SCHEMA_VERSION } from '@pallattu/forms';

const schema = {
  schemaVersion: FORMS_SCHEMA_VERSION,
  fields: [{ name: 'email', label: 'Work Email', type: 'email' as const, required: true }],
};
</script>

<template>
  <PallattuFormView :options="{ schema, onSubmit: ({ values }) => console.log(values) }" />
</template>`,
    angularComponent: 'PallattuFormComponent',
    angularSelector: '<pallattu-form-view>',
    angularSubpath: '@pallattu/angular/forms',
    angularExample: `import { Component } from '@angular/core';
import { FORMS_SCHEMA_VERSION, type PallattuFormOptions } from '@pallattu/forms';
import { PallattuFormComponent } from '@pallattu/angular/forms';

@Component({
  selector: 'app-onboarding-form',
  standalone: true,
  imports: [PallattuFormComponent],
  template: '<pallattu-form-view [options]="formOptions" />',
})
export class OnboardingFormComponent {
  formOptions: PallattuFormOptions = {
    schema: {
      schemaVersion: FORMS_SCHEMA_VERSION,
      fields: [{ name: 'email', label: 'Work Email', type: 'email', required: true }],
    },
  };
}`,
    svelteAction: 'pallattuForm',
    svelteSubpath: '@pallattu/svelte/forms',
    svelteExample: `<script lang="ts">
  import { pallattuForm } from '@pallattu/svelte/forms';
  import { FORMS_SCHEMA_VERSION } from '@pallattu/forms';
</script>

<div use:pallattuForm={{ schema: { schemaVersion: FORMS_SCHEMA_VERSION, fields: [{ name: 'email', label: 'Email', type: 'email' }] } }}></div>`,
    wcTag: 'pallattu-form',
    wcClass: 'PallattuFormElement',
    wcRegister: 'registerPallattuFormElement',
    wcEvents: 'pfm-change, pfm-step-change, pfm-draft-save, pfm-submit, pfm-error',
    wcExample: `<pallattu-form theme="light"></pallattu-form>
<script type="module">
  import { FORMS_SCHEMA_VERSION, registerPallattuFormElement } from '@pallattu/forms';
  registerPallattuFormElement();
  const el = document.querySelector('pallattu-form');
  el.schema = { schemaVersion: FORMS_SCHEMA_VERSION, fields: [{ name: 'email', label: 'Email', type: 'email' }] };
</script>`,
  },
];

function buildProductFrameworkPages(m: FrameworkProductMeta): DocPage[] {
  const reactRows: DocApiRow[] = [
    { name: m.reactComponent, type: 'Component', description: `Thin forwarded-ref wrapper around ${m.pkg} imported from ${m.reactSubpath}.` },
    { name: 'ref', type: 'Ref<Instance | null>', description: 'Receives the live imperative controller instance on mount and resets cleanly on Strict Mode unmount.' },
    { name: 'className / style', type: 'string / CSSProperties', description: 'Optional styling overrides applied to the wrapper host container.' },
  ];

  const vueRows: DocApiRow[] = [
    { name: m.vueComponent, type: 'Component', description: `Thin Vue 3 component wrapping ${m.pkg} from ${m.vueSubpath} with deep reactive updates.` },
    { name: 'getInstance()', type: 'Method (exposed)', description: 'Call via template ref (viewRef.value?.getInstance()) to access imperative controller APIs.' },
    { name: 'SSR Safety', type: 'Built-in', description: 'Skips DOM creation during vue/server-renderer SSR until client onMounted runs.' },
  ];

  const angularRows: DocApiRow[] = [
    { name: m.angularComponent, type: 'Standalone Component', description: `Compiled with Angular Ivy partial compilation and exposed from ${m.angularSubpath}.` },
    { name: m.angularSelector, type: 'Selector', description: 'Standalone selector usable directly in Angular component imports without CUSTOM_ELEMENTS_SCHEMA.' },
    { name: 'getInstance()', type: 'Method', description: 'Access the underlying imperative instance inside NgZone-isolated callbacks.' },
  ];

  const wcRows: DocApiRow[] = [
    { name: m.wcRegister, type: 'Function', description: `Registers <${m.wcTag}> safely via customElements.define (no-op in SSR without DOM globals).` },
    { name: m.wcClass, type: 'CustomElement', description: `Supports theme, dir, and JSON <script type="application/json"> slots plus snapshot preservation across reconnects.` },
    { name: 'Custom Events', type: 'DOM Events', description: `Dispatches bubbling composed events: ${m.wcEvents}.` },
  ];

  const svelteRows: DocApiRow[] = [
    { name: m.svelteAction, type: 'Svelte Action', description: `Zero-dependency Svelte action from ${m.svelteSubpath} mounting ${m.pkg} on element mount.` },
    { name: 'onInstance', type: 'Callback', description: 'Receives the live imperative controller instance on mount and null on destroy.' },
    { name: 'SSR Safety', type: 'Built-in', description: 'Svelte actions execute only in browser mounts and guard against undefined document during SSR.' },
  ];

  return [
    {
      id: `${m.prefix}-react`,
      title: `${m.productTitle} in React`,
      category: 'Frameworks',
      parentTitle: m.parentTitle,
      summary: `Embed ${m.pkg} independently in React 18+ using ${m.reactComponent} from ${m.reactSubpath}.`,
      keywords: ['react', m.prefix, m.pkg, m.reactComponent, m.reactSubpath, 'useRef', 'ssr'],
      sections: [
        {
          id: 'install',
          heading: 'Install Independent React Subpath',
          paragraphs: [
            `Install ${m.pkg} alongside @pallattu/react. Other @pallattu/* product packages are optional peer dependencies and are never bundled when importing ${m.reactSubpath}.${m.cssNote ? ` ${m.cssNote}` : ''}`,
          ],
          code: { label: 'Shell', language: 'bash', content: `npm install ${m.pkg} @pallattu/react react react-dom` },
        },
        {
          id: 'quickstart',
          heading: `Quick Start (${m.reactComponent})`,
          paragraphs: [`Render ${m.reactComponent} directly in JSX and pass a ref when you need imperative methods.`],
          code: { label: 'TSX', language: 'tsx', content: m.reactExample },
        },
        { id: 'api', heading: 'Wrapper Contract & SSR', apiRows: reactRows },
      ],
    },
    {
      id: `${m.prefix}-vue`,
      title: `${m.productTitle} in Vue 3`,
      category: 'Frameworks',
      parentTitle: m.parentTitle,
      summary: `Embed ${m.pkg} independently in Vue 3 using ${m.vueComponent} from ${m.vueSubpath}.`,
      keywords: ['vue', 'vue3', m.prefix, m.pkg, m.vueComponent, m.vueSubpath, 'ssr'],
      sections: [
        {
          id: 'install',
          heading: 'Install Independent Vue Subpath',
          paragraphs: [
            `Install ${m.pkg} with @pallattu/vue. Importing ${m.vueSubpath} keeps unused sibling products out of your bundle.${m.cssNote ? ` ${m.cssNote}` : ''}`,
          ],
          code: { label: 'Shell', language: 'bash', content: `npm install ${m.pkg} @pallattu/vue` },
        },
        {
          id: 'quickstart',
          heading: `Quick Start (${m.vueComponent})`,
          paragraphs: [`Mount ${m.vueComponent} inside <template> with reactive bindings and access getInstance() via a template ref.`],
          code: { label: 'Vue SFC', language: 'html', content: m.vueExample },
        },
        { id: 'api', heading: 'Wrapper Contract & SSR', apiRows: vueRows },
      ],
    },
    {
      id: `${m.prefix}-angular`,
      title: `${m.productTitle} in Angular`,
      category: 'Frameworks',
      parentTitle: m.parentTitle,
      summary: `Embed ${m.pkg} cleanly in Angular 17+ standalone apps using ${m.angularComponent} from ${m.angularSubpath}.`,
      keywords: ['angular', m.prefix, m.pkg, m.angularComponent, m.angularSubpath, 'NgZone', 'standalone'],
      sections: [
        {
          id: 'install',
          heading: 'Install Independent Angular Subpath',
          paragraphs: [
            `Install ${m.pkg} with @pallattu/angular. ${m.angularComponent} runs inside NgZone.runOutsideAngular so high-frequency interactions never trigger redundant change detection.${m.cssNote ? ` ${m.cssNote}` : ''}`,
          ],
          code: { label: 'Shell', language: 'bash', content: `npm install ${m.pkg} @pallattu/angular` },
        },
        {
          id: 'quickstart',
          heading: `Quick Start (${m.angularComponent})`,
          paragraphs: [`Import ${m.angularComponent} directly into your standalone component's imports array.`],
          code: { label: 'TypeScript', language: 'ts', content: m.angularExample },
        },
        { id: 'api', heading: 'Adapter Contract & SSR', apiRows: angularRows },
      ],
    },
    {
      id: `${m.prefix}-svelte`,
      title: `${m.productTitle} in Svelte`,
      category: 'Frameworks',
      parentTitle: m.parentTitle,
      summary: `Embed ${m.pkg} cleanly in Svelte 4 and Svelte 5 apps using ${m.svelteAction} from ${m.svelteSubpath}.`,
      keywords: ['svelte', 'svelte5', 'sveltekit', m.prefix, m.pkg, m.svelteAction, m.svelteSubpath],
      sections: [
        {
          id: 'install',
          heading: 'Install Independent Svelte Subpath',
          paragraphs: [
            `Install ${m.pkg} with @pallattu/svelte. Every subpath ships zero external runtime dependencies and works directly with Svelte use:action bindings.${m.cssNote ? ` ${m.cssNote}` : ''}`,
          ],
          code: { label: 'Shell', language: 'bash', content: `npm install ${m.pkg} @pallattu/svelte` },
        },
        {
          id: 'quickstart',
          heading: `Quick Start (${m.svelteAction})`,
          paragraphs: [`Attach use:${m.svelteAction} to any host element and pass reactive options directly.`],
          code: { label: 'Svelte SFC', language: 'html', content: m.svelteExample },
        },
        { id: 'api', heading: 'Action Contract & SSR', apiRows: svelteRows },
      ],
    },
    {
      id: `${m.prefix}-web-component`,
      title: `${m.productTitle} Web Component (<${m.wcTag}>)`,
      category: 'Frameworks',
      parentTitle: m.parentTitle,
      summary: `Use <${m.wcTag}> with zero framework wrappers in vanilla HTML, Svelte, Astro, or micro-frontends.`,
      keywords: ['web component', 'custom element', m.prefix, m.pkg, m.wcTag, m.wcClass, m.wcRegister],
      sections: [
        {
          id: 'install',
          heading: `Built Into ${m.pkg}`,
          paragraphs: [
            `Every UI package exports its own SSR-safe custom element without requiring @pallattu/react, @pallattu/vue, or @pallattu/angular.${m.cssNote ? ` ${m.cssNote}` : ''}`,
          ],
          code: { label: 'Shell', language: 'bash', content: `npm install ${m.pkg}` },
        },
        {
          id: 'quickstart',
          heading: `Declarative <${m.wcTag}> Slot`,
          paragraphs: ['Configure declaratively via attributes or a JSON <script type="application/json"> child element.'],
          code: { label: 'HTML', language: 'html', content: m.wcExample },
        },
        { id: 'api', heading: 'Custom Element Contract', apiRows: wcRows },
      ],
    },
  ];
}

export const FRAMEWORK_DOC_PAGES: DocPage[] = FRAMEWORK_PRODUCTS.flatMap(buildProductFrameworkPages);
