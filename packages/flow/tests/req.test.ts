import { describe, expect, it } from 'vitest';
import { buildFlowSvgMarkup, parseFlowConfig, serializeFlowConfig } from '../src/index.js';
import { FlowDslError, parseFlowDsl, serializeFlowDsl } from '../src/dsl.js';

describe('Block, Hardware & Requirement Traceability diagrams (@pallattu/flow/dsl)', () => {
  it('parses requirement and block definitions, properties, packages, and traceability links', () => {
    const dsl = `
req TB
title Telemetry ECU Safety Requirements
package(sys_pkg, "ECU Safety Boundary") {
  functional_req req_telemetry "Telemetry Heartbeat" {
    id: REQ-101
    text: "Emit signed frame every 100ms"
    risk: High
    verifymethod: Test
  }
  security_req req_auth "Frame Authentication" {
    id: REQ-102
    risk: Critical
    verifymethod: Inspection
  }
  block ecu_fw "Telemetry MCU" {
    target: ARM-Cortex-M4
    clock: 168 MHz
  }
  test_case tc_bench "HIL Timing Suite" {
    runner: Hardware Bench
  }
}
ecu_fw - satisfies -> req_telemetry
ecu_fw - satisfies -> req_auth
req_telemetry - derives -> req_auth
tc_bench - verifies -> req_telemetry
`;
    const parsed = parseFlowDsl(dsl);
    expect(parsed.kind).toBe('req');
    expect(parsed.config.title).toBe('Telemetry ECU Safety Requirements');
    expect(parsed.config.direction).toBe('TB');
    expect(parsed.config.groups?.map((g) => g.id)).toEqual(['sys_pkg']);
    expect(parsed.config.nodes).toHaveLength(4);

    const reqNode = parsed.config.nodes.find((n) => n.id === 'req_telemetry');
    const secNode = parsed.config.nodes.find((n) => n.id === 'req_auth');
    const blockNode = parsed.config.nodes.find((n) => n.id === 'ecu_fw');

    expect(reqNode?.shape).toBe('class');
    expect(reqNode?.stereotype).toBe('functionalRequirement');
    expect(reqNode?.attributes).toHaveLength(4);
    expect(secNode?.stereotype).toBe('securityRequirement');
    expect(blockNode?.stereotype).toBe('block');

    expect(parsed.config.edges).toHaveLength(4);
    expect(parsed.config.edges[0]).toMatchObject({
      sourceNodeId: 'ecu_fw',
      targetNodeId: 'req_telemetry',
      label: '<<satisfies>>',
      lineStyle: 'dashed',
      markerEnd: 'openArrow',
    });

    const svg = buildFlowSvgMarkup(parsed.config);
    expect(svg).toContain('&lt;&lt;functionalRequirement&gt;&gt;');
    expect(svg).toContain('Telemetry Heartbeat');
    expect(svg).toContain('&lt;&lt;satisfies&gt;&gt;');
    expect(svg).toContain('&lt;&lt;verifies&gt;&gt;');
  });

  it('infers req (not class) during serializeFlowDsl and JSON round-trip and supports contains links', () => {
    const parsed = parseFlowDsl(`
requirementDiagram LR
subsystem(hw, "Hardware Tier") {
  requirement r_pwr "Power Budget" {
    id: PWR-01
    risk: Medium
  }
  design_constraint c_thermal "Max Junction Temp" {
    id: THM-02
    text: "Under 85C"
  }
}
contains(r_pwr, c_thermal)
`);
    expect(parsed.kind).toBe('req');
    expect(parsed.config.edges[0]).toMatchObject({
      markerStart: 'diamond',
      lineStyle: 'solid',
      label: '<<contains>>',
    });

    const json = serializeFlowConfig(parsed.config);
    const restored = parseFlowConfig(json);
    const serialized = serializeFlowDsl(restored);
    expect(serialized.startsWith('req LR')).toBe(true);
    expect(serialized).toContain('subsystem(hw, "Hardware Tier")');
    expect(serialized).toContain('requirement r_pwr "Power Budget"');
    expect(serialized).toContain('r_pwr - contains -> c_thermal');

    const reparsed = parseFlowDsl(serialized);
    expect(reparsed.kind).toBe('req');
    expect(reparsed.config.nodes).toHaveLength(2);
    expect(reparsed.config.edges).toHaveLength(1);
  });

  it('throws line-aware FlowDslError on unclosed blocks or invalid requirement directives', () => {
    expect(() =>
      parseFlowDsl(`req TB
requirement r1 "Open" {
  id: REQ-1
`)
    ).toThrowError(FlowDslError);

    expect(() =>
      parseFlowDsl(`req LR
requirement r1 "A"
r1 - unknownrel -> r2
`)
    ).toThrowError(FlowDslError);
  });
});
