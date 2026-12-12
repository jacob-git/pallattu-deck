import { describe, expect, it } from 'vitest';
import {
  buildFlowSvgMarkup,
  buildQuadrantSvgMarkup,
  layoutQuadrantDiagram,
  parseFlowConfig,
  serializeFlowConfig,
  validateFlowGraph,
} from '../src/index.js';
import { FlowDslError, parseFlowDsl, serializeFlowDsl } from '../src/dsl.js';

describe('Quadrant Priority Matrix & UML Use-Case diagrams (@pallattu/flow & @pallattu/flow/dsl)', () => {
  it('parses quadrantChart DSL, validates coordinates, lays out 2x2 grid, and builds light/dark SVG', () => {
    const dsl = `
quadrant
title Feature Prioritization Matrix
x-axis Low Effort --> High Effort
y-axis Low Impact --> High Impact
quadrant-1 Plan Carefully
quadrant-2 Quick Wins
quadrant-3 Backlog Later
quadrant-4 Avoid
CSV Export Fix: [0.22, 0.86]
SSO Auth Integration: [0.78, 0.82]
Dark Mode Polish: [0.25, 0.35]
Legacy Skin Rewrite: [0.85, 0.22]
`;
    const parsed = parseFlowDsl(dsl);
    expect(parsed.kind).toBe('quadrant');
    const qd = parsed.config.quadrant!;
    expect(qd.title).toBe('Feature Prioritization Matrix');
    expect(qd.xAxis).toEqual(['Low Effort', 'High Effort']);
    expect(qd.yAxis).toEqual(['Low Impact', 'High Impact']);
    expect(qd.quadrants).toEqual(['Plan Carefully', 'Quick Wins', 'Backlog Later', 'Avoid']);
    expect(qd.points).toHaveLength(4);

    const layout = layoutQuadrantDiagram(qd);
    expect(layout.cells).toHaveLength(4);
    expect(layout.points[0]?.normX).toBeCloseTo(0.22);
    expect(layout.points[0]?.normY).toBeCloseTo(0.86);

    const lightSvg = buildQuadrantSvgMarkup(qd, { theme: 'light' });
    const darkSvg = buildFlowSvgMarkup({ nodes: [], edges: [], quadrant: qd }, { theme: 'dark' });
    expect(lightSvg).toContain('data-quad-cell="q1"');
    expect(lightSvg).toContain('data-quad-point="qp_1"');
    expect(lightSvg).toContain('Quick Wins');
    expect(darkSvg).toContain('#0f172a');
    expect(darkSvg).toContain('SSO Auth Integration');

    const badCoord = validateFlowGraph({
      schemaVersion: 1,
      nodes: [],
      edges: [],
      quadrant: {
        quadrants: ['Q1', 'Q2', 'Q3', 'Q4'],
        points: [{ id: 'p1', label: 'Out of bounds', x: 1.5, y: 0.4 }],
      },
    });
    expect(badCoord.valid).toBe(false);
    expect(badCoord.issues.some((iss) => iss.code === 'INVALID_QUADRANT')).toBe(true);

    const json = serializeFlowConfig(parsed.config);
    const restored = parseFlowConfig(json);
    const serialized = serializeFlowDsl(restored);
    expect(serialized.startsWith('quadrant')).toBe(true);
    expect(serialized).toContain('x-axis Low Effort --> High Effort');
    expect(serialized).toContain('CSV Export Fix: [0.22, 0.86]');
  });

  it('parses UML usecase diagrams with actors, boundary groups, include/extend/generalizes links, and round-trips', () => {
    const dsl = `
usecase LR
title Storefront Account & Checkout Use Cases
actor(shopper, "Shopper", "Web browser")
actor(admin, "Support Agent", "Internal ops")
generalizes(admin, shopper)
system(storefront, "Ordering Platform") {
  usecase(uc_browse, "Browse Catalog")
  usecase(uc_checkout, "Checkout Cart")
  usecase(uc_auth, "Sign In (OAuth2)")
  usecase(uc_promo, "Apply Coupon")
  usecase(uc_refund, "Issue Refund")
}
uses(shopper, uc_browse)
uses(shopper, uc_checkout)
include(uc_checkout, uc_auth)
extend(uc_promo, uc_checkout)
uses(admin, uc_refund)
`;
    const parsed = parseFlowDsl(dsl);
    expect(parsed.kind).toBe('usecase');
    expect(parsed.config.title).toBe('Storefront Account & Checkout Use Cases');
    expect(parsed.config.groups?.map((g) => g.id)).toEqual(['storefront']);
    expect(parsed.config.nodes).toHaveLength(7);

    const shopper = parsed.config.nodes.find((n) => n.id === 'shopper');
    const checkout = parsed.config.nodes.find((n) => n.id === 'uc_checkout');
    const includeEdge = parsed.config.edges.find((e) => e.sourceNodeId === 'uc_checkout');
    const genEdge = parsed.config.edges.find((e) => e.sourceNodeId === 'admin' && e.targetNodeId === 'shopper');

    expect(shopper?.icon).toBe('actor');
    expect(shopper?.type).toBe('uc_actor');
    expect(checkout?.shape).toBe('stadium');
    expect(checkout?.type).toBe('uc_case');
    expect(includeEdge?.lineStyle).toBe('dashed');
    expect(includeEdge?.label).toBe('<<include>>');
    expect(genEdge?.markerEnd).toBe('openTriangle');

    const svg = buildFlowSvgMarkup(parsed.config);
    expect(svg).toContain('data-icon="actor"');
    expect(svg).toContain('data-shape="stadium"');
    expect(svg).toContain('&lt;&lt;include&gt;&gt;');

    const json = serializeFlowConfig(parsed.config);
    const restored = parseFlowConfig(json);
    const serialized = serializeFlowDsl(restored);
    expect(serialized.startsWith('usecase LR')).toBe(true);
    expect(serialized).toContain('actor(shopper, "Shopper", "Web browser")');
    expect(serialized).toContain('include(uc_checkout, uc_auth)');
    expect(serialized).toContain('generalizes(admin, shopper)');
  });

  it('throws line-aware FlowDslError on malformed quadrant or usecase scripts', () => {
    expect(() =>
      parseFlowDsl(`quadrant
Point: [1.2, 0.5]
`)
    ).toThrowError(FlowDslError);

    expect(() =>
      parseFlowDsl(`usecase LR
system(s1, "Open") {
  usecase(u1, "Buy")
`)
    ).toThrowError(FlowDslError);
  });
});
