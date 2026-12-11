import { fetchJson } from './json.js';
import type {
  FetchLike,
  HttpAsyncQueryAdapter,
  HttpAsyncQueryContext,
  JsonRequestOptions,
} from './types.js';

function defaultFetch(): FetchLike {
  return (input, init) => globalThis.fetch(input, init);
}

export type HttpPivotAggFunc = 'sum' | 'avg' | 'min' | 'max' | 'count' | 'countDistinct';

export interface HttpPivotMeasureSpec {
  field: string;
  aggFunc: HttpPivotAggFunc;
}

export interface HttpRemotePivotMetadata {
  pivotMode?: boolean;
  pivotCols?: string[];
  pivotValues?: string[];
}

export interface HttpRemotePivotGroupRow {
  groupKey: string;
  label: string;
  path: string[];
  childCount: number;
  aggregates?: Record<string, number>;
}

export interface HttpRemotePivotRequest {
  startRow: number;
  endRow: number;
  sorts: unknown[];
  searchQuery: string;
  columnFilters: Record<string, unknown>;
  filterExpression?: unknown;
  groupKeys?: string[];
  groupPath?: string[];
  measures?: HttpPivotMeasureSpec[];
  pivot?: HttpRemotePivotMetadata;
  signal?: AbortSignal;
  [key: string]: unknown;
}

export interface HttpRemotePivotResult<TRow = Record<string, unknown>> {
  rows: TRow[];
  totalRows: number;
  groups?: HttpRemotePivotGroupRow[];
  aggregates?: Record<string, number>;
  pivot?: HttpRemotePivotMetadata;
}

export interface HttpRemotePivotSourceOptions<
  TReq extends HttpRemotePivotRequest = HttpRemotePivotRequest,
  TRes = HttpRemotePivotResult,
> {
  url: string;
  fetch?: FetchLike;
  method?: 'POST' | 'GET';
  headers?: HeadersInit;
  blockSize?: number;
  maxCachedBlocks?: number;
  defaultMeasures?: HttpPivotMeasureSpec[];
  defaultPivot?: HttpRemotePivotMetadata;
  buildRequest?: (payload: Omit<TReq, 'signal'>) => { url?: string; init?: JsonRequestOptions };
  mapResponse?: (raw: unknown, payload: Omit<TReq, 'signal'>) => TRes;
}

export interface HttpRemotePivotSource<
  TReq extends HttpRemotePivotRequest = HttpRemotePivotRequest,
  TRes = HttpRemotePivotResult,
> {
  getRows: (request: TReq) => Promise<TRes>;
  blockSize?: number;
  maxCachedBlocks?: number;
}

export interface HttpAggregationFilterRule {
  field: string;
  operator: string;
  value?: unknown;
}

export interface HttpAggregationSortSpec {
  field: string;
  direction: 'asc' | 'desc';
}

export interface HttpAggregationSpec {
  datasetId: string;
  filters?: HttpAggregationFilterRule[];
  groupBy?: string[];
  dateGrains?: Record<string, string>;
  aggregations?: Array<{
    field: string;
    op: HttpPivotAggFunc;
    as?: string;
    whereField?: string;
    whereValue?: unknown;
  }>;
  calculatedFields?: Array<{ as: string; expression: string }>;
  postCalculatedFields?: Array<{ as: string; expression: string }>;
  sort?: HttpAggregationSortSpec[];
  limit?: number;
  [key: string]: unknown;
}

export interface HttpAggregationResult<TRow = Record<string, unknown>> {
  rows: TRow[];
  totalRows: number;
  schema?: Array<{ name: string; label?: string; type: string; role: string }>;
  truncated?: boolean;
  aggregates?: Record<string, number>;
}

export interface HttpAggregationAdapterOptions<
  TSpec = HttpAggregationSpec,
  TFilter = HttpAggregationFilterRule,
  TResult = HttpAggregationResult,
> {
  url: string;
  fetch?: FetchLike;
  method?: 'POST' | 'GET';
  headers?: HeadersInit;
  buildRequest?: (
    spec: TSpec,
    globalFilters: TFilter[]
  ) => { url?: string; init?: JsonRequestOptions };
  mapResponse?: (raw: unknown, spec: TSpec, globalFilters: TFilter[]) => TResult;
}

export interface HttpAggregationAdapter<
  TSpec = HttpAggregationSpec,
  TFilter = HttpAggregationFilterRule,
  TResult = HttpAggregationResult,
> {
  execute: (
    spec: TSpec,
    globalFilters?: TFilter[],
    context?: HttpAsyncQueryContext
  ) => Promise<TResult>;
  asAsyncQueryAdapter: () => HttpAsyncQueryAdapter<TSpec, TFilter, TResult>;
}

/** Normalizes a remote row/pivot request into a JSON-serializable, cache-friendly payload. */
export function buildPivotQueryPayload<TReq extends HttpRemotePivotRequest>(
  request: TReq,
  defaults?: {
    defaultMeasures?: HttpPivotMeasureSpec[];
    defaultPivot?: HttpRemotePivotMetadata;
  }
): Omit<TReq, 'signal'> {
  const { signal: _sig, ...rest } = request;
  const measures =
    request.measures && request.measures.length > 0
      ? request.measures
      : defaults?.defaultMeasures;
  const pivot = request.pivot ?? defaults?.defaultPivot;
  return {
    ...rest,
    ...(measures ? { measures } : {}),
    ...(pivot ? { pivot } : {}),
  } as Omit<TReq, 'signal'>;
}

/** Creates a remote row source supporting server-side grouping, measures, and pivot metadata. */
export function createHttpRemotePivotSource<
  TReq extends HttpRemotePivotRequest = HttpRemotePivotRequest,
  TRes = HttpRemotePivotResult,
>(options: HttpRemotePivotSourceOptions<TReq, TRes>): HttpRemotePivotSource<TReq, TRes> {
  const fetchImpl = options.fetch ?? defaultFetch();
  const method = options.method ?? 'POST';

  return {
    ...(options.blockSize !== undefined ? { blockSize: options.blockSize } : {}),
    ...(options.maxCachedBlocks !== undefined
      ? { maxCachedBlocks: options.maxCachedBlocks }
      : {}),
    getRows: async (request: TReq): Promise<TRes> => {
      const payload = buildPivotQueryPayload(request, {
        defaultMeasures: options.defaultMeasures,
        defaultPivot: options.defaultPivot,
      });
      const custom = options.buildRequest?.(payload);
      const targetUrl = custom?.url ?? options.url;

      const init: JsonRequestOptions = custom?.init
        ? {
            ...custom.init,
            ...(options.headers && !custom.init.headers ? { headers: options.headers } : {}),
            signal: custom.init.signal ?? request.signal,
          }
        : method === 'GET'
          ? {
              method: 'GET',
              headers: options.headers,
              query: { payload: JSON.stringify(payload) },
              signal: request.signal,
            }
          : {
              method: 'POST',
              headers: options.headers,
              body: payload,
              signal: request.signal,
            };

      const raw = await fetchJson<unknown>(fetchImpl, targetUrl, init);
      if (options.mapResponse) {
        return options.mapResponse(raw, payload);
      }
      const record = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
      const rows = Array.isArray(record.rows) ? record.rows : [];
      return {
        ...record,
        rows,
        totalRows: typeof record.totalRows === 'number' ? record.totalRows : rows.length,
      } as TRes;
    },
  };
}

/** Creates an HTTP query adapter for server-side aggregation, date-grain grouping, and pivot queries. */
export function createHttpAggregationAdapter<
  TSpec = HttpAggregationSpec,
  TFilter = HttpAggregationFilterRule,
  TResult = HttpAggregationResult,
>(
  options: HttpAggregationAdapterOptions<TSpec, TFilter, TResult>
): HttpAggregationAdapter<TSpec, TFilter, TResult> {
  const fetchImpl = options.fetch ?? defaultFetch();
  const method = options.method ?? 'POST';

  const execute = async (
    spec: TSpec,
    globalFilters: TFilter[] = [],
    context?: HttpAsyncQueryContext
  ): Promise<TResult> => {
    const custom = options.buildRequest?.(spec, globalFilters);
    const targetUrl = custom?.url ?? options.url;

    const init: JsonRequestOptions = custom?.init
      ? {
          ...custom.init,
          ...(options.headers && !custom.init.headers ? { headers: options.headers } : {}),
          signal: custom.init.signal ?? context?.signal,
        }
      : method === 'GET'
        ? {
            method: 'GET',
            headers: options.headers,
            query: {
              spec: JSON.stringify(spec),
              globalFilters: JSON.stringify(globalFilters),
            },
            signal: context?.signal,
          }
        : {
            method: 'POST',
            headers: options.headers,
            body: { spec, globalFilters },
            signal: context?.signal,
          };

    const raw = await fetchJson<unknown>(fetchImpl, targetUrl, init);
    if (options.mapResponse) {
      return options.mapResponse(raw, spec, globalFilters);
    }
    const record = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
    const rows = Array.isArray(record.rows) ? record.rows : [];
    return {
      ...record,
      rows,
      totalRows: typeof record.totalRows === 'number' ? record.totalRows : rows.length,
    } as TResult;
  };

  return {
    execute,
    asAsyncQueryAdapter: () => execute,
  };
}
