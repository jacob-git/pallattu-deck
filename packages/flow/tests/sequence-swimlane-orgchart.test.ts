import { describe, expect, it } from 'vitest';
import {
  FlowDslError,
  parseFlowDsl,
  serializeFlowDsl,
} from '../src/dsl.js';
import {
  autoLayoutFlowGraph,
  buildFlowSvgMarkup,
  buildSequenceSvgMarkup,
  computeGroupBounds,
  layoutSequenceDiagram,
  parseFlowConfig,
  serializeFlowConfig,
  validateFlowGraph,
  type FlowGraphConfig,
  type FlowSequenceDiagram,
} from '../src/index.js';

describe('sequence diagrams, swimlanes, and org charts', () => {
  it('computes sequence layout geometry, activations, self-calls, frames, and notes', () => {
    const seq: FlowSequenceDiagram = {
      participants: [
        { id: 'client', label: 'Web App', kind: 'actor' },
        { id: 'api', label: 'API Gateway', kind: 'service' },
        { id: 'db', label: 'Orders DB', kind: 'database' },
      ],
      messages: [
        { id: 'm1', from: 'client', to: 'api', label: 'POST /orders', style: 'sync', activateTarget: true },
        { id: 'm2', from: 'api', to: 'api', label: 'Validate JWT', style: 'sync' },
        { id: 'm3', from: 'api', to: 'db', label: 'INSERT order', style: 'sync', activateTarget: true },
        { id: 'm4', from: 'db', to: 'api', label: 'row id', style: 'reply', deactivateSource: true },
        { id: 'm5', from: 'api', to: 'client', label: '201 Created', style: 'reply', deactivateSource: true },
        { id: 'm6', from: 'api', to: 'client', label: '429 Rate Limit', style: 'replyAsync' },
      ],
      frames: [
        {
          id: 'fr1',
          kind: 'alt',
          label: 'Token valid',
          startMessageIndex: 2,
          endMessageIndex: 5,
          dividers: [{ beforeMessageIndex: 5, label: 'Quota exceeded' }],
        },
      ],
      notes: [
        {
          id: 'n1',
          placement: 'over',
          participants: ['api', 'db'],
          afterMessageIndex: 2,
          text: 'Idempotent write key',
        },
        {
          id: 'n2',
          placement: 'left',
          participants: ['client'],
          afterMessageIndex: -1,
          text: 'Initial session',
        },
        {
          id: 'n3',
          placement: 'right',
          participants: ['db'],
          afterMessageIndex: 3,
          text: 'Committed',
        },
      ],
    };

    const layout = layoutSequenceDiagram(seq);
    expect(layout.participants).toHaveLength(3);
    expect(layout.participants[0]!.centerX).toBeLessThan(layout.participants[1]!.centerX);
    expect(layout.participants[1]!.centerX).toBeLessThan(layout.participants[2]!.centerX);
    expect(layout.activations).toHaveLength(2);
    expect(layout.messages[1]!.isSelf).toBe(true);
    expect(layout.messages[1]!.svgPath).toContain('L ');
    expect(layout.frames).toHaveLength(1);
    expect(layout.frames[0]!.dividers).toHaveLength(1);
    expect(layout.notes).toHaveLength(3);
    expect(layout.bounds.width).toBeGreaterThan(500);
    expect(layout.bounds.height).toBeGreaterThan(360);

    const lightSvg = buildSequenceSvgMarkup(seq, { theme: 'light', title: 'Checkout Sequence' });
    const darkSvg = buildSequenceSvgMarkup(seq, { theme: 'dark' });
    expect(lightSvg).toContain('aria-label="Checkout Sequence"');
    expect(lightSvg).toContain('POST /orders');
    expect(lightSvg).toContain('Idempotent write key');
    expect(lightSvg).toContain('[Token valid]');
    expect(lightSvg).toContain('[Quota exceeded]');
    expect(darkSvg).toContain('#0f172a');

    const emptyLayout = layoutSequenceDiagram({ participants: [], messages: [] });
    expect(emptyLayout.bounds).toEqual({ x: 0, y: 0, width: 240, height: 160 });
  });

  it('validates sequence configs, layoutMode, and JSON persistence round-trips', () => {
    const validConfig: FlowGraphConfig = {
      schemaVersion: 1,
      direction: 'LR',
      nodes: [],
      edges: [],
      sequence: {
        participants: [
          { id: 'u', label: 'User', kind: 'actor' },
          { id: 's', label: 'Service', kind: 'service' },
        ],
        messages: [{ id: 'm1', from: 'u', to: 's', label: 'Ping', style: 'sync' }],
      },
    };
    expect(validateFlowGraph(validConfig).valid).toBe(true);

    const svgFromConfig = buildFlowSvgMarkup(validConfig, { theme: 'dark' });
    expect(svgFromConfig).toContain('Ping');
    expect(svgFromConfig).toContain('#0f172a');

    const restored = parseFlowConfig(serializeFlowConfig(validConfig));
    expect(restored.sequence?.participants).toHaveLength(2);
    expect(restored.sequence?.messages[0]?.label).toBe('Ping');

    const badParticipant = validateFlowGraph({
      nodes: [],
      edges: [],
      sequence: {
        participants: [{ id: 'a', label: 'A' }],
        messages: [{ id: 'm1', from: 'a', to: 'missing', label: 'Fail' }],
      },
    });
    expect(badParticipant.valid).toBe(false);
    expect(badParticipant.issues.some((i) => i.code === 'INVALID_SEQUENCE')).toBe(true);

    const badStyle = validateFlowGraph({
      nodes: [],
      edges: [],
      sequence: {
        participants: [{ id: 'a', label: 'A' }],
        messages: [{ id: 'm1', from: 'a', to: 'a', label: 'Loop', style: 'bogus' as 'sync' }],
      },
    });
    expect(badStyle.valid).toBe(false);

    const badFrame = validateFlowGraph({
      nodes: [],
      edges: [],
      sequence: {
        participants: [{ id: 'a', label: 'A' }],
        messages: [{ id: 'm1', from: 'a', to: 'a', label: 'Self' }],
        frames: [{ id: 'f1', kind: 'alt', label: 'Bad', startMessageIndex: 2, endMessageIndex: 0 }],
      },
    });
    expect(badFrame.valid).toBe(false);

    const badMode = validateFlowGraph({
      nodes: [],
      edges: [],
      layoutMode: 'invalid' as 'swimlane',
    });
    expect(badMode.valid).toBe(false);
    expect(badMode.issues.some((i) => i.code === 'INVALID_LAYOUT_MODE')).toBe(true);
  });

  it('parses and round-trips sequenceDiagram DSL with activations, frames, and notes', () => {
    const dsl = `
      sequenceDiagram
      actor user as "Browser User"
      service gateway "API Gateway"
      database orders_db as "Orders DB"
      queue events as "Event Bus"
      note over user, gateway: Signed HTTPS request
      user ->>+ gateway: POST /checkout
      par Validate and persist
        gateway ->>+ orders_db: Insert order
        activate orders_db
        orders_db -->>- gateway: orderId
      and
        gateway -) events: Publish OrderCreated
      end
      alt Success
        gateway -->>- user: 201 Created
      else Retry needed
        gateway --) user: 503 Retry-After
      end
    `;

    const parsed = parseFlowDsl(dsl);
    expect(parsed.kind).toBe('sequence');
    const seq = parsed.config.sequence!;
    expect(seq.participants.map((p) => [p.id, p.kind, p.label])).toEqual([
      ['user', 'actor', 'Browser User'],
      ['gateway', 'service', 'API Gateway'],
      ['orders_db', 'database', 'Orders DB'],
      ['events', 'queue', 'Event Bus'],
    ]);
    expect(seq.messages).toHaveLength(6);
    expect(seq.messages[0]).toMatchObject({ from: 'user', to: 'gateway', style: 'sync', activateTarget: true });
    expect(seq.messages[1]).toMatchObject({ from: 'gateway', to: 'orders_db', style: 'sync', activateTarget: true });
    expect(seq.messages[2]).toMatchObject({ from: 'orders_db', to: 'gateway', style: 'reply', deactivateSource: true });
    expect(seq.messages[3]).toMatchObject({ from: 'gateway', to: 'events', style: 'async' });
    expect(seq.messages[4]).toMatchObject({ from: 'gateway', to: 'user', style: 'reply', deactivateSource: true });
    expect(seq.messages[5]).toMatchObject({ from: 'gateway', to: 'user', style: 'replyAsync' });
    expect(seq.frames).toHaveLength(2);
    expect(seq.frames![0]!.kind).toBe('par');
    expect(seq.frames![0]!.dividers).toHaveLength(1);
    expect(seq.frames![1]!.kind).toBe('alt');
    expect(seq.frames![1]!.dividers![0]!.label).toBe('Retry needed');
    expect(seq.notes).toHaveLength(1);
    expect(seq.notes![0]).toMatchObject({ placement: 'over', participants: ['user', 'gateway'], afterMessageIndex: -1 });

    const serialized = serializeFlowDsl(parsed.config);
    expect(serialized.startsWith('sequence\n')).toBe(true);
    const roundTrip = parseFlowDsl(serialized);
    expect(roundTrip.kind).toBe('sequence');
    expect(roundTrip.config.sequence).toEqual(parsed.config.sequence);

    expect(() => parseFlowDsl('sequence\nparticipant a\nalt Open\n  a ->> a: Self')).toThrowError(FlowDslError);
    expect(() => parseFlowDsl('sequence\nparticipant a\nend')).toThrowError(FlowDslError);
    expect(() => parseFlowDsl('sequence\nparticipant a\nopt Empty\nend')).toThrowError(FlowDslError);
  });

  it('lays out and round-trips swimlane processes with full-band lane bounds', () => {
    const dsl = `
      swimlane LR
      lane intake "Intake Desk" {
        start([Request])::start
        triage(Validate Payload)
      }
      lane engineering "Platform Team" {
        review{Security Review}
        deploy([Ship Release])::end
      }
      start --> triage -->|approved| review -->|pass| deploy
    `;

    const parsed = parseFlowDsl(dsl);
    expect(parsed.kind).toBe('swimlane');
    expect(parsed.config.layoutMode).toBe('swimlane');
    expect(parsed.config.groups).toHaveLength(2);

    const bounds = computeGroupBounds(
      parsed.config.nodes,
      parsed.config.groups!,
      undefined,
      undefined,
      {
        layoutMode: 'swimlane',
        direction: 'LR',
      }
    );
    expect(bounds).toHaveLength(2);
    expect(bounds[0]!.x).toBe(bounds[1]!.x);
    expect(bounds[0]!.width).toBe(bounds[1]!.width);
    expect(bounds[0]!.y + bounds[0]!.height).toBeLessThanOrEqual(bounds[1]!.y);

    const swimSvg = buildFlowSvgMarkup(parsed.config);
    expect(swimSvg).toContain('data-lane="true"');
    expect(swimSvg).toContain('Intake Desk');

    const laidOut = autoLayoutFlowGraph(
      parsed.config.nodes,
      parsed.config.edges,
      { direction: 'LR', layoutMode: 'swimlane' },
      parsed.config.groups
    );
    expect(laidOut.nodes.find((n) => n.id === 'review')!.y).toBeGreaterThan(
      laidOut.nodes.find((n) => n.id === 'triage')!.y
    );

    const jsonRestored = parseFlowConfig(serializeFlowConfig(parsed.config));
    expect(jsonRestored.layoutMode).toBe('swimlane');

    const serialized = serializeFlowDsl(parsed.config);
    expect(serialized).toContain('swimlane LR');
    expect(serialized).toContain('lane intake "Intake Desk" {');
    const roundTrip = parseFlowDsl(serialized);
    expect(roundTrip.kind).toBe('swimlane');
    expect(roundTrip.config.layoutMode).toBe('swimlane');
    expect(roundTrip.config.groups).toEqual(parsed.config.groups);
  });

  it('parses and round-trips orgchart hierarchies with role subtitles', () => {
    const dsl = `
      orgchart
      Maya Lin | Chief Executive Officer
        David Park | VP of Engineering
          Platform Architecture
          Core Runtime
        Elena Gomez | VP of Product
          Analytics Studio
    `;

    const parsed = parseFlowDsl(dsl);
    expect(parsed.kind).toBe('orgchart');
    expect(parsed.config.direction).toBe('TB');
    expect(parsed.config.nodes).toHaveLength(6);
    expect(parsed.config.edges).toHaveLength(5);
    expect(parsed.config.nodes[0]).toMatchObject({
      label: 'Maya Lin',
      subtitle: 'Chief Executive Officer',
      shape: 'rect',
    });
    expect(parsed.config.nodes[1]).toMatchObject({
      label: 'David Park',
      subtitle: 'VP of Engineering',
      shape: 'rounded',
    });
    expect(parsed.config.edges.every((e) => e.routing === 'orthogonal' && e.markerEnd === 'none')).toBe(
      true
    );

    const serialized = serializeFlowDsl(parsed.config, { kind: 'orgchart' });
    expect(serialized.startsWith('orgchart TB')).toBe(true);
    const roundTrip = parseFlowDsl(serialized);
    expect(roundTrip.kind).toBe('orgchart');
    expect(roundTrip.config.nodes.map((n) => [n.id, n.label, n.subtitle])).toEqual(
      parsed.config.nodes.map((n) => [n.id, n.label, n.subtitle])
    );
  });
});
