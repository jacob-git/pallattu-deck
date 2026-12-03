import { describe, expect, it } from 'vitest';
import { toCsv } from '../src/index.js';

describe('@pallattu/table CSV export', () => {
  it('escapes commas, quotes, and newlines per RFC 4180', () => {
    const csv = toCsv(
      [
        { name: 'Acme, Inc.', note: 'Said "hello"', amount: 1200 },
        { name: 'Beta\nCorp', note: null, amount: 50 },
      ],
      [
        { key: 'name', label: 'Company' },
        { key: 'note', label: 'Notes' },
        { key: 'amount', label: 'Amount', format: (v) => `$${v}` },
      ]
    );

    expect(csv).toBe(
      'Company,Notes,Amount\r\n"Acme, Inc.","Said ""hello""",$1200\r\n"Beta\nCorp",,$50'
    );
  });
});
