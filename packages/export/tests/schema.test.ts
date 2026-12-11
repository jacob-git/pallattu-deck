import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  EXPORT_DOCUMENT_VERSION,
  ExportValidationError,
  assertValidExportDocument,
  cloneExportDocument,
  createExportDocument,
  encodeBytesToBase64,
  parseExportDocument,
  prepareSerializableExportDocument,
  serializeExportDocument,
  validateExportDocument,
  type ExportDocument,
} from '@pallattu/export';

const SAMPLE_PNG_DATA_URL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

function buildFullValidDocument(): ExportDocument {
  return {
    version: EXPORT_DOCUMENT_VERSION,
    id: 'q4-rev-summary',
    title: 'Q4 Operating Review',
    subtitle: 'Global Revenue & Margin',
    author: 'Finance Ops',
    createdAt: '2026-12-09T20:00:00Z',
    locale: 'en-US',
    theme: {
      mode: 'light',
      fontFamily: 'Inter, Arial, sans-serif',
      accentColor: '#2563eb',
      backgroundColor: '#ffffff',
      textColor: '#0f172a',
      mutedTextColor: '#64748b',
      borderColor: '#cbd5e1',
    },
    page: {
      pdfSize: 'letter',
      orientation: 'landscape',
      slideAspect: '16:9',
      marginsPt: { top: 36, right: 36, bottom: 36, left: 36 },
      repeatTableHeaders: true,
      showPageNumbers: true,
      headerText: 'Q4 Review',
      footerText: 'Confidential',
    },
    speakerNotes: 'Deck-level overview notes',
    sections: [
      {
        id: 'exec-summary',
        title: 'Executive Highlights',
        subtitle: 'Revenue up 14% YoY',
        pageBreakBefore: false,
        speakerNotes: 'Focus on North America growth.',
        blocks: [
          { type: 'heading', level: 1, text: 'Key Metrics' },
          { type: 'text', variant: 'paragraph', text: 'Net revenue exceeded plan across all regions.' },
          { type: 'text', variant: 'bullets', items: ['Enterprise ARR grew 19%', 'Net retention at 114%'] },
          { type: 'text', variant: 'callout', text: 'Margin expansion ahead of target.', tone: 'positive' },
          {
            type: 'kpiRow',
            items: [
              { label: 'Net Revenue', value: '$4.2M', delta: '+14%', tone: 'positive' },
              { label: 'Gross Margin', value: '71.4%', delta: '+1.8 pts', tone: 'neutral' },
            ],
          },
          {
            type: 'table',
            caption: 'Regional Breakdown',
            columns: [
              { key: 'region', label: 'Region', align: 'left', widthRatio: 0.5, format: 'text' },
              { key: 'revenue', label: 'Revenue', align: 'right', widthRatio: 0.5, format: 'currency' },
            ],
            rows: [
              { region: 'North America', revenue: 2400000 },
              { region: 'Europe', revenue: 1800000 },
            ],
            totalsRow: { region: 'Total', revenue: 4200000 },
          },
          { type: 'pageBreak' },
          {
            type: 'image',
            dataUrl: SAMPLE_PNG_DATA_URL,
            mimeType: 'image/png',
            widthPx: 800,
            heightPx: 400,
            fit: 'contain',
            alt: 'Revenue trend chart',
            caption: 'Monthly revenue',
          },
          {
            type: 'image',
            bytes: new Uint8Array([137, 80, 78, 71]),
            mimeType: 'image/png',
            alt: 'Binary PNG image',
          },
          { type: 'slideBreak' },
          {
            type: 'svg',
            markup: '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="40"><rect width="100" height="40"/></svg>',
            pngFallbackDataUrl: SAMPLE_PNG_DATA_URL,
            widthPx: 100,
            heightPx: 40,
            alt: 'Inline sparkline chart',
          },
          { type: 'speakerNotes', text: 'Wrap up with Q1 outlook.' },
        ],
      },
    ],
  };
}

describe('ExportDocument schema & validation', () => {
  it('validates a full ExportDocument covering every block type', () => {
    const doc = buildFullValidDocument();
    const res = validateExportDocument(doc);
    expect(res.valid).toBe(true);
    expect(res.issues).toHaveLength(0);
    expect(res.document?.title).toBe('Q4 Operating Review');
    expect(assertValidExportDocument(doc)).toBe(doc);
  });

  it('reports exact paths for invalid top-level, section, table, image, and svg fields', () => {
    const invalid: unknown = {
      version: 2,
      title: '   ',
      createdAt: 'not-a-date',
      theme: { mode: 'sepia' },
      page: { pdfSize: 'tabloid', marginsPt: { top: -5, right: 10, bottom: 10, left: 10 } },
      sections: [
        {
          blocks: [
            { type: 'heading', level: 4, text: '' },
            { type: 'text', variant: 'bullets', items: [] },
            {
              type: 'table',
              columns: [
                { key: 'id', label: 'ID' },
                { key: 'id', label: 'Duplicate ID' },
              ],
              rows: [{ id: Number.NaN }],
            },
            { type: 'image', dataUrl: 'javascript:alert(1)', alt: '' },
            { type: 'svg', markup: '<div>not svg</div>', alt: '' },
          ],
        },
      ],
    };

    const res = validateExportDocument(invalid);
    expect(res.valid).toBe(false);
    const paths = res.issues.map((i) => `${i.path}:${i.code}`);
    expect(paths).toContain('version:UNSUPPORTED_VERSION');
    expect(paths).toContain('title:MISSING_FIELD');
    expect(paths).toContain('createdAt:INVALID_VALUE');
    expect(paths).toContain('theme.mode:INVALID_VALUE');
    expect(paths).toContain('page.pdfSize:INVALID_VALUE');
    expect(paths).toContain('page.marginsPt.top:INVALID_VALUE');
    expect(paths).toContain('sections[0].blocks[0].level:INVALID_VALUE');
    expect(paths).toContain('sections[0].blocks[0].text:MISSING_FIELD');
    expect(paths).toContain('sections[0].blocks[1].items:MISSING_FIELD');
    expect(paths).toContain('sections[0].blocks[2].columns[1].key:DUPLICATE_COLUMN_KEY');
    expect(paths).toContain('sections[0].blocks[2].rows[0].id:INVALID_VALUE');
    expect(paths).toContain('sections[0].blocks[3].alt:MISSING_FIELD');
    expect(paths).toContain('sections[0].blocks[3].dataUrl:INVALID_VALUE');
    expect(paths).toContain('sections[0].blocks[4].markup:INVALID_VALUE');
    expect(paths).toContain('sections[0].blocks[4].alt:MISSING_FIELD');
  });

  it('rejects empty sections array', () => {
    const res = validateExportDocument({ version: 1, title: 'Empty', sections: [] });
    expect(res.valid).toBe(false);
    expect(res.issues[0]?.code).toBe('EMPTY_SECTIONS');
    expect(res.issues[0]?.path).toBe('sections');
  });

  it('rejects Uint8Array bytes and blob: URLs when strictSerializable is true', () => {
    const doc = createExportDocument({
      title: 'Binary & Blob Media',
      sections: [
        {
          blocks: [
            { type: 'image', bytes: new Uint8Array([1, 2, 3]), alt: 'Raw bytes' },
            { type: 'image', dataUrl: 'blob:https://example.com/123', alt: 'Ephemeral blob' },
          ],
        },
      ],
    });

    expect(validateExportDocument(doc, { strictSerializable: false }).valid).toBe(true);
    const strict = validateExportDocument(doc, { strictSerializable: true });
    expect(strict.valid).toBe(false);
    expect(strict.issues.map((i) => `${i.path}:${i.code}`)).toEqual([
      'sections[0].blocks[0].bytes:NON_SERIALIZABLE_MEDIA',
      'sections[0].blocks[1].dataUrl:NON_SERIALIZABLE_URL',
    ]);
  });

  it('prepareSerializableExportDocument encodes Uint8Array media without mutating the source', () => {
    const bytes = new Uint8Array([72, 101, 108, 108, 111]);
    const original = createExportDocument({
      title: 'Encode Media',
      sections: [
        {
          blocks: [{ type: 'image', bytes, mimeType: 'image/png', alt: 'Chart snapshot' }],
        },
      ],
    });

    const prepared = prepareSerializableExportDocument(original);
    const origBlock = original.sections[0]?.blocks[0];
    const prepBlock = prepared.sections[0]?.blocks[0];

    expect(origBlock?.type).toBe('image');
    if (origBlock?.type === 'image') {
      expect(origBlock.bytes).toBeInstanceOf(Uint8Array);
      expect(origBlock.dataUrl).toBeUndefined();
    }

    expect(prepBlock?.type).toBe('image');
    if (prepBlock?.type === 'image') {
      expect(prepBlock.bytes).toBeUndefined();
      expect(prepBlock.dataUrl).toBe(`data:image/png;base64,${encodeBytesToBase64(bytes)}`);
      expect(prepBlock.dataUrl).toBe('data:image/png;base64,SGVsbG8=');
    }
  });

  it('rejects embedded credentials in keys, Bearer strings, and URLs', () => {
    const docWithSecrets = {
      version: 1,
      title: 'Leak Check',
      apiKey: 'sk-123456',
      sections: [
        {
          blocks: [
            { type: 'text', text: 'Authorization header: Bearer secret-jwt-token-value' },
            { type: 'image', dataUrl: 'https://alice:hunter2@cdn.example.com/chart.png', alt: 'Chart' },
          ],
        },
      ],
    };

    const res = validateExportDocument(docWithSecrets);
    expect(res.valid).toBe(false);
    const credIssues = res.issues.filter((i) => i.code === 'CREDENTIALS_FORBIDDEN');
    expect(credIssues.map((i) => i.path)).toEqual([
      'apiKey',
      'sections[0].blocks[0].text',
      'sections[0].blocks[1].dataUrl',
    ]);

    expect(() => assertValidExportDocument(docWithSecrets)).toThrow(ExportValidationError);
  });

  it('serializes and parses ExportDocument round-trips and handles malformed JSON', () => {
    const doc = createExportDocument({
      title: 'Round Trip',
      sections: [
        {
          blocks: [
            { type: 'heading', level: 2, text: 'Overview' },
            { type: 'image', bytes: new Uint8Array([1, 2, 3, 4]), alt: 'Mini chart' },
          ],
        },
      ],
    });

    expect(() => serializeExportDocument(doc)).toThrow(ExportValidationError);

    const json = serializeExportDocument(doc, { encodeBinaryMedia: true, pretty: true });
    const parsed = parseExportDocument(json);
    expect(parsed.valid).toBe(true);
    expect(parsed.document?.title).toBe('Round Trip');

    const cloned = cloneExportDocument(doc);
    expect(cloned).not.toBe(doc);
    expect(cloned.sections[0]).not.toBe(doc.sections[0]);

    const badJson = parseExportDocument('{not valid json');
    expect(badJson.valid).toBe(false);
    expect(badJson.issues[0]?.code).toBe('INVALID_JSON');
  });

  it('ships valid Draft 2020-12 JSON Schema covering all ExportDocument v1 block types', () => {
    const testDir = dirname(fileURLToPath(import.meta.url));
    const schemaPath = resolve(testDir, '../schemas/export-document.v1.schema.json');
    const schema = JSON.parse(readFileSync(schemaPath, 'utf8')) as {
      $schema: string;
      properties: { version: { const: number } };
      $defs: { ExportBlock: { oneOf: Array<{ $ref: string }> } };
    };

    expect(schema.$schema).toContain('2020-12');
    expect(schema.properties.version.const).toBe(1);
    expect(schema.$defs.ExportBlock.oneOf).toHaveLength(10);
    expect(schema.$defs.ExportBlock.oneOf.some((entry) => entry.$ref.endsWith('ExportChartBlock'))).toBe(true);
  });
});
