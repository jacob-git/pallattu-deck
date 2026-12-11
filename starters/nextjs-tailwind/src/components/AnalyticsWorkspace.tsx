'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  createDefaultConfig,
  parseDeckConfig,
  serializeDeckConfig,
  type DeckConfig,
} from '@pallattu/deck';
import '@pallattu/deck/style.css';
import { createExportDocument, downloadPdf, downloadPptx } from '@pallattu/export';
import type { PallattuChart } from '@pallattu/charts';
import type { IngestSchema } from '@pallattu/ingest';
import type { PallattuTable, TableRow } from '@pallattu/table';
import { PallattuChartView } from '@pallattu/react/charts';
import { PallattuDeckView } from '@pallattu/react/deck';
import { PallattuIngestView } from '@pallattu/react/ingest';
import { PallattuTableView } from '@pallattu/react/table';
import { fetchOrdersFromApi } from '../lib/transport';

const STORAGE_KEY = 'pallattu-nextjs-starter-config';

interface OrderRow extends TableRow {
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
  { id: 'ORD-105', region: 'North', revenue: 19400, orders: 54 },
];

function buildStarterConfig(): DeckConfig {
  return createDefaultConfig({
    id: 'nextjs-revenue-overview',
    title: 'Revenue Overview',
    widgets: [
      {
        id: 'kpi-revenue',
        type: 'kpi',
        title: 'Total Revenue',
        position: { x: 0, y: 0, w: 4, h: 2 },
        query: {
          datasetId: 'orders',
          aggregations: [{ field: 'revenue', op: 'sum', as: 'totalRevenue' }],
        },
        options: { yField: 'totalRevenue', valueFormat: 'currency' },
      },
      {
        id: 'chart-region',
        type: 'chart',
        title: 'Revenue by Region',
        position: { x: 4, y: 0, w: 8, h: 4 },
        query: {
          datasetId: 'orders',
          groupBy: ['region'],
          aggregations: [{ field: 'revenue', op: 'sum', as: 'revenue' }],
        },
        options: { chartType: 'bar', xField: 'region', yField: 'revenue', valueFormat: 'currency' },
      },
      {
        id: 'table-orders',
        type: 'table',
        title: 'Regional Orders',
        position: { x: 0, y: 2, w: 4, h: 4 },
        query: { datasetId: 'orders' },
        options: {},
      },
    ],
  });
}

const DARK_TOKENS = {
  bg: '#0f172a',
  surface: '#0f172a',
  surfaceSubtle: '#1e293b',
  border: '#334155',
  text: '#f8fafc',
  textMuted: '#94a3b8',
  accent: '#3b82f6',
  accentHover: '#60a5fa',
};

const LIGHT_TOKENS = {
  bg: '#ffffff',
  surface: '#ffffff',
  surfaceSubtle: '#f8fafc',
  border: '#e2e8f0',
  text: '#0f172a',
  textMuted: '#475569',
  accent: '#2563eb',
  accentHover: '#1d4ed8',
};

const INGEST_SCHEMA: IngestSchema = {
  fields: [
    { key: 'id', label: 'Order ID', type: 'string', required: true },
    { key: 'region', label: 'Region', type: 'string', required: true },
    { key: 'revenue', label: 'Revenue', type: 'number', required: true },
    { key: 'orders', label: 'Orders', type: 'number', required: true },
  ],
};

export function AnalyticsWorkspace() {
  const [activeTab, setActiveTab] = useState<'studio' | 'standalone' | 'ingest'>('studio');
  const [dark, setDark] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [selectedRegion, setSelectedRegion] = useState<string | null>(null);
  const [rows, setRows] = useState<OrderRow[]>(INITIAL_ORDERS);
  const [initialConfig, setInitialConfig] = useState<DeckConfig>(() => buildStarterConfig());
  const [configKey, setConfigKey] = useState(0);

  const chartRef = useRef<PallattuChart | null>(null);
  const tableRef = useRef<PallattuTable | null>(null);

  useEffect(() => {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    try {
      setInitialConfig(parseDeckConfig(raw));
      setConfigKey((n) => n + 1);
    } catch {
      window.localStorage.removeItem(STORAGE_KEY);
    }
  }, []);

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

  const themeTokens = dark ? DARK_TOKENS : LIGHT_TOKENS;

  return (
    <div
      data-theme={dark ? 'dark' : 'light'}
      className={
        dark
          ? 'rounded-2xl border border-slate-800 bg-slate-950 p-6 text-slate-100 shadow-sm'
          : 'rounded-2xl border border-slate-200 bg-white p-6 text-slate-900 shadow-sm'
      }
    >
      <header className="mb-6 flex flex-wrap items-center justify-between gap-4 border-b border-slate-200/70 pb-4 dark:border-slate-800">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Pallattu Next.js + Tailwind Starter</h1>
          <p className="text-sm text-slate-500">
            Zero-dependency Studio, Chart, and editable Table running inside Next.js App Router.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-1 text-sm dark:border-slate-700 dark:bg-slate-900">
            <button
              type="button"
              onClick={() => setActiveTab('studio')}
              className={`rounded-md px-3 py-1.5 font-medium transition ${
                activeTab === 'studio' ? 'bg-blue-600 text-white' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Dashboard Studio
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('standalone')}
              className={`rounded-md px-3 py-1.5 font-medium transition ${
                activeTab === 'standalone' ? 'bg-blue-600 text-white' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Editable Table + Chart
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('ingest')}
              className={`rounded-md px-3 py-1.5 font-medium transition ${
                activeTab === 'ingest' ? 'bg-blue-600 text-white' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Import Data
            </button>
          </div>

          <button
            type="button"
            onClick={async () => {
              try {
                const remoteRows = await fetchOrdersFromApi('/api/orders');
                if (remoteRows.length > 0) {
                  setRows(remoteRows);
                  setSavedNotice('Loaded rows from /api/orders.');
                  return;
                }
              } catch {
                // Local fallback when running without an /api/orders route
              }
              setSavedNotice('Synced using local starter dataset.');
            }}
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
          >
            Sync API
          </button>

          <button
            type="button"
            onClick={() => setDark((d) => !d)}
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
          >
            {dark ? 'Light Mode' : 'Dark Mode'}
          </button>
        </div>
      </header>

      {activeTab === 'studio' ? (
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <span className="text-slate-500">
              Click <strong>Edit Dashboard</strong> to move widgets or add filters, then click <strong>Save</strong>.
            </span>
            <div className="flex items-center gap-3">
              {savedNotice && <span className="text-emerald-600">{savedNotice}</span>}
              <button
                type="button"
                onClick={() => {
                  window.localStorage.removeItem(STORAGE_KEY);
                  setInitialConfig(buildStarterConfig());
                  setConfigKey((n) => n + 1);
                  setSavedNotice('Reset to default config');
                }}
                className="rounded-md border border-slate-300 px-2.5 py-1 text-xs font-medium hover:bg-slate-100"
              >
                Reset Saved Layout
              </button>
            </div>
          </div>

          <PallattuDeckView
            key={configKey}
            config={initialConfig}
            theme={dark ? 'dark' : 'light'}
            datasets={[{ id: 'orders', rows }]}
            onSave={(nextConfig, { revision }) => {
              window.localStorage.setItem(STORAGE_KEY, serializeDeckConfig(nextConfig));
              setSavedNotice(`Saved revision ${revision} to localStorage`);
              return { revision };
            }}
          />
        </section>
      ) : activeTab === 'ingest' ? (
        <section className="space-y-4">
          <p className="text-sm text-slate-500">
            Import CSV, TSV, or Excel files client-side with schema mapping and validation, then append rows into the live workspace.
          </p>
          <PallattuIngestView
            schema={INGEST_SCHEMA}
            theme={dark ? 'dark' : 'light'}
            onCommit={async (payload) => {
              const imported: OrderRow[] = payload.rows.map((row, idx) => ({
                id: String(row.id ?? `IMP-${rows.length + idx + 1}`),
                region: String(row.region ?? 'North'),
                revenue: Number(row.revenue ?? 0),
                orders: Number(row.orders ?? 1),
              }));
              setRows((prev) => [...prev, ...imported]);
              setSavedNotice(`Imported ${imported.length} validated rows.`);
              return { acceptedRowIndexes: payload.rowIndexes };
            }}
            onComplete={() => setActiveTab('standalone')}
          />
        </section>
      ) : (
        <section className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-sm text-slate-500">
              Click a bar to filter the table, double-click a Revenue cell to edit, or export to XLSX, PDF, or PPTX.
            </div>
            <div className="flex items-center gap-2">
              {selectedRegion && (
                <button
                  type="button"
                  onClick={() => setSelectedRegion(null)}
                  className="rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium hover:bg-slate-100"
                >
                  Clear filter ({selectedRegion})
                </button>
              )}
              <button
                type="button"
                onClick={() => tableRef.current?.downloadXlsx('orders.xlsx')}
                className="rounded-md bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
              >
                Export XLSX
              </button>
              <button
                type="button"
                onClick={() =>
                  downloadPdf(
                    createExportDocument({
                      title: 'Regional Orders Report',
                      sections: [
                        {
                          title: 'Orders Summary',
                          blocks: [
                            {
                              type: 'table',
                              columns: [
                                { key: 'id', label: 'Order ID' },
                                { key: 'region', label: 'Region' },
                                { key: 'revenue', label: 'Revenue', align: 'right' },
                                { key: 'orders', label: 'Orders', align: 'right' },
                              ],
                              rows: visibleRows,
                            },
                          ],
                        },
                      ],
                    })
                  )
                }
                className="rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
              >
                Export PDF
              </button>
              <button
                type="button"
                onClick={() =>
                  downloadPptx(
                    createExportDocument({
                      title: 'Regional Orders Deck',
                      sections: [
                        {
                          title: 'Revenue by Region',
                          blocks: [
                            {
                              type: 'chart',
                              chartType: 'bar',
                              categories: chartData.map((d) => d.region),
                              series: [{ name: 'Revenue', values: chartData.map((d) => d.revenue), color: '#2563eb' }],
                              alt: 'Revenue by region',
                            },
                          ],
                        },
                      ],
                    })
                  )
                }
                className="rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
              >
                Export PPTX
              </button>
            </div>
          </div>

          <div className="h-72 w-full rounded-xl border border-slate-200 p-2 dark:border-slate-800">
            <PallattuChartView
              ref={chartRef}
              type="bar"
              xField="region"
              yField="revenue"
              valueFormat="currency"
              theme={themeTokens}
              data={chartData}
              onSelect={(event) => {
                const region = String(event.value);
                setSelectedRegion((prev) => (prev === region ? null : region));
              }}
            />
          </div>

          <div className="h-72 w-full">
            <PallattuTableView
              ref={tableRef}
              rows={visibleRows}
              rowKey="id"
              theme={themeTokens}
              searchable
              editable
              pinnedTotals
              conditionalFormats={[
                {
                  id: 'high-revenue',
                  kind: 'highlight',
                  columnKey: 'revenue',
                  operator: 'gte',
                  value: 40000,
                  style: { backgroundColor: '#dcfce7', textColor: '#166534', bold: true },
                },
              ]}
              columns={[
                { key: 'id', label: 'Order ID', width: 120 },
                { key: 'region', label: 'Region', width: 120 },
                {
                  key: 'revenue',
                  label: 'Revenue',
                  align: 'right',
                  valueFormat: 'currency',
                  aggFunc: 'sum',
                  editable: true,
                  editor: 'number',
                  validate: (val) => (Number(val) < 0 ? 'Revenue must be >= 0' : null),
                },
                { key: 'orders', label: 'Orders', align: 'right', aggFunc: 'sum' },
              ]}
              onCellEdit={(changes) => {
                setRows((prev) =>
                  prev.map((row) => {
                    const match = changes.find((c) => c.rowKey === row.id);
                    return match ? ({ ...row, [match.columnKey]: match.nextValue } as OrderRow) : row;
                  })
                );
              }}
            />
          </div>
        </section>
      )}
    </div>
  );
}
