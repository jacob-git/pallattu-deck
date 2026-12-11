import { cloneQueryAst } from './serialize.js';
import type { QueryAst } from './types.js';

export class QueryHistoryStack {
  private readonly maxEntries: number;
  private past: QueryAst[] = [];
  private future: QueryAst[] = [];

  constructor(maxEntries = 100) {
    this.maxEntries = Math.max(1, maxEntries);
  }

  push(snapshot: QueryAst): void {
    this.past.push(cloneQueryAst(snapshot));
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

  undo(current: QueryAst): QueryAst | null {
    const prev = this.past.pop();
    if (!prev) return null;
    this.future.push(cloneQueryAst(current));
    return cloneQueryAst(prev);
  }

  redo(current: QueryAst): QueryAst | null {
    const next = this.future.pop();
    if (!next) return null;
    this.past.push(cloneQueryAst(current));
    return cloneQueryAst(next);
  }

  clear(): void {
    this.past = [];
    this.future = [];
  }
}
