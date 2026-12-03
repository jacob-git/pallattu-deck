import { getAggregationAlias, groupAndAggregate } from './aggregate.js';
import { applyComputedFields } from './computed.js';
import { applyFilters } from './filter.js';
import { formatFieldLabel, normalizeSchema } from './schema.js';
import { sortRows } from './sort.js';
import type {
  DatasetDefinition,
  DatasetRow,
  FieldSchema,
  FilterRule,
  QueryResult,
  QuerySpec,
  RegisteredDataset,
} from './types.js';

export type DatasetChangeListener = (datasetId: string) => void;

export interface AsyncQueryContext {
  signal?: AbortSignal;
}

export type AsyncQueryAdapter = (
  spec: QuerySpec,
  globalFilters: FilterRule[],
  context?: AsyncQueryContext
) => Promise<QueryResult>;

export class DataEngine {
  private datasets = new Map<string, RegisteredDataset>();
  private asyncSources = new Map<string, AsyncQueryAdapter>();
  private listeners = new Set<DatasetChangeListener>();

  registerDataset(input: DatasetDefinition): RegisteredDataset {
    if (!input.id || input.id.trim() === '') {
      throw new Error('Dataset must have a non-empty "id".');
    }
    const schema = normalizeSchema(input.rows, input.schema);
    const registered: RegisteredDataset = {
      id: input.id,
      name: input.name ?? formatFieldLabel(input.id),
      rows: [...input.rows],
      schema,
    };
    this.datasets.set(registered.id, registered);
    this.notify(registered.id);
    return registered;
  }

  updateDatasetRows(id: string, rows: DatasetRow[], schema?: FieldSchema[]): RegisteredDataset {
    const existing = this.datasets.get(id);
    if (!existing) {
      throw new Error(`Dataset "${id}" not found.`);
    }
    const updated: RegisteredDataset = {
      ...existing,
      rows: [...rows],
      schema: normalizeSchema(rows, schema ?? existing.schema),
    };
    this.datasets.set(id, updated);
    this.notify(id);
    return updated;
  }

  removeDataset(id: string): boolean {
    const removed = this.datasets.delete(id) || this.asyncSources.delete(id);
    if (removed) {
      this.notify(id);
    }
    return removed;
  }

  registerAsyncSource(id: string, adapter: AsyncQueryAdapter): void {
    if (!id || id.trim() === '') {
      throw new Error('Async source must have a non-empty "id".');
    }
    this.asyncSources.set(id, adapter);
    this.notify(id);
  }

  hasAsyncSource(id: string): boolean {
    return this.asyncSources.has(id);
  }

  async queryAsync(
    spec: QuerySpec,
    globalFilters: FilterRule[] = [],
    context?: AsyncQueryContext
  ): Promise<QueryResult> {
    const adapter = this.asyncSources.get(spec.datasetId);
    if (adapter) {
      const applicableGlobal = this.scopeFilters(spec.datasetId, globalFilters);
      return adapter(spec, applicableGlobal, context);
    }
    return this.query(spec, globalFilters);
  }

  getDataset(id: string): RegisteredDataset | undefined {
    return this.datasets.get(id);
  }

  listDatasets(): RegisteredDataset[] {
    return [...this.datasets.values()];
  }

  subscribe(listener: DatasetChangeListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  getDistinctValues(datasetId: string, field: string, filters: FilterRule[] = []): unknown[] {
    const dataset = this.datasets.get(datasetId);
    if (!dataset) return [];

    const filtered = applyFilters(dataset.rows, this.scopeFilters(datasetId, filters));
    const seen = new Set<unknown>();
    const values: unknown[] = [];

    for (const row of filtered) {
      const value = row[field];
      if (value === null || value === undefined || value === '') continue;
      const key = value instanceof Date ? value.getTime() : value;
      if (!seen.has(key)) {
        seen.add(key);
        values.push(value);
      }
    }

    return values;
  }

  query(spec: QuerySpec, globalFilters: FilterRule[] = []): QueryResult {
    const dataset = this.datasets.get(spec.datasetId);
    if (!dataset) {
      throw new Error(`Dataset "${spec.datasetId}" not found.`);
    }

    const applicableGlobal = this.scopeFilters(spec.datasetId, globalFilters);
    const combinedFilters = [...applicableGlobal, ...(spec.filters ?? [])];

    let rows = applyComputedFields(dataset.rows, spec.computedFields);
    rows = applyFilters(rows, combinedFilters);

    const hasGrouping = (spec.groupBy?.length ?? 0) > 0;
    const hasAggregations = (spec.aggregations?.length ?? 0) > 0;

    let resultSchema = dataset.schema;
    if (spec.computedFields && spec.computedFields.length > 0) {
      resultSchema = [
        ...dataset.schema,
        ...spec.computedFields.map((cf) => ({
          name: cf.as,
          type: 'number' as const,
          role: 'measure' as const,
          label: cf.label ?? formatFieldLabel(cf.as),
        })),
      ];
    }

    if (hasGrouping || hasAggregations) {
      rows = groupAndAggregate(rows, spec.groupBy ?? [], spec.aggregations ?? []);
      resultSchema = this.buildDerivedSchema(resultSchema, spec);
    }

    if (spec.sort && spec.sort.length > 0) {
      rows = sortRows(rows, spec.sort);
    }

    const totalRows = rows.length;
    const offset = Math.max(0, spec.offset ?? 0);
    if (offset > 0 || spec.limit !== undefined) {
      const end = spec.limit !== undefined ? offset + Math.max(0, spec.limit) : undefined;
      rows = rows.slice(offset, end);
    }

    return {
      rows,
      totalRows,
      schema: resultSchema,
    };
  }

  private scopeFilters(datasetId: string, filters: FilterRule[]): FilterRule[] {
    return filters.filter((rule) => !rule.datasetId || rule.datasetId === datasetId);
  }

  private buildDerivedSchema(baseSchema: FieldSchema[], spec: QuerySpec): FieldSchema[] {
    const byName = new Map(baseSchema.map((field) => [field.name, field]));
    const derived: FieldSchema[] = [];

    for (const field of spec.groupBy ?? []) {
      const existing = byName.get(field);
      derived.push(
        existing ?? {
          name: field,
          type: 'string',
          role: 'dimension',
          label: formatFieldLabel(field),
        }
      );
    }

    for (const agg of spec.aggregations ?? []) {
      const alias = getAggregationAlias(agg);
      derived.push({
        name: alias,
        type: 'number',
        role: 'measure',
        label: formatFieldLabel(alias),
      });
    }

    return derived;
  }

  private notify(datasetId: string): void {
    for (const listener of [...this.listeners]) {
      listener(datasetId);
    }
  }
}
