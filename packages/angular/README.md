# @pallattu/angular

Optional thin standalone Angular adapters for `@pallattu/table`, `@pallattu/charts`, `@pallattu/ingest`, and `@pallattu/deck`.

Compiled with Angular Ivy partial compilation and exposed via independent subpath entry points so table-only or chart-only apps never pull Studio into their bundle.

## Table Only

```bash
npm install @pallattu/table @pallattu/angular
```

```ts
import { Component } from '@angular/core';
import type { TableOptions } from '@pallattu/table';
import { PallattuTableComponent } from '@pallattu/angular/table';

@Component({
  selector: 'app-orders-table',
  standalone: true,
  imports: [PallattuTableComponent],
  template: '<pallattu-table-view [options]="tableOptions" />',
})
export class OrdersTableComponent {
  tableOptions: TableOptions = {
    rows: [{ id: '1', name: 'Widget A', price: 24 }],
    searchable: true,
    exportable: true,
  };
}
```

## Charts Only

```bash
npm install @pallattu/charts @pallattu/angular
```

```ts
import { PallattuChartComponent } from '@pallattu/angular/charts';
```

## Ingest Only

```bash
npm install @pallattu/ingest @pallattu/angular
```

```ts
import { PallattuIngestComponent } from '@pallattu/angular/ingest';
```

## Studio (`@pallattu/deck`)

```bash
npm install @pallattu/deck @pallattu/angular
```

Import `@pallattu/deck/style.css` in your global stylesheet and use `<pallattu-deck-view>` from `@pallattu/angular/deck`. Access underlying `PallattuTable`, `PallattuChart`, `PallattuIngest`, or `PallattuDeck` instances via `@ViewChild` and `getInstance()`.
