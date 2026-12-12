import { describe, expect, it } from 'vitest';
import { buildFlowSvgMarkup } from '../src/index.js';
import { FlowDslError, parseFlowDsl, serializeFlowDsl } from '../src/dsl.js';

describe('C4 Architecture diagrams (@pallattu/flow/dsl)', () => {
  it('parses c4 container diagram with boundaries, quoted commas, shapes, and relationships', () => {
    const dsl = `
c4 TB
title Online Ordering Platform
person(customer, "Customer", "External user browsing catalog")
system_boundary(orders, "Ordering Platform") {
  container(web, "Web Portal", "TypeScript, Browser UI", "Serves interactive catalog")
  container(api, "Order API", "Node.js, HTTPS", "Processes checkout and inventory")
  container_db(db, "Orders DB", "PostgreSQL 16", "Stores accounts and orders")
  container_queue(events, "Order Events", "Event Stream", "Broadcasts fulfillment events")
}
system_ext(payment, "Payment Gateway", "HTTPS/TLS", "Authorizes card charges")
rel(customer, web, "Browses & places orders", "HTTPS")
rel(web, api, "Submits cart", "JSON/HTTPS")
rel(api, db, "Reads & writes", "SQL/TLS")
rel_async(api, events, "Publishes OrderPlaced", "Async")
rel_bi(api, payment, "Charges & reconciles", "REST/TLS")
`;
    const parsed = parseFlowDsl(dsl);
    expect(parsed.kind).toBe('c4');
    expect(parsed.config.title).toBe('Online Ordering Platform');
    expect(parsed.config.direction).toBe('TB');
    expect(parsed.config.groups).toHaveLength(1);
    expect(parsed.config.groups?.[0]?.id).toBe('orders');
    expect(parsed.config.nodes).toHaveLength(6);

    const customer = parsed.config.nodes.find((n) => n.id === 'customer');
    const web = parsed.config.nodes.find((n) => n.id === 'web');
    const db = parsed.config.nodes.find((n) => n.id === 'db');
    const events = parsed.config.nodes.find((n) => n.id === 'events');
    const payment = parsed.config.nodes.find((n) => n.id === 'payment');

    expect(customer?.shape).toBe('stadium');
    expect(customer?.type).toBe('person');
    expect(web?.groupId).toBe('orders');
    expect(web?.subtitle).toBe('TypeScript, Browser UI - Serves interactive catalog');
    expect(db?.shape).toBe('cylinder');
    expect(db?.type).toBe('container_db');
    expect(events?.shape).toBe('hexagon');
    expect(events?.type).toBe('container_queue');
    expect(payment?.shape).toBe('rect');
    expect(payment?.type).toBe('system_ext');

    expect(parsed.config.edges).toHaveLength(5);
    expect(parsed.config.edges[0]?.label).toBe('Browses & places orders [HTTPS]');
    expect(parsed.config.edges[3]?.lineStyle).toBe('dashed');
    expect(parsed.config.edges[4]?.markerStart).toBe('arrow');
    expect(parsed.config.edges[4]?.markerEnd).toBe('arrow');

    const svg = buildFlowSvgMarkup(parsed.config);
    expect(svg).toContain('data-group-id="orders"');
    expect(svg).toContain('data-shape="stadium"');
    expect(svg).toContain('data-shape="cylinder"');
    expect(svg).toContain('data-shape="hexagon"');
    expect(svg).toContain('Ordering Platform');
    expect(svg).toContain('Web Portal');
    expect(svg).toContain('Orders DB');
    expect(svg).toContain('Order Events');
  });

  it('supports c4context, c4container, c4component headers and direction overrides', () => {
    const contextParsed = parseFlowDsl(`
c4context LR
person_ext(partner, "Partner Admin")
system(core, "Core Platform", "Core banking")
system_db(ledger, "Ledger Store", "Immutable log")
rel(partner, core, "Syncs")
rel(core, ledger, "Appends")
`);
    expect(contextParsed.kind).toBe('c4');
    expect(contextParsed.config.direction).toBe('LR');
    expect(contextParsed.config.nodes.find((n) => n.id === 'partner')?.shape).toBe('stadium');
    expect(contextParsed.config.nodes.find((n) => n.id === 'core')?.shape).toBe('rect');
    expect(contextParsed.config.nodes.find((n) => n.id === 'ledger')?.shape).toBe('cylinder');

    const componentParsed = parseFlowDsl(`
c4component
direction RL
container_boundary(api_box, "Order API Container") {
  component(ctrl, "OrderController", "HTTP Router")
  component(svc, "CheckoutService", "Domain Service")
}
rel(ctrl, svc, "Delegates")
`);
    expect(componentParsed.kind).toBe('c4');
    expect(componentParsed.config.direction).toBe('RL');
    expect(componentParsed.config.nodes.find((n) => n.id === 'ctrl')?.type).toBe('component');
    expect(componentParsed.config.groups?.[0]?.id).toBe('api_box');
  });

  it('round-trips C4 DSL through JSON and serializeFlowDsl', () => {
    const source = `
c4 TB
title Service Boundaries
person(user, "Analyst", "Internal operator")
enterprise_boundary(corp, "Internal Platform") {
  container(ui, "Analytics UI", "TypeScript", "Renders dashboards")
  container_db(warehouse, "Metrics Store", "SQL", "Aggregates daily metrics")
}
rel(user, ui, "Queries", "HTTPS")
rel_async(ui, warehouse, "Streams rollup", "Event Bus")
`;
    const parsed = parseFlowDsl(source);
    const reparsedJson = JSON.parse(JSON.stringify(parsed.config));
    const serialized = serializeFlowDsl(reparsedJson);
    expect(serialized.startsWith('c4 TB')).toBe(true);
    expect(serialized).toContain('system_boundary(corp, "Internal Platform")');
    expect(serialized).toContain('container_db(warehouse, "Metrics Store", "SQL", "Aggregates daily metrics")');
    expect(serialized).toContain('rel_async(ui, warehouse, "Streams rollup", "Event Bus")');

    const parsedTwice = parseFlowDsl(serialized);
    expect(parsedTwice.kind).toBe('c4');
    expect(parsedTwice.config.nodes).toHaveLength(3);
    expect(parsedTwice.config.edges).toHaveLength(2);
    expect(parsedTwice.config.groups).toHaveLength(1);
  });

  it('reports line-aware syntax errors for malformed C4 diagrams', () => {
    expect(() =>
      parseFlowDsl(`c4 TB
system_boundary(b1, "Open") {
  container(a, "App")
`)
    ).toThrowError(FlowDslError);

    expect(() =>
      parseFlowDsl(`c4 TB
container(a, "App")
}
`)
    ).toThrowError(FlowDslError);

    expect(() =>
      parseFlowDsl(`c4 TB
container(a, "One")
container(a, "Duplicate")
`)
    ).toThrowError(FlowDslError);

    expect(() =>
      parseFlowDsl(`c4 XX
person(u, "User")
`)
    ).toThrowError(FlowDslError);
  });
});
