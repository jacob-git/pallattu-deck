import { describe, expect, it } from 'vitest';
import {
  applyIngestBulkFix,
  applyIngestCellEdit,
  autoMapColumns,
  coerceIngestValue,
  exportFailedRowsCsv,
  parseDelimitedText,
  validateIngestRows,
  type IngestSchema,
} from '../src/index.js';

describe('coercion, validation, fixes & failed-row export (I3)', () => {
  it('coerces currency, accounting negatives, percentages, European decimals, booleans, dates, and enums', () => {
    expect(coerceIngestValue('$1,250.50', { key: 'a', type: 'number' })).toEqual({ ok: true, value: 1250.5 });
    expect(coerceIngestValue('€1.250,50', { key: 'a', type: 'number' })).toEqual({ ok: true, value: 1250.5 });
    expect(coerceIngestValue('(450.00)', { key: 'a', type: 'number' })).toEqual({ ok: true, value: -450 });
    expect(coerceIngestValue('12.5%', { key: 'a', type: 'number' })).toEqual({ ok: true, value: 12.5 });
    expect(coerceIngestValue('bad', { key: 'a', type: 'number' }).ok).toBe(false);

    expect(coerceIngestValue('YES', { key: 'b', type: 'boolean' })).toEqual({ ok: true, value: true });
    expect(coerceIngestValue('0', { key: 'b', type: 'boolean' })).toEqual({ ok: true, value: false });

    expect(coerceIngestValue('02/14/2026', { key: 'd', type: 'date' })).toEqual({ ok: true, value: '2026-02-14' });
    expect(coerceIngestValue('2026-02-30', { key: 'd', type: 'date' }).ok).toBe(false);
    expect(coerceIngestValue(46054, { key: 'd', type: 'date' })).toEqual({ ok: true, value: '2026-02-01' });

    expect(
      coerceIngestValue('open', { key: 's', type: 'enum', enumValues: ['Open', 'Closed'] })
    ).toEqual({ ok: true, value: 'Open' });
  });

  it('validates required, bounds, pattern, file-wide unique duplicates, async validators, and cross-column rules', async () => {
    const schema: IngestSchema = {
      fields: [
        { key: 'orderId', type: 'string', required: true, unique: true, pattern: /^ORD-\d+$/ },
        { key: 'amount', type: 'number', required: true, min: 10, max: 5000 },
        { key: 'startDate', type: 'date', required: true },
        { key: 'endDate', type: 'date', required: true },
        {
          key: 'owner',
          type: 'string',
          validate: async (val) => (val === 'banned' ? 'Owner is suspended.' : null),
        },
      ],
      validateRow: (rec) => {
        if (
          typeof rec.startDate === 'string' &&
          typeof rec.endDate === 'string' &&
          rec.endDate < rec.startDate
        ) {
          return [{ fieldKey: 'endDate', message: 'End date must be on or after start date.' }];
        }
        return null;
      },
    };

    const csv = [
      'orderId,amount,startDate,endDate,owner',
      'ORD-1,$250.00,2026-01-10,2026-01-20,alice',
      'ORD-1,5,2026-02-10,2026-02-01,banned',
      'BAD-ID,100,2026-03-01,2026-03-05,=SUM(A1)',
    ].join('\n');

    const table = parseDelimitedText(csv);
    const mapping = autoMapColumns(table.headers, schema);
    const res = await validateIngestRows(table, mapping, schema);

    expect(res.totalRows).toBe(3);
    expect(res.validCount).toBe(1);
    expect(res.invalidCount).toBe(2);
    expect(res.validRows[0]?.data).toEqual({
      orderId: 'ORD-1',
      amount: 250,
      startDate: '2026-01-10',
      endDate: '2026-01-20',
      owner: 'alice',
    });

    const row2Codes = res.invalidRows[0]?.issues.map((i) => i.code);
    expect(row2Codes).toContain('unique');
    expect(row2Codes).toContain('min');
    expect(row2Codes).toContain('custom');
    expect(res.columnErrorCounts.orderId).toBe(2);

    const failedCsv = exportFailedRowsCsv(res);
    expect(failedCsv).toContain('_row_number,_import_errors,orderId,amount,startDate,endDate,owner');
    expect(failedCsv).toContain("'=SUM(A1)");
    expect(failedCsv).not.toContain('alice');
  });

  it('supports inline cell edits and bulk fixes before re-validation', async () => {
    const schema: IngestSchema = {
      fields: [
        { key: 'id', type: 'string', required: true },
        { key: 'status', type: 'enum', required: true, enumValues: ['Open', 'Closed'] },
      ],
    };

    let table = parseDelimitedText('id,status\n 1 ,open\n 2 ,\n 3 ,old-status');
    table = applyIngestBulkFix(table, 'id', { type: 'trim' });
    table = applyIngestBulkFix(table, 'status', { type: 'fillBlank', value: 'Open' });
    table = applyIngestBulkFix(table, 'status', {
      type: 'replace',
      find: 'old-status',
      replaceWith: 'Closed',
    });
    table = applyIngestCellEdit(table, 1, 'id', '10');

    const res = await validateIngestRows(table, autoMapColumns(table.headers, schema), schema);
    expect(res.validCount).toBe(3);
    expect(res.validRows[0]?.data.id).toBe('10');
    expect(res.validRows[1]?.data.status).toBe('Open');
    expect(res.validRows[2]?.data.status).toBe('Closed');
  });
});
