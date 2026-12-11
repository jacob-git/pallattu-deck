import type { SlideRect } from './pptx-shapes.js';
import type { ResolvedPptxTheme } from './pptx-xml.js';
import type { ExportChartBlock, ExportChartSeries } from './types.js';
import { normalizeHexColor } from './theme-format.js';
import { buildStoreZip, escapeXml, utf8Bytes } from './zip.js';

export interface PptxChartEntry {
  fileName: string;
  xml: string;
  relsXml: string;
  workbookFileName: string;
  workbookBytes: Uint8Array;
}

const CHART_REL_NS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const DRAWINGML_CHART_NS = 'http://schemas.openxmlformats.org/drawingml/2006/chart';
const DRAWINGML_MAIN_NS = 'http://schemas.openxmlformats.org/drawingml/2006/main';
const PACKAGE_REL_TYPE = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/package';

function buildPalette(theme: ResolvedPptxTheme): string[] {
  return [
    theme.accent,
    theme.positive,
    theme.warning,
    theme.negative,
    '6366F1',
    '0EA5E9',
    'EC4899',
    '14B8A6',
  ];
}

function seriesHexColor(series: ExportChartSeries, index: number, theme: ResolvedPptxTheme): string {
  if (series.color) {
    return normalizeHexColor(series.color, buildPalette(theme)[index % 8]!);
  }
  const palette = buildPalette(theme);
  return palette[index % palette.length]!;
}

function excelColName(zeroBasedIdx: number): string {
  let n = zeroBasedIdx + 1;
  let out = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

function buildXlsxWorkbookBytes(
  block: ExportChartBlock,
  categories: string[]
): Uint8Array {
  const isScatter = block.chartType === 'scatter';
  const rowsXml: string[] = [];

  if (isScatter) {
    const headerCells: string[] = [];
    block.series.forEach((s, sIdx) => {
      const xCol = excelColName(sIdx * 2);
      const yCol = excelColName(sIdx * 2 + 1);
      headerCells.push(`<c r="${xCol}1" t="inlineStr"><is><t>${escapeXml(`${s.name} X`)}</t></is></c>`);
      headerCells.push(`<c r="${yCol}1" t="inlineStr"><is><t>${escapeXml(s.name)}</t></is></c>`);
    });
    rowsXml.push(`<row r="1">${headerCells.join('')}</row>`);

    const maxPoints = Math.max(0, ...block.series.map((s) => s.values.length));
    for (let rIdx = 0; rIdx < maxPoints; rIdx++) {
      const excelRow = rIdx + 2;
      const cells: string[] = [];
      block.series.forEach((s, sIdx) => {
        if (rIdx >= s.values.length) return;
        const xCol = excelColName(sIdx * 2);
        const yCol = excelColName(sIdx * 2 + 1);
        const xVal = s.xValues?.[rIdx] ?? rIdx + 1;
        const yVal = s.values[rIdx] ?? 0;
        cells.push(`<c r="${xCol}${excelRow}"><v>${xVal}</v></c>`);
        cells.push(`<c r="${yCol}${excelRow}"><v>${yVal}</v></c>`);
      });
      rowsXml.push(`<row r="${excelRow}">${cells.join('')}</row>`);
    }
  } else {
    const headerCells = [
      '<c r="A1" t="inlineStr"><is><t>Category</t></is></c>',
      ...block.series.map(
        (s, idx) =>
          `<c r="${excelColName(idx + 1)}1" t="inlineStr"><is><t>${escapeXml(s.name)}</t></is></c>`
      ),
    ];
    rowsXml.push(`<row r="1">${headerCells.join('')}</row>`);

    for (let rIdx = 0; rIdx < categories.length; rIdx++) {
      const excelRow = rIdx + 2;
      const cells: string[] = [
        `<c r="A${excelRow}" t="inlineStr"><is><t>${escapeXml(categories[rIdx] ?? '')}</t></is></c>`,
      ];
      block.series.forEach((s, sIdx) => {
        if (rIdx < s.values.length) {
          cells.push(`<c r="${excelColName(sIdx + 1)}${excelRow}"><v>${s.values[rIdx]}</v></c>`);
        }
      });
      rowsXml.push(`<row r="${excelRow}">${cells.join('')}</row>`);
    }
  }

  const sheetXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetData>
    ${rowsXml.join('\n    ')}
  </sheetData>
</worksheet>`;

  const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
</Types>`;

  const rootRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="${CHART_REL_NS}/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`;

  const workbookXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="${CHART_REL_NS}">
  <sheets><sheet name="Sheet1" sheetId="1" r:id="rId1"/></sheets>
</workbook>`;

  const workbookRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="${CHART_REL_NS}/worksheet" Target="worksheets/sheet1.xml"/>
</Relationships>`;

  return buildStoreZip([
    { name: '[Content_Types].xml', data: utf8Bytes(contentTypesXml) },
    { name: '_rels/.rels', data: utf8Bytes(rootRels) },
    { name: 'xl/workbook.xml', data: utf8Bytes(workbookXml) },
    { name: 'xl/_rels/workbook.xml.rels', data: utf8Bytes(workbookRels) },
    { name: 'xl/worksheets/sheet1.xml', data: utf8Bytes(sheetXml) },
  ]);
}

function buildChartTextPropsXml(theme: ResolvedPptxTheme, colorHex: string, sz = 1000, bold = false): string {
  const bAttr = bold ? ' b="1"' : '';
  const font = escapeXml(theme.fontFamily);
  return `<c:txPr><a:bodyPr/><a:lstStyle/><a:p><a:pPr><a:defRPr sz="${sz}"${bAttr}><a:solidFill><a:srgbClr val="${colorHex}"/></a:solidFill><a:latin typeface="${font}"/></a:defRPr></a:pPr><a:endParaRPr lang="en-US"/></a:p></c:txPr>`;
}

function buildRichTitleXml(text: string, theme: ResolvedPptxTheme, sz: number, bold = true): string {
  const bAttr = bold ? ' b="1"' : '';
  const font = escapeXml(theme.fontFamily);
  return `<c:title><c:tx><c:rich><a:bodyPr/><a:lstStyle/><a:p><a:r><a:rPr lang="en-US" sz="${sz}"${bAttr}><a:solidFill><a:srgbClr val="${theme.text}"/></a:solidFill><a:latin typeface="${font}"/></a:rPr><a:t>${escapeXml(text)}</a:t></a:r></a:p></c:rich></c:tx><c:overlay val="0"/></c:title>`;
}

function buildNumCacheXml(values: number[], formatCode: string): string {
  const pts = values.map((v, idx) => `<c:pt idx="${idx}"><c:v>${v}</c:v></c:pt>`).join('');
  return `<c:numCache><c:formatCode>${escapeXml(formatCode)}</c:formatCode><c:ptCount val="${values.length}"/>${pts}</c:numCache>`;
}

function buildStrCacheXml(values: string[]): string {
  const pts = values.map((v, idx) => `<c:pt idx="${idx}"><c:v>${escapeXml(v)}</c:v></c:pt>`).join('');
  return `<c:strCache><c:ptCount val="${values.length}"/>${pts}</c:strCache>`;
}

function buildDataLabelsXml(show: boolean | undefined, theme: ResolvedPptxTheme, isPieOrDonut: boolean): string {
  if (!show) return '';
  return `<c:dLbls>${buildChartTextPropsXml(theme, theme.text, 900, false)}<c:showLegendKey val="0"/><c:showVal val="1"/><c:showCatName val="${isPieOrDonut ? '1' : '0'}"/><c:showSerName val="0"/><c:showPercent val="0"/></c:dLbls>`;
}

function buildCategoryAxisXml(opts: {
  id: number;
  crossAxId: number;
  pos: 'b' | 'l';
  title?: string;
  theme: ResolvedPptxTheme;
}): string {
  const titleXml = opts.title ? buildRichTitleXml(opts.title, opts.theme, 1000, true) : '';
  return `<c:catAx>
    <c:axId val="${opts.id}"/>
    <c:scaling><c:orientation val="minMax"/></c:scaling>
    <c:delete val="0"/>
    <c:axPos val="${opts.pos}"/>
    ${titleXml}
    <c:numFmt formatCode="General" sourceLinked="1"/>
    <c:majorTickMark val="none"/>
    <c:minorTickMark val="none"/>
    <c:tickLblPos val="nextTo"/>
    <c:spPr><a:ln w="9525"><a:solidFill><a:srgbClr val="${opts.theme.border}"/></a:solidFill></a:ln></c:spPr>
    ${buildChartTextPropsXml(opts.theme, opts.theme.mutedText, 950, false)}
    <c:crossAx val="${opts.crossAxId}"/>
    <c:crosses val="autoZero"/>
    <c:auto val="1"/>
    <c:lblAlgn val="ctr"/>
    <c:lblOffset val="100"/>
  </c:catAx>`;
}

function buildValueAxisXml(opts: {
  id: number;
  crossAxId: number;
  pos: 'l' | 'b';
  title?: string;
  formatCode: string;
  theme: ResolvedPptxTheme;
}): string {
  const titleXml = opts.title ? buildRichTitleXml(opts.title, opts.theme, 1000, true) : '';
  return `<c:valAx>
    <c:axId val="${opts.id}"/>
    <c:scaling><c:orientation val="minMax"/></c:scaling>
    <c:delete val="0"/>
    <c:axPos val="${opts.pos}"/>
    <c:majorGridlines><c:spPr><a:ln w="6350"><a:solidFill><a:srgbClr val="${opts.theme.border}"/></a:solidFill></a:ln></c:spPr></c:majorGridlines>
    ${titleXml}
    <c:numFmt formatCode="${escapeXml(opts.formatCode)}" sourceLinked="1"/>
    <c:majorTickMark val="none"/>
    <c:minorTickMark val="none"/>
    <c:tickLblPos val="nextTo"/>
    <c:spPr><a:ln><a:noFill/></a:ln></c:spPr>
    ${buildChartTextPropsXml(opts.theme, opts.theme.mutedText, 950, false)}
    <c:crossAx val="${opts.crossAxId}"/>
    <c:crosses val="autoZero"/>
    <c:crossBetween val="between"/>
  </c:valAx>`;
}

function buildLegendXml(block: ExportChartBlock, theme: ResolvedPptxTheme): string {
  const pos = block.legendPosition ?? 'bottom';
  if (block.showLegend === false || pos === 'none') return '';
  const posCode = pos === 'top' ? 't' : pos === 'left' ? 'l' : pos === 'right' ? 'r' : 'b';
  return `<c:legend><c:legendPos val="${posCode}"/><c:overlay val="0"/>${buildChartTextPropsXml(theme, theme.mutedText, 950, false)}</c:legend>`;
}

export function buildNativeChartPart(opts: {
  block: ExportChartBlock;
  chartIndex: number;
  theme: ResolvedPptxTheme;
  locale: string;
}): PptxChartEntry {
  const { block, chartIndex, theme, locale } = opts;
  const maxPoints = Math.max(
    block.categories?.length ?? 0,
    ...block.series.map((s) => s.values.length)
  );
  const categories: string[] = [];
  for (let i = 0; i < maxPoints; i++) {
    categories.push(block.categories?.[i] ?? `Item ${i + 1}`);
  }

  const formatCode = block.valueFormat ?? (block.grouping === 'percentStacked' ? '0%' : '#,##0');
  const palette = buildPalette(theme);
  const catCount = categories.length;
  const catRefFormula = `Sheet1!$A$2:$A$${catCount + 1}`;
  const isPieOrDonut = block.chartType === 'pie' || block.chartType === 'doughnut';
  const labelsXml = buildDataLabelsXml(block.showDataLabels, theme, isPieOrDonut);

  let plotAreaChartXml = '';
  let axesXml = '';

  if (block.chartType === 'scatter') {
    const serXml = block.series
      .map((s, idx) => {
        const xCol = excelColName(idx * 2);
        const yCol = excelColName(idx * 2 + 1);
        const colorHex = seriesHexColor(s, idx, theme);
        const xVals = s.values.map((_, i) => s.xValues?.[i] ?? i + 1);
        const endRow = s.values.length + 1;
        return `<c:ser>
          <c:idx val="${idx}"/><c:order val="${idx}"/>
          <c:tx><c:strRef><c:f>Sheet1!$${yCol}$1</c:f>${buildStrCacheXml([s.name])}</c:strRef></c:tx>
          <c:spPr><a:ln w="25400"><a:solidFill><a:srgbClr val="${colorHex}"/></a:solidFill></a:ln></c:spPr>
          <c:marker><c:symbol val="circle"/><c:size val="6"/><c:spPr><a:solidFill><a:srgbClr val="${colorHex}"/></a:solidFill><a:ln><a:noFill/></a:ln></c:spPr></c:marker>
          <c:xVal><c:numRef><c:f>Sheet1!$${xCol}$2:$${xCol}$${endRow}</c:f>${buildNumCacheXml(xVals, 'General')}</c:numRef></c:xVal>
          <c:yVal><c:numRef><c:f>Sheet1!$${yCol}$2:$${yCol}$${endRow}</c:f>${buildNumCacheXml(s.values, formatCode)}</c:numRef></c:yVal>
        </c:ser>`;
      })
      .join('\n      ');
    plotAreaChartXml = `<c:scatterChart>
      <c:scatterStyle val="lineMarker"/>
      <c:varyColors val="0"/>
      ${serXml}
      ${labelsXml}
      <c:axId val="1001"/><c:axId val="1002"/>
    </c:scatterChart>`;
    axesXml = [
      buildValueAxisXml({ id: 1001, crossAxId: 1002, pos: 'b', title: block.xAxisTitle, formatCode: 'General', theme }),
      buildValueAxisXml({ id: 1002, crossAxId: 1001, pos: 'l', title: block.yAxisTitle, formatCode, theme }),
    ].join('\n    ');
  } else if (isPieOrDonut) {
    const primary = block.series[0]!;
    const endRow = primary.values.length + 1;
    const dPtsXml = primary.values
      .map(
        (_, ptIdx) =>
          `<c:dPt><c:idx val="${ptIdx}"/><c:spPr><a:solidFill><a:srgbClr val="${palette[ptIdx % palette.length]!}"/></a:solidFill><a:ln w="9525"><a:solidFill><a:srgbClr val="${theme.background}"/></a:solidFill></a:ln></c:spPr></c:dPt>`
      )
      .join('');
    const serXml = `<c:ser>
      <c:idx val="0"/><c:order val="0"/>
      <c:tx><c:strRef><c:f>Sheet1!$B$1</c:f>${buildStrCacheXml([primary.name])}</c:strRef></c:tx>
      ${dPtsXml}
      <c:cat><c:strRef><c:f>${catRefFormula}</c:f>${buildStrCacheXml(categories)}</c:strRef></c:cat>
      <c:val><c:numRef><c:f>Sheet1!$B$2:$B$${endRow}</c:f>${buildNumCacheXml(primary.values, formatCode)}</c:numRef></c:val>
    </c:ser>`;
    if (block.chartType === 'doughnut') {
      plotAreaChartXml = `<c:doughnutChart><c:varyColors val="1"/>${serXml}${labelsXml}<c:firstSliceAng val="0"/><c:holeSize val="50"/></c:doughnutChart>`;
    } else {
      plotAreaChartXml = `<c:pieChart><c:varyColors val="1"/>${serXml}${labelsXml}<c:firstSliceAng val="0"/></c:pieChart>`;
    }
  } else {
    const grouping = block.grouping ?? 'clustered';
    const isBarOrCol = block.chartType === 'column' || block.chartType === 'bar';
    const serXml = block.series
      .map((s, idx) => {
        const colLetter = excelColName(idx + 1);
        const colorHex = seriesHexColor(s, idx, theme);
        const endRow = s.values.length + 1;
        const spPrXml =
          block.chartType === 'line'
            ? `<c:spPr><a:ln w="28575"><a:solidFill><a:srgbClr val="${colorHex}"/></a:solidFill></a:ln></c:spPr><c:marker><c:symbol val="circle"/><c:size val="5"/><c:spPr><a:solidFill><a:srgbClr val="${colorHex}"/></a:solidFill></c:spPr></c:marker>`
            : block.chartType === 'area'
              ? `<c:spPr><a:solidFill><a:srgbClr val="${colorHex}"><a:alpha val="75000"/></a:srgbClr></a:solidFill><a:ln w="19050"><a:solidFill><a:srgbClr val="${colorHex}"/></a:solidFill></a:ln></c:spPr>`
              : `<c:spPr><a:solidFill><a:srgbClr val="${colorHex}"/></a:solidFill><a:ln><a:noFill/></a:ln></c:spPr>`;
        return `<c:ser>
          <c:idx val="${idx}"/><c:order val="${idx}"/>
          <c:tx><c:strRef><c:f>Sheet1!$${colLetter}$1</c:f>${buildStrCacheXml([s.name])}</c:strRef></c:tx>
          ${spPrXml}
          <c:cat><c:strRef><c:f>${catRefFormula}</c:f>${buildStrCacheXml(categories)}</c:strRef></c:cat>
          <c:val><c:numRef><c:f>Sheet1!$${colLetter}$2:$${colLetter}$${endRow}</c:f>${buildNumCacheXml(s.values, formatCode)}</c:numRef></c:val>
        </c:ser>`;
      })
      .join('\n      ');

    if (isBarOrCol) {
      const barDir = block.chartType === 'bar' ? 'bar' : 'col';
      const overlapXml = grouping === 'clustered' ? '' : '<c:overlap val="100"/>';
      plotAreaChartXml = `<c:barChart>
        <c:barDir val="${barDir}"/>
        <c:grouping val="${grouping}"/>
        <c:varyColors val="0"/>
        ${serXml}
        ${labelsXml}
        ${overlapXml}
        <c:gapWidth val="120"/>
        <c:axId val="1001"/><c:axId val="1002"/>
      </c:barChart>`;
    } else {
      const lineAreaGrouping = grouping === 'clustered' ? 'standard' : grouping;
      const tag = block.chartType === 'area' ? 'areaChart' : 'lineChart';
      const markerFlag = block.chartType === 'line' ? '<c:marker val="1"/>' : '';
      plotAreaChartXml = `<c:${tag}>
        <c:grouping val="${lineAreaGrouping}"/>
        <c:varyColors val="0"/>
        ${serXml}
        ${labelsXml}
        ${markerFlag}
        <c:axId val="1001"/><c:axId val="1002"/>
      </c:${tag}>`;
    }

    const horizontalBars = block.chartType === 'bar';
    axesXml = [
      buildCategoryAxisXml({
        id: 1001,
        crossAxId: 1002,
        pos: horizontalBars ? 'l' : 'b',
        title: horizontalBars ? block.yAxisTitle : block.xAxisTitle,
        theme,
      }),
      buildValueAxisXml({
        id: 1002,
        crossAxId: 1001,
        pos: horizontalBars ? 'b' : 'l',
        title: horizontalBars ? block.xAxisTitle : block.yAxisTitle,
        formatCode,
        theme,
      }),
    ].join('\n    ');
  }

  const titleXml = block.title
    ? buildRichTitleXml(block.title, theme, 1400, true)
    : '<c:autoTitleDeleted val="1"/>';
  const workbookFileName = `Microsoft_Excel_Worksheet${chartIndex}.xlsx`;

  const xml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<c:chartSpace xmlns:c="${DRAWINGML_CHART_NS}" xmlns:a="${DRAWINGML_MAIN_NS}" xmlns:r="${CHART_REL_NS}">
  <c:date1904 val="0"/>
  <c:lang val="${escapeXml(locale)}"/>
  <c:roundedCorners val="0"/>
  <c:spPr><a:noFill/><a:ln><a:noFill/></a:ln></c:spPr>
  <c:chart>
    ${titleXml}
    <c:plotArea>
      <c:layout/>
      ${plotAreaChartXml}
      ${axesXml}
      <c:spPr><a:noFill/><a:ln><a:noFill/></a:ln></c:spPr>
    </c:plotArea>
    ${buildLegendXml(block, theme)}
    <c:plotVisOnly val="1"/>
  </c:chart>
  <c:externalData r:id="rId1"><c:autoUpdate val="0"/></c:externalData>
</c:chartSpace>`;

  const relsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="${PACKAGE_REL_TYPE}" Target="../embeddings/${workbookFileName}"/>
</Relationships>`;

  return {
    fileName: `chart${chartIndex}.xml`,
    xml,
    relsXml,
    workbookFileName,
    workbookBytes: buildXlsxWorkbookBytes(block, categories),
  };
}

export function buildChartGraphicFrameXml(opts: {
  id: number;
  name: string;
  alt: string;
  rId: string;
  rect: SlideRect;
}): string {
  const { rect } = opts;
  return `<p:graphicFrame>
  <p:nvGraphicFramePr>
    <p:cNvPr id="${opts.id}" name="${escapeXml(opts.name)}" descr="${escapeXml(opts.alt)}"/>
    <p:cNvGraphicFramePr><a:graphicFrameLocks noGrp="1"/></p:cNvGraphicFramePr>
    <p:nvPr/>
  </p:nvGraphicFramePr>
  <p:xfrm><a:off x="${Math.round(rect.x)}" y="${Math.round(rect.y)}"/><a:ext cx="${Math.round(rect.w)}" cy="${Math.round(rect.h)}"/></p:xfrm>
  <a:graphic>
    <a:graphicData uri="${DRAWINGML_CHART_NS}">
      <c:chart xmlns:c="${DRAWINGML_CHART_NS}" xmlns:r="${CHART_REL_NS}" r:id="${escapeXml(opts.rId)}"/>
    </a:graphicData>
  </a:graphic>
</p:graphicFrame>`;
}
