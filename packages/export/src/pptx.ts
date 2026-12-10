import { EXPORT_DOCUMENT_VERSION, type ExportFormatCapabilities } from './types.js';
import { ExportValidationError, assertValidExportDocument, validateExportDocument } from './validate.js';
import { downloadPptx, exportPptx } from './pptx-builder.js';

export const PPTX_CAPABILITIES: ExportFormatCapabilities = {
  format: 'pptx',
  standard: 'ECMA-376',
  runtime: 'isomorphic',
};

export {
  EXPORT_DOCUMENT_VERSION,
  ExportValidationError,
  assertValidExportDocument,
  downloadPptx,
  exportPptx,
  validateExportDocument,
};

export type {
  ExportArtifact,
  ExportBlock,
  ExportDocument,
  ExportDocumentValidationOptions,
  ExportFormatCapabilities,
  ExportHeadingBlock,
  ExportImageBlock,
  ExportKpiItem,
  ExportKpiRowBlock,
  ExportPageBreakBlock,
  ExportPageSettings,
  ExportSlideAspect,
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
  PptxExportOptions,
} from './types.js';
