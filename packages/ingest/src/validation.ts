import { assertNotAborted } from './errors.js';
import type {
  ColumnMappingResult,
  ExportFailedRowsOptions,
  IngestBulkFix,
  IngestCellValue,
  IngestFieldSpec,
  IngestSchema,
  IngestValidationIssue,
  IngestValidationResult,
  ParsedIngestRow,
  ParsedIngestTable,
  ValidatedIngestRow,
} from './types.js';
import { excelSerialToIsoDate } from './xlsx-reader.js';

const FORMULA_PREFIX_RE = /^[=+\-@\t\r]/;
const CURRENCY_STRIP_RE = /[$€£¥₹\u00A0\s]|^(?:USD|EUR|GBP|JPY|INR)\b|\b(?:USD|EUR|GBP|JPY|INR)$/gi;
const ISO_DATE_ONLY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const US_DATE_RE = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/;

function isValidCalendarDate(year: number, month: number, day: number): boolean {
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const dt = new Date(Date.UTC(year, month - 1, day));
  return (
    dt.getUTCFullYear() === year &&
    dt.getUTCMonth() === month - 1 &&
    dt.getUTCDate() === day
  );
}

function parseNumericString(raw: string, decimalSep: '.' | ',' | 'auto'): number | null {
  let s = raw.trim();
  let negative = false;
  if (s.startsWith('(') && s.endsWith(')')) {
    negative = true;
    s = s.slice(1, -1).trim();
  }
  s = s.replace(CURRENCY_STRIP_RE, '').replace(/%$/, '').trim();
  if (s === '') return null;

  let resolvedSep = decimalSep;
  if (resolvedSep === 'auto') {
    const lastComma = s.lastIndexOf(',');
    const lastDot = s.lastIndexOf('.');
    if (lastComma >= 0 && lastDot >= 0) {
      resolvedSep = lastComma > lastDot ? ',' : '.';
    } else if (lastComma >= 0) {
      resolvedSep = /^-?\d{1,3}(,\d{3})+$/.test(s) ? '.' : ',';
    } else {
      resolvedSep = '.';
    }
  }

  let normalized =
    resolvedSep === ','
      ? s.replace(/\./g, '').replace(',', '.')
      : s.replace(/,/g, '');

  if (!/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(normalized)) {
    return null;
  }

  const num = Number(normalized);
  if (!Number.isFinite(num)) return null;
  return negative ? -num : num;
}

function parseDateValue(raw: unknown): string | null {
  if (raw instanceof Date) {
    return Number.isNaN(raw.getTime()) ? null : raw.toISOString().slice(0, 10);
  }
  if (typeof raw === 'number') {
    return Number.isFinite(raw) ? excelSerialToIsoDate(raw).slice(0, 10) : null;
  }
  const s = String(raw).trim();
  const isoOnly = ISO_DATE_ONLY_RE.exec(s);
  if (isoOnly) {
    const y = Number(isoOnly[1]);
    const m = Number(isoOnly[2]);
    const d = Number(isoOnly[3]);
    return isValidCalendarDate(y, m, d) ? s : null;
  }
  const us = US_DATE_RE.exec(s);
  if (us) {
    const m = Number(us[1]);
    const d = Number(us[2]);
    const y = Number(us[3]);
    if (!isValidCalendarDate(y, m, d)) return null;
    return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  }
  const ts = Date.parse(s);
  if (!Number.isNaN(ts)) {
    return new Date(ts).toISOString().slice(0, 10);
  }
  return null;
}

export function coerceIngestValue(
  raw: unknown,
  field: IngestFieldSpec
): { ok: true; value: unknown } | { ok: false; message: string } {
  const isEmpty =
    raw === null ||
    raw === undefined ||
    (typeof raw === 'string' && raw.trim() === '');

  if (isEmpty) {
    return { ok: true, value: field.defaultValue !== undefined ? field.defaultValue : null };
  }

  switch (field.type) {
    case 'string': {
      const str = String(raw);
      return { ok: true, value: field.trim === false ? str : str.trim() };
    }
    case 'number': {
      if (typeof raw === 'number') {
        return Number.isFinite(raw)
          ? { ok: true, value: raw }
          : { ok: false, message: 'Expected a finite number.' };
      }
      const num = parseNumericString(String(raw), field.decimalSeparator ?? 'auto');
      return num === null
        ? { ok: false, message: `Invalid number "${String(raw)}".` }
        : { ok: true, value: num };
    }
    case 'boolean': {
      if (typeof raw === 'boolean') return { ok: true, value: raw };
      const norm = String(raw).trim().toLowerCase();
      if (norm === 'true' || norm === 'yes' || norm === 'y' || norm === '1') {
        return { ok: true, value: true };
      }
      if (norm === 'false' || norm === 'no' || norm === 'n' || norm === '0') {
        return { ok: true, value: false };
      }
      return { ok: false, message: `Invalid boolean "${String(raw)}".` };
    }
    case 'date': {
      const parsed = parseDateValue(raw);
      return parsed === null
        ? { ok: false, message: `Invalid date "${String(raw)}".` }
        : { ok: true, value: parsed };
    }
    case 'enum': {
      const rawStr = String(raw).trim();
      const allowed = field.enumValues ?? [];
      const ci = field.caseInsensitiveEnum !== false;
      const match = allowed.find((item) =>
        ci ? item.toLowerCase() === rawStr.toLowerCase() : item === rawStr
      );
      return match === undefined
        ? {
            ok: false,
            message: `Expected one of [${allowed.join(', ')}], got "${rawStr}".`,
          }
        : { ok: true, value: match };
    }
  }
}

function isColumnMappingResult(
  mapping: ColumnMappingResult | Record<string, string | null>
): mapping is ColumnMappingResult {
  return (
    'bySource' in mapping &&
    typeof mapping.bySource === 'object' &&
    mapping.bySource !== null &&
    'entries' in mapping
  );
}

function resolveTargetToSourceMap(
  mapping: ColumnMappingResult | Record<string, string | null>
): Map<string, string> {
  const bySource = isColumnMappingResult(mapping) ? mapping.bySource : mapping;
  const targetToSource = new Map<string, string>();
  for (const [sourceHeader, targetKey] of Object.entries(bySource)) {
    if (targetKey && !targetToSource.has(targetKey)) {
      targetToSource.set(targetKey, sourceHeader);
    }
  }
  return targetToSource;
}

export function summarizeValidationResult(
  headers: string[],
  rows: ValidatedIngestRow[]
): IngestValidationResult {
  const validRows: ValidatedIngestRow[] = [];
  const invalidRows: ValidatedIngestRow[] = [];
  const columnErrorCounts: Record<string, number> = {};

  for (const row of rows) {
    if (row.valid && row.issues.length === 0) {
      validRows.push(row);
    } else {
      invalidRows.push(row);
      for (const issue of row.issues) {
        columnErrorCounts[issue.fieldKey] = (columnErrorCounts[issue.fieldKey] ?? 0) + 1;
      }
    }
  }

  return {
    headers,
    rows,
    validRows,
    invalidRows,
    totalRows: rows.length,
    validCount: validRows.length,
    invalidCount: invalidRows.length,
    columnErrorCounts,
  };
}

export async function validateIngestRows(
  table: ParsedIngestTable,
  mapping: ColumnMappingResult | Record<string, string | null>,
  schema: IngestSchema,
  options?: { signal?: AbortSignal }
): Promise<IngestValidationResult> {
  assertNotAborted(options?.signal);
  const targetToSource = resolveTargetToSourceMap(mapping);
  const uniqueSeen = new Map<string, Map<string, number>>();
  const validatedRows: ValidatedIngestRow[] = [];

  for (const sourceRow of table.rows) {
    assertNotAborted(options?.signal);
    const data: Record<string, unknown> = {};
    const issues: IngestValidationIssue[] = [];

    for (const field of schema.fields) {
      const sourceHeader = targetToSource.get(field.key);
      const rawVal = sourceHeader !== undefined ? sourceRow.record[sourceHeader] : undefined;
      const transformed = field.transform ? field.transform(rawVal, sourceRow.record) : rawVal;
      const coerced = coerceIngestValue(transformed, field);

      if (!coerced.ok) {
        data[field.key] = null;
        issues.push({
          rowIndex: sourceRow.rowIndex,
          fieldKey: field.key,
          code: 'type',
          message: coerced.message,
          value: rawVal,
        });
        continue;
      }

      const value = coerced.value;
      data[field.key] = value;

      if (field.required && (value === null || value === undefined || value === '')) {
        issues.push({
          rowIndex: sourceRow.rowIndex,
          fieldKey: field.key,
          code: 'required',
          message: `${field.label ?? field.key} is required.`,
          value,
        });
        continue;
      }

      if (value !== null && value !== undefined) {
        if (field.type === 'number' && typeof value === 'number') {
          if (field.min !== undefined && value < field.min) {
            issues.push({
              rowIndex: sourceRow.rowIndex,
              fieldKey: field.key,
              code: 'min',
              message: `${field.label ?? field.key} must be at least ${field.min}.`,
              value,
            });
          }
          if (field.max !== undefined && value > field.max) {
            issues.push({
              rowIndex: sourceRow.rowIndex,
              fieldKey: field.key,
              code: 'max',
              message: `${field.label ?? field.key} must be at most ${field.max}.`,
              value,
            });
          }
        } else if (typeof value === 'string') {
          if (field.min !== undefined && value.length < field.min) {
            issues.push({
              rowIndex: sourceRow.rowIndex,
              fieldKey: field.key,
              code: 'min',
              message: `${field.label ?? field.key} must be at least ${field.min} characters.`,
              value,
            });
          }
          if (field.max !== undefined && value.length > field.max) {
            issues.push({
              rowIndex: sourceRow.rowIndex,
              fieldKey: field.key,
              code: 'max',
              message: `${field.label ?? field.key} must be at most ${field.max} characters.`,
              value,
            });
          }
        }

        if (field.pattern) {
          field.pattern.lastIndex = 0;
          if (!field.pattern.test(String(value))) {
            issues.push({
              rowIndex: sourceRow.rowIndex,
              fieldKey: field.key,
              code: 'pattern',
              message: `${field.label ?? field.key} does not match expected format.`,
              value,
            });
          }
        }

        if (field.unique && value !== '') {
          let fieldMap = uniqueSeen.get(field.key);
          if (!fieldMap) {
            fieldMap = new Map();
            uniqueSeen.set(field.key, fieldMap);
          }
          const sig = `${typeof value}:${String(value)}`;
          const firstRow = fieldMap.get(sig);
          if (firstRow !== undefined) {
            issues.push({
              rowIndex: sourceRow.rowIndex,
              fieldKey: field.key,
              code: 'unique',
              message: `Duplicate value (first seen on row ${firstRow}).`,
              value,
            });
          } else {
            fieldMap.set(sig, sourceRow.rowIndex);
          }
        }
      }

      if (field.validate) {
        const customErr = await field.validate(value, data, sourceRow.rowIndex);
        if (customErr) {
          issues.push({
            rowIndex: sourceRow.rowIndex,
            fieldKey: field.key,
            code: 'custom',
            message: customErr,
            value,
          });
        }
      }
    }

    if (schema.validateRow) {
      const rowErr = await schema.validateRow(data, sourceRow.rowIndex);
      if (typeof rowErr === 'string' && rowErr !== '') {
        issues.push({
          rowIndex: sourceRow.rowIndex,
          fieldKey: '_row',
          code: 'custom',
          message: rowErr,
        });
      } else if (Array.isArray(rowErr)) {
        for (const item of rowErr) {
          issues.push({
            rowIndex: sourceRow.rowIndex,
            fieldKey: item.fieldKey,
            code: 'custom',
            message: item.message,
          });
        }
      }
    }

    validatedRows.push({
      rowIndex: sourceRow.rowIndex,
      raw: { ...sourceRow.record },
      data,
      valid: issues.length === 0,
      issues,
    });
  }

  return summarizeValidationResult(table.headers, validatedRows);
}

export function applyIngestCellEdit(
  table: ParsedIngestTable,
  rowIndex: number,
  header: string,
  value: IngestCellValue
): ParsedIngestTable {
  const colIdx = table.headers.indexOf(header);
  const nextRows: ParsedIngestRow[] = table.rows.map((row) => {
    if (row.rowIndex !== rowIndex) return row;
    const nextCells = [...row.cells];
    if (colIdx >= 0) {
      nextCells[colIdx] = value;
    }
    return {
      rowIndex: row.rowIndex,
      cells: nextCells,
      record: { ...row.record, [header]: value },
    };
  });
  return { ...table, rows: nextRows };
}

export function applyIngestBulkFix(
  table: ParsedIngestTable,
  header: string,
  fix: IngestBulkFix
): ParsedIngestTable {
  const colIdx = table.headers.indexOf(header);
  const nextRows: ParsedIngestRow[] = table.rows.map((row) => {
    const current = row.record[header] ?? null;
    let nextVal: IngestCellValue = current;

    if (fix.type === 'trim' && typeof current === 'string') {
      nextVal = current.trim();
    } else if (
      fix.type === 'fillBlank' &&
      (current === null || (typeof current === 'string' && current.trim() === ''))
    ) {
      nextVal = fix.value;
    } else if (fix.type === 'replace' && typeof current === 'string') {
      nextVal = current.split(fix.find).join(fix.replaceWith);
    }

    if (nextVal === current) return row;
    const nextCells = [...row.cells];
    if (colIdx >= 0) {
      nextCells[colIdx] = nextVal;
    }
    return {
      rowIndex: row.rowIndex,
      cells: nextCells,
      record: { ...row.record, [header]: nextVal },
    };
  });

  return { ...table, rows: nextRows };
}

function escapeCsvCell(raw: unknown, delimiter: string, escapeFormulas: boolean): string {
  let str = raw === null || raw === undefined ? '' : String(raw);
  if (escapeFormulas && FORMULA_PREFIX_RE.test(str)) {
    str = `'${str}`;
  }
  if (
    str.includes(delimiter) ||
    str.includes('"') ||
    str.includes('\n') ||
    str.includes('\r')
  ) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function exportFailedRowsCsv(
  validation: IngestValidationResult,
  options?: ExportFailedRowsOptions
): string {
  const delimiter = options?.delimiter ?? ',';
  const includeRowNumber = options?.includeRowNumber ?? true;
  const includeErrorColumn = options?.includeErrorColumn ?? true;
  const escapeFormulas = options?.escapeFormulas ?? true;

  const outHeaders: string[] = [];
  if (includeRowNumber) outHeaders.push('_row_number');
  if (includeErrorColumn) outHeaders.push('_import_errors');
  outHeaders.push(...validation.headers);

  const lines: string[] = [
    outHeaders.map((h) => escapeCsvCell(h, delimiter, escapeFormulas)).join(delimiter),
  ];

  for (const row of validation.invalidRows) {
    const cells: string[] = [];
    if (includeRowNumber) {
      cells.push(escapeCsvCell(row.rowIndex, delimiter, false));
    }
    if (includeErrorColumn) {
      const errorText = row.issues.map((i) => `${i.fieldKey}: ${i.message}`).join('; ');
      cells.push(escapeCsvCell(errorText, delimiter, escapeFormulas));
    }
    for (const h of validation.headers) {
      cells.push(escapeCsvCell(row.raw[h], delimiter, escapeFormulas));
    }
    lines.push(cells.join(delimiter));
  }

  return lines.join('\r\n');
}
