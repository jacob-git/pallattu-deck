import { describe, expect, it } from 'vitest';
import {
  DIFF_SCHEMA_VERSION,
  DiffConfigError,
  diffJson,
  diffTable,
  diffText,
  parseDiffResult,
  serializeDiffResult,
} from '../src/index.js';

describe('@pallattu/diff serialization', () => {
  it('round-trips diff reports safely and rejects prototype pollution or incomplete payloads', () => {
    const jsonReport = diffJson({ a: 1 }, { a: 2 });
    const parsedJson = parseDiffResult(serializeDiffResult(jsonReport));
    expect(parsedJson.schemaVersion).toBe(DIFF_SCHEMA_VERSION);
    expect(parsedJson.summary.modified).toBe(1);

    const textReport = diffText('a\nb', 'a\nc');
    expect(parseDiffResult(serializeDiffResult(textReport)).kind).toBe('text');

    const tableReport = diffTable([{ id: 1, name: 'A' }], [{ id: 1, name: 'B' }]);
    expect(parseDiffResult(serializeDiffResult(tableReport)).kind).toBe('table');

    expect(() => parseDiffResult('{"schemaVersion":1,"kind":"json","__proto__":{"x":1}}')).toThrow(
      DiffConfigError
    );
    expect(() => parseDiffResult('{"schemaVersion":1,"kind":"table"}')).toThrow(DiffConfigError);
    expect(() =>
      parseDiffResult(
        JSON.stringify({
          schemaVersion: 1,
          kind: 'table',
          keyFields: ['id'],
          columns: ['id'],
          rows: [{ id: 'row-1', key: '"1"', status: 'modified', cells: [] }],
          summary: { added: 0, removed: 0, modified: 1, unchanged: 0, totalChanges: 1 },
        })
      )
    ).toThrow(DiffConfigError);
    expect(() => parseDiffResult('{"schemaVersion":1,"kind":"text"}')).toThrow(DiffConfigError);
    expect(() => parseDiffResult('{"schemaVersion":1,"kind":"json"}')).toThrow(DiffConfigError);
    expect(() => parseDiffResult('bad json')).toThrow(DiffConfigError);
  });
});
