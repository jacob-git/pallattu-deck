import { CommonModule } from '@angular/common';
import { Component } from '@angular/core';
import { createExportDocument, downloadPdf, downloadPptx } from '@pallattu/export';
import type { ChartOptions } from '@pallattu/charts';
import type { PallattuIngestOptions } from '@pallattu/ingest';
import type { TableOptions } from '@pallattu/table';
import { PallattuChartComponent } from '@pallattu/angular/charts';
import { PallattuIngestComponent } from '@pallattu/angular/ingest';
import { PallattuTableComponent } from '@pallattu/angular/table';

interface OrderRow {
  [key: string]: string | number;
  id: string;
  region: string;
  revenue: number;
  orders: number;
}

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [CommonModule, PallattuChartComponent, PallattuIngestComponent, PallattuTableComponent],
  template: `
    <main style="max-width: 960px; margin: 0 auto; padding: 24px; font-family: system-ui, sans-serif">
      <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 16px; gap: 8px; flex-wrap: wrap">
        <h1 style="margin: 0; font-size: 20px">Pallattu Angular Starter</h1>
        <div style="display: flex; gap: 8px; flex-wrap: wrap">
          <button type="button" (click)="showImport = !showImport">
            {{ showImport ? 'Hide CSV/XLSX Import' : 'Import CSV/XLSX' }}
          </button>
          <button type="button" (click)="exportPdf()">Export PDF</button>
          <button type="button" (click)="exportPptx()">Export PPTX</button>
        </div>
      </div>

      <div *ngIf="showImport" style="margin-bottom: 24px">
        <pallattu-ingest-view [options]="ingestOptions" />
      </div>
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
  showImport = false;

  orders: OrderRow[] = [
    { id: 'ORD-101', region: 'North', revenue: 42000, orders: 120 },
    { id: 'ORD-102', region: 'South', revenue: 28500, orders: 85 },
    { id: 'ORD-103', region: 'West', revenue: 51200, orders: 140 },
    { id: 'ORD-104', region: 'East', revenue: 34800, orders: 96 },
  ];

  chartOptions: ChartOptions = this.buildChartOptions();
  tableOptions: TableOptions = this.buildTableOptions();

  ingestOptions: PallattuIngestOptions = {
    schema: {
      fields: [
        { key: 'id', label: 'Order ID', type: 'string', required: true },
        { key: 'region', label: 'Region', type: 'string', required: true },
        { key: 'revenue', label: 'Revenue', type: 'number', required: true },
        { key: 'orders', label: 'Orders', type: 'number', required: true },
      ],
    },
    onCommit: (batch) => {
      const imported: OrderRow[] = batch.rows.map((r, i) => ({
        id: String(r.id ?? `IMP-${this.orders.length + i + 1}`),
        region: String(r.region ?? 'North'),
        revenue: Number(r.revenue ?? 0),
        orders: Number(r.orders ?? 1),
      }));
      this.orders = [...this.orders, ...imported];
      this.chartOptions = this.buildChartOptions();
      this.tableOptions = this.buildTableOptions();
    },
    onComplete: () => {
      this.showImport = false;
    },
  };

  exportPdf(): void {
    downloadPdf(this.buildReport());
  }

  exportPptx(): void {
    downloadPptx(this.buildReport());
  }

  private buildChartOptions(): ChartOptions {
    return {
      type: 'bar',
      xField: 'region',
      yField: 'revenue',
      valueFormat: 'currency',
      data: this.orders,
    };
  }

  private buildTableOptions(): TableOptions {
    return {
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

  private buildReport() {
    return createExportDocument({
      id: 'angular-orders-report',
      title: 'Orders Report',
      sections: [
        {
          title: 'Orders Summary',
          blocks: [
            {
              type: 'table',
              caption: 'Orders',
              columns: [
                { key: 'id', label: 'Order ID' },
                { key: 'region', label: 'Region' },
                { key: 'revenue', label: 'Revenue', align: 'right', format: 'currency' },
                { key: 'orders', label: 'Orders', align: 'right' },
              ],
              rows: this.orders,
            },
          ],
        },
      ],
    });
  }
}
