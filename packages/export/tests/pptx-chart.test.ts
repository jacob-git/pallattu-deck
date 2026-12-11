import { describe, expect, it } from 'vitest';
import {
  buildExportDocumentFromDeckSnapshot,
  createExportDocument,
  renderExportTemplate,
  validateExportDocument,
} from '@pallattu/export';
import { buildExportPrintHtml, exportPdf } from '@pallattu/export/pdf';
import { exportPptx, fillPptxTemplate } from '@pallattu/export/pptx';
import { crc32 } from '../src/zip.js';

function unpackStoreZip(archive: Uint8Array): Map<string, Uint8Array> {
  const view = new DataView(archive.buffer, archive.byteOffset, archive.byteLength);
  let eocdOffset = -1;
  for (let i = archive.length - 22; i >= Math.max(0, archive.length - 65557); i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  expect(eocdOffset).toBeGreaterThanOrEqual(0);
  const totalEntries = view.getUint16(eocdOffset + 10, true);
  const centralOffset = view.getUint32(eocdOffset + 16, true);
  const files = new Map<string, Uint8Array>();
  const decoder = new TextDecoder('utf-8');

  let cursor = centralOffset;
  for (let i = 0; i < totalEntries; i++) {
    expect(view.getUint32(cursor, true)).toBe(0x02014b50);
    const expectedCrc = view.getUint32(cursor + 16, true);
    const uncompSize = view.getUint32(cursor + 24, true);
    const nameLen = view.getUint16(cursor + 28, true);
    const extraLen = view.getUint16(cursor + 30, true);
    const commentLen = view.getUint16(cursor + 32, true);
    const localOffset = view.getUint32(cursor + 42, true);

    const name = decoder.decode(archive.subarray(cursor + 46, cursor + 46 + nameLen));
    cursor += 46 + nameLen + extraLen + commentLen;

    const localNameLen = view.getUint16(localOffset + 26, true);
    const localExtraLen = view.getUint16(localOffset + 28, true);
    const dataStart = localOffset + 30 + localNameLen + localExtraLen;
    const data = archive.slice(dataStart, dataStart + uncompSize);
    expect(crc32(data)).toBe(expectedCrc);
    files.set(name, data);
  }
  return files;
}

function entryText(files: Map<string, Uint8Array>, name: string): string {
  const bytes = files.get(name);
  if (!bytes) throw new Error(`Missing ZIP entry: ${name}`);
  return new TextDecoder('utf-8').decode(bytes);
}

describe('@pallattu/export native OOXML PPTX charts', () => {
  it('emits editable <c:chart> XML and embedded .xlsx workbooks across all 7 chart types', () => {
    const doc = createExportDocument({
      title: 'Native Chart Pack',
      sections: [
        {
          title: 'Column & Line',
          blocks: [
            {
              type: 'chart',
              chartType: 'column',
              title: 'Quarterly Revenue',
              grouping: 'stacked',
              categories: ['Q1', 'Q2', 'Q3', 'Q4'],
              series: [
                { name: 'Enterprise', values: [120, 150, 190, 240], color: '#2563eb' },
                { name: 'Mid-Market', values: [80, 95, 110, 130], color: '#10b981' },
              ],
              showDataLabels: true,
              xAxisTitle: 'Quarter',
              yAxisTitle: 'USD ($K)',
              valueFormat: '$#,##0',
              alt: 'Stacked column revenue chart',
              caption: 'Editable quarterly breakdown',
            },
            {
              type: 'chart',
              chartType: 'line',
              categories: ['Jan', 'Feb', 'Mar'],
              series: [{ name: 'NRR %', values: [112, 115, 118] }],
              alt: 'NRR trend line',
            },
          ],
        },
        {
          title: 'Bar, Area, Pie, Doughnut & Scatter',
          blocks: [
            {
              type: 'chart',
              chartType: 'bar',
              grouping: 'percentStacked',
              categories: ['NA', 'EMEA'],
              series: [
                { name: 'Direct', values: [65, 55] },
                { name: 'Partner', values: [35, 45] },
              ],
              alt: 'Horizontal bar mix',
            },
            {
              type: 'chart',
              chartType: 'area',
              categories: ['W1', 'W2', 'W3'],
              series: [{ name: 'Active Users', values: [400, 520, 680] }],
              alt: 'Weekly active area',
            },
            {
              type: 'chart',
              chartType: 'pie',
              categories: ['Cloud', 'On-Prem'],
              series: [{ name: 'Share', values: [78, 22] }],
              showDataLabels: true,
              alt: 'Deployment pie share',
            },
            {
              type: 'chart',
              chartType: 'doughnut',
              categories: ['Renewed', 'Churned'],
              series: [{ name: 'Retention', values: [94, 6] }],
              legendPosition: 'right',
              alt: 'Retention doughnut',
            },
            {
              type: 'chart',
              chartType: 'scatter',
              categories: ['A', 'B', 'C'],
              series: [{ name: 'Accounts', values: [45, 72, 91], xValues: [10, 25, 40] }],
              xAxisTitle: 'Seats',
              yAxisTitle: 'ARR ($K)',
              alt: 'Seats vs ARR scatter',
            },
          ],
        },
      ],
    });

    const pptx = exportPptx(doc, { includeCoverSlide: false });
    const files = unpackStoreZip(pptx.bytes);

    const ct = entryText(files, '[Content_Types].xml');
    expect(ct).toContain('Extension="xlsx"');
    for (let i = 1; i <= 7; i++) {
      expect(ct).toContain(`PartName="/ppt/charts/chart${i}.xml"`);
      expect(files.has(`ppt/charts/chart${i}.xml`)).toBe(true);
      expect(files.has(`ppt/charts/_rels/chart${i}.xml.rels`)).toBe(true);
      expect(files.has(`ppt/embeddings/Microsoft_Excel_Worksheet${i}.xlsx`)).toBe(true);
    }

    const chart1 = entryText(files, 'ppt/charts/chart1.xml');
    expect(chart1).toContain('<c:barChart>');
    expect(chart1).toContain('<c:barDir val="col"/>');
    expect(chart1).toContain('<c:grouping val="stacked"/>');
    expect(chart1).toContain('<c:overlap val="100"/>');
    expect(chart1).toContain('Quarterly Revenue');
    expect(chart1).toContain('<c:f>Sheet1!$A$2:$A$5</c:f>');
    expect(chart1).toContain('<c:f>Sheet1!$B$2:$B$5</c:f>');
    expect(chart1).toContain('<c:externalData r:id="rId1">');

    const chart1Rels = entryText(files, 'ppt/charts/_rels/chart1.xml.rels');
    expect(chart1Rels).toContain('Target="../embeddings/Microsoft_Excel_Worksheet1.xlsx"');

    // Verify inner embedded .xlsx workbook has matching inline strings & numeric values
    const xlsxFiles = unpackStoreZip(files.get('ppt/embeddings/Microsoft_Excel_Worksheet1.xlsx')!);
    const sheetXml = entryText(xlsxFiles, 'xl/worksheets/sheet1.xml');
    expect(sheetXml).toContain('<c r="A1" t="inlineStr"><is><t>Category</t></is></c>');
    expect(sheetXml).toContain('<c r="B1" t="inlineStr"><is><t>Enterprise</t></is></c>');
    expect(sheetXml).toContain('<c r="A2" t="inlineStr"><is><t>Q1</t></is></c>');
    expect(sheetXml).toContain('<c r="B2"><v>120</v></c>');
    expect(sheetXml).toContain('<c r="C5"><v>130</v></c>');

    expect(entryText(files, 'ppt/charts/chart2.xml')).toContain('<c:lineChart>');
    expect(entryText(files, 'ppt/charts/chart3.xml')).toContain('<c:barDir val="bar"/>');
    expect(entryText(files, 'ppt/charts/chart4.xml')).toContain('<c:areaChart>');
    expect(entryText(files, 'ppt/charts/chart5.xml')).toContain('<c:pieChart>');
    expect(entryText(files, 'ppt/charts/chart6.xml')).toContain('<c:doughnutChart>');
    expect(entryText(files, 'ppt/charts/chart7.xml')).toContain('<c:scatterChart>');

    const slide1Xml = entryText(files, 'ppt/slides/slide1.xml');
    expect(slide1Xml).toContain('<p:graphicFrame>');
    expect(slide1Xml).toContain('http://schemas.openxmlformats.org/drawingml/2006/chart');
    const slide1Rels = entryText(files, 'ppt/slides/_rels/slide1.xml.rels');
    expect(slide1Rels).toContain('Target="../charts/chart1.xml"');
  });

  it('supports native charts in fillPptxTemplate appendSlides, renderExportTemplate, Deck adapter, PDF & Print HTML', async () => {
    const baseDoc = createExportDocument({
      title: 'Base Deck',
      sections: [{ title: 'Intro', blocks: [{ type: 'text', text: 'Overview {{owner}}' }] }],
    });
    const basePptx = exportPptx(baseDoc, { includeCoverSlide: false });

    const filled = await fillPptxTemplate(basePptx.bytes, {
      values: { owner: 'Finance' },
      appendSlides: [
        {
          title: 'Native Appended Chart',
          blocks: [
            {
              type: 'chart',
              chartType: 'column',
              categories: ['H1', 'H2'],
              series: [{ name: 'Revenue', values: [100, 140] }],
              alt: 'Appended revenue chart',
            },
          ],
        },
      ],
    });
    const filledFiles = unpackStoreZip(filled.bytes);
    expect(filledFiles.has('ppt/charts/chart1.xml')).toBe(true);
    expect(filledFiles.has('ppt/embeddings/Microsoft_Excel_Worksheet1.xlsx')).toBe(true);
    expect(entryText(filledFiles, '[Content_Types].xml')).toContain('PartName="/ppt/charts/chart1.xml"');

    const tplDoc = renderExportTemplate(
      {
        title: '{{quarter}} Template',
        sections: [
          {
            title: 'Metrics',
            blocks: [
              {
                type: 'chart',
                chartType: 'line',
                title: '{{quarter}} Velocity',
                categories: ['A'],
                categoriesBinding: 'months',
                series: [{ name: 'Default', values: [1] }],
                seriesBinding: 'trendSeries',
                alt: '{{quarter}} chart',
              },
            ],
          },
        ],
      },
      {
        quarter: 'Q4',
        months: ['Oct', 'Nov', 'Dec'],
        trendSeries: [{ name: 'ARR', values: [12, 15, 19] }],
      }
    );

    const adapted = buildExportDocumentFromDeckSnapshot({
      title: 'Executive Snapshot',
      widgets: [
        {
          id: 'w-chart',
          title: 'Margin Trend',
          type: 'chart',
          chart: {
            nativeChart: {
              chartType: 'area',
              categories: ['Q1', 'Q2'],
              series: [{ name: 'Margin %', values: [68, 72] }],
            },
          },
        },
      ],
    });
    expect(adapted.sections[0]?.blocks[0]?.type).toBe('chart');

    const pdf = exportPdf(tplDoc);
    expect(new TextDecoder('latin1').decode(pdf.bytes).startsWith('%PDF-1.4\n')).toBe(true);
    const html = buildExportPrintHtml(adapted);
    expect(html).toContain('<svg ');
    expect(html).toContain('role="img"');
  });

  it('rejects invalid chart blocks during ExportDocument validation', () => {
    const res = validateExportDocument({
      version: 1,
      title: 'Invalid Chart',
      sections: [
        {
          blocks: [
            {
              type: 'chart',
              chartType: 'unknown',
              alt: '',
              series: [{ name: 'S1', values: [1, 2], xValues: [1] }],
            },
          ],
        },
      ],
    });
    expect(res.valid).toBe(false);
    expect(res.issues.some((i) => i.path.includes('.chartType'))).toBe(true);
    expect(res.issues.some((i) => i.path.includes('.alt'))).toBe(true);
    expect(res.issues.some((i) => i.path.includes('.xValues'))).toBe(true);
  });
});
