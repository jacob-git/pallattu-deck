import { PallattuTable, type TableConditionalFormatRule } from '@pallattu/table';

function mountConditionalFormatDemo(): void {
  const host = document.getElementById('standalone-conditional-format-table');
  if (!host) return;

  const chkHighlight = document.getElementById('cf-toggle-highlight') as HTMLInputElement | null;
  const chkScale = document.getElementById('cf-toggle-scale') as HTMLInputElement | null;
  const chkIcons = document.getElementById('cf-toggle-icons') as HTMLInputElement | null;
  const statusEl = document.getElementById('cf-demo-status');

  const rows = [
    { id: 'CF-101', account: 'Northwind Logistics', region: 'North', revenue: 128000, margin: 42, growth: 18 },
    { id: 'CF-102', account: 'Meridian Health', region: 'West', revenue: 94000, margin: 36, growth: 12 },
    { id: 'CF-103', account: 'Harbor Energy', region: 'East', revenue: 32000, margin: 19, growth: -8 },
    { id: 'CF-104', account: 'Canyon Manufacturing', region: 'South', revenue: 64500, margin: 28, growth: 4 },
    { id: 'CF-105', account: 'Summit Retail', region: 'North', revenue: 112000, margin: 39, growth: 15 },
    { id: 'CF-106', account: 'Beacon Telecom', region: 'West', revenue: 27500, margin: 21, growth: -5 },
    { id: 'CF-107', account: 'Redwood Aerospace', region: 'West', revenue: 146000, margin: 48, growth: 24 },
    { id: 'CF-108', account: 'Cascade Finance', region: 'East', revenue: 79500, margin: 31, growth: 7 },
  ];

  const buildRules = (): TableConditionalFormatRule[] => {
    const rules: TableConditionalFormatRule[] = [];
    if (chkHighlight?.checked ?? true) {
      rules.push(
        {
          id: 'cf-high-rev',
          kind: 'highlight',
          columnKey: 'revenue',
          operator: 'gte',
          value: 80000,
          style: { backgroundColor: '#dcfce7', textColor: '#166534', bold: true },
        },
        {
          id: 'cf-low-margin',
          kind: 'highlight',
          columnKey: 'margin',
          operator: 'lt',
          value: 25,
          style: { backgroundColor: '#fee2e2', textColor: '#991b1b', bold: true },
        }
      );
    }
    if (chkScale?.checked ?? true) {
      rules.push({
        id: 'cf-rev-scale',
        kind: 'colorScale',
        columnKey: 'revenue',
        colors: ['#fee2e2', '#fef3c7', '#bbf7d0'],
      });
    }
    if (chkIcons?.checked ?? true) {
      rules.push({
        id: 'cf-growth-arrows',
        kind: 'iconSet',
        columnKey: 'growth',
        iconSet: 'arrows',
        thresholds: [0, 12],
      });
    }
    return rules;
  };

  const initialRules = buildRules();
  const table = new PallattuTable(host, {
    rows,
    rowKey: 'id',
    searchable: true,
    pinnedTotals: true,
    conditionalFormats: initialRules,
    columns: [
      { key: 'id', label: 'ID', width: 84, pinned: 'left' },
      { key: 'account', label: 'Account', width: 190 },
      { key: 'region', label: 'Region', width: 100 },
      { key: 'revenue', label: 'Revenue', width: 130, align: 'right', valueFormat: 'currency', aggFunc: 'sum' },
      { key: 'margin', label: 'Margin (%)', width: 110, align: 'right', aggFunc: 'avg' },
      { key: 'growth', label: 'YoY Growth (%)', width: 130, align: 'right', aggFunc: 'avg' },
    ],
  });

  const syncRules = (): void => {
    const nextRules = buildRules();
    table.setConditionalFormats(nextRules);
    if (statusEl) {
      statusEl.textContent = `${nextRules.length} active ${nextRules.length === 1 ? 'rule' : 'rules'}`;
    }
  };
  if (statusEl) {
    statusEl.textContent = `${initialRules.length} active rules`;
  }

  chkHighlight?.addEventListener('change', syncRules);
  chkScale?.addEventListener('change', syncRules);
  chkIcons?.addEventListener('change', syncRules);
  document.getElementById('btn-cf-export-xlsx')?.addEventListener('click', () => {
    table.downloadXlsx('conditional-formatting-demo.xlsx', { includeTotals: true });
  });
}

export function mountTableWorkspaceDemos(): void {
  mountConditionalFormatDemo();
  // 1. Filter Popovers & Header Menus
  const filtersHost = document.getElementById('standalone-filters-headers-table');
  if (filtersHost) {
    const rows = [
      { id: 'FH-1', account: 'Northstar Systems', region: 'North', arr: 145000, closeDate: '2026-01-18' },
      { id: 'FH-2', account: 'Meridian Labs', region: 'West', arr: 82000, closeDate: '2026-02-09' },
      { id: 'FH-3', account: 'Harbor Health', region: 'East', arr: 210000, closeDate: '2026-03-22' },
      { id: 'FH-4', account: 'Canyon Logistics', region: 'South', arr: 34000, closeDate: '2026-04-05' },
      { id: 'FH-5', account: 'Summit Retail', region: '', arr: 118000, closeDate: '2026-05-14' },
    ];
    const filtersTable = new PallattuTable(filtersHost, {
      rows,
      rowKey: 'id',
      searchable: true,
      columnFilters: true,
      filterPopovers: true,
      headerMenus: true,
      columnDragReorder: true,
      pinnedTotals: true,
      columns: [
        { key: 'id', label: 'ID', width: 76, pinned: 'left', headerTooltip: 'Unique account record ID' },
        { key: 'account', label: 'Account Name', width: 170, filterType: 'text', wrapHeaderText: true },
        { key: 'region', label: 'Sales Region', width: 130, filterType: 'set', headerTooltip: 'Open the ▾ popover to pick values or blanks' },
        { key: 'arr', label: 'Annual Recurring Revenue', width: 150, align: 'right', filterType: 'number', valueFormat: 'currency', aggFunc: 'sum', wrapHeaderText: true },
        { key: 'closeDate', label: 'Close Date', width: 120, filterType: 'date' },
      ],
    });

    document.getElementById('btn-filters-export-xlsx')?.addEventListener('click', () => {
      filtersTable.downloadXlsx('filtered-accounts.xlsx', {
        scope: 'filtered',
        includeTotals: true,
        freezeHeader: true,
        autoFilter: true,
        columnWidths: true,
      });
    });
  }

  // 2. Spreadsheet Flow & Rich Editors
  const editorsHost = document.getElementById('standalone-rich-editors-table');
  if (editorsHost) {
    const rows = [
      { id: 'RE-1', account: 'Northstar Systems', region: 'North', tags: ['Enterprise', 'Cloud'], notes: 'Annual renewal scheduled', meta: { budget: 48000 } },
      { id: 'RE-2', account: 'Meridian Labs', region: 'West', tags: ['Mid-Market'], notes: 'Reviewing seat expansion', meta: { budget: 24000 } },
      { id: 'RE-3', account: 'Harbor Health', region: 'East', tags: ['Enterprise', 'Healthcare'], notes: 'Security audit approved', meta: { budget: 72000 } },
      { id: 'RE-4', account: 'Canyon Logistics', region: 'South', tags: ['SMB'], notes: 'Onboarding phase 2', meta: { budget: 12000 } },
    ];
    let singleClick = false;
    const buildOptions = () => ({
      rows,
      rowKey: 'id',
      editable: true,
      editMode: 'immediate' as const,
      singleClickEdit: singleClick,
      typeToEdit: true,
      enterNavigatesVertically: true,
      searchable: false,
      exportable: false,
      getRowClass: (row: Record<string, unknown>) =>
        row.region === 'East' ? 'pt-demo-highlight-row' : undefined,
      columns: [
        { key: 'id', label: 'ID', width: 72, editable: false },
        { key: 'account', label: 'Account', width: 150 },
        { key: 'region', label: 'Region (Autocomplete)', width: 145, editor: 'autocomplete' as const, editorOptions: ['North', 'South', 'East', 'West'] },
        { key: 'tags', label: 'Tags (Multi-Select)', width: 165, editor: 'multiselect' as const, editorOptions: ['Enterprise', 'Mid-Market', 'SMB', 'Cloud', 'Healthcare'] },
        { key: 'notes', label: 'Notes (Textarea)', width: 175, editor: 'textarea' as const },
        {
          key: 'budget',
          label: 'Budget (k parser)',
          width: 135,
          align: 'right' as const,
          valueFormat: 'currency' as const,
          editor: 'number' as const,
          valueGetter: (row: Record<string, unknown>) => (row.meta as { budget?: number })?.budget ?? 0,
          valueParser: (raw: string) => {
            const clean = raw.trim().toLowerCase().replace(/[$,\s]/g, '');
            if (clean.endsWith('k')) {
              const n = Number(clean.slice(0, -1));
              return Number.isFinite(n) ? n * 1000 : null;
            }
            const n = Number(clean);
            return Number.isFinite(n) ? n : null;
          },
          valueSetter: (row: Record<string, unknown>, nextValue: unknown) => ({
            ...row,
            meta: { ...(row.meta as Record<string, unknown>), budget: nextValue },
          }),
          cellStyle: (ctx: { value: unknown }) =>
            Number(ctx.value) >= 50000 ? { fontWeight: '700' } : undefined,
        },
      ],
    });
    const editorsTable = new PallattuTable(editorsHost, buildOptions());

    const singleClickChk = document.getElementById('chk-rich-single-click') as HTMLInputElement | null;
    singleClickChk?.addEventListener('change', () => {
      singleClick = singleClickChk.checked;
      editorsTable.update({ ...buildOptions(), rows: editorsTable.getRows() });
    });

    document.getElementById('btn-rich-copy-headers')?.addEventListener('click', () => {
      const range = editorsTable.getSelectedCellRange();
      if (range.length === 0) {
        editorsTable.setCellRange(
          { rowKey: 'RE-1', columnKey: 'account' },
          { rowKey: 'RE-2', columnKey: 'budget' }
        );
      }
      const tsv = editorsTable.copySelectionToTsv(true);
      const out = document.getElementById('rich-copy-output');
      if (out) out.textContent = tsv;
    });
  }

  // 3. Full-Row Editing, Inline CRUD & Row Drag
  const crudHost = document.getElementById('standalone-row-crud-table');
  if (crudHost) {
    const rows = [
      { id: 'CR-1', owner: 'Alice', stage: 'Active', priority: 'High', quota: 120000 },
      { id: 'CR-2', owner: 'Bob', stage: 'Trial', priority: 'Medium', quota: 85000 },
      { id: 'CR-3', owner: 'Carla', stage: 'Expansion', priority: 'High', quota: 195000 },
      { id: 'CR-4', owner: 'David', stage: 'Active', priority: 'Low', quota: 64000 },
    ];
    const crudTable = new PallattuTable(crudHost, {
      rows,
      rowKey: 'id',
      selectable: true,
      editable: true,
      editMode: 'row',
      rowDragReorder: true,
      allowRowAdd: true,
      allowRowDelete: true,
      createEmptyRow: () => ({
        id: `CR-${Date.now().toString().slice(-4)}`,
        owner: 'New Owner',
        stage: 'Trial',
        priority: 'Medium',
        quota: 50000,
      }),
      pinnedBottomRows: [
        { id: 'BENCHMARK', owner: 'Team Benchmark', stage: 'Target', priority: 'High', quota: 115000 },
      ],
      emptyOverlayRenderer: () => {
        const box = document.createElement('div');
        box.dataset.ptCustomEmptyOverlay = 'true';
        box.style.cssText = 'padding:16px;font-size:13px;color:var(--pd-text-muted)';
        box.textContent = 'No records match your search. Clear search or click + Add row to create one.';
        return box;
      },
      columns: [
        { key: 'id', label: 'ID', width: 84, editable: false },
        {
          key: 'owner',
          label: 'Owner',
          width: 130,
          validate: (val) => (!String(val ?? '').trim() ? 'Owner is required' : null),
        },
        { key: 'stage', label: 'Stage', width: 120, editor: 'select', editorOptions: ['Trial', 'Active', 'Expansion'] },
        { key: 'priority', label: 'Priority', width: 110, editor: 'select', editorOptions: ['High', 'Medium', 'Low'] },
        { key: 'quota', label: 'Quota', width: 120, align: 'right', editor: 'number', valueFormat: 'currency' },
      ],
    });

    document.getElementById('btn-crud-edit-row')?.addEventListener('click', () => {
      const key = crudTable.getFocusedRowKey() ?? 'CR-1';
      crudTable.startRowEdit(key);
    });
  }

  // 4. Workspace Panels, Sparklines & Live Flash
  const workspaceHost = document.getElementById('standalone-workspace-table');
  if (workspaceHost) {
    const workspaceRows = [
      { id: 'W-101', account: 'Northstar Systems', region: 'North', stage: 'Active', mrr: 14500, trend: [9200, 10800, 11400, 13200, 14500], delta: [2, 4, -1, 5, 3], volume: [40, 52, 48, 61, 70] },
      { id: 'W-102', account: 'Meridian Labs', region: 'West', stage: 'Expansion', mrr: 9800, trend: [7100, 7400, 8200, 8900, 9800], delta: [1, -2, 3, 2, 4], volume: [28, 34, 39, 44, 51] },
      { id: 'W-103', account: 'Harbor Health', region: 'East', stage: 'Active', mrr: 18200, trend: [15400, 16000, 16800, 17900, 18200], delta: [3, 2, 4, 1, 2], volume: [65, 70, 74, 80, 88] },
      { id: 'W-104', account: 'Canyon Logistics', region: 'South', stage: 'Trial', mrr: 4600, trend: [5100, 4900, 4800, 4700, 4600], delta: [-2, -1, 1, -2, -1], volume: [18, 16, 15, 14, 12] },
      { id: 'W-105', account: 'Summit Retail', region: 'North', stage: 'Active', mrr: 12100, trend: [8800, 9500, 10300, 11400, 12100], delta: [2, 3, 2, 4, 3], volume: [32, 38, 45, 49, 58] },
    ];
    let groupDisplayType: 'singleColumn' | 'multipleColumns' | 'groupRows' = 'singleColumn';
    const buildWorkspaceOpts = (currentRows = workspaceRows) => ({
      rows: currentRows,
      rowKey: 'id',
      selectable: true,
      searchable: true,
      columnFilters: true,
      groupPanel: true,
      groupDisplayType,
      groupIncludeFooter: true,
      pinnedTotals: true,
      enableCellChangeFlash: true,
      conditionalFormats: [
        {
          id: 'cf-demo-scale',
          kind: 'colorScale',
          columnKey: 'mrr',
          colors: ['#eff6ff', '#1d4ed8'],
        },
        {
          id: 'cf-demo-icons',
          kind: 'iconSet',
          columnKey: 'mrr',
          iconSet: 'arrows',
        },
        {
          id: 'cf-demo-stage',
          kind: 'highlight',
          columnKey: 'stage',
          operator: 'eq',
          value: 'Expansion',
          style: { backgroundColor: '#dcfce7', textColor: '#14532d', bold: true },
        },
      ],
      sideBar: { panels: ['columns', 'filters', 'pivot'] as Array<'columns' | 'filters' | 'pivot'>, defaultPanel: 'columns' as const },
      statusBar: true,
      columns: [
        { key: 'id', label: 'ID', width: 78, pinned: 'left' as const },
        { key: 'account', label: 'Account', width: 155 },
        { key: 'region', label: 'Region', width: 100, filterType: 'set' as const },
        { key: 'stage', label: 'Stage', width: 105, filterType: 'set' as const },
        { key: 'mrr', label: 'MRR', width: 105, align: 'right' as const, valueFormat: 'currency' as const, aggFunc: 'sum' as const, enableCellChangeFlash: true },
        { key: 'trend', label: 'Area Trend', width: 108, sortable: false, sparkline: { type: 'area' as const } },
        { key: 'delta', label: 'Delta Bars', width: 108, sortable: false, sparkline: { type: 'bar' as const } },
        { key: 'volume', label: 'Line Vol', width: 108, sortable: false, sparkline: { type: 'line' as const } },
      ],
    });
    const workspaceTable = new PallattuTable(workspaceHost, buildWorkspaceOpts());

    const displaySelect = document.getElementById('select-workspace-group-display') as HTMLSelectElement | null;
    displaySelect?.addEventListener('change', () => {
      groupDisplayType = displaySelect.value as 'singleColumn' | 'multipleColumns' | 'groupRows';
      workspaceTable.update(buildWorkspaceOpts(workspaceTable.getRows() as typeof workspaceRows));
    });

    let tickStep = 0;
    document.getElementById('btn-workspace-tick')?.addEventListener('click', () => {
      tickStep += 1;
      const cur = workspaceTable.getRows()[0];
      if (!cur) return;
      const delta = tickStep % 2 === 1 ? 750 : -400;
      const nextMrr = Number(cur.mrr) + delta;
      void workspaceTable.applyTransactionAsync({
        update: [{ ...cur, mrr: nextMrr }],
      });
    });
  }
}
