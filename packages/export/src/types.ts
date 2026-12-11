/** Supported ExportDocument schema version. */
export const EXPORT_DOCUMENT_VERSION = 1 as const;

export type ExportThemeMode = 'light' | 'dark';

export interface ExportTheme {
  mode?: ExportThemeMode;
  fontFamily?: string;
  accentColor?: string;
  backgroundColor?: string;
  textColor?: string;
  mutedTextColor?: string;
  borderColor?: string;
}

export interface ExportMargins {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export type ExportPdfSize = 'letter' | 'a4';
export type ExportOrientation = 'portrait' | 'landscape';
export type ExportSlideAspect = '16:9' | '4:3';

export interface ExportPageSettings {
  pdfSize?: ExportPdfSize;
  orientation?: ExportOrientation;
  slideAspect?: ExportSlideAspect;
  marginsPt?: ExportMargins;
  repeatTableHeaders?: boolean;
  showPageNumbers?: boolean;
  headerText?: string;
  footerText?: string;
}

export interface ExportHeadingBlock {
  type: 'heading';
  level: 1 | 2 | 3;
  text: string;
}

export type ExportTextVariant = 'paragraph' | 'bullets' | 'callout';
export type ExportSemanticTone = 'neutral' | 'info' | 'warning' | 'positive' | 'negative';

export interface ExportTextBlock {
  type: 'text';
  variant?: ExportTextVariant;
  text?: string;
  items?: string[];
  tone?: ExportSemanticTone;
}

export interface ExportKpiItem {
  label: string;
  value: string;
  delta?: string;
  tone?: 'neutral' | 'positive' | 'negative';
}

export interface ExportKpiRowBlock {
  type: 'kpiRow';
  items: ExportKpiItem[];
}

export type ExportTableAlign = 'left' | 'center' | 'right';
export type ExportTableFormat = 'text' | 'number' | 'currency' | 'percent' | 'date';
export type ExportTableCellValue = string | number | boolean | null | undefined;
export type ExportTableRow = Record<string, ExportTableCellValue>;

export interface ExportTableColumn {
  key: string;
  label: string;
  align?: ExportTableAlign;
  widthRatio?: number;
  format?: ExportTableFormat;
}

export interface ExportTableBlock {
  type: 'table';
  caption?: string;
  columns: ExportTableColumn[];
  rows: ExportTableRow[];
  totalsRow?: ExportTableRow;
}

export type ExportImageMimeType = 'image/png' | 'image/jpeg';
export type ExportImageFit = 'contain' | 'cover' | 'scaleDown';

export interface ExportImageBlock {
  type: 'image';
  dataUrl?: string;
  bytes?: Uint8Array;
  mimeType?: ExportImageMimeType;
  widthPx?: number;
  heightPx?: number;
  fit?: ExportImageFit;
  alt: string;
  caption?: string;
}

export interface ExportSvgBlock {
  type: 'svg';
  markup: string;
  pngFallbackDataUrl?: string;
  widthPx?: number;
  heightPx?: number;
  alt: string;
  caption?: string;
}

export type ExportChartType = 'column' | 'bar' | 'line' | 'area' | 'pie' | 'doughnut' | 'scatter';
export type ExportChartGrouping = 'clustered' | 'stacked' | 'percentStacked';
export type ExportChartLegendPosition = 'top' | 'bottom' | 'left' | 'right' | 'none';

export interface ExportChartSeries {
  name: string;
  values: number[];
  xValues?: number[];
  color?: string;
}

export interface ExportChartBlock {
  type: 'chart';
  chartType: ExportChartType;
  title?: string;
  categories?: string[];
  series: ExportChartSeries[];
  grouping?: ExportChartGrouping;
  showLegend?: boolean;
  legendPosition?: ExportChartLegendPosition;
  showDataLabels?: boolean;
  valueFormat?: string;
  xAxisTitle?: string;
  yAxisTitle?: string;
  widthPx?: number;
  heightPx?: number;
  alt: string;
  caption?: string;
}

export interface ExportPageBreakBlock {
  type: 'pageBreak';
}

export interface ExportSlideBreakBlock {
  type: 'slideBreak';
}

export interface ExportSpeakerNotesBlock {
  type: 'speakerNotes';
  text: string;
}

export type ExportBlock =
  | ExportHeadingBlock
  | ExportTextBlock
  | ExportKpiRowBlock
  | ExportTableBlock
  | ExportImageBlock
  | ExportSvgBlock
  | ExportChartBlock
  | ExportPageBreakBlock
  | ExportSlideBreakBlock
  | ExportSpeakerNotesBlock;

export interface ExportSlideOrSection {
  id?: string;
  title?: string;
  subtitle?: string;
  pageBreakBefore?: boolean;
  speakerNotes?: string;
  blocks: ExportBlock[];
}

export interface ExportDocument {
  version: typeof EXPORT_DOCUMENT_VERSION;
  id?: string;
  title: string;
  subtitle?: string;
  author?: string;
  createdAt?: string;
  locale?: string;
  theme?: ExportTheme;
  page?: ExportPageSettings;
  sections: ExportSlideOrSection[];
  speakerNotes?: string;
}

export type ExportValidationSeverity = 'error';

export type ExportValidationCode =
  | 'INVALID_TYPE'
  | 'MISSING_FIELD'
  | 'UNSUPPORTED_VERSION'
  | 'INVALID_VALUE'
  | 'EMPTY_SECTIONS'
  | 'DUPLICATE_COLUMN_KEY'
  | 'NON_SERIALIZABLE_MEDIA'
  | 'NON_SERIALIZABLE_URL'
  | 'CREDENTIALS_FORBIDDEN'
  | 'INVALID_JSON';

export interface ExportValidationIssue {
  path: string;
  code: ExportValidationCode;
  severity: ExportValidationSeverity;
  message: string;
}

export interface ExportValidationResult {
  valid: boolean;
  issues: ExportValidationIssue[];
  document?: ExportDocument;
}

export interface ExportDocumentValidationOptions {
  /** Reject in-memory Uint8Array buffers and ephemeral blob: URLs. */
  strictSerializable?: boolean;
  /** Scan keys and strings for embedded credentials (default: true). */
  checkCredentials?: boolean;
}

export interface ExportDocumentSerializeOptions extends ExportDocumentValidationOptions {
  /** Convert image Uint8Array buffers into base64 data URLs before serializing. */
  encodeBinaryMedia?: boolean;
  /** Pretty-print JSON output with 2-space indentation. */
  pretty?: boolean;
}

export interface ExportDocumentParseResult extends ExportValidationResult {}

export interface PptxExportOptions {
  slideAspect?: ExportSlideAspect;
  includeCoverSlide?: boolean;
  includeSpeakerNotes?: boolean;
  renderSvgAs?: 'vector' | 'raster';
  author?: string;
  fileName?: string;
}

export interface PdfTrueTypeFontInput {
  name?: string;
  bytes: Uint8Array;
}

export interface PdfFontOptions {
  regular: PdfTrueTypeFontInput | Uint8Array;
  bold?: PdfTrueTypeFontInput | Uint8Array;
  italic?: PdfTrueTypeFontInput | Uint8Array;
  subset?: boolean;
}

export interface PdfExportOptions {
  pdfSize?: ExportPdfSize;
  orientation?: ExportOrientation;
  repeatTableHeaders?: boolean;
  showPageNumbers?: boolean;
  renderSvgAs?: 'vector' | 'raster';
  fonts?: PdfFontOptions;
  fileName?: string;
}

export interface ExportArtifact {
  format: 'pptx' | 'pdf' | 'html';
  mimeType: string;
  fileName: string;
  bytes: Uint8Array;
  pageCount: number;
}

export interface ExportFormatCapabilities {
  format: 'pptx' | 'pdf';
  standard: 'ECMA-376' | 'ISO-32000';
  runtime: 'isomorphic';
}
