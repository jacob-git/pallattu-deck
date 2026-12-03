import { describe, expect, it } from 'vitest';
import { parseCsv } from '../src/index.js';

describe('parseCsv', () => {
  it('parses RFC-4180 CSV with quoted commas, escaped quotes, newlines, and type coercion', () => {
    const csv = [
      'id,company,revenue,active,note',
      '1,"Acme, Inc.",42000,true,"Line 1',
      'Line 2"',
      '2,"Beta ""HQ"" Corp",1500.5,false,',
    ].join('\r\n');

    const rows = parseCsv(csv);
    expect(rows).toEqual([
      {
        id: 1,
        company: 'Acme, Inc.',
        revenue: 42000,
        active: true,
        note: 'Line 1\r\nLine 2',
      },
      {
        id: 2,
        company: 'Beta "HQ" Corp',
        revenue: 1500.5,
        active: false,
        note: null,
      },
    ]);
  });

  it('supports headerless CSV and custom delimiters', () => {
    const tsv = 'North\t100\nSouth\t250';
    const rows = parseCsv(tsv, { delimiter: '\t', hasHeader: false });
    expect(rows).toEqual([
      { col_1: 'North', col_2: 100 },
      { col_1: 'South', col_2: 250 },
    ]);
  });
});
