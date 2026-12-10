import { IngestError, assertNotAborted, createIngestAbortError } from './errors.js';
import type {
  DelimitedParseOptions,
  IngestCellValue,
  IngestFormat,
  ParsedIngestRow,
  ParsedIngestTable,
} from './types.js';

const DEFAULT_DELIMITERS = [',', ';', '\t', '|'] as const;

export function detectDelimiter(
  sampleText: string,
  candidates: readonly string[] = DEFAULT_DELIMITERS
): string {
  const clean = sampleText.startsWith('\uFEFF') ? sampleText.slice(1) : sampleText;
  const lines: string[] = [];
  let inQuotes = false;
  let start = 0;

  for (let i = 0; i < clean.length && lines.length < 10; i++) {
    const ch = clean[i];
    if (ch === '"') {
      if (inQuotes && clean[i + 1] === '"') {
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if ((ch === '\n' || ch === '\r') && !inQuotes) {
      const line = clean.slice(start, i);
      if (line.trim() !== '') {
        lines.push(line);
      }
      if (ch === '\r' && clean[i + 1] === '\n') {
        i += 1;
      }
      start = i + 1;
    }
  }
  if (lines.length < 10 && start < clean.length) {
    const tail = clean.slice(start);
    if (tail.trim() !== '') {
      lines.push(tail);
    }
  }

  if (lines.length === 0) {
    return ',';
  }

  let bestDelimiter = ',';
  let bestScore = -1;

  for (const cand of candidates) {
    const counts: number[] = [];
    for (const line of lines) {
      let quoted = false;
      let count = 0;
      for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (ch === '"') {
          if (quoted && line[i + 1] === '"') {
            i += 1;
          } else {
            quoted = !quoted;
          }
        } else if (!quoted && ch === cand) {
          count += 1;
        }
      }
      counts.push(count);
    }

    const total = counts.reduce((sum, n) => sum + n, 0);
    if (total === 0) continue;

    const first = counts[0] ?? 0;
    const consistentLines = counts.filter((n) => n === first && n > 0).length;
    const avg = total / counts.length;
    const score = consistentLines * 100 + avg;
    if (score > bestScore) {
      bestScore = score;
      bestDelimiter = cand;
    }
  }

  return bestDelimiter;
}

export function normalizeHeaders(rawHeaders: readonly IngestCellValue[]): string[] {
  const seen = new Map<string, number>();
  return rawHeaders.map((raw, index) => {
    const base = raw === null || raw === undefined ? '' : String(raw).trim();
    const label = base === '' ? `column_${index + 1}` : base;
    const count = seen.get(label) ?? 0;
    seen.set(label, count + 1);
    return count === 0 ? label : `${label}_${count + 1}`;
  });
}

interface DelimitedScannerState {
  currentRow: string[];
  currentField: string;
  inQuotes: boolean;
  pendingQuote: boolean;
  pendingCr: boolean;
  bomChecked: boolean;
}

function createScannerState(): DelimitedScannerState {
  return {
    currentRow: [],
    currentField: '',
    inQuotes: false,
    pendingQuote: false,
    pendingCr: false,
    bomChecked: false,
  };
}

function pushChunkToScanner(
  chunk: string,
  state: DelimitedScannerState,
  delimiter: string,
  quote: string
): string[][] {
  let text = chunk;
  if (!state.bomChecked) {
    state.bomChecked = true;
    if (text.startsWith('\uFEFF')) {
      text = text.slice(1);
    }
  }

  const emitted: string[][] = [];

  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;

    if (state.pendingCr) {
      state.pendingCr = false;
      if (ch === '\n') {
        continue;
      }
    }

    if (state.pendingQuote) {
      state.pendingQuote = false;
      if (ch === quote) {
        state.currentField += quote;
        continue;
      }
      state.inQuotes = false;
    }

    if (state.inQuotes) {
      if (ch === quote) {
        state.pendingQuote = true;
      } else {
        state.currentField += ch;
      }
      continue;
    }

    if (ch === quote && state.currentField === '') {
      state.inQuotes = true;
    } else if (ch === delimiter) {
      state.currentRow.push(state.currentField);
      state.currentField = '';
    } else if (ch === '\r') {
      state.currentRow.push(state.currentField);
      state.currentField = '';
      emitted.push(state.currentRow);
      state.currentRow = [];
      state.pendingCr = true;
    } else if (ch === '\n') {
      state.currentRow.push(state.currentField);
      state.currentField = '';
      emitted.push(state.currentRow);
      state.currentRow = [];
    } else {
      state.currentField += ch;
    }
  }

  return emitted;
}

function flushScanner(state: DelimitedScannerState): string[] | null {
  if (state.pendingQuote) {
    state.pendingQuote = false;
    state.inQuotes = false;
  }
  if (state.currentField !== '' || state.currentRow.length > 0) {
    state.currentRow.push(state.currentField);
    const row = state.currentRow;
    state.currentRow = [];
    state.currentField = '';
    return row;
  }
  return null;
}

function isRowEmpty(cells: readonly IngestCellValue[]): boolean {
  return cells.every((cell) => cell === null || String(cell).trim() === '');
}

export function buildParsedTable(
  rawRows: ReadonlyArray<ReadonlyArray<IngestCellValue>>,
  options: {
    format: IngestFormat;
    headerRowIndex: number;
    skipEmptyRows: boolean;
    maxRows?: number;
    delimiter?: string;
    sheetName?: string;
    sheetNames?: string[];
  }
): ParsedIngestTable {
  const headerIdx = Math.max(0, Math.floor(options.headerRowIndex));
  const rawHeaderRow = rawRows[headerIdx];
  const headers = rawHeaderRow ? normalizeHeaders(rawHeaderRow) : [];
  const dataStart = headerIdx + 1;
  const rows: ParsedIngestRow[] = [];
  let truncated = false;

  for (let i = dataStart; i < rawRows.length; i++) {
    const rawCells = rawRows[i]!;
    if (options.skipEmptyRows && isRowEmpty(rawCells)) {
      continue;
    }
    if (options.maxRows !== undefined && rows.length >= options.maxRows) {
      truncated = true;
      break;
    }

    const width = Math.max(headers.length, rawCells.length);
    const cells: IngestCellValue[] = new Array<IngestCellValue>(width);
    const record: Record<string, IngestCellValue> = {};

    for (let c = 0; c < width; c++) {
      const value = rawCells[c] ?? null;
      cells[c] = value;
      const key = headers[c] ?? `column_${c + 1}`;
      record[key] = value;
    }

    rows.push({ rowIndex: i, cells, record });
  }

  return {
    format: options.format,
    headers,
    rows,
    totalParsedRows: rows.length,
    truncated,
    headerRowIndex: headerIdx,
    ...(options.delimiter !== undefined ? { delimiter: options.delimiter } : {}),
    ...(options.sheetName !== undefined ? { sheetName: options.sheetName } : {}),
    ...(options.sheetNames !== undefined ? { sheetNames: options.sheetNames } : {}),
  };
}

export function parseDelimitedText(
  text: string,
  options?: DelimitedParseOptions
): ParsedIngestTable {
  assertNotAborted(options?.signal);
  const delimiter = options?.delimiter ?? detectDelimiter(text);
  const quote = options?.quote ?? '"';
  if (quote.length !== 1 || delimiter.length !== 1) {
    throw new IngestError('Delimiter and quote must each be single characters.', 'format');
  }

  const state = createScannerState();
  const rawRows = pushChunkToScanner(text, state, delimiter, quote);
  const trailing = flushScanner(state);
  if (trailing) {
    rawRows.push(trailing);
  }

  return buildParsedTable(rawRows, {
    format: delimiter === '\t' ? 'tsv' : 'csv',
    headerRowIndex: options?.headerRowIndex ?? 0,
    skipEmptyRows: options?.skipEmptyRows ?? true,
    maxRows: options?.maxRows,
    delimiter,
  });
}

export async function* parseDelimitedStream(
  stream: ReadableStream<Uint8Array>,
  options?: DelimitedParseOptions
): AsyncGenerator<string[]> {
  const quote = options?.quote ?? '"';
  const delimiter = options?.delimiter ?? ',';
  if (quote.length !== 1 || delimiter.length !== 1) {
    throw new IngestError('Delimiter and quote must each be single characters.', 'format');
  }

  const reader = stream.getReader();
  const decoder = new TextDecoder('utf-8');
  const state = createScannerState();

  try {
    while (true) {
      if (options?.signal?.aborted) {
        throw createIngestAbortError(options.signal.reason);
      }
      const { done, value } = await reader.read();
      if (options?.signal?.aborted) {
        throw createIngestAbortError(options.signal.reason);
      }
      if (done) {
        const tail = decoder.decode();
        if (tail) {
          for (const row of pushChunkToScanner(tail, state, delimiter, quote)) {
            yield row;
          }
        }
        const finalRow = flushScanner(state);
        if (finalRow) {
          yield finalRow;
        }
        break;
      }
      const decoded = decoder.decode(value, { stream: true });
      for (const row of pushChunkToScanner(decoded, state, delimiter, quote)) {
        yield row;
      }
    }
  } finally {
    try {
      await reader.cancel();
    } catch (cancelErr) {
      // Ignore cleanup cancel failure on already-closed or errored streams.
      void cancelErr;
    }
    reader.releaseLock();
  }
}

export async function parseDelimitedReadable(
  stream: ReadableStream<Uint8Array>,
  options?: DelimitedParseOptions
): Promise<ParsedIngestTable> {
  const quote = options?.quote ?? '"';
  if (quote.length !== 1) {
    throw new IngestError('Quote must be a single character.', 'format');
  }

  const headerIdx = Math.max(0, Math.floor(options?.headerRowIndex ?? 0));
  const skipEmpty = options?.skipEmptyRows ?? true;
  const maxRows = options?.maxRows;

  const reader = stream.getReader();
  const decoder = new TextDecoder('utf-8');
  const state = createScannerState();
  let resolvedDelimiter = options?.delimiter;
  const rawRows: string[][] = [];
  let dataCount = 0;
  let stopEarly = false;

  const collectRow = (row: string[]): void => {
    rawRows.push(row);
    const idx = rawRows.length - 1;
    if (idx > headerIdx && !(skipEmpty && isRowEmpty(row))) {
      dataCount += 1;
      if (maxRows !== undefined && dataCount > maxRows) {
        stopEarly = true;
      }
    }
  };

  try {
    while (!stopEarly) {
      if (options?.signal?.aborted) {
        throw createIngestAbortError(options.signal.reason);
      }
      const { done, value } = await reader.read();
      if (options?.signal?.aborted) {
        throw createIngestAbortError(options.signal.reason);
      }
      if (done) {
        const tail = decoder.decode();
        if (tail && resolvedDelimiter) {
          for (const row of pushChunkToScanner(tail, state, resolvedDelimiter, quote)) {
            collectRow(row);
            if (stopEarly) break;
          }
        }
        if (!stopEarly) {
          const finalRow = flushScanner(state);
          if (finalRow) collectRow(finalRow);
        }
        break;
      }

      const decoded = decoder.decode(value, { stream: true });
      if (!resolvedDelimiter) {
        resolvedDelimiter = detectDelimiter(decoded);
      }
      if (resolvedDelimiter.length !== 1) {
        throw new IngestError('Delimiter must be a single character.', 'format');
      }
      for (const row of pushChunkToScanner(decoded, state, resolvedDelimiter, quote)) {
        collectRow(row);
        if (stopEarly) break;
      }
    }
  } finally {
    try {
      await reader.cancel();
    } catch (cancelErr) {
      // Ignore cleanup cancel failure on already-closed or errored streams.
      void cancelErr;
    }
    reader.releaseLock();
  }

  const finalDelim = resolvedDelimiter ?? ',';
  return buildParsedTable(rawRows, {
    format: finalDelim === '\t' ? 'tsv' : 'csv',
    headerRowIndex: headerIdx,
    skipEmptyRows: skipEmpty,
    maxRows,
    delimiter: finalDelim,
  });
}
