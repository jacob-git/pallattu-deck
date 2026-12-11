import type { DataEngine } from '@pallattu/data';
import { resolveQueryWithParameters } from './parameters.js';
import type {
  AsyncDatasetDefinition,
  DatasetDefinition,
  DatasetRow,
  DeckConfig,
  DeckParameterValue,
  FieldSchema,
  FilterRule,
  QueryResult,
  QuerySpec,
  RegisteredDataset,
} from './types.js';

export interface DeckDataFacadeDeps {
  dataEngine: DataEngine;
  getConfig: () => DeckConfig;
  getParameterValues: () => Record<string, DeckParameterValue>;
  isMounted: () => boolean;
  onAsyncDistinctLoaded: () => void;
}

/** Coordinates sync/async datasets, distinct-value loading, TTL query caching, and filter scoping. */
export class DeckDataFacade {
  private asyncSourcesMeta = new Map<string, AsyncDatasetDefinition>();
  private asyncDistinctCache = new Map<string, unknown[]>();
  private asyncDistinctInFlight = new Set<string>();
  private asyncQueryCache = new Map<string, { expiresAt: number; result: QueryResult }>();
  private deps: DeckDataFacadeDeps;

  constructor(deps: DeckDataFacadeDeps) {
    this.deps = deps;
  }

  hasAsyncMeta(datasetId: string): boolean {
    return this.asyncSourcesMeta.has(datasetId);
  }

  listAsyncIds(): string[] {
    return Array.from(this.asyncSourcesMeta.keys());
  }

  getDatasetSchemas(): Record<string, FieldSchema[]> {
    const datasetSchemas: Record<string, FieldSchema[]> = {};
    for (const ds of this.deps.dataEngine.listDatasets()) {
      datasetSchemas[ds.id] = ds.schema;
    }
    for (const [id, meta] of this.asyncSourcesMeta.entries()) {
      if (meta.schema && meta.schema.length > 0) {
        datasetSchemas[id] = meta.schema;
      }
    }
    return datasetSchemas;
  }

  registerDataset(dataset: DatasetDefinition): RegisteredDataset {
    this.asyncSourcesMeta.delete(dataset.id);
    this.clearAsyncDistinctCache(dataset.id);
    return this.deps.dataEngine.registerDataset(dataset);
  }

  registerAsyncSource(source: AsyncDatasetDefinition): void {
    if (!source.id || source.id.trim() === '') {
      throw new Error('Async source must have a non-empty "id".');
    }
    this.asyncSourcesMeta.set(source.id, {
      ...source,
      name: source.name ?? source.id,
      schema: source.schema ? [...source.schema] : [],
    });
    this.clearAsyncDistinctCache(source.id);
    this.deps.dataEngine.registerAsyncSource(source.id, source.query);
  }

  removeDataset(id: string): boolean {
    const hadMeta = this.asyncSourcesMeta.delete(id);
    this.clearAsyncDistinctCache(id);
    return this.deps.dataEngine.removeDataset(id) || hadMeta;
  }

  isAsyncDataset(datasetId: string): boolean {
    return this.deps.dataEngine.hasAsyncSource(datasetId);
  }

  invalidateAsyncCache(datasetId?: string): void {
    this.clearAsyncDistinctCache(datasetId);
    if (!datasetId) {
      this.asyncQueryCache.clear();
      return;
    }
    const prefix = `${datasetId}::`;
    for (const key of [...this.asyncQueryCache.keys()]) {
      if (key.startsWith(prefix)) {
        this.asyncQueryCache.delete(key);
      }
    }
  }

  invalidateDatasetQueryCacheForWidget(datasetId: string): void {
    if (!this.asyncSourcesMeta.has(datasetId)) return;
    for (const key of Array.from(this.asyncQueryCache.keys())) {
      if (key.startsWith(`${datasetId}:`)) {
        this.asyncQueryCache.delete(key);
      }
    }
  }

  updateDatasetRows(
    id: string,
    rows: DatasetRow[],
    schema?: FieldSchema[]
  ): RegisteredDataset {
    return this.deps.dataEngine.updateDatasetRows(id, rows, schema);
  }

  getDataset(datasetId: string): RegisteredDataset | undefined {
    const syncDs = this.deps.dataEngine.getDataset(datasetId);
    if (syncDs) return syncDs;
    const asyncMeta = this.asyncSourcesMeta.get(datasetId);
    if (!asyncMeta) return undefined;
    return {
      id: asyncMeta.id,
      name: asyncMeta.name ?? asyncMeta.id,
      rows: [],
      schema: asyncMeta.schema ?? [],
    };
  }

  listAllDatasets(): RegisteredDataset[] {
    const byId = new Map<string, RegisteredDataset>();
    for (const ds of this.deps.dataEngine.listDatasets()) {
      byId.set(ds.id, ds);
    }
    for (const meta of this.asyncSourcesMeta.values()) {
      if (!byId.has(meta.id)) {
        byId.set(meta.id, {
          id: meta.id,
          name: meta.name ?? meta.id,
          rows: [],
          schema: meta.schema ?? [],
        });
      }
    }
    return [...byId.values()];
  }

  clearAsyncDistinctCache(datasetId?: string): void {
    if (!datasetId) {
      this.asyncDistinctCache.clear();
      this.asyncDistinctInFlight.clear();
      return;
    }
    const prefix = `${datasetId}::`;
    for (const key of [...this.asyncDistinctCache.keys()]) {
      if (key.startsWith(prefix)) this.asyncDistinctCache.delete(key);
    }
    for (const key of [...this.asyncDistinctInFlight.keys()]) {
      if (key.startsWith(prefix)) this.asyncDistinctInFlight.delete(key);
    }
  }

  filterRulesForWidget(datasetId: string, widgetId?: string): FilterRule[] {
    return this.deps.getConfig().filters.filter((rule) => {
      if (widgetId && rule.id === widgetId) return false;
      if (rule.scope === 'widget') {
        if (!widgetId) return false;
        return Array.isArray(rule.targetWidgetIds) && rule.targetWidgetIds.includes(widgetId);
      }
      if (rule.scope === 'dataset') {
        const targetDs = rule.targetDatasetId ?? rule.datasetId;
        return !targetDs || targetDs === datasetId;
      }
      return true;
    });
  }

  async queryAsync(
    spec: QuerySpec,
    widgetId?: string,
    signal?: AbortSignal
  ): Promise<QueryResult> {
    const resolvedSpec = resolveQueryWithParameters(spec, this.deps.getParameterValues());
    const globalFilters = this.filterRulesForWidget(resolvedSpec.datasetId, widgetId);
    const meta = this.asyncSourcesMeta.get(resolvedSpec.datasetId);
    const ttl = meta?.cacheTtlMs ?? 0;
    const cacheKey =
      ttl > 0
        ? `${resolvedSpec.datasetId}::${JSON.stringify(resolvedSpec)}::${JSON.stringify(globalFilters)}`
        : null;

    if (cacheKey) {
      const cached = this.asyncQueryCache.get(cacheKey);
      if (cached && cached.expiresAt > Date.now()) {
        return cached.result;
      }
    }

    const result = await this.deps.dataEngine.queryAsync(resolvedSpec, globalFilters, { signal });
    if (cacheKey) {
      this.asyncQueryCache.set(cacheKey, {
        expiresAt: Date.now() + ttl,
        result,
      });
    }
    if (meta && (!meta.schema || meta.schema.length === 0) && result.schema.length > 0) {
      meta.schema = [...result.schema];
    }
    return result;
  }

  query(spec: QuerySpec, widgetId?: string): QueryResult {
    const resolvedSpec = resolveQueryWithParameters(spec, this.deps.getParameterValues());
    const activeFilters = this.filterRulesForWidget(resolvedSpec.datasetId, widgetId);
    return this.deps.dataEngine.query(resolvedSpec, activeFilters);
  }

  getDistinctValues(datasetId: string, field: string): unknown[] {
    return this.deps.dataEngine.getDistinctValues(
      datasetId,
      field,
      this.deps.getConfig().filters
    );
  }

  getFilterBarDistinctValues(datasetId: string, field: string): unknown[] {
    if (!this.isAsyncDataset(datasetId)) {
      return this.deps.dataEngine.getDistinctValues(datasetId, field);
    }
    const cacheKey = `${datasetId}::${field}`;
    const cached = this.asyncDistinctCache.get(cacheKey);
    if (cached) return cached;
    const meta = this.asyncSourcesMeta.get(datasetId);
    if (meta?.getDistinctValues && !this.asyncDistinctInFlight.has(cacheKey)) {
      this.asyncDistinctInFlight.add(cacheKey);
      void Promise.resolve(meta.getDistinctValues(field, this.deps.getConfig().filters))
        .then((values) => {
          this.asyncDistinctInFlight.delete(cacheKey);
          if (!this.deps.isMounted() || !this.asyncSourcesMeta.has(datasetId)) return;
          this.asyncDistinctCache.set(cacheKey, values);
          this.deps.onAsyncDistinctLoaded();
        })
        .catch(() => {
          this.asyncDistinctInFlight.delete(cacheKey);
        });
    }
    return [];
  }
}
