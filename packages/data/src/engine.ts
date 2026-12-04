import { getAggregationAlias, groupAndAggregate } from './aggregate.js';
import { applyComputedFields } from './computed.js';
import { applyFilters } from './filter.js';
import { applyCalculatedFields, applyDateGrains, joinDatasets } from './modeling.js';
import { formatFieldLabel, normalizeSchema } from './schema.js';
import { sortRows } from './sort.js';
import { applyWindowFields } from './windows.js';
import type {
  AggregationSpec,
  DatasetDefinition,
  DatasetRelationship,
  DatasetRow,
  FieldSchema,
  FilterRule,
  MeasureDefinition,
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
  private relationships = new Map<string, DatasetRelationship>();
  private measures = new Map<string, MeasureDefinition>();
  private listeners = new Set<DatasetChangeListener>();

  registerRelationship(relationship: DatasetRelationship): void {
    if (!relationship.id || !relationship.fromDataset || !relationship.toDataset) {
      throw new Error('Relationship must define non-empty "id", "fromDataset", and "toDataset".');
    }
    this.relationships.set(relationship.id, { ...relationship });
    this.notify(relationship.fromDataset);
  }

  getRelationships(): DatasetRelationship[] {
    return [...this.relationships.values()];
  }

  registerMeasure(measure: MeasureDefinition): void {
    if (!measure.id || !measure.field) {
      throw new Error('Measure must define non-empty "id" and "field".');
    }
    this.measures.set(measure.id, { ...measure });
  }

  getMeasures(): MeasureDefinition[] {
    return [...this.measures.values()];
  }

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

    let rows: DatasetRow[] = dataset.rows;
    if (spec.joinRelationshipIds && spec.joinRelationshipIds.length > 0) {
      for (const relId of spec.joinRelationshipIds) {
        const rel = this.relationships.get(relId);
        if (!rel) {
          throw new Error(`Relationship "${relId}" not found.`);
        }
        const rightDataset = this.datasets.get(rel.toDataset);
        if (!rightDataset) {
          throw new Error(`Related dataset "${rel.toDataset}" not found.`);
        }
        rows = joinDatasets(rows, rightDataset.rows, rel);
      }
    }

    rows = applyComputedFields(rows, spec.computedFields);
    rows = applyCalculatedFields(rows, spec.calculatedFields);
    rows = applyDateGrains(rows, spec.dateGrains);
    rows = applyFilters(rows, combinedFilters);

    const resolvedAggs: AggregationSpec[] = (spec.aggregations ?? []).map((agg) => {
      if (agg.measureId) {
        const m = this.measures.get(agg.measureId);
        if (m) {
          return {
            field: m.field,
            op: m.op,
            as: agg.as ?? m.id,
            measureId: m.id,
          };
        }
      }
      return agg;
    });

    const hasGrouping = (spec.groupBy?.length ?? 0) > 0;
    const hasAggregations = resolvedAggs.length > 0;

    let resultSchema = dataset.schema;
    if (spec.computedFields && spec.computedFields.length > 0) {
      resultSchema = [
        ...resultSchema,
        ...spec.computedFields.map((cf) => ({
          name: cf.as,
          type: 'number' as const,
          role: 'measure' as const,
          label: cf.label ?? formatFieldLabel(cf.as),
        })),
      ];
    }
    if (spec.calculatedFields && spec.calculatedFields.length > 0) {
      resultSchema = [
        ...resultSchema,
        ...spec.calculatedFields.map((cf) => ({
          name: cf.as,
          type: 'number' as const,
          role: 'measure' as const,
          label: cf.label ?? formatFieldLabel(cf.as),
        })),
      ];
    }

    if (hasGrouping || hasAggregations) {
      rows = groupAndAggregate(rows, spec.groupBy ?? [], resolvedAggs);
      resultSchema = this.buildDerivedSchema(resultSchema, { ...spec, aggregations: resolvedAggs });
    }

    if (spec.postCalculatedFields && spec.postCalculatedFields.length > 0) {
      rows = applyCalculatedFields(rows, spec.postCalculatedFields);
      resultSchema = [
        ...resultSchema,
        ...spec.postCalculatedFields.map((cf) => ({
          name: cf.as,
          type: 'number' as const,
          role: 'measure' as const,
          label: cf.label ?? formatFieldLabel(cf.as),
        })),
      ];
    }

    if (spec.windowFields && spec.windowFields.length > 0) {
      rows = applyWindowFields(rows, spec.windowFields, spec.sort);
      resultSchema = [
        ...resultSchema,
        ...spec.windowFields.map((wf) => ({
          name: wf.as,
          type: 'number' as const,
          role: 'measure' as const,
          label: wf.label ?? formatFieldLabel(wf.as),
        })),
      ];
    }

    if (spec.postWindowFilters && spec.postWindowFilters.length > 0) {
      rows = applyFilters(rows, spec.postWindowFilters);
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
    return filters.filter((rule) => {
      if (rule.scope === 'dataset' && rule.targetDatasetId) {
        return rule.targetDatasetId === datasetId;
      }
      return !rule.datasetId || rule.datasetId === datasetId;
    });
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
