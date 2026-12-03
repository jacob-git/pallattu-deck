import type { ComputedFieldSpec, DatasetRow } from './types.js';

function resolveOperand(row: DatasetRow, operand: string | number | undefined): number | null {
  if (operand === undefined) return null;
  if (typeof operand === 'number') return Number.isFinite(operand) ? operand : null;
  const raw = row[operand];
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : null;
}

export function evaluateComputedField(row: DatasetRow, spec: ComputedFieldSpec): unknown {
  if (typeof spec.compute === 'function') {
    return spec.compute(row);
  }
  if (!spec.op) return null;

  const a = resolveOperand(row, spec.left);
  const b = resolveOperand(row, spec.right);
  if (a === null || b === null) return null;

  switch (spec.op) {
    case 'add':
      return a + b;
    case 'sub':
      return a - b;
    case 'mul':
      return a * b;
    case 'div':
      return b === 0 ? null : a / b;
    default:
      return null;
  }
}

export function applyComputedFields(
  rows: DatasetRow[],
  specs: ComputedFieldSpec[] = []
): DatasetRow[] {
  if (specs.length === 0) return rows;
  return rows.map((row) => {
    const next: DatasetRow = { ...row };
    for (const spec of specs) {
      next[spec.as] = evaluateComputedField(next, spec);
    }
    return next;
  });
}
