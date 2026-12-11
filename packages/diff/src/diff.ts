import { DiffHistoryStack } from './history.js';
import {
  createDiffDom,
  getDiffChangeIds,
  getVisibleDiffChangeIds,
  renderDiffViewer,
  type DiffDomHandles,
} from './render-viewer.js';
import { cloneDiffValue } from './serialize.js';
import type { AnyDiffResult, DiffApprovalDecision } from './types.js';
import { ensureDiffStyles } from './ui-styles.js';
import {
  defaultDiffMessages,
  type DiffFilterKind,
  type DiffLayoutMode,
  type DiffMessages,
  type DiffTextDirection,
  type DiffTheme,
  type PallattuDiffOptions,
  type PallattuDiffState,
} from './ui-types.js';

export class PallattuDiff {
  private readonly container: HTMLElement;
  private options: PallattuDiffOptions;
  private diff: AnyDiffResult;
  private layout: DiffLayoutMode;
  private filter: DiffFilterKind;
  private decisions: Record<string, DiffApprovalDecision> = {};
  private focusedChangeId: string | null = null;
  private history = new DiffHistoryStack(100);
  private destroyed = false;

  private readonly dom: DiffDomHandles;
  private readonly onClickBound: (e: MouseEvent) => void;
  private readonly onKeyDownBound: (e: KeyboardEvent) => void;

  constructor(container: HTMLElement, options: PallattuDiffOptions) {
    if (typeof document === 'undefined') {
      throw new Error('PallattuDiff requires a browser DOM environment.');
    }
    this.container = container;
    this.options = { ...options };
    this.diff = cloneDiffValue(options.diff);
    this.layout = options.layout ?? 'side-by-side';
    this.filter = options.filter ?? 'all';
    this.initDecisions(options.decisions);

    const rootNode = container.getRootNode?.();
    if (typeof ShadowRoot !== 'undefined' && rootNode instanceof ShadowRoot) {
      ensureDiffStyles(rootNode);
    } else {
      ensureDiffStyles(container.ownerDocument);
    }

    this.dom = createDiffDom(container.ownerDocument);
    this.container.replaceChildren(this.dom.root);

    this.onClickBound = (e) => this.handleClick(e);
    this.onKeyDownBound = (e) => this.handleKeyDown(e);

    this.dom.root.addEventListener('click', this.onClickBound);
    this.dom.root.addEventListener('keydown', this.onKeyDownBound);

    this.render();
  }

  private initDecisions(provided?: Readonly<Record<string, DiffApprovalDecision>>): void {
    const next: Record<string, DiffApprovalDecision> = {};
    for (const id of getDiffChangeIds(this.diff)) {
      next[id] = provided?.[id] ?? 'pending';
    }
    this.decisions = next;
    const firstId = getVisibleDiffChangeIds(this.diff, this.filter)[0] ?? null;
    this.focusedChangeId = firstId;
  }

  private getTheme(): DiffTheme {
    return this.options.theme ?? 'light';
  }

  private getDirection(): DiffTextDirection {
    return this.options.dir ?? 'ltr';
  }

  private getMessages(): DiffMessages {
    return { ...defaultDiffMessages, ...(this.options.messages ?? {}) };
  }

  private announce(message: string): void {
    if (!this.destroyed) {
      this.dom.liveRegion.textContent = message;
    }
  }

  private countStats(): { accepted: number; rejected: number; pending: number } {
    let accepted = 0;
    let rejected = 0;
    let pending = 0;
    for (const id of getDiffChangeIds(this.diff)) {
      const d = this.decisions[id] ?? 'pending';
      if (d === 'accepted') accepted += 1;
      else if (d === 'rejected') rejected += 1;
      else pending += 1;
    }
    return { accepted, rejected, pending };
  }

  private emitDecisionChange(
    changedId: string | null,
    decision: DiffApprovalDecision | 'bulk'
  ): void {
    const counts = this.countStats();
    this.options.onDecisionChange?.({
      decisions: { ...this.decisions },
      changedId,
      decision,
      acceptedCount: counts.accepted,
      rejectedCount: counts.rejected,
      pendingCount: counts.pending,
    });
  }

  private handleClick(e: MouseEvent): void {
    const btn = (e.target as HTMLElement | null)?.closest<HTMLButtonElement>('button[data-action]');
    if (!btn || btn.disabled) return;
    const action = btn.dataset.action;

    if (action === 'set-layout') {
      const next = btn.dataset.layout === 'unified' ? 'unified' : 'side-by-side';
      this.setLayout(next);
      return;
    }
    if (action === 'set-filter') {
      const next = (btn.dataset.filter ?? 'all') as DiffFilterKind;
      this.setFilter(next);
      return;
    }
    if (action === 'next-change') {
      this.nextChange();
      return;
    }
    if (action === 'prev-change') {
      this.prevChange();
      return;
    }
    if (action === 'accept-all') {
      this.acceptAll();
      return;
    }
    if (action === 'reject-all') {
      this.rejectAll();
      return;
    }
    if (action === 'undo') {
      this.undo();
      return;
    }
    if (action === 'redo') {
      this.redo();
      return;
    }

    const changeId = btn.dataset.changeId;
    if (!changeId) return;
    if (action === 'accept') {
      this.focusedChangeId = changeId;
      this.setDecision(changeId, 'accepted');
    } else if (action === 'reject') {
      this.focusedChangeId = changeId;
      this.setDecision(changeId, 'rejected');
    }
  }

  private handleKeyDown(e: KeyboardEvent): void {
    const isMeta = e.ctrlKey || e.metaKey;
    if (isMeta && e.key.toLowerCase() === 'z' && !e.shiftKey) {
      e.preventDefault();
      this.undo();
      return;
    }
    if ((isMeta && e.key.toLowerCase() === 'y') || (isMeta && e.key.toLowerCase() === 'z' && e.shiftKey)) {
      e.preventDefault();
      this.redo();
      return;
    }

    const activeTag = (e.target as HTMLElement | null)?.tagName;
    if (activeTag === 'INPUT' || activeTag === 'TEXTAREA' || activeTag === 'SELECT') return;

    if (e.key === 'n' || e.key === 'ArrowDown') {
      e.preventDefault();
      this.nextChange();
      return;
    }
    if (e.key === 'p' || e.key === 'ArrowUp') {
      e.preventDefault();
      this.prevChange();
      return;
    }
    if (e.key === 'a' && this.focusedChangeId && (this.options.showApprovals ?? true)) {
      e.preventDefault();
      this.setDecision(this.focusedChangeId, 'accepted');
      return;
    }
    if (e.key === 'r' && this.focusedChangeId && (this.options.showApprovals ?? true)) {
      e.preventDefault();
      this.setDecision(this.focusedChangeId, 'rejected');
    }
  }

  update(nextOptions: Partial<PallattuDiffOptions>): void {
    if (this.destroyed) return;
    const prevDiff = this.options.diff;
    this.options = { ...this.options, ...nextOptions };
    if (nextOptions.diff && nextOptions.diff !== prevDiff) {
      this.diff = cloneDiffValue(nextOptions.diff);
      this.history.clear();
      this.initDecisions(nextOptions.decisions);
    } else if (nextOptions.decisions) {
      this.decisions = { ...this.decisions, ...nextOptions.decisions };
    }
    if (nextOptions.layout) this.layout = nextOptions.layout;
    if (nextOptions.filter) this.filter = nextOptions.filter;
    this.render();
  }

  setDiff(diff: AnyDiffResult, decisions?: Readonly<Record<string, DiffApprovalDecision>>): void {
    this.update({ diff, decisions });
  }

  setLayout(layout: DiffLayoutMode): void {
    if (this.destroyed || this.layout === layout) return;
    this.layout = layout;
    this.render();
    this.options.onLayoutChange?.(layout);
  }

  setFilter(filter: DiffFilterKind): void {
    if (this.destroyed || this.filter === filter) return;
    this.filter = filter;
    const visible = getVisibleDiffChangeIds(this.diff, filter);
    if (!this.focusedChangeId || !visible.includes(this.focusedChangeId)) {
      this.focusedChangeId = visible[0] ?? null;
    }
    this.render();
    this.options.onFilterChange?.(filter);
  }

  setTheme(theme: DiffTheme): void {
    this.update({ theme });
  }

  setDirection(dir: DiffTextDirection): void {
    this.update({ dir });
  }

  setDecision(id: string, decision: DiffApprovalDecision): void {
    if (this.destroyed) return;
    this.history.push(this.decisions);
    this.decisions = { ...this.decisions, [id]: decision };
    this.render();
    this.emitDecisionChange(id, decision);
    this.announce(
      this.getMessages()
        .decisionAnnouncement.replace('{id}', id)
        .replace('{decision}', decision)
    );
  }

  acceptAll(): void {
    if (this.destroyed) return;
    const visible = getVisibleDiffChangeIds(this.diff, this.filter);
    if (visible.length === 0) return;
    this.history.push(this.decisions);
    const next = { ...this.decisions };
    for (const id of visible) next[id] = 'accepted';
    this.decisions = next;
    this.render();
    this.emitDecisionChange(null, 'bulk');
  }

  rejectAll(): void {
    if (this.destroyed) return;
    const visible = getVisibleDiffChangeIds(this.diff, this.filter);
    if (visible.length === 0) return;
    this.history.push(this.decisions);
    const next = { ...this.decisions };
    for (const id of visible) next[id] = 'rejected';
    this.decisions = next;
    this.render();
    this.emitDecisionChange(null, 'bulk');
  }

  nextChange(): void {
    const visible = getVisibleDiffChangeIds(this.diff, this.filter);
    if (visible.length === 0) return;
    const idx = this.focusedChangeId ? visible.indexOf(this.focusedChangeId) : -1;
    const nextIdx = idx < 0 ? 0 : (idx + 1) % visible.length;
    this.focusedChangeId = visible[nextIdx]!;
    this.render();
    this.announce(
      this.getMessages()
        .movedFocusAnnouncement.replace('{index}', String(nextIdx + 1))
        .replace('{total}', String(visible.length))
    );
  }

  prevChange(): void {
    const visible = getVisibleDiffChangeIds(this.diff, this.filter);
    if (visible.length === 0) return;
    const idx = this.focusedChangeId ? visible.indexOf(this.focusedChangeId) : 0;
    const prevIdx = idx <= 0 ? visible.length - 1 : idx - 1;
    this.focusedChangeId = visible[prevIdx]!;
    this.render();
    this.announce(
      this.getMessages()
        .movedFocusAnnouncement.replace('{index}', String(prevIdx + 1))
        .replace('{total}', String(visible.length))
    );
  }

  undo(): boolean {
    if (this.destroyed) return false;
    const prev = this.history.undo(this.decisions);
    if (!prev) return false;
    this.decisions = prev;
    this.render();
    this.emitDecisionChange(null, 'bulk');
    return true;
  }

  redo(): boolean {
    if (this.destroyed) return false;
    const next = this.history.redo(this.decisions);
    if (!next) return false;
    this.decisions = next;
    this.render();
    this.emitDecisionChange(null, 'bulk');
    return true;
  }

  getDecisions(): Record<string, DiffApprovalDecision> {
    return { ...this.decisions };
  }

  getState(): PallattuDiffState {
    const counts = this.countStats();
    return {
      diff: cloneDiffValue(this.diff),
      layout: this.layout,
      filter: this.filter,
      decisions: { ...this.decisions },
      focusedChangeId: this.focusedChangeId,
      acceptedCount: counts.accepted,
      rejectedCount: counts.rejected,
      pendingCount: counts.pending,
      canUndo: this.history.canUndo(),
      canRedo: this.history.canRedo(),
    };
  }

  private render(): void {
    if (this.destroyed) return;
    renderDiffViewer(this.dom, {
      diff: this.diff,
      layout: this.layout,
      filter: this.filter,
      theme: this.getTheme(),
      dir: this.getDirection(),
      showApprovals: this.options.showApprovals ?? true,
      decisions: this.decisions,
      focusedChangeId: this.focusedChangeId,
      canUndo: this.history.canUndo(),
      canRedo: this.history.canRedo(),
      messages: this.getMessages(),
    });
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.dom.root.removeEventListener('click', this.onClickBound);
    this.dom.root.removeEventListener('keydown', this.onKeyDownBound);
    this.container.replaceChildren();
  }
}
