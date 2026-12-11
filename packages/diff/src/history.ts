import type { DiffApprovalDecision } from './types.js';

export class DiffHistoryStack {
  private readonly maxEntries: number;
  private past: Array<Record<string, DiffApprovalDecision>> = [];
  private future: Array<Record<string, DiffApprovalDecision>> = [];

  constructor(maxEntries = 100) {
    this.maxEntries = Math.max(1, maxEntries);
  }

  push(decisions: Readonly<Record<string, DiffApprovalDecision>>): void {
    this.past.push({ ...decisions });
    if (this.past.length > this.maxEntries) {
      this.past.shift();
    }
    this.future = [];
  }

  canUndo(): boolean {
    return this.past.length > 0;
  }

  canRedo(): boolean {
    return this.future.length > 0;
  }

  undo(
    current: Readonly<Record<string, DiffApprovalDecision>>
  ): Record<string, DiffApprovalDecision> | null {
    const prev = this.past.pop();
    if (!prev) return null;
    this.future.push({ ...current });
    return { ...prev };
  }

  redo(
    current: Readonly<Record<string, DiffApprovalDecision>>
  ): Record<string, DiffApprovalDecision> | null {
    const next = this.future.pop();
    if (!next) return null;
    this.past.push({ ...current });
    return { ...next };
  }

  clear(): void {
    this.past = [];
    this.future = [];
  }
}
