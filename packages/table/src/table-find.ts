import { formatTableCellValue } from './format.js';
import type { ResolvedTableMessages } from './messages.js';
import { getTableCellValue, getTableRowKey, type DisplayRow } from './row-model.js';
import type { TableColumn, TableOptions } from './types.js';

export interface TableFindMatch {
  rowKey: string;
  columnKey: string;
  displayIndex: number;
}

/** Pure zero-DOM matcher scanning formatted visible cells across display rows. */
export function computeTableFindMatches(
  query: string,
  displayRows: DisplayRow[],
  visibleCols: TableColumn[],
  options: TableOptions
): TableFindMatch[] {
  if (!query) return [];
  const matches: TableFindMatch[] = [];
  displayRows.forEach((entry, displayIndex) => {
    if (entry.kind !== 'data') return;
    const rowKey = getTableRowKey(options, entry.row, entry.dataIndex);
    for (const col of visibleCols) {
      const raw = getTableCellValue(entry.row, col);
      const text = col.format
        ? col.format(raw, entry.row)
        : col.valueFormat
          ? formatTableCellValue(raw, col.valueFormat)
          : raw === null || raw === undefined
            ? ''
            : String(raw);
      if (text.toLowerCase().includes(query)) {
        matches.push({ rowKey, columnKey: col.key, displayIndex });
      }
    }
  });
  return matches;
}

/** Formats the polite live-region string for Find position or empty state. */
export function formatTableFindAnnouncement(
  findQuery: string,
  matchCount: number,
  activeIndex: number,
  messages: ResolvedTableMessages,
  formatCount: (count: number) => string
): string {
  if (!findQuery) return '';
  if (matchCount === 0) return messages.findNoMatches;
  return messages.findPosition(formatCount(activeIndex + 1), formatCount(matchCount));
}

/** Syncs the Find status DOM node with the current match summary. */
export function syncTableFindStatusText(
  findStatusEl: HTMLElement | null,
  findQuery: string,
  matchCount: number,
  activeIndex: number,
  messages: ResolvedTableMessages,
  formatCount: (count: number) => string
): void {
  if (!findStatusEl) return;
  findStatusEl.textContent = formatTableFindAnnouncement(
    findQuery,
    matchCount,
    activeIndex,
    messages,
    formatCount
  );
}
