import { describe, expect, it } from 'vitest';
import {
  VALID_FLOW_NODE_ICONS,
  buildFlowSvgMarkup,
  getFlowNodeIconPaths,
  validateFlowGraph,
} from '../src/index.js';
import { FlowDslError, parseFlowDsl, serializeFlowDsl } from '../src/dsl.js';

describe('Cloud, Kubernetes & Infrastructure Deployment diagrams (@pallattu/flow/dsl)', () => {
  it('exposes SVG icon paths and validates node.icon values', () => {
    expect(VALID_FLOW_NODE_ICONS.length).toBeGreaterThanOrEqual(16);
    expect(getFlowNodeIconPaths('pod').length).toBeGreaterThan(0);

    const invalid = validateFlowGraph({
      schemaVersion: 1,
      nodes: [
        {
          id: 'bad',
          label: 'Bad Icon',
          icon: 'not-an-icon' as never,
          x: 0,
          y: 0,
        },
      ],
      edges: [],
    });
    expect(invalid.valid).toBe(false);
    expect(invalid.issues.some((iss) => iss.code === 'INVALID_ICON')).toBe(true);
  });

  it('parses deploy topology with zone blocks, K8s pods, icons, and links', () => {
    const dsl = `
deploy LR
title Multi-Region Kubernetes Deployment
user(traffic, "End Users", "HTTPS")
cdn(edge, "Edge CDN", "Global Anycast")
firewall(waf, "WAF & TLS", "OWASP Core Rules")
vpc(prod_vpc, "Production VPC", "10.0.0.0/16") {
  lb(ingress, "Ingress LB", "TLS Termination")
  cluster(eks, "K8s Compute Cluster") {
    pod(api_pod, "API Pods x6", "2 vCPU / 4 GB")
    fn(worker_fn, "Async Worker", "Event Lambda")
  }
  db(pg, "Primary RDS", "Multi-AZ Postgres")
  cache(redis, "Redis Cluster", "In-Memory Cache")
  queue(events, "Event Bus", "Partitioned Topic")
  storage(blobs, "Object Store", "Versioned Bucket")
}
link(traffic, edge, "HTTPS")
link(edge, waf, "Inspect")
link(waf, ingress, "Allow")
link(ingress, api_pod, "Route", "gRPC")
api_pod --> pg : SQL/TLS
api_pod --> redis : GET/SET
async_link(api_pod, events, "Publish", "Async")
async_link(events, worker_fn, "Invoke")
link(worker_fn, blobs, "Archive", "S3")
`;
    const parsed = parseFlowDsl(dsl);
    expect(parsed.kind).toBe('deploy');
    expect(parsed.config.title).toBe('Multi-Region Kubernetes Deployment');
    expect(parsed.config.direction).toBe('LR');
    expect(parsed.config.groups?.map((g) => g.id)).toEqual(['prod_vpc', 'eks']);
    expect(parsed.config.nodes).toHaveLength(10);

    const apiPod = parsed.config.nodes.find((n) => n.id === 'api_pod');
    const pg = parsed.config.nodes.find((n) => n.id === 'pg');
    const waf = parsed.config.nodes.find((n) => n.id === 'waf');
    const events = parsed.config.nodes.find((n) => n.id === 'events');

    expect(apiPod?.icon).toBe('pod');
    expect(apiPod?.groupId).toBe('eks');
    expect(pg?.icon).toBe('db');
    expect(pg?.shape).toBe('cylinder');
    expect(waf?.icon).toBe('firewall');
    expect(events?.icon).toBe('queue');
    expect(events?.shape).toBe('hexagon');

    expect(parsed.config.edges).toHaveLength(9);
    expect(parsed.config.edges[6]?.lineStyle).toBe('dashed');

    const svg = buildFlowSvgMarkup(parsed.config);
    expect(svg).toContain('data-icon="pod"');
    expect(svg).toContain('data-icon="db"');
    expect(svg).toContain('data-group-id="prod_vpc"');
    expect(svg).toContain('Production VPC (10.0.0.0/16)');
  });

  it('supports infra and topology headers plus JSON and serializeFlowDsl round-trip', () => {
    const parsed = parseFlowDsl(`
infra TB
region(us_east, "us-east-1") {
  gateway(gw, "API Gateway", "REST/TLS")
  service(auth, "Auth Service", "OAuth2")
}
bi_link(gw, auth, "Verify", "mTLS")
`);
    expect(parsed.kind).toBe('deploy');
    expect(parsed.config.direction).toBe('TB');

    const reparsed = JSON.parse(JSON.stringify(parsed.config));
    const serialized = serializeFlowDsl(reparsed);
    expect(serialized.startsWith('deploy TB')).toBe(true);
    expect(serialized).toContain('region(us_east, "us-east-1")');
    expect(serialized).toContain('gateway(gw, "API Gateway", "REST/TLS")');
    expect(serialized).toContain('bi_link(gw, auth, "Verify", "mTLS")');

    const reparsedTwice = parseFlowDsl(serialized);
    expect(reparsedTwice.kind).toBe('deploy');
    expect(reparsedTwice.config.nodes).toHaveLength(2);
    expect(reparsedTwice.config.edges).toHaveLength(1);
  });

  it('reports line-aware syntax errors for malformed deploy scripts', () => {
    expect(() =>
      parseFlowDsl(`deploy LR
vpc(v1, "VPC") {
  pod(p1, "Pod")
`)
    ).toThrowError(FlowDslError);

    expect(() =>
      parseFlowDsl(`deploy XX
pod(p1, "Pod")
`)
    ).toThrowError(FlowDslError);

    expect(() =>
      parseFlowDsl(`deploy LR
pod(p1, "A")
pod(p1, "B")
`)
    ).toThrowError(FlowDslError);
  });
});
