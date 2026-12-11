import type { ScheduleTask } from './types.js';

function cloneTasks(tasks: readonly ScheduleTask[]): ScheduleTask[] {
  return tasks.map((t) => ({ ...t }));
}

export class ScheduleHistoryStack {
  private readonly maxEntries: number;
  private entries: ScheduleTask[][] = [];
  private cursor = -1;

  constructor(initialTasks: readonly ScheduleTask[] = [], maxEntries = 100) {
    this.maxEntries = Math.max(2, maxEntries);
    this.entries = [cloneTasks(initialTasks)];
    this.cursor = 0;
  }

  reset(tasks: readonly ScheduleTask[]): void {
    this.entries = [cloneTasks(tasks)];
    this.cursor = 0;
  }

  push(tasks: readonly ScheduleTask[]): void {
    if (this.cursor < this.entries.length - 1) {
      this.entries = this.entries.slice(0, this.cursor + 1);
    }
    this.entries.push(cloneTasks(tasks));
    if (this.entries.length > this.maxEntries) {
      this.entries.shift();
    }
    this.cursor = this.entries.length - 1;
  }

  canUndo(): boolean {
    return this.cursor > 0;
  }

  canRedo(): boolean {
    return this.cursor >= 0 && this.cursor < this.entries.length - 1;
  }

  undo(): ScheduleTask[] | null {
    if (!this.canUndo()) return null;
    this.cursor -= 1;
    const entry = this.entries[this.cursor];
    return entry ? cloneTasks(entry) : null;
  }

  redo(): ScheduleTask[] | null {
    if (!this.canRedo()) return null;
    this.cursor += 1;
    const entry = this.entries[this.cursor];
    return entry ? cloneTasks(entry) : null;
  }
}
