import {
  FLOW_SCHEMA_VERSION,
  FlowConfigError,
  PallattuFlow,
  autoLayoutFlowGraph,
  parseFlowConfig,
  registerPallattuFlowElement,
  type FlowEdge,
  type FlowGitGraph,
  type FlowGraphConfig,
  type FlowGroup,
  type FlowLayoutDirection,
  type FlowNode,
  type FlowSequenceDiagram,
  type FlowTimelineDiagram,
  type FlowJourneyDiagram,
  type FlowPacketDiagram,
  type FlowQuadrantDiagram,
  type PallattuFlowElement,
} from '@pallattu/flow';
import {
  FlowDslError,
  parseFlowDsl,
  serializeFlowDsl,
  type FlowDiagramKind,
} from '@pallattu/flow/dsl';
import {
  escapeHtml,
  renderFlowBlocks,
  type FlowBlockRenderMode,
  type RenderFlowBlocksResult,
} from '@pallattu/flow/markdown';

let initialized = false;

const DEMO_GROUPS: FlowGroup[] = [
  { id: 'ingest-stage', label: 'Ingestion & Cleanse' },
  { id: 'analytics-stage', label: 'Analytics & Publish' },
];

const DEMO_NODES: FlowNode[] = [
  {
    id: 'csv-in',
    label: 'CSV Stream',
    type: 'source',
    groupId: 'ingest-stage',
    x: 32,
    y: 72,
    ports: [{ id: 'rows', label: 'Rows', direction: 'out', dataType: 'table' }],
  },
  {
    id: 'sql-agg',
    label: 'Aggregate Metrics',
    type: 'transform',
    groupId: 'ingest-stage',
    x: 280,
    y: 72,
    ports: [
      { id: 'in-rows', label: 'Input Rows', direction: 'in', dataType: 'table' },
      { id: 'out-table', label: 'Summary Table', direction: 'out', dataType: 'table' },
      { id: 'out-json', label: 'Audit Payload', direction: 'out', dataType: 'json' },
    ],
  },
  {
    id: 'dash-sink',
    label: 'Studio Table Sink',
    type: 'destination',
    groupId: 'analytics-stage',
    x: 560,
    y: 44,
    ports: [{ id: 'table-in', label: 'Table Sink', direction: 'in', dataType: 'table' }],
  },
  {
    id: 'audit-log',
    label: 'Compliance Log',
    type: 'audit',
    groupId: 'analytics-stage',
    x: 560,
    y: 168,
    ports: [{ id: 'json-in', label: 'JSON Log', direction: 'in', dataType: 'json' }],
  },
];

const DEMO_EDGES: FlowEdge[] = [
  {
    id: 'edge-ingest-agg',
    sourceNodeId: 'csv-in',
    sourcePortId: 'rows',
    targetNodeId: 'sql-agg',
    targetPortId: 'in-rows',
    label: 'rows',
    routing: 'bezier',
  },
  {
    id: 'edge-agg-dash',
    sourceNodeId: 'sql-agg',
    sourcePortId: 'out-table',
    targetNodeId: 'dash-sink',
    targetPortId: 'table-in',
    label: 'metrics',
    routing: 'bezier',
  },
];

const SHAPES_GROUPS: FlowGroup[] = [
  { id: 'intake-grp', label: 'Intake & Validation' },
  { id: 'storage-grp', label: 'Storage & Schema' },
];

const SHAPES_NODES: FlowNode[] = [
  {
    id: 'sh-start',
    label: 'Trigger',
    shape: 'stadium',
    type: 'event',
    groupId: 'intake-grp',
    color: '#2563eb',
    x: 0,
    y: 0,
  },
  {
    id: 'sh-parse',
    label: 'Normalize',
    shape: 'rect',
    type: 'step',
    groupId: 'intake-grp',
    x: 0,
    y: 0,
  },
  {
    id: 'sh-gate',
    label: 'Valid?',
    shape: 'diamond',
    groupId: 'intake-grp',
    color: '#0284c7',
    x: 0,
    y: 0,
  },
  {
    id: 'sh-score',
    label: 'Risk Rule',
    shape: 'hexagon',
    groupId: 'intake-grp',
    x: 0,
    y: 0,
  },
  {
    id: 'sh-db',
    label: 'Warehouse',
    shape: 'cylinder',
    type: 'storage',
    groupId: 'storage-grp',
    x: 0,
    y: 0,
  },
  {
    id: 'sh-notify',
    label: 'Alert',
    shape: 'rounded',
    type: 'webhook',
    groupId: 'storage-grp',
    x: 0,
    y: 0,
  },
  {
    id: 'sh-end',
    label: 'Done',
    shape: 'circle',
    width: 68,
    height: 68,
    x: 0,
    y: 0,
  },
  {
    id: 'sh-entity',
    label: 'Orders',
    shape: 'entity',
    groupId: 'storage-grp',
    x: 0,
    y: 0,
    fields: [
      { name: 'id', type: 'uuid', key: 'PK' },
      { name: 'customer_id', type: 'uuid', key: 'FK' },
      { name: 'memo', type: 'text', nullable: true },
    ],
  },
];

const SHAPES_EDGES: FlowEdge[] = [
  {
    id: 'se-1',
    sourceNodeId: 'sh-start',
    targetNodeId: 'sh-parse',
    strokeWidth: 'thick',
    markerEnd: 'arrow',
  },
  {
    id: 'se-2',
    sourceNodeId: 'sh-parse',
    targetNodeId: 'sh-gate',
    lineStyle: 'solid',
    markerEnd: 'openArrow',
  },
  {
    id: 'se-3',
    sourceNodeId: 'sh-gate',
    targetNodeId: 'sh-score',
    label: 'review',
    lineStyle: 'dashed',
    markerEnd: 'diamond',
  },
  {
    id: 'se-4',
    sourceNodeId: 'sh-gate',
    targetNodeId: 'sh-db',
    label: 'pass',
    markerEnd: 'arrow',
  },
  {
    id: 'se-5',
    sourceNodeId: 'sh-score',
    targetNodeId: 'sh-notify',
    lineStyle: 'dotted',
    markerStart: 'circle',
    markerEnd: 'arrow',
  },
  {
    id: 'se-6',
    sourceNodeId: 'sh-db',
    targetNodeId: 'sh-entity',
    markerStart: 'one',
    markerEnd: 'zeroOrMany',
    sourceLabel: '1',
    targetLabel: '0..*',
  },
  {
    id: 'se-7',
    sourceNodeId: 'sh-notify',
    targetNodeId: 'sh-end',
    markerEnd: 'arrow',
  },
];

const FLOWCHART_DSL = `flow LR
group intake "Order Intake" {
  start([Receive Order])::trigger
  orders[(Orders DB)]::storage
}
group review "Policy Check" {
  gate{Amount > $1,000?}
  fraud{{Fraud Score}}
}
done((Fulfill))

start --> orders -->|validated| gate
gate -- "Yes" --> fraud -.->|pass| done
gate ==>|standard| done`;

const STATE_DSL = `state LR
state "Draft Cart" as draft
state "Pending Review" as review
[*] --> draft : create
draft --> review : submit
review --> paid : approve
review -.-> draft : request_changes
paid --> [*]`;

const ER_DSL = `er LR
group billing "Billing Core" {
  entity customers "Customers" {
    PK id uuid
    UK email string
    plan string
  }
  entity invoices "Invoices" {
    PK id uuid
    FK customer_id uuid
    amount decimal
    notes text?
  }
}
entity payments "Payments" {
  PK id uuid
  FK invoice_id uuid
  settled_at timestamp?
}
customers ||--o{ invoices : places
invoices ||--o| payments : settles`;

const CLASS_DSL = `class LR
class OrderRepo <<interface>> {
  + findById(id: uuid): Order
  + save(order: Order): void
}
class BaseService <<abstract>> {
  # logger: Logger
  + health(): boolean
}
class OrderService <<service>> {
  - repo: OrderRepo
  + static version: string
  + submit(orderId: uuid): boolean
}
class LineItem {
  + sku: string
  + quantity: number
}

BaseService <|-- OrderService : extends
OrderService ..|> OrderRepo : implements
OrderService *-- LineItem : owns`;

const ARCHITECTURE_DSL = `architecture LR
group edge "Edge & API" {
  cdn([CDN | Edge Cache])::network
  api[API Gateway | Node.js / REST]::service
}
group core "Core Services" {
  worker{{Worker Pool | Queue Consumers}}::compute
  pg[(Primary DB | PostgreSQL 16)]::storage
}

cdn --> api
api -->|SQL| pg
api -.->|jobs| worker
worker --> pg`;

const MINDMAP_DSL = `mindmap LR
root([Pallattu Platform])
  Data & Query
    Filtering
    Aggregations
    SQL Compiler
  Visual Canvas
    Flowcharts
    Class & ER
    Architecture`;

const SEQUENCE_DSL = `sequenceDiagram
actor user as "Browser User"
service gateway "API Gateway"
service billing "Billing Service"
database orders_db as "Orders DB"

note over user, gateway: TLS session with bearer token
user ->>+ gateway: POST /checkout
gateway ->>+ billing: Authorize payment
par Persist order & ledger
  billing ->>+ orders_db: INSERT order
  orders_db -->>- billing: orderId
and
  billing -) orders_db: Append ledger entry
end
alt Authorized
  billing -->>- gateway: Capture confirmed
  gateway -->>- user: 201 Created
else Declined
  gateway --) user: 402 Payment Required
end`;

const SWIMLANE_DSL = `swimlane LR
lane intake "Customer Intake" {
  submit([Submit Request])::start
  validate(Validate Schema)
}
lane engineering "Engineering Review" {
  security{Security Check}
  implement[Implement Fix]
}
lane release "Release Ops" {
  deploy([Production Deploy])::end
}

submit --> validate -->|approved| security
security -->|pass| implement --> deploy`;

const ORGCHART_DSL = `orgchart
Maya Lin | Chief Executive Officer
  David Park | VP of Engineering
    Core Runtime | Systems Team
    Visual Studio | Grid & Charts
  Elena Gomez | VP of Product
    Enterprise UX | Accessibility
    Developer Docs | SDK & Guides`;

const GITGRAPH_DSL = `gitgraph LR
commit id: "c1" msg: "Init core" tag: "v0.1"
branch develop order: 1
commit id: "c2" msg: "Add router"
branch feature/auth order: 2
commit id: "c3" msg: "OAuth2 PKCE" type: HIGHLIGHT
commit id: "c4" msg: "Drop debug flag" type: REVERSE
checkout develop
merge feature/auth id: "c5" msg: "Merge auth" tag: "rc.1"
checkout main
merge develop id: "c6" msg: "Release 1.0" tag: "v1.0"
branch hotfix order: 3
cherry-pick id: "c3" tag: "v1.0.1" msg: "Security patch"`;

const TIMELINE_DSL = `timeline
title Engineering Release Roadmap
section Foundations
  2026 Q1 : Schema Engine : Async Query
  2026 Q2 : Export PDF/PPTX
    : Streaming Ingest
section Visual Diagrams
  2026 Q3 : Sequence & Swimlane : Org Chart
  2026 Q4 : Git Branch Graph
    : Timeline Roadmap`;

const JOURNEY_DSL = `journey
title Customer Onboarding Journey
section Discovery
  Find API Docs: 5: Developer
  Compare Pricing: 3: Developer, Buyer
section Signup & SSO
  Create Workspace: 4: Buyer
  Configure SAML: 2: Admin
section Activation
  Deploy First Chart: 5: Developer, Admin`;

const C4_DSL = `c4 TB
title Online Ordering Architecture
person(customer, "Customer", "Places orders")
system_boundary(orders, "Ordering Platform") {
  container(web, "Web App", "TypeScript UI", "Catalog & cart")
  container(api, "Order API", "Node.js HTTPS", "Checkout logic")
  container_db(db, "Orders DB", "PostgreSQL", "Order ledger")
  container_queue(events, "Event Bus", "Async Queue", "Fulfillment stream")
}
system_ext(payment, "Payment Gateway", "HTTPS API", "Card settlement")
rel(customer, web, "Browses", "HTTPS")
rel(web, api, "Places order", "JSON")
rel(api, db, "Persists", "SQL/TLS")
rel_async(api, events, "OrderPlaced", "Async")
rel(api, payment, "Charges card", "REST")`;

const DEPLOY_DSL = `deploy LR
title Cloud & Kubernetes Production Topology
user(users, "End Users", "HTTPS")
cdn(edge, "Edge CDN", "Global Anycast")
firewall(waf, "WAF & TLS", "OWASP Policy")
vpc(prod_vpc, "Production VPC", "10.0.0.0/16") {
  lb(ingress, "Ingress LB", "TLS Offload")
  cluster(k8s, "K8s Compute Cluster") {
    pod(api_pod, "API Pods x6", "2 vCPU / 4 GB")
    fn(worker, "Event Worker", "Async Lambda")
  }
  db(pg, "Primary RDS", "Multi-AZ Postgres")
  cache(redis, "Redis Cache", "Cluster Mode")
  queue(events, "Event Bus", "Partitioned Topic")
  storage(blobs, "Object Store", "Versioned Bucket")
}
link(users, edge, "HTTPS")
link(edge, waf, "Inspect")
link(waf, ingress, "Route")
link(ingress, api_pod, "Dispatch", "gRPC")
api_pod --> pg : SQL/TLS
api_pod --> redis : GET/SET
async_link(api_pod, events, "Publish", "Async")
async_link(events, worker, "Trigger")
link(worker, blobs, "Archive", "S3")`;

const PACKET_DSL = `packet
title TCP Segment Header (RFC 9293)
bits 32
0-15: "Source Port"
+16: "Destination Port"
32-63: "Sequence Number"
64-95: "Acknowledgment Number"
96-99: "Offset"
100-103: "Res"
104: "CWR"
105: "ECE"
106: "URG"
107: "ACK"
108: "PSH"
109: "RST"
110: "SYN"
111: "FIN"
112-127: "Window Size"
128-143: "Checksum"
+16: "Urgent Pointer"`;

const BPMN_DSL = `bpmn LR
title Order Fulfillment Process (BPMN 2.0)
lane(intake, "Order Intake") {
  start_event(start, "Order Placed")
  user_task(review, "Review Credit", "Manual queue")
  xor_gateway(gw1, "Approved?")
  error_end(rejected, "Order Rejected")
}
lane(fulfill, "Warehouse Fulfillment") {
  service_task(reserve, "Reserve Stock", "Inventory API")
  timer_event(wait, "Carrier Window")
  end_event(shipped, "Order Shipped")
}
flow(start, review)
flow(review, gw1)
flow(gw1, rejected, "No")
flow(gw1, reserve, "Yes")
message_flow(reserve, wait, "Dispatch")
flow(wait, shipped)`;

const REQ_DSL = `req TB
title ECU Safety & Requirement Traceability
package(sys_pkg, "ECU Safety System") {
  functional_req r_heartbeat "Telemetry Heartbeat" {
    id: REQ-101
    text: "Emit signed frame at 10 Hz"
    risk: High
    verifymethod: Test
  }
  security_req r_auth "Frame Authentication" {
    id: REQ-102
    risk: Critical
    verifymethod: Inspection
  }
  block ecu_fw "Telemetry MCU" {
    target: Cortex-M4
    clock: 168 MHz
  }
  test_case tc_hil "HIL Timing Suite" {
    runner: Bench Rig
  }
}
ecu_fw - satisfies -> r_heartbeat
ecu_fw - satisfies -> r_auth
r_heartbeat - derives -> r_auth
tc_hil - verifies -> r_heartbeat`;

const QUADRANT_DSL = `quadrant
title Engineering Roadmap Prioritization
x-axis Low Effort --> High Effort
y-axis Low Impact --> High Impact
quadrant-1 Strategic Bets
quadrant-2 Quick Wins
quadrant-3 Fill-Ins
quadrant-4 Re-evaluate
CSV Export Fix: [0.22, 0.86]
Virtual Scroll Tuning: [0.34, 0.72]
SSO OIDC Support: [0.76, 0.84]
Live Collaborative Locking: [0.84, 0.68]
Legacy Theme Shim: [0.78, 0.24]
Keyboard Shortcut Polish: [0.28, 0.40]`;

const USECASE_DSL = `usecase LR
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
uses(admin, uc_refund)`;

interface DualFormatCardSpec {
  hostId: string;
  key: string;
  label: string;
  kind: FlowDiagramKind;
  initialDsl: string;
}

function currentTheme(): 'light' | 'dark' {
  return document.body.classList.contains('dark') ? 'dark' : 'light';
}

function describeConfigSummary(cfg: {
  nodes: readonly FlowNode[];
  edges: readonly FlowEdge[];
  sequence?: FlowSequenceDiagram;
  gitGraph?: FlowGitGraph;
  timeline?: FlowTimelineDiagram;
  journey?: FlowJourneyDiagram;
  packet?: FlowPacketDiagram;
  quadrant?: FlowQuadrantDiagram;
}): string {
  if (cfg.quadrant) {
    return `${cfg.quadrant.points.length} plotted items`;
  }
  if (cfg.packet) {
    const bits = cfg.packet.fields.reduce((m, f) => Math.max(m, f.endBit + 1), cfg.packet.bitsPerRow ?? 32);
    return `${cfg.packet.fields.length} fields, ${bits} bits`;
  }
  if (cfg.journey) {
    const tasks = cfg.journey.sections.reduce((acc, s) => acc + s.tasks.length, 0);
    return `${cfg.journey.sections.length} stages, ${tasks} steps`;
  }
  if (cfg.timeline) {
    const periods = cfg.timeline.sections.reduce((acc, s) => acc + s.periods.length, 0);
    return `${cfg.timeline.sections.length} sections, ${periods} periods`;
  }
  if (cfg.gitGraph) {
    return `${cfg.gitGraph.branches.length} branches, ${cfg.gitGraph.commits.length} commits`;
  }
  if (cfg.sequence) {
    return `${cfg.sequence.participants.length} participants, ${cfg.sequence.messages.length} messages`;
  }
  return `${cfg.nodes.length} nodes, ${cfg.edges.length} edges`;
}

function buildConfigFromFlow(
  flow: PallattuFlow,
  direction: FlowLayoutDirection
): FlowGraphConfig {
  const st = flow.getState();
  return {
    schemaVersion: FLOW_SCHEMA_VERSION,
    direction,
    ...(st.layoutMode ? { layoutMode: st.layoutMode } : {}),
    nodes: st.nodes,
    edges: st.edges,
    ...(st.groups.length > 0 ? { groups: st.groups } : {}),
    ...(st.sequence ? { sequence: st.sequence } : {}),
    ...(st.gitGraph ? { gitGraph: st.gitGraph } : {}),
    ...(st.timeline ? { timeline: st.timeline } : {}),
    ...(st.journey ? { journey: st.journey } : {}),
    ...(st.packet ? { packet: st.packet } : {}),
    ...(st.quadrant ? { quadrant: st.quadrant } : {}),
  };
}

function mountDualFormatFlowCard(spec: DualFormatCardSpec, allFlows: PallattuFlow[]): void {
  const host = document.getElementById(spec.hostId);
  if (!host) return;

  const inputId = `flow-dsl-input-${spec.key}`;
  const labelId = `flow-dsl-label-${spec.key}`;
  const statusId = `flow-dsl-status-${spec.key}`;
  const mountId = `flow-dsl-canvas-${spec.key}`;
  const syncBtnId = `btn-flow-dsl-sync-${spec.key}`;
  const resetBtnId = `btn-flow-dsl-reset-${spec.key}`;
  const tabDslId = `btn-flow-tab-dsl-${spec.key}`;
  const tabJsonId = `btn-flow-tab-json-${spec.key}`;
  const actionsRightId = `flow-dsl-actions-right-${spec.key}`;

  host.innerHTML = `
    <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;justify-content:space-between;margin-bottom:10px;">
      <div style="display:inline-flex;gap:10px;flex-wrap:wrap;align-items:center;">
        <div role="tablist" aria-label="${spec.label} format" style="display:inline-flex;gap:6px;align-items:center;">
          <button type="button" role="tab" aria-selected="true" class="demo-btn demo-btn-primary" id="${tabDslId}" data-format-tab="dsl">Flow DSL</button>
          <button type="button" role="tab" aria-selected="false" class="demo-btn" id="${tabJsonId}" data-format-tab="json">JSON</button>
        </div>
        <label id="${labelId}" for="${inputId}" style="font-size:12px;font-weight:600;color:var(--text);white-space:nowrap;">${spec.label} (Flow DSL)</label>
      </div>
      <div id="${actionsRightId}" style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
        <button type="button" class="demo-btn" id="${resetBtnId}">Reset</button>
        <button type="button" class="demo-btn" id="${syncBtnId}">Sync Canvas</button>
      </div>
    </div>
    <div style="display:grid;grid-template-columns:minmax(260px,1fr) minmax(320px,1.65fr);gap:12px;align-items:stretch;">
      <div style="display:flex;flex-direction:column;gap:8px;">
        <textarea id="${inputId}" spellcheck="false" style="flex:1;min-height:280px;width:100%;padding:10px;border:1px solid var(--border-strong);border-radius:8px;background:var(--bg-elevated);color:var(--text);font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace;font-size:12px;line-height:1.5;resize:vertical;"></textarea>
        <div id="${statusId}" role="status" aria-live="polite" style="font-size:12px;padding:6px 10px;border-radius:6px;border:1px solid var(--border);background:var(--bg-subtle);color:var(--text);"></div>
      </div>
      <div id="${mountId}" style="min-height:360px;"></div>
    </div>
  `;

  // Keep card-level API docs button on the same toolbar row as Flow DSL, JSON, Reset, and Sync Canvas.
  const actionsRightEl = document.getElementById(actionsRightId);
  const enclosingCard = host.closest<HTMLElement>('.demo-card');
  const cardHeader = enclosingCard?.querySelector<HTMLElement>('.demo-card-header');
  const docsBtn = cardHeader?.querySelector<HTMLButtonElement>('button[data-doc]');
  if (docsBtn && actionsRightEl) {
    const oldParent = docsBtn.parentElement;
    actionsRightEl.appendChild(docsBtn);
    if (oldParent && oldParent !== cardHeader && oldParent.children.length === 0) {
      oldParent.remove();
    }
  }

  const textarea = document.getElementById(inputId) as HTMLTextAreaElement;
  const labelEl = document.getElementById(labelId)!;
  const dslStatus = document.getElementById(statusId)!;
  const dslMount = document.getElementById(mountId)!;
  const syncBtn = document.getElementById(syncBtnId)!;
  const resetBtn = document.getElementById(resetBtnId)!;
  const tabDslBtn = document.getElementById(tabDslId)!;
  const tabJsonBtn = document.getElementById(tabJsonId)!;

  let activeFormat: 'dsl' | 'json' = 'dsl';
  textarea.value = spec.initialDsl;
  const initialParsed = parseFlowDsl(spec.initialDsl);
  let activeDirection: FlowLayoutDirection = initialParsed.config.direction ?? 'LR';

  const dslFlow = new PallattuFlow(dslMount, {
    nodes: initialParsed.config.nodes,
    edges: initialParsed.config.edges,
    groups: initialParsed.config.groups ?? [],
    layoutMode: initialParsed.config.layoutMode,
    sequence: initialParsed.config.sequence,
    gitGraph: initialParsed.config.gitGraph,
    timeline: initialParsed.config.timeline,
    journey: initialParsed.config.journey,
    packet: initialParsed.config.packet,
    quadrant: initialParsed.config.quadrant,
    direction: activeDirection,
    theme: currentTheme(),
    snapToGrid: true,
    gridSize: 16,
    showMinimap: true,
    onChange: (ev) => {
      dslStatus.style.color = 'var(--text)';
      dslStatus.textContent = `Canvas updated (${ev.action}): ${ev.nodes.length} nodes, ${ev.edges.length} edges.`;
    },
  });
  dslFlow.fitView();
  allFlows.push(dslFlow);
  dslStatus.textContent = `Parsed ${initialParsed.kind} diagram: ${describeConfigSummary(initialParsed.config)}.`;

  const renderActiveEditorFromCanvas = (): void => {
    const config = buildConfigFromFlow(dslFlow, activeDirection);
    if (activeFormat === 'json') {
      textarea.value = JSON.stringify(config, null, 2);
      labelEl.textContent = `${spec.label} (JSON FlowGraphConfig)`;
    } else {
      textarea.value = serializeFlowDsl(config, { kind: spec.kind });
      labelEl.textContent = `${spec.label} (Flow DSL)`;
    }
  };

  const setActiveFormat = (nextFormat: 'dsl' | 'json'): void => {
    if (activeFormat === nextFormat) return;
    activeFormat = nextFormat;
    tabDslBtn.setAttribute('aria-selected', nextFormat === 'dsl' ? 'true' : 'false');
    tabJsonBtn.setAttribute('aria-selected', nextFormat === 'json' ? 'true' : 'false');
    tabDslBtn.classList.toggle('demo-btn-primary', nextFormat === 'dsl');
    tabJsonBtn.classList.toggle('demo-btn-primary', nextFormat === 'json');
    renderActiveEditorFromCanvas();
    dslStatus.style.color = 'var(--text)';
    dslStatus.textContent =
      nextFormat === 'json'
        ? 'Showing live JSON FlowGraphConfig.'
        : 'Showing live Flow DSL source.';
  };

  const applyEditorSource = (sourceText: string): void => {
    try {
      if (activeFormat === 'dsl') {
        const parsed = parseFlowDsl(sourceText);
        activeDirection = parsed.config.direction ?? 'LR';
        dslFlow.update({
          nodes: parsed.config.nodes,
          edges: parsed.config.edges,
          groups: parsed.config.groups ?? [],
          layoutMode: parsed.config.layoutMode,
          sequence: parsed.config.sequence,
          gitGraph: parsed.config.gitGraph,
          timeline: parsed.config.timeline,
          journey: parsed.config.journey,
          packet: parsed.config.packet,
          quadrant: parsed.config.quadrant,
          direction: activeDirection,
          theme: currentTheme(),
        });
        dslFlow.fitView();
        dslStatus.style.color = 'var(--text)';
        dslStatus.textContent = `Parsed ${parsed.kind} diagram: ${describeConfigSummary(parsed.config)}.`;
      } else {
        const parsedJson = parseFlowConfig(sourceText);
        activeDirection = parsedJson.direction ?? activeDirection;
        dslFlow.update({
          nodes: parsedJson.nodes,
          edges: parsedJson.edges,
          groups: parsedJson.groups ?? [],
          layoutMode: parsedJson.layoutMode,
          sequence: parsedJson.sequence,
          gitGraph: parsedJson.gitGraph,
          timeline: parsedJson.timeline,
          journey: parsedJson.journey,
          packet: parsedJson.packet,
          quadrant: parsedJson.quadrant,
          direction: activeDirection,
          theme: currentTheme(),
        });
        dslFlow.fitView();
        dslStatus.style.color = 'var(--text)';
        dslStatus.textContent = `Parsed JSON config: ${describeConfigSummary(parsedJson)}.`;
      }
    } catch (err) {
      const isDark = document.body.classList.contains('dark');
      dslStatus.style.color = isDark ? '#fca5a5' : '#b91c1c';
      if (err instanceof FlowDslError || err instanceof FlowConfigError) {
        dslStatus.textContent = err.message;
      } else {
        dslStatus.textContent = String(err);
      }
    }
  };

  tabDslBtn.addEventListener('click', () => setActiveFormat('dsl'));
  tabJsonBtn.addEventListener('click', () => setActiveFormat('json'));

  textarea.addEventListener('input', () => {
    applyEditorSource(textarea.value);
  });

  resetBtn.addEventListener('click', () => {
    const fresh = parseFlowDsl(spec.initialDsl);
    activeDirection = fresh.config.direction ?? 'LR';
    dslFlow.update({
      nodes: fresh.config.nodes,
      edges: fresh.config.edges,
      groups: fresh.config.groups ?? [],
      layoutMode: fresh.config.layoutMode,
      sequence: fresh.config.sequence,
      gitGraph: fresh.config.gitGraph,
      timeline: fresh.config.timeline,
      journey: fresh.config.journey,
      packet: fresh.config.packet,
      quadrant: fresh.config.quadrant,
      direction: activeDirection,
      theme: currentTheme(),
    });
    dslFlow.fitView();
    renderActiveEditorFromCanvas();
    dslStatus.style.color = 'var(--text)';
    dslStatus.textContent = `Reset ${spec.label} to baseline.`;
  });

  syncBtn.addEventListener('click', () => {
    renderActiveEditorFromCanvas();
    const st = dslFlow.getState();
    dslStatus.style.color = 'var(--text)';
    dslStatus.textContent = `Synced ${describeConfigSummary(st)} to ${activeFormat === 'json' ? 'JSON' : 'Flow DSL'}.`;
  });
}

const DEFAULT_MARKDOWN_DOC = `# Architecture & Checkout Notes

Standard Markdown documentation can embed \`\`\`pallattu-flow\`\`\` DSL blocks and \`\`\`pallattu-flow-json\`\`\` configs side by side.

\`\`\`pallattu-flow
sequence
actor shopper "Shopper"
service api "Order API"
database ledger "Orders DB"
shopper ->>+ api: Submit Order
api ->>+ ledger: Reserve Inventory
ledger -->>- api: Reserved
api -->>- shopper: Confirmation
\`\`\`

## JSON Pipeline Config

\`\`\`pallattu-flow-json
{
  "schemaVersion": 1,
  "direction": "LR",
  "nodes": [
    { "id": "events", "label": "Order Events", "shape": "hexagon", "x": 0, "y": 0 },
    { "id": "warehouse", "label": "Analytics DB", "shape": "cylinder", "x": 0, "y": 0 }
  ],
  "edges": [
    { "id": "e1", "sourceNodeId": "events", "targetNodeId": "warehouse", "label": "Stream" }
  ]
}
\`\`\`

Regular code blocks stay untouched as formatted code:

\`\`\`ts
import { renderFlowBlocks } from '@pallattu/flow/markdown';
renderFlowBlocks(document.body, { mode: 'svg', theme: 'auto' });
\`\`\`
`;

function renderSimpleMarkdownToHtml(markdown: string): string {
  const lines = markdown.replace(/\r\n?/g, '\n').split('\n');
  const htmlParts: string[] = [];
  let inFence = false;
  let fenceLang = '';
  let fenceLines: string[] = [];
  let paraLines: string[] = [];

  const flushParagraph = (): void => {
    if (paraLines.length === 0) return;
    htmlParts.push(`<p style="margin:0 0 10px 0;line-height:1.5;color:var(--text);">${escapeHtml(paraLines.join(' '))}</p>`);
    paraLines = [];
  };

  for (const line of lines) {
    if (!inFence) {
      const fenceMatch = /^```\s*([^\s`]*)\s*$/.exec(line);
      if (fenceMatch) {
        flushParagraph();
        inFence = true;
        fenceLang = fenceMatch[1] ?? '';
        fenceLines = [];
        continue;
      }
      const trimmed = line.trim();
      if (!trimmed) {
        flushParagraph();
        continue;
      }
      const headingMatch = /^(#{1,3})\s+(.+)$/.exec(trimmed);
      if (headingMatch) {
        flushParagraph();
        const level = headingMatch[1]!.length;
        const size = level === 1 ? '17px' : level === 2 ? '15px' : '13px';
        htmlParts.push(
          `<h${level} style="margin:0 0 8px 0;font-size:${size};font-weight:700;color:var(--text);">${escapeHtml(headingMatch[2]!)}</h${level}>`
        );
        continue;
      }
      paraLines.push(trimmed);
    } else {
      if (/^```\s*$/.test(line)) {
        const classAttr = fenceLang ? ` class="language-${escapeHtml(fenceLang)}"` : '';
        htmlParts.push(
          `<pre style="margin:0 0 12px 0;padding:10px 12px;border-radius:8px;border:1px solid var(--border);background:var(--bg-subtle);color:var(--text);overflow-x:auto;font-size:12px;line-height:1.45;"><code${classAttr}>${escapeHtml(fenceLines.join('\n'))}</code></pre>`
        );
        inFence = false;
        fenceLang = '';
        fenceLines = [];
      } else {
        fenceLines.push(line);
      }
    }
  }
  flushParagraph();
  if (inFence) {
    const classAttr = fenceLang ? ` class="language-${escapeHtml(fenceLang)}"` : '';
    htmlParts.push(
      `<pre style="margin:0 0 12px 0;padding:10px 12px;border-radius:8px;border:1px solid var(--border);background:var(--bg-subtle);color:var(--text);overflow-x:auto;font-size:12px;line-height:1.45;"><code${classAttr}>${escapeHtml(fenceLines.join('\n'))}</code></pre>`
    );
  }
  return htmlParts.join('');
}

function mountMarkdownFlowCard(onThemeSync: Array<() => void>): void {
  const host = document.getElementById('standalone-flow-markdown');
  if (!host) return;

  host.innerHTML = `
    <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;justify-content:space-between;margin-bottom:10px;">
      <div style="display:inline-flex;gap:10px;flex-wrap:wrap;align-items:center;">
        <div role="tablist" aria-label="Markdown render mode" style="display:inline-flex;gap:6px;align-items:center;">
          <button type="button" role="tab" aria-selected="true" class="demo-btn demo-btn-primary" id="btn-flow-md-svg">Static SVG</button>
          <button type="button" role="tab" aria-selected="false" class="demo-btn" id="btn-flow-md-interactive">Interactive Canvas</button>
        </div>
        <label for="flow-md-input" style="font-size:12px;font-weight:600;color:var(--text);white-space:nowrap;">Markdown Source</label>
      </div>
      <div id="flow-md-actions-right" style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
        <button type="button" class="demo-btn" id="btn-flow-md-reset">Reset</button>
      </div>
    </div>
    <div style="display:grid;grid-template-columns:minmax(240px,1fr) minmax(360px,1.95fr);gap:12px;align-items:stretch;">
      <div style="display:flex;flex-direction:column;gap:8px;">
        <textarea id="flow-md-input" spellcheck="false" style="flex:1;min-height:380px;width:100%;padding:10px;border:1px solid var(--border-strong);border-radius:8px;background:var(--bg-elevated);color:var(--text);font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace;font-size:12px;line-height:1.5;resize:vertical;"></textarea>
        <div id="flow-md-status" role="status" aria-live="polite" style="font-size:12px;padding:6px 10px;border-radius:6px;border:1px solid var(--border);background:var(--bg-subtle);color:var(--text);"></div>
      </div>
      <div id="flow-md-preview" style="min-height:380px;padding:12px;border:1px solid var(--border-strong);border-radius:8px;background:var(--bg-elevated);color:var(--text);overflow:auto;"></div>
    </div>
  `;

  const actionsRightEl = document.getElementById('flow-md-actions-right');
  const enclosingCard = host.closest<HTMLElement>('.demo-card');
  const cardHeader = enclosingCard?.querySelector<HTMLElement>('.demo-card-header');
  const docsBtn = cardHeader?.querySelector<HTMLButtonElement>('button[data-doc]');
  if (docsBtn && actionsRightEl) {
    const oldParent = docsBtn.parentElement;
    actionsRightEl.appendChild(docsBtn);
    if (oldParent && oldParent !== cardHeader && oldParent.children.length === 0) {
      oldParent.remove();
    }
  }

  const textarea = document.getElementById('flow-md-input') as HTMLTextAreaElement;
  const preview = document.getElementById('flow-md-preview')!;
  const statusEl = document.getElementById('flow-md-status')!;
  const svgBtn = document.getElementById('btn-flow-md-svg')!;
  const interactiveBtn = document.getElementById('btn-flow-md-interactive')!;
  const resetBtn = document.getElementById('btn-flow-md-reset')!;

  let activeMode: FlowBlockRenderMode = 'svg';
  let activeResult: RenderFlowBlocksResult | null = null;
  textarea.value = DEFAULT_MARKDOWN_DOC;

  const renderPreview = (): void => {
    activeResult?.destroy();
    activeResult = null;
    preview.innerHTML = renderSimpleMarkdownToHtml(textarea.value);
    activeResult = renderFlowBlocks(preview, {
      mode: activeMode,
      theme: currentTheme(),
      height: 340,
    });
    const okCount = activeResult.rendered.length;
    const errCount = activeResult.errors.length;
    statusEl.textContent = `Hydrated ${okCount} diagram${okCount === 1 ? '' : 's'} (${activeMode === 'svg' ? 'static SVG' : 'interactive canvas'})${errCount > 0 ? `, ${errCount} error(s)` : ''}.`;
  };

  const setMode = (nextMode: FlowBlockRenderMode): void => {
    activeMode = nextMode;
    svgBtn.className = nextMode === 'svg' ? 'demo-btn demo-btn-primary' : 'demo-btn';
    svgBtn.setAttribute('aria-selected', nextMode === 'svg' ? 'true' : 'false');
    interactiveBtn.className = nextMode === 'interactive' ? 'demo-btn demo-btn-primary' : 'demo-btn';
    interactiveBtn.setAttribute('aria-selected', nextMode === 'interactive' ? 'true' : 'false');
    renderPreview();
  };

  svgBtn.addEventListener('click', () => setMode('svg'));
  interactiveBtn.addEventListener('click', () => setMode('interactive'));
  textarea.addEventListener('input', () => renderPreview());
  resetBtn.addEventListener('click', () => {
    textarea.value = DEFAULT_MARKDOWN_DOC;
    renderPreview();
  });

  onThemeSync.push(renderPreview);
  renderPreview();
}

export function initStandaloneFlow(): void {
  if (initialized) return;
  const host = document.getElementById('standalone-flow-canvas');
  const wcHost = document.getElementById('standalone-flow-wc');
  if (!host || !wcHost) return;
  initialized = true;

  const allFlows: PallattuFlow[] = [];
  const markdownThemeCallbacks: Array<() => void> = [];

  // 1. Visual Pipeline Canvas
  host.innerHTML = `
    <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:10px;">
      <button type="button" class="demo-btn" id="btn-flow-reset">Reset Sample Graph</button>
      <span id="flow-demo-status" style="font-size:12px;color:var(--text-muted);">Drag nodes, connect typed ports (try linking Audit Payload to JSON Log), or use Arrow keys / Ctrl+Z.</span>
    </div>
    <div id="flow-canvas-mount" style="height:360px;"></div>
  `;

  const statusEl = document.getElementById('flow-demo-status')!;
  const mountEl = document.getElementById('flow-canvas-mount')!;
  const flow = new PallattuFlow(mountEl, {
    nodes: DEMO_NODES,
    edges: DEMO_EDGES,
    groups: DEMO_GROUPS,
    direction: 'LR',
    theme: currentTheme(),
    snapToGrid: true,
    gridSize: 16,
    showMinimap: true,
    onChange: (ev) => {
      statusEl.textContent = `Action: ${ev.action} | Nodes: ${ev.nodes.length} | Edges: ${ev.edges.length}`;
    },
    onConnect: (ev) => {
      statusEl.textContent = `Connected ${ev.edge.sourceNodeId} -> ${ev.edge.targetNodeId} (${ev.edges.length} edges total).`;
    },
  });
  allFlows.push(flow);

  document.getElementById('btn-flow-reset')?.addEventListener('click', () => {
    flow.update({ nodes: DEMO_NODES, edges: DEMO_EDGES, groups: DEMO_GROUPS });
    flow.fitView();
    statusEl.textContent = 'Reset flow graph to baseline.';
  });

  // 2. Diagram Shapes & Edge Markers Showcase
  const shapesHost = document.getElementById('standalone-flow-shapes');
  if (shapesHost) {
    shapesHost.innerHTML = `
      <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:10px;">
        <button type="button" class="demo-btn" id="btn-flow-shapes-reset">Reset &amp; Auto-Layout</button>
        <span id="flow-shapes-status" style="font-size:12px;color:var(--text-muted);">8 shapes (stadium, rect, diamond, hexagon, cylinder, rounded, circle, entity), line styles, markers, and group separation.</span>
      </div>
      <div id="flow-shapes-mount" style="height:380px;"></div>
    `;
    const laidOutShapes = autoLayoutFlowGraph(
      SHAPES_NODES,
      SHAPES_EDGES,
      { direction: 'LR', groupGap: 56 },
      SHAPES_GROUPS
    );
    const shapesMount = document.getElementById('flow-shapes-mount')!;
    const shapesStatus = document.getElementById('flow-shapes-status')!;
    const shapesFlow = new PallattuFlow(shapesMount, {
      nodes: laidOutShapes.nodes,
      edges: SHAPES_EDGES,
      groups: SHAPES_GROUPS,
      direction: 'LR',
      theme: currentTheme(),
      snapToGrid: true,
      gridSize: 16,
      showMinimap: true,
      onChange: (ev) => {
        shapesStatus.textContent = `Shapes canvas (${ev.action}): ${ev.nodes.length} nodes, ${ev.edges.length} edges.`;
      },
    });
    shapesFlow.fitView();
    allFlows.push(shapesFlow);

    document.getElementById('btn-flow-shapes-reset')?.addEventListener('click', () => {
      const fresh = autoLayoutFlowGraph(
        SHAPES_NODES,
        SHAPES_EDGES,
        { direction: 'LR', groupGap: 56 },
        SHAPES_GROUPS
      );
      shapesFlow.update({ nodes: fresh.nodes, edges: SHAPES_EDGES, groups: SHAPES_GROUPS });
      shapesFlow.fitView();
      shapesStatus.textContent = 'Re-applied group-aware layout across all 8 shapes.';
    });
  }

  // 3. Dedicated Dual-Format Diagram Pages (Flowchart, State Machine, ER Schema)
  mountDualFormatFlowCard(
    {
      hostId: 'standalone-flow-dsl-flowchart',
      key: 'flowchart',
      label: 'Flowchart Diagram',
      kind: 'flow',
      initialDsl: FLOWCHART_DSL,
    },
    allFlows
  );
  mountDualFormatFlowCard(
    {
      hostId: 'standalone-flow-dsl-state',
      key: 'state',
      label: 'State Machine Diagram',
      kind: 'state',
      initialDsl: STATE_DSL,
    },
    allFlows
  );
  mountDualFormatFlowCard(
    {
      hostId: 'standalone-flow-dsl-er',
      key: 'er',
      label: 'ER Schema Diagram',
      kind: 'er',
      initialDsl: ER_DSL,
    },
    allFlows
  );
  mountDualFormatFlowCard(
    {
      hostId: 'standalone-flow-class',
      key: 'class',
      label: 'Class Diagram',
      kind: 'class',
      initialDsl: CLASS_DSL,
    },
    allFlows
  );
  mountDualFormatFlowCard(
    {
      hostId: 'standalone-flow-architecture',
      key: 'architecture',
      label: 'System Architecture',
      kind: 'architecture',
      initialDsl: ARCHITECTURE_DSL,
    },
    allFlows
  );
  mountDualFormatFlowCard(
    {
      hostId: 'standalone-flow-mindmap',
      key: 'mindmap',
      label: 'Mindmap Tree',
      kind: 'mindmap',
      initialDsl: MINDMAP_DSL,
    },
    allFlows
  );
  mountDualFormatFlowCard(
    {
      hostId: 'standalone-flow-sequence',
      key: 'sequence',
      label: 'Sequence Diagram',
      kind: 'sequence',
      initialDsl: SEQUENCE_DSL,
    },
    allFlows
  );
  mountDualFormatFlowCard(
    {
      hostId: 'standalone-flow-swimlane',
      key: 'swimlane',
      label: 'Swimlane Process',
      kind: 'swimlane',
      initialDsl: SWIMLANE_DSL,
    },
    allFlows
  );
  mountDualFormatFlowCard(
    {
      hostId: 'standalone-flow-orgchart',
      key: 'orgchart',
      label: 'Org Chart',
      kind: 'orgchart',
      initialDsl: ORGCHART_DSL,
    },
    allFlows
  );
  mountDualFormatFlowCard(
    {
      hostId: 'standalone-flow-gitgraph',
      key: 'gitgraph',
      label: 'Git Branch Graph',
      kind: 'gitgraph',
      initialDsl: GITGRAPH_DSL,
    },
    allFlows
  );
  mountDualFormatFlowCard(
    {
      hostId: 'standalone-flow-timeline',
      key: 'timeline',
      label: 'Timeline Roadmap',
      kind: 'timeline',
      initialDsl: TIMELINE_DSL,
    },
    allFlows
  );
  mountDualFormatFlowCard(
    {
      hostId: 'standalone-flow-journey',
      key: 'journey',
      label: 'User Journey Map',
      kind: 'journey',
      initialDsl: JOURNEY_DSL,
    },
    allFlows
  );
  mountDualFormatFlowCard(
    {
      hostId: 'standalone-flow-c4',
      key: 'c4',
      label: 'C4 Architecture',
      kind: 'c4',
      initialDsl: C4_DSL,
    },
    allFlows
  );
  mountDualFormatFlowCard(
    {
      hostId: 'standalone-flow-deploy',
      key: 'deploy',
      label: 'Cloud & K8s Deploy',
      kind: 'deploy',
      initialDsl: DEPLOY_DSL,
    },
    allFlows
  );
  mountDualFormatFlowCard(
    {
      hostId: 'standalone-flow-packet',
      key: 'packet',
      label: 'Packet Bit-Field',
      kind: 'packet',
      initialDsl: PACKET_DSL,
    },
    allFlows
  );
  mountDualFormatFlowCard(
    {
      hostId: 'standalone-flow-bpmn',
      key: 'bpmn',
      label: 'BPMN 2.0 Process',
      kind: 'bpmn',
      initialDsl: BPMN_DSL,
    },
    allFlows
  );
  mountDualFormatFlowCard(
    {
      hostId: 'standalone-flow-req',
      key: 'req',
      label: 'Requirement & Block',
      kind: 'req',
      initialDsl: REQ_DSL,
    },
    allFlows
  );
  mountDualFormatFlowCard(
    {
      hostId: 'standalone-flow-quadrant',
      key: 'quadrant',
      label: 'Quadrant Matrix',
      kind: 'quadrant',
      initialDsl: QUADRANT_DSL,
    },
    allFlows
  );
  mountDualFormatFlowCard(
    {
      hostId: 'standalone-flow-usecase',
      key: 'usecase',
      label: 'UML Use-Case',
      kind: 'usecase',
      initialDsl: USECASE_DSL,
    },
    allFlows
  );
  mountMarkdownFlowCard(markdownThemeCallbacks);

  // 4. <pallattu-flow> Web Component
  registerPallattuFlowElement();
  wcHost.innerHTML = `
    <div style="display:flex;gap:8px;align-items:center;margin-bottom:10px;">
      <span id="flow-wc-status" style="font-size:12px;color:var(--text-muted);">Listening for pf-select, pf-change, pf-connect, and pf-viewport events.</span>
    </div>
    <pallattu-flow id="demo-pallattu-flow-el" direction="LR" show-minimap="true" style="height:280px;"></pallattu-flow>
  `;

  const wcEl = document.getElementById('demo-pallattu-flow-el') as PallattuFlowElement | null;
  const wcStatus = document.getElementById('flow-wc-status')!;
  if (wcEl) {
    wcEl.options = {
      nodes: DEMO_NODES.slice(0, 3),
      edges: DEMO_EDGES,
      groups: DEMO_GROUPS.slice(0, 1),
      direction: 'LR',
      theme: currentTheme(),
    };
    wcEl.addEventListener('pf-change', (e) => {
      const detail = (e as CustomEvent<{ action: string; affectedIds: string[] }>).detail;
      wcStatus.textContent = `pf-change: ${detail.action} (${detail.affectedIds.join(', ')})`;
    });
    wcEl.addEventListener('pf-connect', (e) => {
      const detail = (e as CustomEvent<{ edge: { id: string } }>).detail;
      wcStatus.textContent = `pf-connect: ${detail.edge.id}`;
    });
  }

  if (typeof MutationObserver !== 'undefined') {
    const obs = new MutationObserver(() => {
      const theme = currentTheme();
      for (const instance of allFlows) {
        instance.update({ theme });
      }
      for (const refreshMarkdown of markdownThemeCallbacks) {
        refreshMarkdown();
      }
      if (wcEl) {
        wcEl.setAttribute('theme', theme);
      }
    });
    obs.observe(document.body, { attributes: true, attributeFilter: ['class'] });
  }
}
