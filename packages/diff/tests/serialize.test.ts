import { describe, expect, it } from 'vitest';
import {
  DIFF_SCHEMA_VERSION,
  DiffConfigError,
  diffJson,
  parseDiffResult,
  serializeDiffResult,
} from '../src/index.js';

describe('@pallattu/diff serialization', () => {
  it('round-trips diff reports safely and rejects prototype pollution', () => {
    const report = diffJson({ a: 1 }, { a: 2 });
    const json = serializeDiffResult(report);
    const parsed = parseDiffResult(json);
    expect(parsed.schemaVersion).toBe(DIFF_SCHEMA_VERSION);
    expect(parsed.summary.modified).toBe(1);

    expect(() => parseDiffResult('{"schemaVersion":1,"kind":"json","__proto__":{"x":1}}')).toThrow(
      DiffConfigError
    );
    expect(() => parseDiffResult('bad json')).toThrow(DiffConfigError);
  });
});
