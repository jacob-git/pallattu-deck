import { describe, expect, it } from 'vitest';
import {
  FlowDslError,
  parseFlowDsl,
  serializeFlowDsl,
} from '../src/dsl.js';
import { serializeFlowConfig, validateFlowGraph } from '../src/index.js';

describe('@pallattu/flow/dsl parser and serializer', () => {
  it('parses flowcharts with all shapes, groups/subgraphs, chained edges, and inline labels', () => {
    const dsl = `
      %% Order intake pipeline
      flowchart TD
      group intake "Intake Layer" {
        start([Receive Request])::trigger
        db[(Orders DB)]::storage
      }
      subgraph processing [Processing]
        check{Amount > 1000?}
        enrich{{Enrich Risk}}
      end
      done((Complete))

      start --> db -->|valid| check
      check -- "High value" --> enrich -.->|audit| done
      check ==> done
    `;

    const result = parseFlowDsl(dsl);
    expect(result.kind).toBe('flow');
    expect(result.config.direction).toBe('TB');
    expect(result.config.groups).toEqual([
      { id: 'intake', label: 'Intake Layer' },
      { id: 'processing', label: 'Processing' },
    ]);

    const nodeById = new Map(result.config.nodes.map((n) => [n.id, n]));
    expect(nodeById.get('start')).toMatchObject({
      label: 'Receive Request',
      shape: 'stadium',
      type: 'trigger',
      groupId: 'intake',
    });
    expect(nodeById.get('db')).toMatchObject({
      label: 'Orders DB',
      shape: 'cylinder',
      type: 'storage',
      groupId: 'intake',
    });
    expect(nodeById.get('check')).toMatchObject({
      label: 'Amount > 1000?',
      shape: 'diamond',
      groupId: 'processing',
    });
    expect(nodeById.get('enrich')).toMatchObject({
      label: 'Enrich Risk',
      shape: 'hexagon',
      groupId: 'processing',
    });
    expect(nodeById.get('done')).toMatchObject({
      label: 'Complete',
      shape: 'circle',
    });

    expect(result.config.edges).toHaveLength(5);
    expect(result.config.edges[1]).toMatchObject({
      sourceNodeId: 'db',
      targetNodeId: 'check',
      label: 'valid',
      lineStyle: 'solid',
      markerEnd: 'arrow',
    });
    expect(result.config.edges[2]).toMatchObject({
      sourceNodeId: 'check',
      targetNodeId: 'enrich',
      label: 'High value',
    });
    expect(result.config.edges[3]).toMatchObject({
      sourceNodeId: 'enrich',
      targetNodeId: 'done',
      label: 'audit',
      lineStyle: 'dashed',
    });
    expect(result.config.edges[4]).toMatchObject({
      sourceNodeId: 'check',
      targetNodeId: 'done',
      strokeWidth: 'thick',
    });

    expect(validateFlowGraph(result.config).valid).toBe(true);
    expect(() => serializeFlowConfig(result.config)).not.toThrow();

    // Round-trip through serializeFlowDsl
    const serialized = serializeFlowDsl(result.config);
    const reparsed = parseFlowDsl(serialized);
    expect(reparsed.config.direction).toBe('TB');
    expect(reparsed.config.groups).toEqual(result.config.groups);
    expect(reparsed.config.nodes.map((n) => [n.id, n.label, n.shape, n.groupId])).toEqual(
      result.config.nodes.map((n) => [n.id, n.label, n.shape, n.groupId])
    );
    expect(
      reparsed.config.edges.map((e) => [
        e.sourceNodeId,
        e.targetNodeId,
        e.label,
        e.lineStyle,
        e.strokeWidth,
      ])
    ).toEqual(
      result.config.edges.map((e) => [
        e.sourceNodeId,
        e.targetNodeId,
        e.label,
        e.lineStyle,
        e.strokeWidth,
      ])
    );
  });

  it('parses state diagrams with [*] terminals, state aliases, colon labels, and feedback cycles', () => {
    const dsl = `
      state LR
      state "Pending Review" as pending
      [*] --> pending : submit
      pending --> approved : approve
      pending -.-> rejected : request_changes
      rejected --> pending : resubmit
      approved --> [*]
    `;

    const result = parseFlowDsl(dsl);
    expect(result.kind).toBe('state');
    const nodeById = new Map(result.config.nodes.map((n) => [n.id, n]));
    expect(nodeById.get('__start__')).toMatchObject({ shape: 'circle', type: 'start', width: 56, height: 56 });
    expect(nodeById.get('__end__')).toMatchObject({ shape: 'circle', type: 'end', width: 56, height: 56 });
    expect(nodeById.get('pending')?.label).toBe('Pending Review');
    expect(result.layout?.reversedEdgeIds.length).toBeGreaterThanOrEqual(1);

    const roundTrip = parseFlowDsl(serializeFlowDsl(result.config));
    expect(roundTrip.kind).toBe('state');
    expect(roundTrip.config.edges.map((e) => [e.sourceNodeId, e.targetNodeId, e.label])).toEqual(
      result.config.edges.map((e) => [e.sourceNodeId, e.targetNodeId, e.label])
    );
  });

  it('parses ER diagrams with typed PK/FK/UK/nullable fields and cardinality markers', () => {
    const dsl = `
      er LR
      entity customers "Customers" {
        PK id uuid
        UK email string
        notes text?
      }
      entity orders "Customer Orders" {
        PK id uuid
        uuid customer_id FK
        total decimal
      }
      customers ||--o{ orders : places
      orders }|..|| customers : billed_to
    `;

    const result = parseFlowDsl(dsl);
    expect(result.kind).toBe('er');
    const customers = result.config.nodes.find((n) => n.id === 'customers')!;
    const orders = result.config.nodes.find((n) => n.id === 'orders')!;
    expect(customers.shape).toBe('entity');
    expect(customers.fields).toEqual([
      { name: 'id', type: 'uuid', key: 'PK' },
      { name: 'email', type: 'string', key: 'UK' },
      { name: 'notes', type: 'text', nullable: true },
    ]);
    expect(orders.fields).toEqual([
      { name: 'id', type: 'uuid', key: 'PK' },
      { name: 'customer_id', type: 'uuid', key: 'FK' },
      { name: 'total', type: 'decimal' },
    ]);

    expect(result.config.edges[0]).toMatchObject({
      sourceNodeId: 'customers',
      targetNodeId: 'orders',
      markerStart: 'one',
      markerEnd: 'zeroOrMany',
      sourceLabel: '1',
      targetLabel: '0..*',
      lineStyle: 'solid',
      label: 'places',
    });
    expect(result.config.edges[1]).toMatchObject({
      sourceNodeId: 'orders',
      targetNodeId: 'customers',
      markerStart: 'many',
      markerEnd: 'one',
      sourceLabel: '1..*',
      targetLabel: '1',
      lineStyle: 'dashed',
      label: 'billed_to',
    });

    const roundTrip = parseFlowDsl(serializeFlowDsl(result.config));
    expect(roundTrip.kind).toBe('er');
    expect(roundTrip.config.nodes.map((n) => n.fields)).toEqual(result.config.nodes.map((n) => n.fields));
    expect(roundTrip.config.edges.map((e) => [e.markerStart, e.markerEnd, e.lineStyle, e.label])).toEqual(
      result.config.edges.map((e) => [e.markerStart, e.markerEnd, e.lineStyle, e.label])
    );
  });

  it('reports line, column, and code on syntax errors, unclosed blocks, and self-loops', () => {
    expect(() => parseFlowDsl('flow LR\na[Unclosed')).toThrowError(FlowDslError);
    try {
      parseFlowDsl('flow LR\na --> a');
      expect.unreachable('Expected self-loop error');
    } catch (err) {
      expect(err).toBeInstanceOf(FlowDslError);
      const dslErr = err as FlowDslError;
      expect(dslErr.line).toBe(2);
      expect(dslErr.code).toBe('SELF_LOOP');
    }

    try {
      parseFlowDsl('er LR\nentity users {\n  PK id uuid');
      expect.unreachable('Expected unclosed entity error');
    } catch (err) {
      expect(err).toBeInstanceOf(FlowDslError);
      const dslErr = err as FlowDslError;
      expect(dslErr.line).toBe(2);
      expect(dslErr.code).toBe('UNCLOSED_BLOCK');
    }
  });
});
