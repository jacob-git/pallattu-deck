import { EXPORT_DOCUMENT_VERSION, type ExportFormatCapabilities } from './types.js';
import { ExportValidationError, assertValidExportDocument, validateExportDocument } from './validate.js';
import { downloadPdf, downloadPdfAsync, exportPdf, exportPdfAsync } from './pdf-builder.js';
import { parseTrueTypeFont, type ParsedTrueTypeFont } from './pdf-ttf-parse.js';
import { buildExportPrintHtml } from './print-html.js';

export const PDF_CAPABILITIES: ExportFormatCapabilities = {
  format: 'pdf',
  standard: 'ISO-32000',
  runtime: 'isomorphic',
};

export {
  EXPORT_DOCUMENT_VERSION,
  ExportValidationError,
  assertValidExportDocument,
  buildExportPrintHtml,
  downloadPdf,
  downloadPdfAsync,
  exportPdf,
  exportPdfAsync,
  parseTrueTypeFont,
  validateExportDocument,
};

export type { ParsedTrueTypeFont };

export type {
  ExportArtifact,
  ExportBlock,
  ExportChartBlock,
  ExportChartGrouping,
  ExportChartLegendPosition,
  ExportChartSeries,
  ExportChartType,
  ExportDocument,
  ExportDocumentValidationOptions,
  ExportFormatCapabilities,
  ExportHeadingBlock,
  ExportImageBlock,
  ExportKpiItem,
  ExportKpiRowBlock,
  ExportMargins,
  ExportOrientation,
  ExportPageBreakBlock,
  ExportPageSettings,
  ExportPdfSize,
  ExportSlideBreakBlock,
  ExportSlideOrSection,
  ExportSpeakerNotesBlock,
  ExportSvgBlock,
  ExportTableAlign,
  ExportTableBlock,
  ExportTableCellValue,
  ExportTableColumn,
  ExportTableFormat,
  ExportTableRow,
  ExportTextBlock,
  ExportTheme,
  ExportValidationCode,
  ExportValidationIssue,
  ExportValidationResult,
  PdfExportOptions,
  PdfFontOptions,
  PdfTrueTypeFontInput,
} from './types.js';
