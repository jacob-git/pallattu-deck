import { describe, expect, it } from 'vitest';
import { buildFlowSvgMarkup, parseFlowConfig, serializeFlowConfig } from '../src/index.js';
import { FlowDslError, parseFlowDsl, serializeFlowDsl } from '../src/dsl.js';

describe('BPMN 2.0 Process diagrams (@pallattu/flow & @pallattu/flow/dsl)', () => {
  it('parses bpmn lanes, start/timer/message/end rings, gateways, tasks, and message flows', () => {
    const dsl = `
bpmn LR
title Order Fulfillment BPMN 2.0
lane(intake, "Order Intake") {
  start_event(s1, "Order Placed")
  user_task(t_review, "Verify Fraud", "Manual check")
  xor_gateway(gw1, "Risk OK?")
  timer_event(tm1, "24h Timeout")
  error_end(e_rej, "Rejected")
}
lane(warehouse, "Warehouse & Shipping") {
  service_task(t_pack, "Pack Inventory", "ERP API")
  and_gateway(gw2, "Split Fulfill")
  script_task(t_label, "Print Label", "Scheduler")
  message_event(msg1, "Notify Carrier")
  end_event(e_ok, "Shipped")
}
flow(s1, t_review)
flow(t_review, gw1)
flow(gw1, tm1, "No")
flow(tm1, e_rej)
flow(gw1, t_pack, "Yes")
flow(t_pack, gw2)
flow(gw2, t_label)
message_flow(t_label, msg1, "Webhook")
flow(msg1, e_ok)
`;
    const parsed = parseFlowDsl(dsl);
    expect(parsed.kind).toBe('bpmn');
    expect(parsed.config.title).toBe('Order Fulfillment BPMN 2.0');
    expect(parsed.config.layoutMode).toBe('swimlane');
    expect(parsed.config.groups?.map((g) => g.id)).toEqual(['intake', 'warehouse']);
    expect(parsed.config.nodes).toHaveLength(10);

    const tm1 = parsed.config.nodes.find((n) => n.id === 'tm1');
    const eOk = parsed.config.nodes.find((n) => n.id === 'e_ok');
    const gw1 = parsed.config.nodes.find((n) => n.id === 'gw1');
    const msgFlow = parsed.config.edges.find((e) => e.sourceNodeId === 't_label');

    expect(tm1?.shape).toBe('circle');
    expect(tm1?.icon).toBe('timer');
    expect(eOk?.shape).toBe('circle');
    expect(eOk?.icon).toBe('end');
    expect(gw1?.shape).toBe('diamond');
    expect(gw1?.icon).toBe('xor');
    expect(msgFlow?.lineStyle).toBe('dashed');
    expect(msgFlow?.markerStart).toBe('circle');
    expect(msgFlow?.markerEnd).toBe('openArrow');

    const svg = buildFlowSvgMarkup(parsed.config);
    expect(svg).toContain('data-bpmn="start_event"');
    expect(svg).toContain('data-bpmn="timer_event"');
    expect(svg).toContain('data-bpmn="end_event"');
    expect(svg).toContain('data-bpmn="xor_gateway"');
    expect(svg).toContain('stroke-width="3.5"');
  });

  it('infers bpmn (not swimlane/deploy) during serializeFlowDsl and JSON round-trip', () => {
    const parsed = parseFlowDsl(`
bpmn LR
pool(billing, "Billing Pool") {
  start_event(s, "Invoice Due")
  or_gateway(g, "Retry?")
  end_event(done, "Settled")
}
s --> g
g -.-> done : Alert
`);
    const json = serializeFlowConfig(parsed.config);
    const restored = parseFlowConfig(json);
    const serialized = serializeFlowDsl(restored);
    expect(serialized.startsWith('bpmn LR')).toBe(true);
    expect(serialized).toContain('pool(billing, "Billing Pool")');
    expect(serialized).toContain('start_event(s, "Invoice Due")');
    expect(serialized).toContain('or_gateway(g, "Retry?")');
    expect(serialized).toContain('end_event(done, "Settled")');
    expect(serialized).toContain('message_flow(g, done, "Alert")');

    const reparsed = parseFlowDsl(serialized);
    expect(reparsed.kind).toBe('bpmn');
    expect(reparsed.config.layoutMode).toBe('swimlane');
    expect(reparsed.config.nodes).toHaveLength(3);
  });

  it('throws line-aware FlowDslError on malformed BPMN syntax', () => {
    expect(() =>
      parseFlowDsl(`bpmn LR
lane(l1, "Open") {
  start_event(s1, "Go")
`)
    ).toThrowError(FlowDslError);

    expect(() =>
      parseFlowDsl(`bpmn ZZ
start_event(s1, "Go")
`)
    ).toThrowError(FlowDslError);

    expect(() =>
      parseFlowDsl(`bpmn LR
start_event(s1, "A")
start_event(s1, "B")
`)
    ).toThrowError(FlowDslError);
  });
});
