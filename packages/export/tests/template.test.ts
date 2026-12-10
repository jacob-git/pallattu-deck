import { describe, expect, it } from 'vitest';
import {
  interpolateTemplateString,
  renderExportTemplate,
  resolveTemplatePath,
  type ExportDocumentTemplate,
} from '@pallattu/export';
import { exportPdf } from '@pallattu/export/pdf';
import { exportPptx } from '@pallattu/export/pptx';

const PNG_1X1 =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

describe('@pallattu/export structured templates', () => {
  it('resolves safe nested paths and enforces missingPlaceholder policies', () => {
    const scope = {
      company: { name: 'Acme Corp', metrics: [{ label: 'ARR', val: '$12M' }] },
      date: new Date('2026-12-01T00:00:00Z'),
    };

    expect(resolveTemplatePath(scope, 'company.metrics.0.val')).toBe('$12M');
    expect(resolveTemplatePath(scope, 'company.__proto__.polluted')).toBeUndefined();
    expect(resolveTemplatePath(scope, 'constructor.prototype')).toBeUndefined();

    expect(interpolateTemplateString('Hello {{company.name}} ({{missing.key}})', scope)).toBe('Hello Acme Corp ()');
    expect(
      interpolateTemplateString('Hello {{company.name}} ({{missing.key}})', scope, { missingPlaceholder: 'keep' })
    ).toBe('Hello Acme Corp ({{missing.key}})');

    expect(() =>
      interpolateTemplateString('Hi {{missing.key}}', scope, { missingPlaceholder: 'throw' })
    ).toThrow(/missing\.key/);

    const formatted = interpolateTemplateString('As of {{date}}', scope, {
      formatValue: (v) => (v instanceof Date ? v.toISOString().slice(0, 10) : String(v)),
    });
    expect(formatted).toBe('As of 2026-12-01');
  });

  it('expands repeatFor sections, evaluates when guards, and binds tables, KPIs, bullets, and images', () => {
    const template: ExportDocumentTemplate = {
      title: '{{quarter}} Executive Review',
      subtitle: 'Prepared for {{account.name}}',
      page: { pdfSize: 'letter', slideAspect: '16:9', footerText: '{{account.name}} Confidential' },
      sections: [
        {
          title: 'Highlights',
          blocks: [
            { type: 'kpiRow', items: [], itemsBinding: 'kpis' },
            {
              type: 'text',
              variant: 'callout',
              tone: 'positive',
              when: 'showGrowthBanner',
              text: '{{account.name}} exceeded target by {{account.beatPct}}%.',
            },
            {
              type: 'text',
              variant: 'callout',
              tone: 'warning',
              when: '!showGrowthBanner',
              text: 'Should not render when showGrowthBanner is true',
            },
            {
              type: 'text',
              variant: 'bullets',
              itemsBinding: 'highlights',
            },
            {
              type: 'image',
              sourceBinding: 'chartMedia',
              alt: 'Revenue trend',
            },
            {
              type: 'table',
              caption: 'Summary for {{account.name}}',
              columns: [
                { key: 'unit', label: 'Unit' },
                { key: 'rev', label: 'Revenue', align: 'right', format: 'currency' },
              ],
              rows: [],
              rowsBinding: 'unitRows',
              totalsBinding: 'unitTotals',
            },
          ],
        },
        {
          repeatFor: 'regions',
          itemAs: 'region',
          title: 'Region {{$number}}: {{region.name}}',
          blocks: [
            {
              type: 'text',
              variant: 'paragraph',
              text: 'Owner {{region.owner}} generated {{region.revenue}}.',
            },
          ],
        },
      ],
    };

    const doc = renderExportTemplate(template, {
      quarter: 'Q4 2026',
      showGrowthBanner: true,
      account: { name: 'Northwind Traders', beatPct: 14 },
      kpis: [{ label: 'Revenue', value: '$4.2M', delta: '+14%', tone: 'positive' }],
      highlights: ['Closed 12 enterprise logos', 'Renewals at 98%'],
      chartMedia: { dataUrl: PNG_1X1, widthPx: 400, heightPx: 200, alt: 'Quarter chart' },
      unitRows: [{ unit: 'Core', rev: 3200000 }],
      unitTotals: { unit: 'Total', rev: 4200000 },
      regions: [
        { name: 'North America', owner: 'Alice', revenue: '$2.4M' },
        { name: 'Europe', owner: 'Bob', revenue: '$1.8M' },
      ],
    });

    expect(doc.title).toBe('Q4 2026 Executive Review');
    expect(doc.page?.footerText).toBe('Northwind Traders Confidential');
    expect(doc.sections).toHaveLength(3);
    expect(doc.sections[0]!.blocks).toHaveLength(5); // growth callout present, negative when guard omitted
    expect(doc.sections[1]!.title).toBe('Region 1: North America');
    expect(doc.sections[2]!.title).toBe('Region 2: Europe');

    const pptx = exportPptx(doc);
    const pdf = exportPdf(doc);
    expect(pptx.bytes[0]).toBe(0x50);
    expect(pptx.pageCount).toBeGreaterThanOrEqual(4);
    expect(new TextDecoder().decode(pdf.bytes.subarray(0, 8))).toBe('%PDF-1.4');
  });
});
