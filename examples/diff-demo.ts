import {
  PallattuDiff,
  applyTableDiffDecisions,
  diffJson,
  diffTable,
  diffText,
  registerPallattuDiffElement,
  type PallattuDiffElement,
} from '@pallattu/diff';

let initialized = false;

const OLD_IMPORT_ROWS = [
  { id: 'SKU-101', product: 'Cloud Starter', price: 49, region: 'US-East' },
  { id: 'SKU-102', product: 'Team Seats', price: 199, region: 'EU-West' },
  { id: 'SKU-103', product: 'Legacy Add-on', price: 29, region: 'US-West' },
];

const NEW_IMPORT_ROWS = [
  { id: 'SKU-101', product: 'Cloud Starter', price: 59, region: 'US-East' },
  { id: 'SKU-102', product: 'Team Seats', price: 199, region: 'EU-West' },
  { id: 'SKU-104', product: 'Enterprise SLA', price: 499, region: 'Global' },
];

export function initStandaloneDiff(): void {
  if (initialized) return;
  const host = document.getElementById('standalone-diff-viewer');
  const wcHost = document.getElementById('standalone-diff-wc');
  if (!host || !wcHost) return;
  initialized = true;

  host.innerHTML = `
    <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:10px;">
      <button type="button" class="demo-btn" id="btn-diff-table">Import Table Diff</button>
      <button type="button" class="demo-btn" id="btn-diff-json">Config JSON Diff</button>
      <button type="button" class="demo-btn" id="btn-diff-text">SQL / Text Diff</button>
      <span id="diff-demo-status" style="font-size:12px;color:var(--text-muted);">Approve or reject individual row/config changes or press n / p / a / r.</span>
    </div>
    <div id="diff-viewer-mount"></div>
    <pre id="diff-merged-preview" class="code-output" style="margin-top:12px;"></pre>
  `;

  const tableDiff = diffTable(OLD_IMPORT_ROWS, NEW_IMPORT_ROWS, { keyField: 'id' });
  const jsonDiff = diffJson(
    { theme: 'light', pagination: { pageSize: 25 }, exportCsv: true },
    { theme: 'dark', pagination: { pageSize: 50 }, exportXlsx: true }
  );
  const textDiff = diffText(
    'SELECT region, SUM(revenue) AS total\nFROM orders\nGROUP BY region;',
    'SELECT region, SUM(revenue) AS net_total, COUNT(*) AS orders\nFROM orders\nWHERE status = \'open\'\nGROUP BY region;'
  );

  const mountEl = document.getElementById('diff-viewer-mount')!;
  const statusEl = document.getElementById('diff-demo-status')!;
  const previewEl = document.getElementById('diff-merged-preview')!;

  const updatePreview = (viewer: PallattuDiff): void => {
    const s = viewer.getState();
    statusEl.textContent = `Accepted: ${s.acceptedCount} | Rejected: ${s.rejectedCount} | Pending: ${s.pendingCount}`;
    if (s.diff.kind === 'table') {
      const merged = applyTableDiffDecisions(OLD_IMPORT_ROWS, s.diff, s.decisions);
      previewEl.textContent = `Merged import rows (${merged.length}): ${JSON.stringify(merged)}`;
    } else {
      previewEl.textContent = `Summary: +${s.diff.summary.added} -${s.diff.summary.removed} ~${s.diff.summary.modified}`;
    }
  };

  const viewer = new PallattuDiff(mountEl, {
    diff: tableDiff,
    layout: 'side-by-side',
    showApprovals: true,
    onDecisionChange: () => updatePreview(viewer),
  });
  updatePreview(viewer);

  document.getElementById('btn-diff-table')?.addEventListener('click', () => {
    viewer.setDiff(tableDiff);
    updatePreview(viewer);
  });
  document.getElementById('btn-diff-json')?.addEventListener('click', () => {
    viewer.setDiff(jsonDiff);
    updatePreview(viewer);
  });
  document.getElementById('btn-diff-text')?.addEventListener('click', () => {
    viewer.setDiff(textDiff);
    updatePreview(viewer);
  });

  registerPallattuDiffElement();
  wcHost.innerHTML = `
    <div style="margin-bottom:10px;">
      <span id="diff-wc-status" style="font-size:12px;color:var(--text-muted);">Listening for pdiff-decision, pdiff-layout, and pdiff-filter events.</span>
    </div>
    <pallattu-diff id="demo-pallattu-diff-el" layout="unified" show-approvals="true"></pallattu-diff>
  `;

  const wcEl = document.getElementById('demo-pallattu-diff-el') as PallattuDiffElement | null;
  const wcStatus = document.getElementById('diff-wc-status')!;
  if (wcEl) {
    wcEl.diff = jsonDiff;
    wcEl.addEventListener('pdiff-decision', (e) => {
      const detail = (e as CustomEvent<{ acceptedCount: number; rejectedCount: number; pendingCount: number }>).detail;
      wcStatus.textContent = `pdiff-decision: accepted=${detail.acceptedCount}, rejected=${detail.rejectedCount}, pending=${detail.pendingCount}`;
    });
  }
}
