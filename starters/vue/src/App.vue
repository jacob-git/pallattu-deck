<script setup lang="ts">
import { computed, ref } from 'vue';
import { PallattuChartView } from '@pallattu/vue/charts';
import { PallattuTableView } from '@pallattu/vue/table';
import type { ChartOptions } from '@pallattu/charts';
import type { TableOptions } from '@pallattu/table';

const orders = [
  { id: 'ORD-101', region: 'North', revenue: 42000, orders: 120 },
  { id: 'ORD-102', region: 'South', revenue: 28500, orders: 85 },
  { id: 'ORD-103', region: 'West', revenue: 51200, orders: 140 },
  { id: 'ORD-104', region: 'East', revenue: 34800, orders: 96 },
];

const selectedRegion = ref<string | null>(null);

const chartOptions = computed<ChartOptions>(() => ({
  type: 'bar',
  xField: 'region',
  yField: 'revenue',
  valueFormat: 'currency',
  data: orders,
  onSelect: (event) => {
    const next = String(event.value);
    selectedRegion.value = selectedRegion.value === next ? null : next;
  },
}));

const tableOptions = computed<TableOptions>(() => ({
  rows: selectedRegion.value
    ? orders.filter((row) => row.region === selectedRegion.value)
    : orders,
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
</script>

<template>
  <main style="max-width: 960px; margin: 0 auto; padding: 24px; font-family: system-ui, sans-serif">
    <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 16px">
      <h1 style="margin: 0; font-size: 20px">Pallattu Vue 3 Starter</h1>
      <button v-if="selectedRegion" type="button" @click="selectedRegion = null">
        Clear filter ({{ selectedRegion }})
      </button>
    </div>
    <div style="height: 280px; margin-bottom: 24px">
      <PallattuChartView :options="chartOptions" />
    </div>
    <div style="height: 280px">
      <PallattuTableView :options="tableOptions" />
    </div>
  </main>
</template>
