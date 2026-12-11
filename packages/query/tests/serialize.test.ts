import { describe, expect, it } from 'vitest';
import {
  QUERY_SCHEMA_VERSION,
  QueryConfigError,
  cloneQueryAst,
  parseQueryAst,
  serializeQueryAst,
  type QueryAst,
  type QueryFieldSchema,
} from '../src/index.js';

const schema: QueryFieldSchema[] = [{ name: 'status', label: 'Status', type: 'enum' }];

describe('@pallattu/query serializeQueryAst & parseQueryAst', () => {
  it('round-trips valid query ASTs cleanly', () => {
    const ast: QueryAst = {
      schemaVersion: QUERY_SCHEMA_VERSION,
      id: 'q1',
      title: 'Open deals',
      root: {
        id: 'root',
        kind: 'group',
        combinator: 'and',
        children: [{ id: 'r1', kind: 'rule', field: 'status', operator: 'eq', value: 'open' }],
      },
    };
    const cloned = cloneQueryAst(ast);
    expect(cloned).toEqual(ast);
    const json = serializeQueryAst(ast, schema);
    const restored = parseQueryAst(json, schema);
    expect(restored).toEqual(ast);
  });

  it('rejects prototype pollution payloads and invalid JSON', () => {
    expect(() => parseQueryAst('{"schemaVersion":1,"__proto__":{"polluted":true},"root":{"id":"r","kind":"group","combinator":"and","children":[]}}')).toThrow(
      QueryConfigError
    );
    expect(() => parseQueryAst('not-json')).toThrow(QueryConfigError);
  });
});
