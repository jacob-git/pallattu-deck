import { describe, expect, it } from 'vitest';
import { formatTableCellValue, toCsv } from '../src/index.js';

describe('@pallattu/table CSV export and formatting', () => {
  it('escapes commas, quotes, and newlines per RFC 4180 and applies valueFormat', () => {
    const csv = toCsv(
      [
        { name: 'Acme, Inc.', note: 'Said "hello"', amount: 1200 },
        { name: 'Beta\nCorp', note: null, amount: 50 },
      ],
      [
        { key: 'name', label: 'Company' },
        { key: 'note', label: 'Notes' },
        {
          key: 'amount',
          label: 'Amount',
          valueFormat: { type: 'currency', currency: 'USD', locale: 'en-US' },
        },
      ]
    );

    expect(csv).toBe(
      'Company,Notes,Amount\r\n"Acme, Inc.","Said ""hello""","$1,200"\r\n"Beta\nCorp",,$50'
    );
    expect(formatTableCellValue(0.5, { type: 'percent', locale: 'en-US' })).toBe('50%');
  });
});
