import {
  EXPORT_DOCUMENT_VERSION,
  type ExportDocument,
  type ExportDocumentValidationOptions,
  type ExportValidationCode,
  type ExportValidationIssue,
  type ExportValidationResult,
} from './types.js';

const FORBIDDEN_CREDENTIAL_KEYS = new Set([
  'apikey',
  'api_key',
  'accesstoken',
  'access_token',
  'bearertoken',
  'bearer_token',
  'password',
  'secret',
  'authorization',
  'cookie',
  'privatekey',
  'private_key',
]);

const BEARER_TOKEN_RE = /\bBearer\s+[A-Za-z0-9\-._~+/]+=*/i;
const URL_CREDENTIALS_RE = /\bhttps?:\/\/[^\s/@:]+:[^\s/@]+@/i;
const ISO_DATE_TIME_RE =
  /^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2}))?$/;

const THEME_MODES = new Set(['light', 'dark']);
const PDF_SIZES = new Set(['letter', 'a4']);
const ORIENTATIONS = new Set(['portrait', 'landscape']);
const SLIDE_ASPECTS = new Set(['16:9', '4:3']);
const TEXT_VARIANTS = new Set(['paragraph', 'bullets', 'callout']);
const TEXT_TONES = new Set(['neutral', 'info', 'warning', 'positive', 'negative']);
const KPI_TONES = new Set(['neutral', 'positive', 'negative']);
const TABLE_ALIGNS = new Set(['left', 'center', 'right']);
const TABLE_FORMATS = new Set(['text', 'number', 'currency', 'percent', 'date']);
const IMAGE_MIME_TYPES = new Set(['image/png', 'image/jpeg']);
const IMAGE_FITS = new Set(['contain', 'cover', 'scaleDown']);
const CHART_TYPES = new Set(['column', 'bar', 'line', 'area', 'pie', 'doughnut', 'scatter']);
const CHART_GROUPINGS = new Set(['clustered', 'stacked', 'percentStacked']);
const CHART_LEGEND_POSITIONS = new Set(['top', 'bottom', 'left', 'right', 'none']);

const SAFE_IMAGE_URL_PREFIXES = [
  'data:image/png;base64,',
  'data:image/jpeg;base64,',
  'data:image/jpg;base64,',
  'https://',
  'blob:',
];

export class ExportValidationError extends Error {
  readonly issues: ExportValidationIssue[];

  constructor(issues: ExportValidationIssue[], message?: string) {
    const first = issues[0];
    const summary =
      message ??
      (first
        ? `Invalid ExportDocument at "${first.path}": ${first.message}`
        : 'Invalid ExportDocument');
    super(summary);
    this.name = 'ExportValidationError';
    this.issues = issues;
  }
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value) && !(value instanceof Uint8Array);
}

function addIssue(
  issues: ExportValidationIssue[],
  path: string,
  code: ExportValidationCode,
  message: string
): void {
  issues.push({ path, code, severity: 'error', message });
}

function validateOptionalString(
  obj: Record<string, unknown>,
  key: string,
  path: string,
  issues: ExportValidationIssue[]
): void {
  const val = obj[key];
  if (val !== undefined && typeof val !== 'string') {
    addIssue(issues, path, 'INVALID_TYPE', `${key} must be a string.`);
  }
}

function validateOptionalBoolean(
  obj: Record<string, unknown>,
  key: string,
  path: string,
  issues: ExportValidationIssue[]
): void {
  const val = obj[key];
  if (val !== undefined && typeof val !== 'boolean') {
    addIssue(issues, path, 'INVALID_TYPE', `${key} must be a boolean.`);
  }
}

function validatePositiveFiniteNumber(
  val: unknown,
  path: string,
  label: string,
  issues: ExportValidationIssue[]
): void {
  if (typeof val !== 'number' || !Number.isFinite(val) || val <= 0) {
    addIssue(issues, path, 'INVALID_VALUE', `${label} must be a positive finite number.`);
  }
}

function validateTheme(theme: unknown, issues: ExportValidationIssue[]): void {
  if (theme === undefined) return;
  if (!isPlainObject(theme)) {
    addIssue(issues, 'theme', 'INVALID_TYPE', 'theme must be an object.');
    return;
  }
  if (theme.mode !== undefined && (typeof theme.mode !== 'string' || !THEME_MODES.has(theme.mode))) {
    addIssue(issues, 'theme.mode', 'INVALID_VALUE', 'theme.mode must be "light" or "dark".');
  }
  for (const key of ['fontFamily', 'accentColor', 'backgroundColor', 'textColor', 'mutedTextColor', 'borderColor']) {
    validateOptionalString(theme, key, `theme.${key}`, issues);
  }
}

function validateMargins(margins: unknown, issues: ExportValidationIssue[]): void {
  if (margins === undefined) return;
  if (!isPlainObject(margins)) {
    addIssue(issues, 'page.marginsPt', 'INVALID_TYPE', 'page.marginsPt must be an object.');
    return;
  }
  for (const side of ['top', 'right', 'bottom', 'left']) {
    const val = margins[side];
    if (typeof val !== 'number' || !Number.isFinite(val) || val < 0) {
      addIssue(
        issues,
        `page.marginsPt.${side}`,
        'INVALID_VALUE',
        `page.marginsPt.${side} must be a non-negative finite number.`
      );
    }
  }
}

function validatePageSettings(page: unknown, issues: ExportValidationIssue[]): void {
  if (page === undefined) return;
  if (!isPlainObject(page)) {
    addIssue(issues, 'page', 'INVALID_TYPE', 'page must be an object.');
    return;
  }
  if (page.pdfSize !== undefined && (typeof page.pdfSize !== 'string' || !PDF_SIZES.has(page.pdfSize))) {
    addIssue(issues, 'page.pdfSize', 'INVALID_VALUE', 'page.pdfSize must be "letter" or "a4".');
  }
  if (
    page.orientation !== undefined &&
    (typeof page.orientation !== 'string' || !ORIENTATIONS.has(page.orientation))
  ) {
    addIssue(issues, 'page.orientation', 'INVALID_VALUE', 'page.orientation must be "portrait" or "landscape".');
  }
  if (
    page.slideAspect !== undefined &&
    (typeof page.slideAspect !== 'string' || !SLIDE_ASPECTS.has(page.slideAspect))
  ) {
    addIssue(issues, 'page.slideAspect', 'INVALID_VALUE', 'page.slideAspect must be "16:9" or "4:3".');
  }
  validateMargins(page.marginsPt, issues);
  validateOptionalBoolean(page, 'repeatTableHeaders', 'page.repeatTableHeaders', issues);
  validateOptionalBoolean(page, 'showPageNumbers', 'page.showPageNumbers', issues);
  validateOptionalString(page, 'headerText', 'page.headerText', issues);
  validateOptionalString(page, 'footerText', 'page.footerText', issues);
}

function validateTableRow(
  row: unknown,
  rowPath: string,
  issues: ExportValidationIssue[]
): void {
  if (!isPlainObject(row)) {
    addIssue(issues, rowPath, 'INVALID_TYPE', 'Table row must be an object.');
    return;
  }
  for (const [cellKey, cellVal] of Object.entries(row)) {
    const cellPath = `${rowPath}.${cellKey}`;
    if (cellVal === null || cellVal === undefined) continue;
    if (typeof cellVal === 'number') {
      if (!Number.isFinite(cellVal)) {
        addIssue(issues, cellPath, 'INVALID_VALUE', 'Table numeric cell must be finite.');
      }
      continue;
    }
    if (typeof cellVal !== 'string' && typeof cellVal !== 'boolean') {
      addIssue(issues, cellPath, 'INVALID_TYPE', 'Table cell must be string, number, boolean, or null.');
    }
  }
}

function validateTableBlock(
  block: Record<string, unknown>,
  path: string,
  issues: ExportValidationIssue[]
): void {
  validateOptionalString(block, 'caption', `${path}.caption`, issues);
  if (!Array.isArray(block.columns) || block.columns.length === 0) {
    addIssue(issues, `${path}.columns`, 'MISSING_FIELD', 'Table block requires a non-empty columns array.');
  } else {
    const seenKeys = new Set<string>();
    block.columns.forEach((col, index) => {
      const colPath = `${path}.columns[${index}]`;
      if (!isPlainObject(col)) {
        addIssue(issues, colPath, 'INVALID_TYPE', 'Table column must be an object.');
        return;
      }
      if (typeof col.key !== 'string' || col.key.trim().length === 0) {
        addIssue(issues, `${colPath}.key`, 'MISSING_FIELD', 'Column key must be a non-empty string.');
      } else if (seenKeys.has(col.key)) {
        addIssue(issues, `${colPath}.key`, 'DUPLICATE_COLUMN_KEY', `Duplicate column key "${col.key}".`);
      } else {
        seenKeys.add(col.key);
      }
      if (typeof col.label !== 'string') {
        addIssue(issues, `${colPath}.label`, 'INVALID_TYPE', 'Column label must be a string.');
      }
      if (col.align !== undefined && (typeof col.align !== 'string' || !TABLE_ALIGNS.has(col.align))) {
        addIssue(issues, `${colPath}.align`, 'INVALID_VALUE', 'Column align must be "left", "center", or "right".');
      }
      if (col.widthRatio !== undefined) {
        validatePositiveFiniteNumber(col.widthRatio, `${colPath}.widthRatio`, 'Column widthRatio', issues);
      }
      if (col.format !== undefined && (typeof col.format !== 'string' || !TABLE_FORMATS.has(col.format))) {
        addIssue(issues, `${colPath}.format`, 'INVALID_VALUE', 'Column format is invalid.');
      }
    });
  }

  if (!Array.isArray(block.rows)) {
    addIssue(issues, `${path}.rows`, 'INVALID_TYPE', 'Table rows must be an array.');
  } else {
    block.rows.forEach((row, index) => validateTableRow(row, `${path}.rows[${index}]`, issues));
  }

  if (block.totalsRow !== undefined) {
    validateTableRow(block.totalsRow, `${path}.totalsRow`, issues);
  }
}

function validateImageBlock(
  block: Record<string, unknown>,
  path: string,
  options: ExportDocumentValidationOptions,
  issues: ExportValidationIssue[]
): void {
  if (typeof block.alt !== 'string' || block.alt.trim().length === 0) {
    addIssue(issues, `${path}.alt`, 'MISSING_FIELD', 'Image block requires non-empty alt text.');
  }
  validateOptionalString(block, 'caption', `${path}.caption`, issues);

  if (block.mimeType !== undefined && (typeof block.mimeType !== 'string' || !IMAGE_MIME_TYPES.has(block.mimeType))) {
    addIssue(issues, `${path}.mimeType`, 'INVALID_VALUE', 'Image mimeType must be "image/png" or "image/jpeg".');
  }
  if (block.fit !== undefined && (typeof block.fit !== 'string' || !IMAGE_FITS.has(block.fit))) {
    addIssue(issues, `${path}.fit`, 'INVALID_VALUE', 'Image fit must be "contain", "cover", or "scaleDown".');
  }
  if (block.widthPx !== undefined) {
    validatePositiveFiniteNumber(block.widthPx, `${path}.widthPx`, 'Image widthPx', issues);
  }
  if (block.heightPx !== undefined) {
    validatePositiveFiniteNumber(block.heightPx, `${path}.heightPx`, 'Image heightPx', issues);
  }

  const hasDataUrl = typeof block.dataUrl === 'string' && block.dataUrl.length > 0;
  const hasBytes = block.bytes instanceof Uint8Array;
  if (block.dataUrl !== undefined && typeof block.dataUrl !== 'string') {
    addIssue(issues, `${path}.dataUrl`, 'INVALID_TYPE', 'Image dataUrl must be a string.');
  }
  if (block.bytes !== undefined && !(block.bytes instanceof Uint8Array)) {
    addIssue(issues, `${path}.bytes`, 'INVALID_TYPE', 'Image bytes must be a Uint8Array.');
  }
  if (!hasDataUrl && !hasBytes) {
    addIssue(issues, path, 'MISSING_FIELD', 'Image block requires either dataUrl or bytes.');
  }
  if (hasBytes && block.bytes instanceof Uint8Array && block.bytes.byteLength === 0) {
    addIssue(issues, `${path}.bytes`, 'INVALID_VALUE', 'Image bytes must not be empty.');
  }
  if (options.strictSerializable && hasBytes) {
    addIssue(
      issues,
      `${path}.bytes`,
      'NON_SERIALIZABLE_MEDIA',
      'Image bytes (Uint8Array) cannot be JSON-serialized directly without encoding.'
    );
  }
  if (typeof block.dataUrl === 'string' && block.dataUrl.length > 0) {
    const lower = block.dataUrl.toLowerCase();
    const allowedPrefix = SAFE_IMAGE_URL_PREFIXES.some((prefix) => lower.startsWith(prefix));
    if (!allowedPrefix) {
      addIssue(
        issues,
        `${path}.dataUrl`,
        'INVALID_VALUE',
        'Image dataUrl must use a base64 PNG/JPEG data URL, https:// URL, or blob: URL.'
      );
    } else if (options.strictSerializable && lower.startsWith('blob:')) {
      addIssue(
        issues,
        `${path}.dataUrl`,
        'NON_SERIALIZABLE_URL',
        'Ephemeral blob: URLs cannot be persisted in serialized ExportDocument specs.'
      );
    }
  }
}

function validateChartBlock(
  block: Record<string, unknown>,
  path: string,
  issues: ExportValidationIssue[]
): void {
  if (typeof block.chartType !== 'string' || !CHART_TYPES.has(block.chartType)) {
    addIssue(
      issues,
      `${path}.chartType`,
      'INVALID_VALUE',
      'Chart chartType must be one of column, bar, line, area, pie, doughnut, or scatter.'
    );
  }
  if (typeof block.alt !== 'string' || block.alt.trim().length === 0) {
    addIssue(issues, `${path}.alt`, 'MISSING_FIELD', 'Chart block requires non-empty alt text.');
  }
  for (const key of ['title', 'caption', 'valueFormat', 'xAxisTitle', 'yAxisTitle']) {
    validateOptionalString(block, key, `${path}.${key}`, issues);
  }
  validateOptionalBoolean(block, 'showLegend', `${path}.showLegend`, issues);
  validateOptionalBoolean(block, 'showDataLabels', `${path}.showDataLabels`, issues);
  if (block.grouping !== undefined && (typeof block.grouping !== 'string' || !CHART_GROUPINGS.has(block.grouping))) {
    addIssue(issues, `${path}.grouping`, 'INVALID_VALUE', 'Chart grouping must be clustered, stacked, or percentStacked.');
  }
  if (
    block.legendPosition !== undefined &&
    (typeof block.legendPosition !== 'string' || !CHART_LEGEND_POSITIONS.has(block.legendPosition))
  ) {
    addIssue(issues, `${path}.legendPosition`, 'INVALID_VALUE', 'Chart legendPosition must be top, bottom, left, right, or none.');
  }
  if (block.widthPx !== undefined) {
    validatePositiveFiniteNumber(block.widthPx, `${path}.widthPx`, 'Chart widthPx', issues);
  }
  if (block.heightPx !== undefined) {
    validatePositiveFiniteNumber(block.heightPx, `${path}.heightPx`, 'Chart heightPx', issues);
  }
  if (block.categories !== undefined) {
    if (!Array.isArray(block.categories)) {
      addIssue(issues, `${path}.categories`, 'INVALID_TYPE', 'Chart categories must be an array of strings.');
    } else {
      block.categories.forEach((cat, idx) => {
        if (typeof cat !== 'string') {
          addIssue(issues, `${path}.categories[${idx}]`, 'INVALID_TYPE', 'Chart category must be a string.');
        }
      });
    }
  }
  if (!Array.isArray(block.series) || block.series.length === 0) {
    addIssue(issues, `${path}.series`, 'MISSING_FIELD', 'Chart block requires a non-empty series array.');
    return;
  }
  block.series.forEach((rawSeries, idx) => {
    const sPath = `${path}.series[${idx}]`;
    if (!isPlainObject(rawSeries)) {
      addIssue(issues, sPath, 'INVALID_TYPE', 'Chart series must be an object.');
      return;
    }
    if (typeof rawSeries.name !== 'string' || rawSeries.name.trim().length === 0) {
      addIssue(issues, `${sPath}.name`, 'MISSING_FIELD', 'Chart series name must be a non-empty string.');
    }
    validateOptionalString(rawSeries, 'color', `${sPath}.color`, issues);
    if (!Array.isArray(rawSeries.values) || rawSeries.values.length === 0) {
      addIssue(issues, `${sPath}.values`, 'MISSING_FIELD', 'Chart series values must be a non-empty array of finite numbers.');
    } else {
      rawSeries.values.forEach((val, vIdx) => {
        if (typeof val !== 'number' || !Number.isFinite(val)) {
          addIssue(issues, `${sPath}.values[${vIdx}]`, 'INVALID_VALUE', 'Chart series value must be a finite number.');
        }
      });
    }
    if (rawSeries.xValues !== undefined) {
      if (!Array.isArray(rawSeries.xValues)) {
        addIssue(issues, `${sPath}.xValues`, 'INVALID_TYPE', 'Chart series xValues must be an array of finite numbers.');
      } else {
        rawSeries.xValues.forEach((val, vIdx) => {
          if (typeof val !== 'number' || !Number.isFinite(val)) {
            addIssue(issues, `${sPath}.xValues[${vIdx}]`, 'INVALID_VALUE', 'Chart series xValue must be a finite number.');
          }
        });
        if (Array.isArray(rawSeries.values) && rawSeries.xValues.length !== rawSeries.values.length) {
          addIssue(issues, `${sPath}.xValues`, 'INVALID_VALUE', 'Chart series xValues length must match values length.');
        }
      }
    }
  });
}

function validateBlock(
  rawBlock: unknown,
  path: string,
  options: ExportDocumentValidationOptions,
  issues: ExportValidationIssue[]
): void {
  if (!isPlainObject(rawBlock)) {
    addIssue(issues, path, 'INVALID_TYPE', 'Block must be an object.');
    return;
  }
  const type = rawBlock.type;
  if (typeof type !== 'string') {
    addIssue(issues, `${path}.type`, 'MISSING_FIELD', 'Block type must be a string.');
    return;
  }

  switch (type) {
    case 'heading': {
      if (rawBlock.level !== 1 && rawBlock.level !== 2 && rawBlock.level !== 3) {
        addIssue(issues, `${path}.level`, 'INVALID_VALUE', 'Heading level must be 1, 2, or 3.');
      }
      if (typeof rawBlock.text !== 'string' || rawBlock.text.trim().length === 0) {
        addIssue(issues, `${path}.text`, 'MISSING_FIELD', 'Heading text must be a non-empty string.');
      }
      return;
    }
    case 'text': {
      const variant = rawBlock.variant ?? 'paragraph';
      if (typeof variant !== 'string' || !TEXT_VARIANTS.has(variant)) {
        addIssue(issues, `${path}.variant`, 'INVALID_VALUE', 'Text variant must be "paragraph", "bullets", or "callout".');
      }
      if (rawBlock.tone !== undefined && (typeof rawBlock.tone !== 'string' || !TEXT_TONES.has(rawBlock.tone))) {
        addIssue(issues, `${path}.tone`, 'INVALID_VALUE', 'Text tone is invalid.');
      }
      if (variant === 'bullets') {
        if (!Array.isArray(rawBlock.items) || rawBlock.items.length === 0) {
          addIssue(issues, `${path}.items`, 'MISSING_FIELD', 'Bullet text block requires a non-empty items array.');
        } else {
          rawBlock.items.forEach((item, idx) => {
            if (typeof item !== 'string') {
              addIssue(issues, `${path}.items[${idx}]`, 'INVALID_TYPE', 'Bullet item must be a string.');
            }
          });
        }
      } else if (typeof rawBlock.text !== 'string' || rawBlock.text.trim().length === 0) {
        addIssue(issues, `${path}.text`, 'MISSING_FIELD', 'Text block requires non-empty text.');
      }
      return;
    }
    case 'kpiRow': {
      if (!Array.isArray(rawBlock.items) || rawBlock.items.length === 0) {
        addIssue(issues, `${path}.items`, 'MISSING_FIELD', 'kpiRow requires a non-empty items array.');
        return;
      }
      rawBlock.items.forEach((item, idx) => {
        const itemPath = `${path}.items[${idx}]`;
        if (!isPlainObject(item)) {
          addIssue(issues, itemPath, 'INVALID_TYPE', 'KPI item must be an object.');
          return;
        }
        if (typeof item.label !== 'string' || item.label.trim().length === 0) {
          addIssue(issues, `${itemPath}.label`, 'MISSING_FIELD', 'KPI item label must be a non-empty string.');
        }
        if (typeof item.value !== 'string' || item.value.trim().length === 0) {
          addIssue(issues, `${itemPath}.value`, 'MISSING_FIELD', 'KPI item value must be a non-empty string.');
        }
        validateOptionalString(item, 'delta', `${itemPath}.delta`, issues);
        if (item.tone !== undefined && (typeof item.tone !== 'string' || !KPI_TONES.has(item.tone))) {
          addIssue(issues, `${itemPath}.tone`, 'INVALID_VALUE', 'KPI item tone must be "neutral", "positive", or "negative".');
        }
      });
      return;
    }
    case 'table':
      validateTableBlock(rawBlock, path, issues);
      return;
    case 'image':
      validateImageBlock(rawBlock, path, options, issues);
      return;
    case 'svg': {
      if (typeof rawBlock.markup !== 'string' || !rawBlock.markup.toLowerCase().includes('<svg')) {
        addIssue(issues, `${path}.markup`, 'INVALID_VALUE', 'SVG block markup must contain an <svg element.');
      }
      if (typeof rawBlock.alt !== 'string' || rawBlock.alt.trim().length === 0) {
        addIssue(issues, `${path}.alt`, 'MISSING_FIELD', 'SVG block requires non-empty alt text.');
      }
      validateOptionalString(rawBlock, 'caption', `${path}.caption`, issues);
      if (rawBlock.pngFallbackDataUrl !== undefined) {
        if (
          typeof rawBlock.pngFallbackDataUrl !== 'string' ||
          !rawBlock.pngFallbackDataUrl.toLowerCase().startsWith('data:image/png;base64,')
        ) {
          addIssue(
            issues,
            `${path}.pngFallbackDataUrl`,
            'INVALID_VALUE',
            'pngFallbackDataUrl must start with data:image/png;base64,.'
          );
        }
      }
      if (rawBlock.widthPx !== undefined) {
        validatePositiveFiniteNumber(rawBlock.widthPx, `${path}.widthPx`, 'SVG widthPx', issues);
      }
      if (rawBlock.heightPx !== undefined) {
        validatePositiveFiniteNumber(rawBlock.heightPx, `${path}.heightPx`, 'SVG heightPx', issues);
      }
      return;
    }
    case 'chart':
      validateChartBlock(rawBlock, path, issues);
      return;
    case 'pageBreak':
    case 'slideBreak':
      return;
    case 'speakerNotes':
      if (typeof rawBlock.text !== 'string') {
        addIssue(issues, `${path}.text`, 'INVALID_TYPE', 'speakerNotes text must be a string.');
      }
      return;
    default:
      addIssue(issues, `${path}.type`, 'INVALID_VALUE', `Unsupported block type "${type}".`);
  }
}

function scanForCredentials(value: unknown, path: string, issues: ExportValidationIssue[]): void {
  if (typeof value === 'string') {
    if (BEARER_TOKEN_RE.test(value)) {
      addIssue(issues, path, 'CREDENTIALS_FORBIDDEN', 'Bearer tokens must not be embedded in ExportDocument.');
    } else if (URL_CREDENTIALS_RE.test(value)) {
      addIssue(issues, path, 'CREDENTIALS_FORBIDDEN', 'URL user:password credentials must not be embedded in ExportDocument.');
    }
    return;
  }
  if (Array.isArray(value)) {
    value.forEach((item, index) => scanForCredentials(item, `${path}[${index}]`, issues));
    return;
  }
  if (!isPlainObject(value)) return;

  for (const [key, entry] of Object.entries(value)) {
    const nextPath = path ? `${path}.${key}` : key;
    if (FORBIDDEN_CREDENTIAL_KEYS.has(key.toLowerCase())) {
      addIssue(
        issues,
        nextPath,
        'CREDENTIALS_FORBIDDEN',
        `Credential field "${key}" must not appear inside ExportDocument.`
      );
      continue;
    }
    scanForCredentials(entry, nextPath, issues);
  }
}

export function validateExportDocument(
  input: unknown,
  options: ExportDocumentValidationOptions = {}
): ExportValidationResult {
  const issues: ExportValidationIssue[] = [];
  if (!isPlainObject(input)) {
    addIssue(issues, '$', 'INVALID_TYPE', 'ExportDocument must be a plain object.');
    return { valid: false, issues };
  }

  if (input.version !== EXPORT_DOCUMENT_VERSION) {
    addIssue(
      issues,
      'version',
      input.version === undefined ? 'MISSING_FIELD' : 'UNSUPPORTED_VERSION',
      `ExportDocument version must be ${EXPORT_DOCUMENT_VERSION}.`
    );
  }

  if (typeof input.title !== 'string' || input.title.trim().length === 0) {
    addIssue(issues, 'title', 'MISSING_FIELD', 'ExportDocument title must be a non-empty string.');
  }

  for (const field of ['id', 'subtitle', 'author', 'locale', 'speakerNotes']) {
    validateOptionalString(input, field, field, issues);
  }

  if (input.createdAt !== undefined) {
    if (
      typeof input.createdAt !== 'string' ||
      !ISO_DATE_TIME_RE.test(input.createdAt) ||
      Number.isNaN(Date.parse(input.createdAt))
    ) {
      addIssue(issues, 'createdAt', 'INVALID_VALUE', 'createdAt must be a valid ISO-8601 date or timestamp.');
    }
  }

  validateTheme(input.theme, issues);
  validatePageSettings(input.page, issues);

  if (!Array.isArray(input.sections)) {
    addIssue(issues, 'sections', 'INVALID_TYPE', 'sections must be an array.');
  } else if (input.sections.length === 0) {
    addIssue(issues, 'sections', 'EMPTY_SECTIONS', 'sections must contain at least one section or slide.');
  } else {
    input.sections.forEach((section, sectionIdx) => {
      const secPath = `sections[${sectionIdx}]`;
      if (!isPlainObject(section)) {
        addIssue(issues, secPath, 'INVALID_TYPE', 'Section must be an object.');
        return;
      }
      validateOptionalString(section, 'id', `${secPath}.id`, issues);
      validateOptionalString(section, 'title', `${secPath}.title`, issues);
      validateOptionalString(section, 'subtitle', `${secPath}.subtitle`, issues);
      validateOptionalString(section, 'speakerNotes', `${secPath}.speakerNotes`, issues);
      validateOptionalBoolean(section, 'pageBreakBefore', `${secPath}.pageBreakBefore`, issues);

      if (!Array.isArray(section.blocks)) {
        addIssue(issues, `${secPath}.blocks`, 'INVALID_TYPE', 'Section blocks must be an array.');
      } else {
        section.blocks.forEach((block, blockIdx) =>
          validateBlock(block, `${secPath}.blocks[${blockIdx}]`, options, issues)
        );
      }
    });
  }

  if (options.checkCredentials !== false) {
    scanForCredentials(input, '', issues);
  }

  if (issues.length > 0) {
    return { valid: false, issues };
  }
  return { valid: true, issues: [], document: input as unknown as ExportDocument };
}

export function assertValidExportDocument(
  input: unknown,
  options: ExportDocumentValidationOptions = {}
): ExportDocument {
  const result = validateExportDocument(input, options);
  if (!result.valid || !result.document) {
    throw new ExportValidationError(result.issues);
  }
  return result.document;
}
