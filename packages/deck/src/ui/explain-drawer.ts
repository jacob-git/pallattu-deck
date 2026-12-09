import {
  encodeQuestionToHash,
  type DatasetRow,
  type MetricExplanation,
  type SavedMetricQuestion,
} from '@pallattu/data';
import type { DeckOpenAnalysisTarget, ExplainDetailResult } from '../core/explain.js';

export type ExplainHostDetailState =
  | { status: 'none' }
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | Extract<ExplainDetailResult, { status: 'ready' | 'empty' | 'unavailable' }>;

export interface ExplainDrawerCallbacks {
  availableSplitFields: Array<{ name: string; label: string }>;
  activeTab: 'records' | 'numerator' | 'denominator';
  valueFormat?: 'percent' | 'currency' | 'number';
  hostDetailState: ExplainHostDetailState;
  shareHash?: string;
  onSelectTab: (tab: 'records' | 'numerator' | 'denominator') => void;
  onSplitChange: (field: string) => void;
  onRetryHostDetail: () => void;
  onOpenAnalysis: (target: DeckOpenAnalysisTarget) => void;
  onSaveQuestion: (mode: 'live' | 'snapshot') => SavedMetricQuestion;
  onShareQuestion: () => string;
  onClose: () => void;
}

function formatMetricNumber(
  val: number | null,
  formatHint: 'percent' | 'currency' | 'number' | undefined,
  isZeroDenominator?: boolean
): string {
  if (isZeroDenominator) return 'N/A (zero denominator)';
  if (val === null || !Number.isFinite(val)) return 'N/A';
  if (formatHint === 'percent') {
    return `${(val * 100).toFixed(1)}%`;
  }
  if (formatHint === 'currency') {
    return new Intl.NumberFormat(undefined, {
      style: 'currency',
      currency: 'USD',
      maximumFractionDigits: 0,
    }).format(val);
  }
  return new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 }).format(val);
}

function renderRecordsPreviewTable(rows: DatasetRow[], emptyText: string): HTMLElement {
  if (rows.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'pd-explain-empty-records';
    empty.textContent = emptyText;
    return empty;
  }

  const keys = Object.keys(rows[0]!).slice(0, 6);
  const wrap = document.createElement('div');
  wrap.className = 'pd-explain-table-wrap';
  const table = document.createElement('table');
  table.className = 'pd-explain-table';

  const thead = document.createElement('thead');
  const headTr = document.createElement('tr');
  for (const key of keys) {
    const th = document.createElement('th');
    th.textContent = key;
    headTr.appendChild(th);
  }
  thead.appendChild(headTr);

  const tbody = document.createElement('tbody');
  const maxRows = Math.min(rows.length, 25);
  for (let i = 0; i < maxRows; i++) {
    const row = rows[i]!;
    const tr = document.createElement('tr');
    for (const key of keys) {
      const td = document.createElement('td');
      const v = row[key];
      td.textContent = v === null || v === undefined ? '' : String(v);
      tr.appendChild(td);
    }
    tbody.appendChild(tr);
  }

  table.append(thead, tbody);
  wrap.appendChild(table);
  return wrap;
}

export function renderExplainDrawer(
  backdropEl: HTMLElement,
  drawerEl: HTMLElement,
  explanation: MetricExplanation,
  callbacks: ExplainDrawerCallbacks
): void {
  const activeTag =
    typeof document !== 'undefined' && drawerEl.contains(document.activeElement)
      ? (document.activeElement as HTMLElement).getAttribute('data-pd-explain-focus')
      : null;

  drawerEl.innerHTML = '';

  const isRatio = Boolean(explanation.ratio);
  const inferredFormat =
    callbacks.valueFormat ??
    (isRatio || /rate|pct|percent|share|margin/i.test(explanation.measureField)
      ? 'percent'
      : 'number');

  // Header
  const header = document.createElement('div');
  header.className = 'pd-explain-header';

  const titleGroup = document.createElement('div');
  titleGroup.className = 'pd-explain-title-group';

  const heading = document.createElement('h2');
  heading.className = 'pd-explain-title';
  heading.textContent = `Explain: ${explanation.title}`;
  titleGroup.appendChild(heading);

  const freshness = document.createElement('span');
  freshness.className = 'pd-explain-freshness';
  if (explanation.sourceMode === 'host-snapshot') {
    freshness.setAttribute('data-pd-explain-freshness', 'snapshot');
    freshness.textContent = `Host snapshot: ${explanation.snapshotTimestamp ?? 'dated'}`;
  } else if (
    callbacks.hostDetailState.status === 'ready' ||
    explanation.sourceMode === 'host-detail'
  ) {
    freshness.setAttribute('data-pd-explain-freshness', 'host-detail');
    freshness.textContent = 'Host-supplied detail';
  } else {
    freshness.setAttribute('data-pd-explain-freshness', 'live');
    freshness.textContent = 'Recalculated from current data';
  }
  titleGroup.appendChild(freshness);

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'pd-btn-mini pd-explain-close';
  closeBtn.setAttribute('data-pd-explain-close', 'true');
  closeBtn.setAttribute('data-pd-explain-focus', 'close');
  closeBtn.setAttribute('aria-label', 'Close explanation');
  closeBtn.textContent = '×';
  closeBtn.addEventListener('click', () => callbacks.onClose());

  header.append(titleGroup, closeBtn);
  drawerEl.appendChild(header);

  // Body
  const body = document.createElement('div');
  body.className = 'pd-explain-body';

  // Hero metric + lineage metadata
  const hero = document.createElement('div');
  hero.className = 'pd-explain-hero';

  const valueEl = document.createElement('div');
  valueEl.className = 'pd-explain-value';
  valueEl.setAttribute('data-pd-explain-value', 'true');
  valueEl.textContent = formatMetricNumber(
    explanation.value,
    inferredFormat,
    explanation.ratio?.isZeroDenominator
  );
  hero.appendChild(valueEl);

  if (explanation.ratio) {
    const ratioSummary = document.createElement('div');
    ratioSummary.className = 'pd-explain-ratio-summary';
    ratioSummary.setAttribute('data-pd-explain-ratio-summary', 'true');
    const numVal = explanation.ratio.numerator.value ?? 0;
    const denVal = explanation.ratio.denominator.value ?? 0;
    ratioSummary.textContent = `${numVal} ${explanation.ratio.numerator.field}s / ${denVal} ${explanation.ratio.denominator.field}s`;
    hero.appendChild(ratioSummary);
  }
  body.appendChild(hero);

  const metaList = document.createElement('dl');
  metaList.className = 'pd-explain-meta';
  const addMeta = (term: string, desc: string) => {
    const dt = document.createElement('dt');
    dt.textContent = term;
    const dd = document.createElement('dd');
    dd.textContent = desc;
    metaList.append(dt, dd);
  };
  addMeta('Measure', explanation.measureLabel);
  addMeta('Aggregation', explanation.aggregationSummary);
  if (explanation.expression) addMeta('Formula', explanation.expression);
  addMeta('Dataset', explanation.datasetId);
  if (explanation.grouping.length > 0) {
    addMeta(
      'Grouping',
      explanation.grouping.map((g) => `${g.field} = ${String(g.value)}`).join(', ')
    );
  }
  if (explanation.dateRange) {
    addMeta(
      'Date range',
      `${explanation.dateRange.field}: ${explanation.dateRange.start ?? ''} to ${explanation.dateRange.end ?? ''}`
    );
  }
  if (explanation.activeFilters.length > 0) {
    addMeta(
      'Active filters',
      explanation.activeFilters
        .map((f) => `${f.field} ${f.operator} ${String(f.value)}`)
        .join('; ')
    );
  } else {
    addMeta('Active filters', 'None');
  }
  body.appendChild(metaList);

  if (explanation.ratio?.deduplicationNote) {
    const dedup = document.createElement('div');
    dedup.className = 'pd-explain-dedup';
    dedup.setAttribute('data-pd-explain-dedup', 'true');
    dedup.textContent = explanation.ratio.deduplicationNote;
    body.appendChild(dedup);
  }

  // Split-by reconciliation section
  if (callbacks.availableSplitFields.length > 0) {
    const splitWrap = document.createElement('div');
    splitWrap.className = 'pd-explain-split-box';

    const splitLabel = document.createElement('label');
    splitLabel.className = 'pd-explain-split-label';
    splitLabel.textContent = 'Split by dimension: ';

    const splitSel = document.createElement('select');
    splitSel.className = 'pd-select';
    splitSel.setAttribute('data-pd-explain-split', 'true');
    splitSel.setAttribute('data-pd-explain-focus', 'split');
    splitSel.setAttribute('aria-label', 'Split explanation by dimension');

    const noneOpt = document.createElement('option');
    noneOpt.value = '';
    noneOpt.textContent = 'None';
    splitSel.appendChild(noneOpt);

    for (const f of callbacks.availableSplitFields) {
      const opt = document.createElement('option');
      opt.value = f.name;
      opt.textContent = f.label;
      if (explanation.splitByField === f.name) opt.selected = true;
      splitSel.appendChild(opt);
    }
    splitSel.addEventListener('change', () => callbacks.onSplitChange(splitSel.value));
    splitLabel.appendChild(splitSel);
    splitWrap.appendChild(splitLabel);

    if (explanation.splitBreakdown && explanation.splitBreakdown.length > 0) {
      const sTable = document.createElement('table');
      sTable.className = 'pd-explain-table pd-explain-split-table';
      const thead = document.createElement('thead');
      const hTr = document.createElement('tr');
      for (const h of [
        explanation.splitByField ?? 'Group',
        ...(explanation.ratio ? ['Numerator', 'Denominator'] : []),
        explanation.measureLabel,
      ]) {
        const th = document.createElement('th');
        th.textContent = h;
        hTr.appendChild(th);
      }
      thead.appendChild(hTr);

      const tbody = document.createElement('tbody');
      for (const slice of explanation.splitBreakdown) {
        const tr = document.createElement('tr');
        const tdKey = document.createElement('td');
        tdKey.textContent = slice.key;
        tr.appendChild(tdKey);
        if (explanation.ratio) {
          const tdNum = document.createElement('td');
          tdNum.textContent = String(slice.numerator ?? 0);
          const tdDen = document.createElement('td');
          tdDen.textContent = String(slice.denominator ?? 0);
          tr.append(tdNum, tdDen);
        }
        const tdVal = document.createElement('td');
        tdVal.textContent = formatMetricNumber(slice.value, inferredFormat);
        tr.appendChild(tdVal);
        tbody.appendChild(tr);
      }

      if (explanation.reconciledTotal) {
        const tfoot = document.createElement('tfoot');
        const tr = document.createElement('tr');
        tr.setAttribute('data-pd-explain-reconciled', 'true');
        const tdLabel = document.createElement('td');
        tdLabel.textContent = 'Reconciled Total (distinct)';
        tr.appendChild(tdLabel);
        if (explanation.ratio) {
          const tdNum = document.createElement('td');
          tdNum.textContent = String(explanation.reconciledTotal.numerator ?? 0);
          const tdDen = document.createElement('td');
          tdDen.textContent = String(explanation.reconciledTotal.denominator ?? 0);
          tr.append(tdNum, tdDen);
        }
        const tdVal = document.createElement('td');
        const recStr = formatMetricNumber(explanation.reconciledTotal.value, inferredFormat);
        const naiveStr =
          explanation.reconciledTotal.naiveAverage !== undefined &&
          explanation.reconciledTotal.naiveAverage !== null
            ? formatMetricNumber(explanation.reconciledTotal.naiveAverage, inferredFormat)
            : null;
        tdVal.textContent = naiveStr ? `${recStr} (vs ${naiveStr} naive avg)` : recStr;
        tr.appendChild(tdVal);
        tfoot.appendChild(tr);
        sTable.append(thead, tbody, tfoot);
      } else {
        sTable.append(thead, tbody);
      }
      splitWrap.appendChild(sTable);
    }

    body.appendChild(splitWrap);
  }

  // Host-supplied detail status or local ratio/records tabs
  const hostState = callbacks.hostDetailState;
  if (hostState.status === 'loading') {
    const box = document.createElement('div');
    box.className = 'pd-explain-state pd-explain-state-loading';
    box.setAttribute('data-pd-explain-state', 'loading');
    box.textContent = 'Loading underlying records from host...';
    body.appendChild(box);
  } else if (hostState.status === 'error') {
    const box = document.createElement('div');
    box.className = 'pd-explain-state pd-explain-state-error';
    box.setAttribute('data-pd-explain-state', 'error');
    box.setAttribute('role', 'alert');
    const msg = document.createElement('span');
    msg.textContent = `Host detail error: ${hostState.message}`;
    const retryBtn = document.createElement('button');
    retryBtn.type = 'button';
    retryBtn.className = 'pd-btn-mini';
    retryBtn.setAttribute('data-pd-explain-retry', 'true');
    retryBtn.textContent = 'Retry';
    retryBtn.addEventListener('click', () => callbacks.onRetryHostDetail());
    box.append(msg, retryBtn);
    body.appendChild(box);
  } else if (hostState.status === 'empty') {
    const box = document.createElement('div');
    box.className = 'pd-explain-state pd-explain-state-empty';
    box.setAttribute('data-pd-explain-state', 'empty');
    box.textContent = hostState.message ?? 'No underlying records returned for this selection.';
    body.appendChild(box);
  } else if (hostState.status === 'unavailable') {
    const box = document.createElement('div');
    box.className = 'pd-explain-state pd-explain-state-unavailable';
    box.setAttribute('data-pd-explain-state', 'unavailable');
    box.textContent =
      hostState.message ??
      'Underlying detail records are unavailable from this host source. The aggregate summary above remains valid.';
    body.appendChild(box);
  } else {
    const tabsWrap = document.createElement('div');
    tabsWrap.className = 'pd-explain-tabs';
    tabsWrap.setAttribute('role', 'tablist');

    const tabs: Array<{ id: 'records' | 'numerator' | 'denominator'; label: string }> = [
      { id: 'records', label: `Matched Rows (${explanation.rows.length})` },
    ];
    if (explanation.ratio) {
      tabs.push({
        id: 'numerator',
        label: `Numerator (${explanation.ratio.numerator.value ?? 0})`,
      });
      tabs.push({
        id: 'denominator',
        label: `Denominator (${explanation.ratio.denominator.value ?? 0})`,
      });
    }

    for (const tab of tabs) {
      const btn = document.createElement('button');
      btn.type = 'button';
      const active = callbacks.activeTab === tab.id;
      btn.className = active ? 'pd-btn-mini pd-explain-tab pd-explain-tab-active' : 'pd-btn-mini pd-explain-tab';
      btn.setAttribute('role', 'tab');
      btn.setAttribute('aria-selected', String(active));
      btn.setAttribute('data-pd-explain-tab', tab.id);
      btn.textContent = tab.label;
      btn.addEventListener('click', () => callbacks.onSelectTab(tab.id));
      tabsWrap.appendChild(btn);
    }
    body.appendChild(tabsWrap);

    let activeRows: DatasetRow[] =
      hostState.status === 'ready' ? hostState.rows : explanation.rows;
    if (callbacks.activeTab === 'numerator') {
      activeRows =
        hostState.status === 'ready' && hostState.numeratorRows
          ? hostState.numeratorRows
          : (explanation.ratio?.numerator.rows ?? []);
    } else if (callbacks.activeTab === 'denominator') {
      activeRows =
        hostState.status === 'ready' && hostState.denominatorRows
          ? hostState.denominatorRows
          : (explanation.ratio?.denominator.rows ?? []);
    }

    body.appendChild(
      renderRecordsPreviewTable(activeRows, 'No records match this selection.')
    );
  }

  // Carry analysis between views + Save & Share
  const footer = document.createElement('div');
  footer.className = 'pd-explain-footer';

  const openGroup = document.createElement('div');
  openGroup.className = 'pd-explain-action-group';
  for (const [target, label] of [
    ['table', 'Open as Table'],
    ['chart', 'Open as Chart'],
    ['studio', 'Open in Studio'],
  ] as const) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'pd-btn';
    btn.setAttribute('data-pd-explain-open', target);
    btn.textContent = label;
    btn.addEventListener('click', () => callbacks.onOpenAnalysis(target));
    openGroup.appendChild(btn);
  }

  const persistGroup = document.createElement('div');
  persistGroup.className = 'pd-explain-action-group';

  const saveLiveBtn = document.createElement('button');
  saveLiveBtn.type = 'button';
  saveLiveBtn.className = 'pd-btn';
  saveLiveBtn.setAttribute('data-pd-explain-save-live', 'true');
  saveLiveBtn.textContent = 'Save Live Question';
  saveLiveBtn.addEventListener('click', () => callbacks.onSaveQuestion('live'));

  const saveSnapBtn = document.createElement('button');
  saveSnapBtn.type = 'button';
  saveSnapBtn.className = 'pd-btn';
  saveSnapBtn.setAttribute('data-pd-explain-save-snapshot', 'true');
  saveSnapBtn.textContent = 'Save Dated Snapshot';
  saveSnapBtn.addEventListener('click', () => callbacks.onSaveQuestion('snapshot'));

  const shareBtn = document.createElement('button');
  shareBtn.type = 'button';
  shareBtn.className = 'pd-btn pd-btn-primary';
  shareBtn.setAttribute('data-pd-explain-share', 'true');
  shareBtn.textContent = 'Share Question Hash';

  const shareOut = document.createElement('code');
  shareOut.className = 'pd-explain-share-hash';
  shareOut.setAttribute('data-pd-explain-share-output', 'true');
  shareOut.style.display = callbacks.shareHash ? 'block' : 'none';
  if (callbacks.shareHash) shareOut.textContent = callbacks.shareHash;

  shareBtn.addEventListener('click', () => {
    const hash = callbacks.onShareQuestion();
    shareOut.textContent = hash;
    shareOut.style.display = 'block';
  });

  persistGroup.append(saveLiveBtn, saveSnapBtn, shareBtn);
  footer.append(openGroup, persistGroup, shareOut);

  drawerEl.append(body, footer);
  backdropEl.style.display = 'flex';

  if (activeTag) {
    drawerEl.querySelector<HTMLElement>(`[data-pd-explain-focus="${activeTag}"]`)?.focus();
  }
}

export function buildQuestionShareHash(question: SavedMetricQuestion): string {
  return encodeQuestionToHash(question);
}
