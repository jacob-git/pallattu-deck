# @pallattu/vue

Optional thin Vue 3 adapters for `@pallattu/table`, `@pallattu/charts`, `@pallattu/ingest`, and `@pallattu/deck`.

Install `@pallattu/vue` alongside whichever standalone Pallattu product you use. Subpath entry points ensure table-only or chart-only apps never pull Studio into their bundle.

## Table Only

```bash
npm install @pallattu/table @pallattu/vue
```

```vue
<script setup lang="ts">
import { PallattuTableView } from '@pallattu/vue/table';
</script>

<template>
  <PallattuTableView
    :options="{
      rows: [{ id: '1', name: 'Widget A', price: 24 }],
      searchable: true,
      exportable: true,
    }"
  />
</template>
```

## Charts Only

```bash
npm install @pallattu/charts @pallattu/vue
```

```vue
<script setup lang="ts">
import { PallattuChartView } from '@pallattu/vue/charts';
</script>

<template>
  <PallattuChartView
    :options="{
      type: 'bar',
      xField: 'quarter',
      yField: 'revenue',
      data: [{ quarter: 'Q1', revenue: 42000 }],
    }"
  />
</template>
```

## Ingest Only

```bash
npm install @pallattu/ingest @pallattu/vue
```

```vue
<script setup lang="ts">
import { PallattuIngestView } from '@pallattu/vue/ingest';
</script>

<template>
  <PallattuIngestView
    :options="{
      schema: { fields: [{ key: 'orderId', type: 'string', required: true }] },
      batchSize: 200,
    }"
  />
</template>
```

## Studio (`@pallattu/deck`)

```bash
npm install @pallattu/deck @pallattu/vue
```

```vue
<script setup lang="ts">
import '@pallattu/deck/style.css';
import { PallattuDeckView } from '@pallattu/vue/deck';
</script>

<template>
  <PallattuDeckView mode="view" theme="light" />
</template>
```

Use a template `ref` and call `viewRef.value?.getInstance()` to invoke imperative methods on `PallattuTable`, `PallattuChart`, `PallattuIngest`, or `PallattuDeck`.
