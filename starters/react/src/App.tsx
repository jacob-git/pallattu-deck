import { useMemo, useRef, useState } from 'react';
import { createExportDocument, downloadPdf, downloadPptx } from '@pallattu/export';
import { PallattuChartView } from '@pallattu/react/charts';
import { PallattuIngestView } from '@pallattu/react/ingest';
import { PallattuTableView } from '@pallattu/react/table';
import type { PallattuChart } from '@pallattu/charts';
import type { PallattuTable } from '@pallattu/table';

interface OrderRow {
  [key: string]: string | number;
  id: string;
  region: string;
  revenue: number;
  orders: number;
}

const INITIAL_ORDERS: OrderRow[] = [
  { id: 'ORD-101', region: 'North', revenue: 42000, orders: 120 },
  { id: 'ORD-102', region: 'South', revenue: 28500, orders: 85 },
  { id: 'ORD-103', region: 'West', revenue: 51200, orders: 140 },
  { id: 'ORD-104', region: 'East', revenue: 34800, orders: 96 },
];

export function App() {
  const chartRef = useRef<PallattuChart | null>(null);
  const tableRef = useRef<PallattuTable | null>(null);
  const [rows, setRows] = useState<OrderRow[]>(INITIAL_ORDERS);
  const [selectedRegion, setSelectedRegion] = useState<string | null>(null);
  const [showImport, setShowImport] = useState(false);

  const visibleRows = useMemo(
    () => (selectedRegion ? rows.filter((row) => row.region === selectedRegion) : rows),
    [rows, selectedRegion]
  );

  const chartData = useMemo(() => {
    const totals = new Map<string, number>();
    for (const row of rows) {
      totals.set(row.region, (totals.get(row.region) ?? 0) + row.revenue);
    }
    return Array.from(totals.entries()).map(([region, revenue]) => ({ region, revenue }));
  }, [rows]);

  const buildReport = () =>
    createExportDocument({
      id: 'react-orders-report',
      title: 'Orders Report',
      sections: [
        {
          title: 'Regional Summary',
          blocks: [
            {
              type: 'chart',
              chartType: 'column',
              title: 'Revenue by Region',
              categories: chartData.map((d) => d.region),
              series: [{ name: 'Revenue', values: chartData.map((d) => d.revenue) }],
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
              rows: visibleRows,
            },
          ],
        },
      ],
    });

  return (
    <main style={{ maxWidth: 960, margin: '0 auto', padding: 24, fontFamily: 'system-ui, sans-serif' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16, gap: 8, flexWrap: 'wrap' }}>
        <h1 style={{ margin: 0, fontSize: 20 }}>Pallattu React Starter</h1>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {selectedRegion && (
            <button type="button" onClick={() => setSelectedRegion(null)}>
              Clear filter ({selectedRegion})
            </button>
          )}
          <button type="button" onClick={() => setShowImport((v) => !v)}>
            {showImport ? 'Hide CSV/XLSX Import' : 'Import CSV/XLSX'}
          </button>
          <button type="button" onClick={() => downloadPdf(buildReport())}>
            Export PDF
          </button>
          <button type="button" onClick={() => downloadPptx(buildReport())}>
            Export PPTX
          </button>
        </div>
      </div>

      {showImport && (
        <section style={{ marginBottom: 24 }}>
          <PallattuIngestView
            schema={{
              fields: [
                { key: 'id', label: 'Order ID', type: 'string', required: true },
                { key: 'region', label: 'Region', type: 'string', required: true },
                { key: 'revenue', label: 'Revenue', type: 'currency', required: true },
                { key: 'orders', label: 'Orders', type: 'number', required: true },
              ],
            }}
            onCommit={(batch) => {
              const imported: OrderRow[] = batch.rows.map((r, i) => ({
                id: String(r.id ?? `IMP-${rows.length + i + 1}`),
                region: String(r.region ?? 'North'),
                revenue: Number(r.revenue ?? 0),
                orders: Number(r.orders ?? 1),
              }));
              setRows((prev) => [...prev, ...imported]);
            }}
            onComplete={() => setShowImport(false)}
          />
        </section>
      )}

      <div style={{ height: 280, marginBottom: 24 }}>
        <PallattuChartView
          ref={chartRef}
          type="bar"
          xField="region"
          yField="revenue"
          valueFormat="currency"
          data={chartData}
          onSelect={(event) => {
            const next = String(event.value);
            setSelectedRegion((prev) => (prev === next ? null : next));
          }}
        />
      </div>
      <div style={{ height: 280 }}>
        <PallattuTableView
          ref={tableRef}
          rows={visibleRows}
          rowKey="id"
          searchable
          pinnedTotals
          columns={[
            { key: 'id', label: 'Order ID', width: 120 },
            { key: 'region', label: 'Region', width: 120 },
            { key: 'revenue', label: 'Revenue', align: 'right', valueFormat: 'currency', aggFunc: 'sum' },
            { key: 'orders', label: 'Orders', align: 'right', aggFunc: 'sum' },
          ]}
        />
      </div>
    </main>
  );
}
