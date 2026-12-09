import { Component } from '@angular/core';
import type { ChartOptions } from '@pallattu/charts';
import type { TableOptions } from '@pallattu/table';
import { PallattuChartComponent } from '@pallattu/angular/charts';
import { PallattuTableComponent } from '@pallattu/angular/table';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [PallattuChartComponent, PallattuTableComponent],
  template: `
    <main style="max-width: 960px; margin: 0 auto; padding: 24px">
      <h1 style="margin: 0 0 16px; font-size: 20px">Pallattu Angular Starter</h1>
      <div style="height: 280px; margin-bottom: 24px">
        <pallattu-chart-view [options]="chartOptions" />
      </div>
      <div style="height: 280px">
        <pallattu-table-view [options]="tableOptions" />
      </div>
    </main>
  `,
})
export class AppComponent {
  private readonly orders = [
    { id: 'ORD-101', region: 'North', revenue: 42000, orders: 120 },
    { id: 'ORD-102', region: 'South', revenue: 28500, orders: 85 },
    { id: 'ORD-103', region: 'West', revenue: 51200, orders: 140 },
    { id: 'ORD-104', region: 'East', revenue: 34800, orders: 96 },
  ];

  chartOptions: ChartOptions = {
    type: 'bar',
    xField: 'region',
    yField: 'revenue',
    valueFormat: 'currency',
    data: this.orders,
  };

  tableOptions: TableOptions = {
    rows: this.orders,
    rowKey: 'id',
    searchable: true,
    pinnedTotals: true,
    columns: [
      { key: 'id', label: 'Order ID', width: 120 },
      { key: 'region', label: 'Region', width: 120 },
      { key: 'revenue', label: 'Revenue', align: 'right', valueFormat: 'currency', aggFunc: 'sum' },
      { key: 'orders', label: 'Orders', align: 'right', aggFunc: 'sum' },
    ],
  };
}
