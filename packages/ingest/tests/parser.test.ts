import { describe, expect, it } from 'vitest';
import {
  detectDelimiter,
  isIngestError,
  normalizeHeaders,
  parseDelimitedReadable,
  parseDelimitedStream,
  parseDelimitedText,
  parseIngestSource,
} from '../src/index.js';

function streamFromByteChunks(chunks: Uint8Array[]): ReadableStream<Uint8Array> {
  return new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) {
        controller.enqueue(chunk);
      }
      controller.close();
    },
  });
}

describe('delimited parsing & source detection (I1)', () => {
  it('runs cleanly in Node SSR without window or document', () => {
    expect(typeof window).toBe('undefined');
    expect(typeof document).toBe('undefined');
  });

  it('auto-detects comma, semicolon, tab, and pipe delimiters while ignoring delimiters inside quotes', () => {
    expect(detectDelimiter('id,name,note\n1,"Smith, A",ok\n2,"Doe, B",yes')).toBe(',');
    expect(detectDelimiter('id;amount;note\n1;100;"a,b,c"\n2;200;"d,e"')).toBe(';');
    expect(detectDelimiter('id\tamount\tnote\n1\t100\t"a;b"\n2\t200\t"c;d"')).toBe('\t');
    expect(detectDelimiter('id|amount|note\n1|100|"a,b"\n2|200|"c,d"')).toBe('|');
  });

  it('normalizes empty and duplicate column headers deterministically', () => {
    expect(normalizeHeaders([' Amount ', '', 'Amount', null, 'Amount'])).toEqual([
      'Amount',
      'column_2',
      'Amount_2',
      'column_4',
      'Amount_3',
    ]);
  });

  it('parses RFC-4180 CSV with UTF-8 BOM, embedded newlines, escaped quotes, title rows, and maxRows', () => {
    const csv =
      '\uFEFFReport Title,,,\r\n' +
      'Order ID,Customer,Notes,Amount\r\n' +
      'ORD-1,"Acme, ""North""","Line 1\nLine 2",4200\r\n' +
      ',,,\r\n' +
      'ORD-2,Globex,"Single line",1850\r\n' +
      'ORD-3,Initech,"Ignored due to maxRows",900\r\n';

    const table = parseDelimitedText(csv, {
      headerRowIndex: 1,
      skipEmptyRows: true,
      maxRows: 2,
    });

    expect(table.format).toBe('csv');
    expect(table.delimiter).toBe(',');
    expect(table.headerRowIndex).toBe(1);
    expect(table.headers).toEqual(['Order ID', 'Customer', 'Notes', 'Amount']);
    expect(table.truncated).toBe(true);
    expect(table.totalParsedRows).toBe(2);
    expect(table.rows[0]?.record).toEqual({
      'Order ID': 'ORD-1',
      Customer: 'Acme, "North"',
      Notes: 'Line 1\nLine 2',
      Amount: '4200',
    });
    expect(table.rows[1]?.record['Order ID']).toBe('ORD-2');
  });

  it('streams chunk-split UTF-8 multibyte text and quoted CRLF across 3-byte slices', async () => {
    const encoder = new TextEncoder();
    const raw = encoder.encode('\uFEFFid,city,note\r\n1,München,"Hello\r\nWorld ☕"\r\n2,Tokyo,OK');
    const chunks: Uint8Array[] = [];
    for (let i = 0; i < raw.length; i += 3) {
      chunks.push(raw.subarray(i, i + 3));
    }

    const streamedRows: string[][] = [];
    for await (const row of parseDelimitedStream(streamFromByteChunks(chunks))) {
      streamedRows.push(row);
    }

    expect(streamedRows).toEqual([
      ['id', 'city', 'note'],
      ['1', 'München', 'Hello\r\nWorld ☕'],
      ['2', 'Tokyo', 'OK'],
    ]);

    const table = await parseDelimitedReadable(streamFromByteChunks(chunks), { maxRows: 1 });
    expect(table.truncated).toBe(true);
    expect(table.rows).toHaveLength(1);
    expect(table.rows[0]?.record).toEqual({
      id: '1',
      city: 'München',
      note: 'Hello\r\nWorld ☕',
    });
  });

  it('supports AbortSignal cancellation and unified parseIngestSource inputs (string, Uint8Array, Blob, ReadableStream)', async () => {
    const controller = new AbortController();
    controller.abort();
    expect(() => parseDelimitedText('a,b\n1,2', { signal: controller.signal })).toThrow();

    try {
      await parseIngestSource('a,b\n1,2', { signal: controller.signal });
    } catch (err) {
      expect(isIngestError(err) && err.code === 'aborted').toBe(true);
    }

    const tsvBytes = new TextEncoder().encode('id\tregion\n1\tNorth\n2\tSouth');
    const fromBytes = await parseIngestSource(tsvBytes, { fileName: 'regions.tsv' });
    expect(fromBytes.format).toBe('tsv');
    expect(fromBytes.rows).toHaveLength(2);

    const blob = new Blob(['name;score\nAlice;98\nBob;91'], { type: 'text/csv' });
    const fromBlob = await parseIngestSource(blob, { fileName: 'scores.csv' });
    expect(fromBlob.delimiter).toBe(';');
    expect(fromBlob.rows[1]?.record).toEqual({ name: 'Bob', score: '91' });

    const stream = streamFromByteChunks([new TextEncoder().encode('k,v\nx,10\ny,20')]);
    const fromStream = await parseIngestSource(stream);
    expect(fromStream.rows).toHaveLength(2);
    expect(fromStream.rows[0]?.record).toEqual({ k: 'x', v: '10' });
  });
});
