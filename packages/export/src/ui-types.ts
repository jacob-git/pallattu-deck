import type {
  ExportArtifact,
  ExportDocument,
  ExportOrientation,
  ExportPdfSize,
  ExportSlideAspect,
  PdfExportOptions,
  PptxExportOptions,
} from './types.js';

export type ExportFormatChoice = 'pptx' | 'pdf' | 'printHtml';
export type ExportDeliveryMode = 'instant' | 'server';
export type ExportDirection = 'ltr' | 'rtl';

export interface ExportServerRequest {
  document: ExportDocument;
  format: ExportFormatChoice;
  pptxOptions: PptxExportOptions;
  pdfOptions: PdfExportOptions;
  signal: AbortSignal;
}

export interface ExportServerResult {
  jobId?: string;
  fileName?: string;
  downloadUrl?: string;
  message?: string;
}

export interface ExportMessages {
  regionLabel: string;
  heading: string;
  formatLabel: string;
  formatPptx: string;
  formatPdf: string;
  formatPrintHtml: string;
  modeLabel: string;
  modeInstant: string;
  modeServer: string;
  aspectLabel: string;
  pdfSizeLabel: string;
  orientationLabel: string;
  orientationPortrait: string;
  orientationLandscape: string;
  coverSlideLabel: string;
  pageNumbersLabel: string;
  exportButton: string;
  exportingButton: string;
  cancelButton: string;
  statusStarting: string;
  statusPptxDone: (fileName: string, pages: number) => string;
  statusPdfDone: (fileName: string, pages: number) => string;
  statusPrintDone: string;
  statusServerDone: (detail: string) => string;
  statusCancelled: string;
  errorMissingDocument: string;
}

export const defaultExportMessages: ExportMessages = {
  regionLabel: 'Document export options',
  heading: 'Export Document',
  formatLabel: 'Format',
  formatPptx: 'PowerPoint (.pptx)',
  formatPdf: 'PDF Document (.pdf)',
  formatPrintHtml: 'Print-Ready HTML',
  modeLabel: 'Delivery',
  modeInstant: 'Instant (Browser)',
  modeServer: 'Server Job',
  aspectLabel: 'Slide aspect',
  pdfSizeLabel: 'Paper size',
  orientationLabel: 'Orientation',
  orientationPortrait: 'Portrait',
  orientationLandscape: 'Landscape',
  coverSlideLabel: 'Include cover slide',
  pageNumbersLabel: 'Show page numbers',
  exportButton: 'Export',
  exportingButton: 'Exporting...',
  cancelButton: 'Cancel',
  statusStarting: 'Preparing export...',
  statusPptxDone: (fileName, pages) => `Downloaded ${fileName} (${pages} slides).`,
  statusPdfDone: (fileName, pages) => `Downloaded ${fileName} (${pages} pages).`,
  statusPrintDone: 'Prepared print-ready HTML output.',
  statusServerDone: (detail) => `Server export completed (${detail}).`,
  statusCancelled: 'Export cancelled.',
  errorMissingDocument: 'No ExportDocument is available to export.',
};

export interface PallattuExportOptions {
  document?: ExportDocument;
  getDocument?: () => ExportDocument;
  defaultFormat?: ExportFormatChoice;
  defaultMode?: ExportDeliveryMode;
  slideAspect?: ExportSlideAspect;
  pdfSize?: ExportPdfSize;
  orientation?: ExportOrientation;
  includeCoverSlide?: boolean;
  showPageNumbers?: boolean;
  theme?: 'light' | 'dark' | (string & {});
  dir?: ExportDirection;
  messages?: Partial<ExportMessages>;
  onServerExport?: (request: ExportServerRequest) => Promise<ExportServerResult>;
  onExportStart?: (info: { format: ExportFormatChoice; mode: ExportDeliveryMode }) => void;
  onExportComplete?: (result: {
    format: ExportFormatChoice;
    mode: ExportDeliveryMode;
    artifact?: ExportArtifact;
    html?: string;
    serverResult?: ExportServerResult;
  }) => void;
  onExportError?: (error: Error) => void;
  onExportCancel?: () => void;
  onPrintPreview?: (html: string, document: ExportDocument) => void;
}

export interface PallattuExportState {
  format: ExportFormatChoice;
  mode: ExportDeliveryMode;
  slideAspect: ExportSlideAspect;
  pdfSize: ExportPdfSize;
  orientation: ExportOrientation;
  includeCoverSlide: boolean;
  showPageNumbers: boolean;
  busy: boolean;
  statusMessage: string;
  errorMessage: string | null;
}
