import type {
  AnyDiffResult,
  DiffApprovalDecision,
  JsonDiffEntry,
  TableDiffRow,
  TextDiffHunk,
} from './types.js';
import type {
  DiffFilterKind,
  DiffLayoutMode,
  DiffMessages,
  DiffTextDirection,
  DiffTheme,
} from './ui-types.js';

export interface DiffRenderContext {
  diff: AnyDiffResult;
  layout: DiffLayoutMode;
  filter: DiffFilterKind;
  theme: DiffTheme;
  dir: DiffTextDirection;
  showApprovals: boolean;
  decisions: Readonly<Record<string, DiffApprovalDecision>>;
  focusedChangeId: string | null;
  canUndo: boolean;
  canRedo: boolean;
  messages: DiffMessages;
}

export interface DiffDomHandles {
  root: HTMLElement;
  toolbar: HTMLElement;
  summaryBar: HTMLElement;
  body: HTMLElement;
  liveRegion: HTMLElement;
}

export function getDiffChangeIds(diff: AnyDiffResult): string[] {
  if (diff.kind === 'text') return diff.hunks.map((h) => h.id);
  if (diff.kind === 'json') return diff.entries.map((e) => e.id);
  return diff.rows.filter((r) => r.status !== 'unchanged').map((r) => r.id);
}

function hunkMatchesFilter(hunk: TextDiffHunk, filter: DiffFilterKind): boolean {
  if (filter === 'all') return true;
  if (filter === 'added') return hunk.lines.some((l) => l.type === 'added');
  if (filter === 'removed') return hunk.lines.some((l) => l.type === 'removed');
  return hunk.lines.some((l) => l.type === 'added') && hunk.lines.some((l) => l.type === 'removed');
}

export function getVisibleDiffChangeIds(diff: AnyDiffResult, filter: DiffFilterKind): string[] {
  if (diff.kind === 'text') {
    return diff.hunks.filter((h) => hunkMatchesFilter(h, filter)).map((h) => h.id);
  }
  if (diff.kind === 'json') {
    return diff.entries
      .filter((e) => filter === 'all' || e.status === filter)
      .map((e) => e.id);
  }
  return diff.rows
    .filter((r) => r.status !== 'unchanged' && (filter === 'all' || r.status === filter))
    .map((r) => r.id);
}

export function createDiffDom(doc: Document): DiffDomHandles {
  const root = doc.createElement('div');
  root.className = 'pdiff-root';
  root.tabIndex = 0;
  root.setAttribute('role', 'region');

  const toolbar = doc.createElement('div');
  toolbar.className = 'pdiff-toolbar';
  toolbar.setAttribute('role', 'toolbar');

  const summaryBar = doc.createElement('div');
  summaryBar.className = 'pdiff-summary';

  const body = doc.createElement('div');
  body.className = 'pdiff-body';

  const liveRegion = doc.createElement('div');
  liveRegion.className = 'pdiff-sr-only';
  liveRegion.setAttribute('aria-live', 'polite');
  liveRegion.setAttribute('aria-atomic', 'true');

  root.appendChild(toolbar);
  root.appendChild(summaryBar);
  root.appendChild(body);
  root.appendChild(liveRegion);

  return { root, toolbar, summaryBar, body, liveRegion };
}

function captureFocusKey(root: HTMLElement): string | null {
  const active = root.ownerDocument.activeElement;
  if (!active || !(active instanceof HTMLElement) || !root.contains(active)) return null;
  return active.dataset.pdiffFocusKey ?? null;
}

function restoreFocusKey(root: HTMLElement, focusKey: string | null): void {
  if (!focusKey) return;
  const escaped = focusKey.replace(/"/g, '\\"');
  const el = root.querySelector<HTMLElement>(`[data-pdiff-focus-key="${escaped}"]`);
  if (el && el !== root.ownerDocument.activeElement) {
    el.focus({ preventScroll: true });
  }
}

function formatVal(val: unknown): string {
  if (val === undefined) return 'undefined';
  try {
    return typeof val === 'string' ? val : JSON.stringify(val);
  } catch {
    return String(val);
  }
}

function createItemCardHeader(
  doc: Document,
  id: string,
  title: string,
  statusPillText: string,
  statusClass: string,
  decision: DiffApprovalDecision,
  ctx: DiffRenderContext
): HTMLElement {
  const header = doc.createElement('div');
  header.className = 'pdiff-item-header';

  const left = doc.createElement('div');
  left.className = 'pdiff-group';

  const pill = doc.createElement('span');
  pill.className = `pdiff-pill ${statusClass}`;
  pill.textContent = statusPillText;
  left.appendChild(pill);

  const titleEl = doc.createElement('span');
  titleEl.className = 'pdiff-item-title';
  titleEl.textContent = title;
  left.appendChild(titleEl);
  header.appendChild(left);

  if (ctx.showApprovals) {
    const right = doc.createElement('div');
    right.className = 'pdiff-group';

    const statusBadge = doc.createElement('span');
    statusBadge.className = `pdiff-pill ${
      decision === 'accepted'
        ? 'pdiff-pill-add'
        : decision === 'rejected'
          ? 'pdiff-pill-rem'
          : 'pdiff-pill-pend'
    }`;
    statusBadge.dataset.role = 'decision-status';
    statusBadge.textContent =
      decision === 'accepted'
        ? ctx.messages.statusAccepted
        : decision === 'rejected'
          ? ctx.messages.statusRejected
          : ctx.messages.statusPending;
    right.appendChild(statusBadge);

    const accBtn = doc.createElement('button');
    accBtn.type = 'button';
    accBtn.className = 'pdiff-btn';
    accBtn.dataset.action = 'accept';
    accBtn.dataset.changeId = id;
    accBtn.dataset.pdiffFocusKey = `accept:${id}`;
    accBtn.setAttribute('aria-pressed', decision === 'accepted' ? 'true' : 'false');
    accBtn.textContent = ctx.messages.acceptChange;

    const rejBtn = doc.createElement('button');
    rejBtn.type = 'button';
    rejBtn.className = 'pdiff-btn';
    rejBtn.dataset.action = 'reject';
    rejBtn.dataset.changeId = id;
    rejBtn.dataset.pdiffFocusKey = `reject:${id}`;
    rejBtn.setAttribute('aria-pressed', decision === 'rejected' ? 'true' : 'false');
    rejBtn.textContent = ctx.messages.rejectChange;

    right.appendChild(accBtn);
    right.appendChild(rejBtn);
    header.appendChild(right);
  }

  return header;
}

function renderTextHunkCard(
  doc: Document,
  hunk: TextDiffHunk,
  ctx: DiffRenderContext
): HTMLElement {
  const decision = ctx.decisions[hunk.id] ?? 'pending';
  const card = doc.createElement('div');
  card.className = 'pdiff-item';
  card.dataset.changeId = hunk.id;
  card.dataset.focused = ctx.focusedChangeId === hunk.id ? 'true' : 'false';

  const hasAdd = hunk.lines.some((l) => l.type === 'added');
  const hasRem = hunk.lines.some((l) => l.type === 'removed');
  const badge = hasAdd && hasRem ? 'MODIFIED' : hasAdd ? 'ADDED' : 'REMOVED';
  const badgeCls =
    hasAdd && hasRem ? 'pdiff-pill-mod' : hasAdd ? 'pdiff-pill-add' : 'pdiff-pill-rem';

  card.appendChild(createItemCardHeader(doc, hunk.id, hunk.header, badge, badgeCls, decision, ctx));

  if (ctx.layout === 'unified') {
    const pane = doc.createElement('div');
    pane.className = 'pdiff-pane';
    for (const l of hunk.lines) {
      const row = doc.createElement('div');
      row.className = `pdiff-line ${
        l.type === 'added' ? 'pdiff-line-added' : l.type === 'removed' ? 'pdiff-line-removed' : ''
      }`;
      const num = doc.createElement('span');
      num.className = 'pdiff-linenum';
      num.textContent = l.type === 'removed' ? `-${l.oldLineNumber}` : l.type === 'added' ? `+${l.newLineNumber}` : `${l.oldLineNumber}`;
      const txt = doc.createElement('span');
      txt.textContent = l.text;
      row.appendChild(num);
      row.appendChild(txt);
      pane.appendChild(row);
    }
    card.appendChild(pane);
    return card;
  }

  const split = doc.createElement('div');
  split.className = 'pdiff-split';
  const leftPane = doc.createElement('div');
  leftPane.className = 'pdiff-pane';
  const rightPane = doc.createElement('div');
  rightPane.className = 'pdiff-pane';

  for (const l of hunk.lines) {
    if (l.type === 'context' || l.type === 'removed') {
      const rLeft = doc.createElement('div');
      rLeft.className = `pdiff-line ${l.type === 'removed' ? 'pdiff-line-removed' : ''}`;
      const nLeft = doc.createElement('span');
      nLeft.className = 'pdiff-linenum';
      nLeft.textContent = String(l.oldLineNumber ?? '');
      const tLeft = doc.createElement('span');
      tLeft.textContent = l.text;
      rLeft.appendChild(nLeft);
      rLeft.appendChild(tLeft);
      leftPane.appendChild(rLeft);
    }
    if (l.type === 'context' || l.type === 'added') {
      const rRight = doc.createElement('div');
      rRight.className = `pdiff-line ${l.type === 'added' ? 'pdiff-line-added' : ''}`;
      const nRight = doc.createElement('span');
      nRight.className = 'pdiff-linenum';
      nRight.textContent = String(l.newLineNumber ?? '');
      const tRight = doc.createElement('span');
      tRight.textContent = l.text;
      rRight.appendChild(nRight);
      rRight.appendChild(tRight);
      rightPane.appendChild(rRight);
    }
  }
  split.appendChild(leftPane);
  split.appendChild(rightPane);
  card.appendChild(split);
  return card;
}

function renderJsonEntryCard(
  doc: Document,
  entry: JsonDiffEntry,
  ctx: DiffRenderContext
): HTMLElement {
  const decision = ctx.decisions[entry.id] ?? 'pending';
  const card = doc.createElement('div');
  card.className = 'pdiff-item';
  card.dataset.changeId = entry.id;
  card.dataset.focused = ctx.focusedChangeId === entry.id ? 'true' : 'false';

  const cls =
    entry.status === 'added'
      ? 'pdiff-pill-add'
      : entry.status === 'removed'
        ? 'pdiff-pill-rem'
        : 'pdiff-pill-mod';
  card.appendChild(
    createItemCardHeader(doc, entry.id, entry.path, entry.status.toUpperCase(), cls, decision, ctx)
  );

  if (ctx.layout === 'unified') {
    const pane = doc.createElement('div');
    pane.className = 'pdiff-pane';
    if (entry.oldValue !== undefined) {
      const line = doc.createElement('div');
      line.className = 'pdiff-line pdiff-line-removed';
      line.textContent = `- ${formatVal(entry.oldValue)}`;
      pane.appendChild(line);
    }
    if (entry.newValue !== undefined) {
      const line = doc.createElement('div');
      line.className = 'pdiff-line pdiff-line-added';
      line.textContent = `+ ${formatVal(entry.newValue)}`;
      pane.appendChild(line);
    }
    card.appendChild(pane);
    return card;
  }

  const split = doc.createElement('div');
  split.className = 'pdiff-split';
  const left = doc.createElement('div');
  left.className = 'pdiff-pane';
  const right = doc.createElement('div');
  right.className = 'pdiff-pane';

  if (entry.oldValue !== undefined) {
    const l = doc.createElement('div');
    l.className = 'pdiff-line pdiff-line-removed';
    l.textContent = `${ctx.messages.beforeLabel}: ${formatVal(entry.oldValue)}`;
    left.appendChild(l);
  }
  if (entry.newValue !== undefined) {
    const r = doc.createElement('div');
    r.className = 'pdiff-line pdiff-line-added';
    r.textContent = `${ctx.messages.afterLabel}: ${formatVal(entry.newValue)}`;
    right.appendChild(r);
  }
  split.appendChild(left);
  split.appendChild(right);
  card.appendChild(split);
  return card;
}

function renderTableRowCard(
  doc: Document,
  row: TableDiffRow,
  ctx: DiffRenderContext
): HTMLElement {
  const decision = ctx.decisions[row.id] ?? 'pending';
  const card = doc.createElement('div');
  card.className = 'pdiff-item';
  card.dataset.changeId = row.id;
  card.dataset.focused = ctx.focusedChangeId === row.id ? 'true' : 'false';

  const cls =
    row.status === 'added'
      ? 'pdiff-pill-add'
      : row.status === 'removed'
        ? 'pdiff-pill-rem'
        : 'pdiff-pill-mod';
  card.appendChild(
    createItemCardHeader(doc, row.id, `Key ${row.key}`, row.status.toUpperCase(), cls, decision, ctx)
  );

  if (ctx.layout === 'unified') {
    const pane = doc.createElement('div');
    pane.className = 'pdiff-pane';
    for (const c of row.cells) {
      const line = doc.createElement('div');
      line.className = `pdiff-line ${
        c.status === 'added'
          ? 'pdiff-line-added'
          : c.status === 'removed'
            ? 'pdiff-line-removed'
            : 'pdiff-line-modified'
      }`;
      line.textContent = `${c.column}: ${c.oldValue !== undefined ? formatVal(c.oldValue) : 'none'} -> ${c.newValue !== undefined ? formatVal(c.newValue) : 'none'}`;
      pane.appendChild(line);
    }
    card.appendChild(pane);
    return card;
  }

  const split = doc.createElement('div');
  split.className = 'pdiff-split';
  const left = doc.createElement('div');
  left.className = 'pdiff-pane';
  const right = doc.createElement('div');
  right.className = 'pdiff-pane';

  for (const c of row.cells) {
    if (c.oldValue !== undefined) {
      const l = doc.createElement('div');
      l.className = `pdiff-line ${row.status === 'removed' ? 'pdiff-line-removed' : 'pdiff-line-modified'}`;
      l.textContent = `${c.column}: ${formatVal(c.oldValue)}`;
      left.appendChild(l);
    }
    if (c.newValue !== undefined) {
      const r = doc.createElement('div');
      r.className = `pdiff-line ${row.status === 'added' ? 'pdiff-line-added' : 'pdiff-line-modified'}`;
      r.textContent = `${c.column}: ${formatVal(c.newValue)}`;
      right.appendChild(r);
    }
  }

  split.appendChild(left);
  split.appendChild(right);
  card.appendChild(split);
  return card;
}

export function renderDiffViewer(dom: DiffDomHandles, ctx: DiffRenderContext): void {
  const doc = dom.root.ownerDocument;
  const focusKey = captureFocusKey(dom.root);

  dom.root.dataset.theme = ctx.theme;
  dom.root.dir = ctx.dir;
  dom.root.setAttribute('aria-label', ctx.messages.regionLabel);

  // Toolbar
  dom.toolbar.setAttribute('aria-label', ctx.messages.toolbarLabel);
  dom.toolbar.replaceChildren();

  const addBtn = (
    parent: HTMLElement,
    action: string,
    label: string,
    pressed?: boolean,
    disabled = false,
    extraData?: Record<string, string>
  ): void => {
    const btn = doc.createElement('button');
    btn.type = 'button';
    btn.className = 'pdiff-btn';
    btn.dataset.action = action;
    btn.dataset.pdiffFocusKey = extraData ? `${action}:${Object.values(extraData).join(':')}` : action;
    if (pressed !== undefined) btn.setAttribute('aria-pressed', pressed ? 'true' : 'false');
    btn.disabled = disabled;
    btn.textContent = label;
    if (extraData) {
      for (const [k, v] of Object.entries(extraData)) btn.dataset[k] = v;
    }
    parent.appendChild(btn);
  };

  const left = doc.createElement('div');
  left.className = 'pdiff-group';
  addBtn(left, 'set-layout', ctx.messages.sideBySide, ctx.layout === 'side-by-side', false, {
    layout: 'side-by-side',
  });
  addBtn(left, 'set-layout', ctx.messages.unified, ctx.layout === 'unified', false, {
    layout: 'unified',
  });

  const filters: Array<{ kind: DiffFilterKind; label: string }> = [
    { kind: 'all', label: ctx.messages.filterAll },
    { kind: 'added', label: ctx.messages.filterAdded },
    { kind: 'removed', label: ctx.messages.filterRemoved },
    { kind: 'modified', label: ctx.messages.filterModified },
  ];
  for (const f of filters) {
    addBtn(left, 'set-filter', f.label, ctx.filter === f.kind, false, { filter: f.kind });
  }

  const visibleIds = getVisibleDiffChangeIds(ctx.diff, ctx.filter);

  const right = doc.createElement('div');
  right.className = 'pdiff-group';
  addBtn(right, 'prev-change', ctx.messages.prevChange, undefined, visibleIds.length === 0);
  addBtn(right, 'next-change', ctx.messages.nextChange, undefined, visibleIds.length === 0);
  if (ctx.showApprovals) {
    addBtn(right, 'accept-all', ctx.messages.acceptAll, undefined, visibleIds.length === 0);
    addBtn(right, 'reject-all', ctx.messages.rejectAll, undefined, visibleIds.length === 0);
    addBtn(right, 'undo', ctx.messages.undo, undefined, !ctx.canUndo);
    addBtn(right, 'redo', ctx.messages.redo, undefined, !ctx.canRedo);
  }

  dom.toolbar.appendChild(left);
  dom.toolbar.appendChild(right);

  // Summary bar
  dom.summaryBar.replaceChildren();
  const s = ctx.diff.summary;
  const addPill = (text: string, cls: string) => {
    const p = doc.createElement('span');
    p.className = `pdiff-pill ${cls}`;
    p.textContent = text;
    dom.summaryBar.appendChild(p);
  };
  addPill(`+${s.added} ${ctx.messages.filterAdded}`, 'pdiff-pill-add');
  addPill(`-${s.removed} ${ctx.messages.filterRemoved}`, 'pdiff-pill-rem');
  addPill(`~${s.modified} ${ctx.messages.filterModified}`, 'pdiff-pill-mod');

  // Body
  dom.body.replaceChildren();
  if (visibleIds.length === 0) {
    const empty = doc.createElement('div');
    empty.className = 'pdiff-empty';
    empty.textContent = ctx.messages.emptyChanges;
    dom.body.appendChild(empty);
    restoreFocusKey(dom.root, focusKey);
    return;
  }

  if (ctx.diff.kind === 'text') {
    for (const h of ctx.diff.hunks) {
      if (hunkMatchesFilter(h, ctx.filter)) {
        dom.body.appendChild(renderTextHunkCard(doc, h, ctx));
      }
    }
  } else if (ctx.diff.kind === 'json') {
    for (const e of ctx.diff.entries) {
      if (ctx.filter === 'all' || e.status === ctx.filter) {
        dom.body.appendChild(renderJsonEntryCard(doc, e, ctx));
      }
    }
  } else {
    for (const r of ctx.diff.rows) {
      if (r.status !== 'unchanged' && (ctx.filter === 'all' || r.status === ctx.filter)) {
        dom.body.appendChild(renderTableRowCard(doc, r, ctx));
      }
    }
  }

  restoreFocusKey(dom.root, focusKey);
}
