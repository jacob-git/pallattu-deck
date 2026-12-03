import type { DatasetRow } from './types.js';

export interface ParseCsvOptions {
  delimiter?: string;
  hasHeader?: boolean;
  coerceTypes?: boolean;
}

const NUMERIC_PATTERN = /^-?\d+(?:\.\d+)?$/;

function coerceValue(raw: string): unknown {
  const trimmed = raw.trim();
  if (trimmed === '') return null;
  if (trimmed === 'true') return true;
  if (trimmed === 'false') return false;
  if (NUMERIC_PATTERN.test(trimmed)) {
    const num = Number(trimmed);
    if (Number.isFinite(num)) return num;
  }
  return raw;
}

export function parseCsvMatrix(text: string, delimiter = ','): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  const input = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;

  for (let i = 0; i < input.length; i++) {
    const ch = input[i]!;

    if (inQuotes) {
      if (ch === '"') {
        if (input[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(cell);
      cell = '';
    } else if (ch === '\r') {
      if (input[i + 1] === '\n') i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else if (ch === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }

  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }

  return rows.filter((r) => r.length > 1 || (r.length === 1 && r[0]!.trim() !== ''));
}

export function parseCsv(text: string, options: ParseCsvOptions = {}): DatasetRow[] {
  const delimiter = options.delimiter ?? ',';
  const hasHeader = options.hasHeader ?? true;
  const coerceTypes = options.coerceTypes ?? true;

  const matrix = parseCsvMatrix(text, delimiter);
  if (matrix.length === 0) return [];

  let headers: string[];
  let startIdx: number;

  if (hasHeader) {
    headers = matrix[0]!.map((h, idx) => {
      const cleaned = h.trim();
      return cleaned !== '' ? cleaned : `col_${idx + 1}`;
    });
    startIdx = 1;
  } else {
    const colCount = matrix[0]!.length;
    headers = Array.from({ length: colCount }, (_, idx) => `col_${idx + 1}`);
    startIdx = 0;
  }

  const output: DatasetRow[] = [];
  for (let i = startIdx; i < matrix.length; i++) {
    const cells = matrix[i]!;
    const record: DatasetRow = {};
    for (let c = 0; c < headers.length; c++) {
      const key = headers[c]!;
      const raw = cells[c] ?? '';
      record[key] = coerceTypes ? coerceValue(raw) : raw;
    }
    output.push(record);
  }

  return output;
}
