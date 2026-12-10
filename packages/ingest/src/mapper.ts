import { IngestError } from './errors.js';
import type {
  AutoMapOptions,
  ColumnMappingConfidence,
  ColumnMappingEntry,
  ColumnMappingPreset,
  ColumnMappingResult,
  IngestFieldSpec,
  IngestSchema,
} from './types.js';

export function normalizeHeaderToken(text: string): string {
  return text
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '');
}

function tokenizeHeader(text: string): string[] {
  const splitCamel = text
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .toLowerCase();
  return splitCamel.split(/[^a-z0-9]+/).filter((t) => t.length > 0);
}

function levenshteinDistance(a: string, b: string): number {
  if (a === b) return 0;
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;

  let prev = new Array<number>(b.length + 1);
  let curr = new Array<number>(b.length + 1);
  for (let j = 0; j <= b.length; j++) {
    prev[j] = j;
  }

  for (let i = 1; i <= a.length; i++) {
    curr[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      const del = (prev[j] ?? 0) + 1;
      const ins = (curr[j - 1] ?? 0) + 1;
      const sub = (prev[j - 1] ?? 0) + cost;
      curr[j] = Math.min(del, ins, sub);
    }
    const swap = prev;
    prev = curr;
    curr = swap;
  }

  return prev[b.length] ?? 0;
}

export function computeHeaderSimilarity(source: string, candidate: string): number {
  const normA = normalizeHeaderToken(source);
  const normB = normalizeHeaderToken(candidate);
  if (normA === '' || normB === '') return 0;
  if (normA === normB) return 1;

  const tokensA = new Set(tokenizeHeader(source));
  const tokensB = new Set(tokenizeHeader(candidate));
  let intersection = 0;
  for (const t of tokensA) {
    if (tokensB.has(t)) intersection += 1;
  }
  const union = tokensA.size + tokensB.size - intersection;
  const jaccard = union > 0 ? intersection / union : 0;

  let containment = 0;
  if (normA.includes(normB) || normB.includes(normA)) {
    const ratio = Math.min(normA.length, normB.length) / Math.max(normA.length, normB.length);
    containment = 0.72 + ratio * 0.2;
  }

  const maxLen = Math.max(normA.length, normB.length);
  const levScore = 1 - levenshteinDistance(normA, normB) / maxLen;

  return Math.max(0, Math.min(1, Math.max(jaccard * 0.92, containment, levScore)));
}

function scoreFieldMatch(
  sourceHeader: string,
  field: IngestFieldSpec
): { confidence: ColumnMappingConfidence; score: number } {
  const normSource = normalizeHeaderToken(sourceHeader);
  if (normSource === '') {
    return { confidence: 'unmapped', score: 0 };
  }

  if (
    normSource === normalizeHeaderToken(field.key) ||
    (field.label !== undefined && normSource === normalizeHeaderToken(field.label))
  ) {
    return { confidence: 'exact', score: 1 };
  }

  for (const alias of field.aliases ?? []) {
    if (normSource === normalizeHeaderToken(alias)) {
      return { confidence: 'alias', score: 0.95 };
    }
  }

  let bestFuzzy = computeHeaderSimilarity(sourceHeader, field.key);
  if (field.label) {
    bestFuzzy = Math.max(bestFuzzy, computeHeaderSimilarity(sourceHeader, field.label));
  }
  for (const alias of field.aliases ?? []) {
    bestFuzzy = Math.max(bestFuzzy, computeHeaderSimilarity(sourceHeader, alias));
  }

  return { confidence: 'fuzzy', score: bestFuzzy };
}

function finalizeMappingResult(
  entries: ColumnMappingEntry[],
  schema: IngestSchema
): ColumnMappingResult {
  const bySource: Record<string, string | null> = {};
  const targetCounts = new Map<string, number>();

  for (const entry of entries) {
    bySource[entry.sourceHeader] = entry.targetKey;
    if (entry.targetKey !== null) {
      targetCounts.set(entry.targetKey, (targetCounts.get(entry.targetKey) ?? 0) + 1);
    }
  }

  const unmappedRequiredFields: string[] = [];
  for (const field of schema.fields) {
    if (field.required && !targetCounts.has(field.key)) {
      unmappedRequiredFields.push(field.key);
    }
  }

  const duplicateTargets: string[] = [];
  for (const [targetKey, count] of targetCounts.entries()) {
    if (count > 1) {
      duplicateTargets.push(targetKey);
    }
  }

  return { entries, bySource, unmappedRequiredFields, duplicateTargets };
}

function extractPresetMap(
  preset: AutoMapOptions['preset']
): Record<string, string | null> | undefined {
  if (!preset) return undefined;
  if ('version' in preset && 'mappings' in preset && typeof preset.mappings === 'object') {
    return preset.mappings as Record<string, string | null>;
  }
  return preset as Record<string, string | null>;
}

export function autoMapColumns(
  sourceHeaders: readonly string[],
  schema: IngestSchema,
  options?: AutoMapOptions
): ColumnMappingResult {
  const minFuzzyScore = options?.minFuzzyScore ?? 0.62;
  const presetMap = extractPresetMap(options?.preset);
  const validKeys = new Set(schema.fields.map((f) => f.key));

  const assignedByIndex = new Map<number, ColumnMappingEntry>();
  const usedTargets = new Set<string>();

  sourceHeaders.forEach((header, idx) => {
    if (presetMap && Object.prototype.hasOwnProperty.call(presetMap, header)) {
      const target = presetMap[header] ?? null;
      if (target === null || validKeys.has(target)) {
        assignedByIndex.set(idx, {
          sourceHeader: header,
          targetKey: target,
          confidence: target ? 'manual' : 'unmapped',
          score: target ? 1 : 0,
        });
        if (target) usedTargets.add(target);
      }
    }
  });

  const candidates: Array<{
    sourceIdx: number;
    targetKey: string;
    confidence: ColumnMappingConfidence;
    score: number;
  }> = [];

  sourceHeaders.forEach((header, sourceIdx) => {
    if (assignedByIndex.has(sourceIdx)) return;
    for (const field of schema.fields) {
      if (usedTargets.has(field.key)) continue;
      const match = scoreFieldMatch(header, field);
      const threshold = match.confidence === 'fuzzy' ? minFuzzyScore : 0;
      if (match.score >= threshold && match.score > 0) {
        candidates.push({
          sourceIdx,
          targetKey: field.key,
          confidence: match.confidence,
          score: match.score,
        });
      }
    }
  });

  candidates.sort((a, b) => b.score - a.score || a.sourceIdx - b.sourceIdx);

  for (const cand of candidates) {
    if (assignedByIndex.has(cand.sourceIdx) || usedTargets.has(cand.targetKey)) {
      continue;
    }
    usedTargets.add(cand.targetKey);
    assignedByIndex.set(cand.sourceIdx, {
      sourceHeader: sourceHeaders[cand.sourceIdx]!,
      targetKey: cand.targetKey,
      confidence: cand.confidence,
      score: Number(cand.score.toFixed(4)),
    });
  }

  const entries: ColumnMappingEntry[] = sourceHeaders.map((header, idx) => {
    return (
      assignedByIndex.get(idx) ?? {
        sourceHeader: header,
        targetKey: null,
        confidence: 'unmapped',
        score: 0,
      }
    );
  });

  return finalizeMappingResult(entries, schema);
}

export function applyColumnMappingOverride(
  current: ColumnMappingResult,
  sourceHeader: string,
  targetKey: string | null,
  schema: IngestSchema
): ColumnMappingResult {
  const validKeys = new Set(schema.fields.map((f) => f.key));
  if (targetKey !== null && !validKeys.has(targetKey)) {
    throw new IngestError(`Unknown schema field "${targetKey}".`, 'format');
  }

  const nextEntries: ColumnMappingEntry[] = current.entries.map((entry) => {
    if (entry.sourceHeader !== sourceHeader) {
      return { ...entry };
    }
    return {
      sourceHeader,
      targetKey,
      confidence: targetKey ? 'manual' : 'unmapped',
      score: targetKey ? 1 : 0,
    };
  });

  return finalizeMappingResult(nextEntries, schema);
}

export function serializeMappingPreset(mapping: ColumnMappingResult, name?: string): string {
  const preset: ColumnMappingPreset = {
    version: 1,
    ...(name ? { name } : {}),
    mappings: { ...mapping.bySource },
  };
  return JSON.stringify(preset);
}

export function parseMappingPreset(json: string): ColumnMappingPreset {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json) as unknown;
  } catch (err) {
    throw new IngestError('Invalid mapping preset JSON.', 'parse', err);
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new IngestError('Mapping preset must be a JSON object.', 'parse');
  }

  const obj = parsed as Record<string, unknown>;
  if (obj.version !== 1) {
    throw new IngestError('Unsupported mapping preset version.', 'parse');
  }
  if (!obj.mappings || typeof obj.mappings !== 'object' || Array.isArray(obj.mappings)) {
    throw new IngestError('Mapping preset must contain a "mappings" map.', 'parse');
  }

  const mappings: Record<string, string | null> = {};
  for (const [k, v] of Object.entries(obj.mappings as Record<string, unknown>)) {
    if (v !== null && typeof v !== 'string') {
      throw new IngestError(`Invalid target key for header "${k}".`, 'parse');
    }
    mappings[k] = v;
  }

  return {
    version: 1,
    ...(typeof obj.name === 'string' ? { name: obj.name } : {}),
    mappings,
  };
}
