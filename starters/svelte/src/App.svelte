<script lang="ts">
  import { createExportDocument, downloadPdf, downloadPptx } from '@pallattu/export';
  import { pallattuChart } from '@pallattu/svelte/charts';
  import { pallattuIngest } from '@pallattu/svelte/ingest';
  import { pallattuTable } from '@pallattu/svelte/table';
  import type { PallattuTable } from '@pallattu/table';

  interface OrderRow {
    [key: string]: string | number;
    id: string;
    region: string;
    revenue: number;
    orders: number;
  }

  let rows = $state<OrderRow[]>([
    { id: 'ORD-101', region: 'North', revenue: 42000, orders: 120 },
    { id: 'ORD-102', region: 'South', revenue: 28500, orders: 85 },
    { id: 'ORD-103', region: 'West', revenue: 51200, orders: 140 },
    { id: 'ORD-104', region: 'East', revenue: 34800, orders: 96 },
  ]);

  let selectedRegion = $state<string | null>(null);
  let showIngest = $state(false);
  let tableInstance = $state<PallattuTable | null>(null);

  const visibleRows = $derived(
    selectedRegion ? rows.filter((row) => row.region === selectedRegion) : rows
  );

  function buildDoc() {
    return createExportDocument({
      title: 'Svelte Orders Report',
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
    });
  }
</script>

<main style="max-width: 960px; margin: 0 auto; padding: 24px; font-family: system-ui, sans-serif">
  <div style="display: flex; justify-content: space-between; align-items: center; gap: 8px; flex-wrap: wrap; margin-bottom: 16px">
    <h1 style="margin: 0; font-size: 20px">Pallattu Svelte 5 Starter</h1>
    <div style="display: flex; gap: 8px; flex-wrap: wrap">
      {#if selectedRegion}
        <button type="button" onclick={() => (selectedRegion = null)}>
          Clear filter ({selectedRegion})
        </button>
      {/if}
      <button type="button" onclick={() => (showIngest = !showIngest)}>
        {showIngest ? 'Close Importer' : 'Import CSV/XLSX'}
      </button>
      <button type="button" onclick={() => tableInstance?.downloadXlsx('orders.xlsx')}>
        Export XLSX
      </button>
      <button type="button" onclick={() => downloadPdf(buildDoc())}>Export PDF</button>
      <button type="button" onclick={() => downloadPptx(buildDoc())}>Export PPTX</button>
    </div>
  </div>

  {#if showIngest}
    <div
      style="margin-bottom: 24px"
      use:pallattuIngest={{
        schema: {
          fields: [
            { key: 'id', label: 'Order ID', type: 'string', required: true },
            { key: 'region', label: 'Region', type: 'string', required: true },
            { key: 'revenue', label: 'Revenue', type: 'number', required: true },
            { key: 'orders', label: 'Orders', type: 'number', required: true },
          ],
        },
        onCommit: async (payload) => {
          const imported = payload.rows.map((row, idx) => ({
            id: String(row.id ?? `IMP-${rows.length + idx + 1}`),
            region: String(row.region ?? 'North'),
            revenue: Number(row.revenue ?? 0),
            orders: Number(row.orders ?? 1),
          }));
          rows = [...rows, ...imported];
          return { acceptedRowIndexes: payload.rowIndexes };
        },
        onComplete: () => {
          showIngest = false;
        },
      }}
    ></div>
  {/if}

  <div
    style="height: 280px; margin-bottom: 24px"
    use:pallattuChart={{
      type: 'bar',
      xField: 'region',
      yField: 'revenue',
      valueFormat: 'currency',
      data: rows,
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
        { key: 'orders', label: 'Orders', align: 'right', aggFunc: 'sum' },
      ],
      onInstance: (inst) => {
        tableInstance = inst;
      },
    }}
  ></div>
</main>
