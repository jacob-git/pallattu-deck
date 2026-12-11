import { describe, expect, it } from 'vitest';
import {
  FLOW_SCHEMA_VERSION,
  FlowConfigError,
  cloneFlowConfig,
  parseFlowConfig,
  serializeFlowConfig,
} from '../src/serialize.js';
import type { FlowGraphConfig } from '../src/types.js';

describe('flow serialization, cloning, and SSR safety', () => {
  it('preserves functions in cloneFlowConfig while stripping them in JSON serialization', () => {
    const compute = (x: number) => x * 2;
    const config: FlowGraphConfig = {
      schemaVersion: FLOW_SCHEMA_VERSION,
      id: 'etl-pipeline',
      direction: 'LR',
      nodes: [
        { id: 'n1', label: 'Source', x: 20, y: 40, data: { compute } },
        { id: 'n2', label: 'Target', x: 280, y: 40 },
      ],
      edges: [{ id: 'e1', sourceNodeId: 'n1', targetNodeId: 'n2', routing: 'orthogonal' }],
    };

    const cloned = cloneFlowConfig(config);
    expect(cloned).not.toBe(config);
    expect(cloned.nodes[0]?.data?.compute).toBe(compute);

    const json = serializeFlowConfig(config);
    const parsed = parseFlowConfig(json);
    expect(parsed.id).toBe('etl-pipeline');
    expect(parsed.nodes[0]?.data?.compute).toBeUndefined();
    expect(parsed.edges[0]?.routing).toBe('orthogonal');
  });

  it('rejects unsupported versions, invalid graphs, and prototype pollution keys', () => {
    expect(() => parseFlowConfig('bad json')).toThrow(FlowConfigError);
    expect(() => parseFlowConfig({ schemaVersion: 2, nodes: [], edges: [] })).toThrow(FlowConfigError);
    expect(() => parseFlowConfig({ schemaVersion: 1, nodes: 'bad', edges: [] })).toThrow(FlowConfigError);
    expect(() =>
      parseFlowConfig('{"schemaVersion":1,"nodes":[],"edges":[],"__proto__":{"admin":true}}')
    ).toThrow(FlowConfigError);
    expect(() =>
      parseFlowConfig({
        schemaVersion: 1,
        nodes: [{ id: 'n1', label: 'A', x: 0, y: 0 }],
        edges: [{ id: 'e1', sourceNodeId: 'n1', targetNodeId: 'missing' }],
      })
    ).toThrow(FlowConfigError);
  });

  it('is safe to import in a Node SSR environment without DOM globals', async () => {
    const mod = await import('../src/index.js');
    expect(typeof mod.autoLayoutFlowGraph).toBe('function');
    expect(typeof mod.routeAllFlowEdges).toBe('function');
    expect(typeof mod.validateFlowGraph).toBe('function');
    expect(typeof mod.canConnectPorts).toBe('function');
  });
});
