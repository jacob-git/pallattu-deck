<script setup lang="ts">
import { computed, ref } from 'vue';
import { createExportDocument, downloadPdf, downloadPptx } from '@pallattu/export';
import type { ChartOptions } from '@pallattu/charts';
import type { PallattuIngestOptions } from '@pallattu/ingest';
import type { TableOptions } from '@pallattu/table';
import { PallattuChartView } from '@pallattu/vue/charts';
import { PallattuIngestView } from '@pallattu/vue/ingest';
import { PallattuTableView } from '@pallattu/vue/table';

interface OrderRow {
  [key: string]: string | number;
  id: string;
  region: string;
  revenue: number;
  orders: number;
}

const orders = ref<OrderRow[]>([
  { id: 'ORD-101', region: 'North', revenue: 42000, orders: 120 },
  { id: 'ORD-102', region: 'South', revenue: 28500, orders: 85 },
  { id: 'ORD-103', region: 'West', revenue: 51200, orders: 140 },
  { id: 'ORD-104', region: 'East', revenue: 34800, orders: 96 },
]);

const selectedRegion = ref<string | null>(null);
const showImport = ref(false);

const chartData = computed(() => {
  const totals = new Map<string, number>();
  for (const row of orders.value) {
    totals.set(row.region, (totals.get(row.region) ?? 0) + row.revenue);
  }
  return Array.from(totals.entries()).map(([region, revenue]) => ({ region, revenue }));
});

const chartOptions = computed<ChartOptions>(() => ({
  type: 'bar',
  xField: 'region',
  yField: 'revenue',
  valueFormat: 'currency',
  data: chartData.value,
  onSelect: (event) => {
    const next = String(event.value);
    selectedRegion.value = selectedRegion.value === next ? null : next;
  },
}));

const tableOptions = computed<TableOptions>(() => ({
  rows: selectedRegion.value
    ? orders.value.filter((row) => row.region === selectedRegion.value)
    : orders.value,
  rowKey: 'id',
  searchable: true,
  pinnedTotals: true,
  columns: [
    { key: 'id', label: 'Order ID', width: 120 },
    { key: 'region', label: 'Region', width: 120 },
    { key: 'revenue', label: 'Revenue', align: 'right', valueFormat: 'currency', aggFunc: 'sum' },
    { key: 'orders', label: 'Orders', align: 'right', aggFunc: 'sum' },
  ],
}));

const ingestOptions: PallattuIngestOptions = {
  schema: {
    fields: [
      { key: 'id', label: 'Order ID', type: 'string', required: true },
      { key: 'region', label: 'Region', type: 'string', required: true },
      { key: 'revenue', label: 'Revenue', type: 'currency', required: true },
      { key: 'orders', label: 'Orders', type: 'number', required: true },
    ],
  },
  onCommit: (batch) => {
    const imported: OrderRow[] = batch.rows.map((r, i) => ({
      id: String(r.id ?? `IMP-${orders.value.length + i + 1}`),
      region: String(r.region ?? 'North'),
      revenue: Number(r.revenue ?? 0),
      orders: Number(r.orders ?? 1),
    }));
    orders.value = [...orders.value, ...imported];
  },
  onComplete: () => {
    showImport.value = false;
  },
};

function buildReport() {
  return createExportDocument({
    id: 'vue-orders-report',
    title: 'Orders Report',
    sections: [
      {
        title: 'Regional Summary',
        blocks: [
          {
            type: 'chart',
            chartType: 'column',
            title: 'Revenue by Region',
            categories: chartData.value.map((d) => d.region),
            series: [{ name: 'Revenue', values: chartData.value.map((d) => d.revenue) }],
            alt: 'Revenue by Region chart',
          },
          {
            type: 'table',
            caption: 'Orders',
            columns: [
              { key: 'id', label: 'Order ID' },
              { key: 'region', label: 'Region' },
              { key: 'revenue', label: 'Revenue', align: 'right', format: 'currency' },
              { key: 'orders', label: 'Orders', align: 'right' },
            ],
            rows: orders.value,
          },
        ],
      },
    ],
  });
}
</script>

<template>
  <main style="max-width: 960px; margin: 0 auto; padding: 24px; font-family: system-ui, sans-serif">
    <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 16px; gap: 8px; flex-wrap: wrap">
      <h1 style="margin: 0; font-size: 20px">Pallattu Vue 3 Starter</h1>
      <div style="display: flex; gap: 8px; flex-wrap: wrap">
        <button v-if="selectedRegion" type="button" @click="selectedRegion = null">
          Clear filter ({{ selectedRegion }})
        </button>
        <button type="button" @click="showImport = !showImport">
          {{ showImport ? 'Hide CSV/XLSX Import' : 'Import CSV/XLSX' }}
        </button>
        <button type="button" @click="downloadPdf(buildReport())">Export PDF</button>
        <button type="button" @click="downloadPptx(buildReport())">Export PPTX</button>
      </div>
    </div>
    <div v-if="showImport" style="margin-bottom: 24px">
      <PallattuIngestView :options="ingestOptions" />
    </div>
    <div style="height: 280px; margin-bottom: 24px">
      <PallattuChartView :options="chartOptions" />
    </div>
    <div style="height: 280px">
      <PallattuTableView :options="tableOptions" />
    </div>
  </main>
</template>
