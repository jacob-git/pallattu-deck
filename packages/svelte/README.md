# @pallattu/svelte

Optional zero-dependency Svelte action adapters (`use:action`) for standalone `@pallattu/table`, `@pallattu/charts`, `@pallattu/ingest`, `@pallattu/export`, and `@pallattu/deck` Studio.

Each subpath imports only the sibling `@pallattu/*` package you use, works identically in Svelte 4 and Svelte 5, and guards SSR execution when `document` is undefined.

## Installation

Install `@pallattu/svelte` alongside only the product package you want to embed:

```bash
# Standalone Table in Svelte
npm install @pallattu/table @pallattu/svelte

# Standalone Charts in Svelte
npm install @pallattu/charts @pallattu/svelte

# Standalone CSV/XLSX Ingest Wizard in Svelte
npm install @pallattu/ingest @pallattu/svelte

# Standalone PPTX/PDF/Print Export Panel in Svelte
npm install @pallattu/export @pallattu/svelte

# Full Dashboard Studio in Svelte
npm install @pallattu/deck @pallattu/svelte
```

## Subpath Entry Points

- `@pallattu/svelte/table`: `pallattuTable` action (`PallattuTableActionParams`)
- `@pallattu/svelte/charts`: `pallattuChart` action (`PallattuChartActionParams`)
- `@pallattu/svelte/ingest`: `pallattuIngest` action (`PallattuIngestActionParams`)
- `@pallattu/svelte/export`: `pallattuExport` action (`PallattuExportActionParams`)
- `@pallattu/svelte/deck`: `pallattuDeck` action (`PallattuDeckActionParams`)
- `@pallattu/svelte`: barrel re-exporting all actions and types

## Quick Start (Svelte 5 Runes)

Give Table and Chart containers an explicit height so SVG viewports and virtualized rows measure cleanly.

```svelte
<script lang="ts">
  import { pallattuChart } from '@pallattu/svelte/charts';
  import { pallattuTable } from '@pallattu/svelte/table';
  import type { PallattuTable } from '@pallattu/table';

  const orders = [
    { id: 'ORD-101', region: 'North', revenue: 42000, orders: 120 },
    { id: 'ORD-102', region: 'South', revenue: 28500, orders: 85 },
  ];

  let selectedRegion = $state<string | null>(null);
  let tableInstance = $state<PallattuTable | null>(null);

  let visibleRows = $derived(
    selectedRegion ? orders.filter((row) => row.region === selectedRegion) : orders
  );
</script>

<div
  style="height: 280px"
  use:pallattuChart={{
    type: 'bar',
    xField: 'region',
    yField: 'revenue',
    valueFormat: 'currency',
    data: orders,
    onSelect: (ev) => {
      const next = String(ev.value);
      selectedRegion = selectedRegion === next ? null : next;
    },
  }}
></div>

<div
  style="height: 280px"
  use:pallattuTable={{
    rows: visibleRows,
    rowKey: 'id',
    searchable: true,
    pinnedTotals: true,
    columns: [
      { key: 'id', label: 'Order ID', width: 120 },
      { key: 'region', label: 'Region', width: 120 },
      { key: 'revenue', label: 'Revenue', align: 'right', valueFormat: 'currency', aggFunc: 'sum' },
    ],
    onInstance: (inst) => {
      tableInstance = inst;
    },
  }}
></div>
```

## Studio (`@pallattu/svelte/deck`)

Import `@pallattu/deck/style.css` once in your application root:

```svelte
<script lang="ts">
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
    onModeChange: (next) => {
      mode = next;
    },
  }}
></div>
```

## Host & Security Boundaries

All actions mount client-side inside browser `document` availability and return empty no-op hooks during SvelteKit SSR. The host application owns data fetching, authentication, authorization, and persistence callbacks (`onSave`, `onCommit`, `onServerExport`).
