import { useMemo, useRef, useState } from 'react';
import { PallattuChartView } from '@pallattu/react/charts';
import { PallattuTableView } from '@pallattu/react/table';
import type { PallattuChart } from '@pallattu/charts';
import type { PallattuTable } from '@pallattu/table';

const ORDERS = [
  { id: 'ORD-101', region: 'North', revenue: 42000, orders: 120 },
  { id: 'ORD-102', region: 'South', revenue: 28500, orders: 85 },
  { id: 'ORD-103', region: 'West', revenue: 51200, orders: 140 },
  { id: 'ORD-104', region: 'East', revenue: 34800, orders: 96 },
];

export function App() {
  const chartRef = useRef<PallattuChart | null>(null);
  const tableRef = useRef<PallattuTable | null>(null);
  const [selectedRegion, setSelectedRegion] = useState<string | null>(null);

  const visibleRows = useMemo(
    () => (selectedRegion ? ORDERS.filter((row) => row.region === selectedRegion) : ORDERS),
    [selectedRegion]
  );

  return (
    <main style={{ maxWidth: 960, margin: '0 auto', padding: 24, fontFamily: 'system-ui, sans-serif' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
        <h1 style={{ margin: 0, fontSize: 20 }}>Pallattu React Starter</h1>
        {selectedRegion && (
          <button type="button" onClick={() => setSelectedRegion(null)}>
            Clear filter ({selectedRegion})
          </button>
        )}
      </div>
      <div style={{ height: 280, marginBottom: 24 }}>
        <PallattuChartView
          ref={chartRef}
          type="bar"
          xField="region"
          yField="revenue"
          valueFormat="currency"
          data={ORDERS}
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
