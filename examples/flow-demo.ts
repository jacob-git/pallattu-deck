import {
  PallattuFlow,
  registerPallattuFlowElement,
  type FlowEdge,
  type FlowGroup,
  type FlowLayoutDirection,
  type FlowNode,
  type PallattuFlowElement,
} from '@pallattu/flow';
import {
  FlowDslError,
  parseFlowDsl,
  serializeFlowDsl,
} from '@pallattu/flow/dsl';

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

const DSL_PRESETS: Array<{ id: string; label: string; dsl: string }> = [
  {
    id: 'flowchart',
    label: 'Approval Flowchart',
    dsl: `flow LR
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
gate ==>|standard| done`,
  },
  {
    id: 'state',
    label: 'Order State Machine',
    dsl: `state LR
state "Draft Cart" as draft
state "Pending Review" as review
[*] --> draft : create
draft --> review : submit
review --> paid : approve
review -.-> draft : request_changes
paid --> [*]`,
  },
  {
    id: 'er',
    label: 'Analytics ER Schema',
    dsl: `er LR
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
invoices ||--o| payments : settles`,
  },
];

export function initStandaloneFlow(): void {
  if (initialized) return;
  const host = document.getElementById('standalone-flow-canvas');
  const wcHost = document.getElementById('standalone-flow-wc');
  const dslHost = document.getElementById('standalone-flow-dsl');
  if (!host || !wcHost) return;
  initialized = true;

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

  document.getElementById('btn-flow-reset')?.addEventListener('click', () => {
    flow.update({ nodes: DEMO_NODES, edges: DEMO_EDGES, groups: DEMO_GROUPS });
    flow.fitView();
    statusEl.textContent = 'Reset flow graph to baseline.';
  });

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

  let dslFlow: PallattuFlow | null = null;
  if (dslHost) {
    const initialPreset = DSL_PRESETS[0]!;
    const currentTheme = (): 'light' | 'dark' =>
      document.body.classList.contains('dark') ? 'dark' : 'light';

    dslHost.innerHTML = `
      <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;justify-content:space-between;margin-bottom:10px;">
        <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
          ${DSL_PRESETS.map(
            (p, idx) =>
              `<button type="button" class="demo-btn" data-dsl-preset="${p.id}" aria-pressed="${idx === 0 ? 'true' : 'false'}">${p.label}</button>`
          ).join('')}
        </div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
          <button type="button" class="demo-btn" id="btn-flow-dsl-sync">Sync Canvas to DSL</button>
        </div>
      </div>
      <div style="display:grid;grid-template-columns:minmax(260px,1fr) minmax(320px,1.65fr);gap:12px;align-items:stretch;">
        <div style="display:flex;flex-direction:column;gap:8px;">
          <label for="flow-dsl-input" style="font-size:12px;font-weight:600;color:var(--text);">Declarative Flow DSL (@pallattu/flow/dsl)</label>
          <textarea id="flow-dsl-input" spellcheck="false" style="flex:1;min-height:280px;width:100%;padding:10px;border:1px solid var(--border-strong);border-radius:8px;background:var(--bg-elevated);color:var(--text);font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace;font-size:12px;line-height:1.5;resize:vertical;"></textarea>
          <div id="flow-dsl-status" role="status" aria-live="polite" style="font-size:12px;padding:6px 10px;border-radius:6px;border:1px solid var(--border);background:var(--bg-subtle);color:var(--text);"></div>
        </div>
        <div id="flow-dsl-canvas" style="min-height:360px;"></div>
      </div>
    `;

    const textarea = document.getElementById('flow-dsl-input') as HTMLTextAreaElement;
    const dslStatus = document.getElementById('flow-dsl-status')!;
    const dslMount = document.getElementById('flow-dsl-canvas')!;
    const syncBtn = document.getElementById('btn-flow-dsl-sync')!;

    textarea.value = initialPreset.dsl;
    const initialParsed = parseFlowDsl(initialPreset.dsl);
    let activeDirection: FlowLayoutDirection = initialParsed.config.direction ?? 'LR';

    dslFlow = new PallattuFlow(dslMount, {
      nodes: initialParsed.config.nodes,
      edges: initialParsed.config.edges,
      groups: initialParsed.config.groups ?? [],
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
    dslStatus.textContent = `Parsed ${initialParsed.kind} diagram: ${initialParsed.config.nodes.length} nodes, ${initialParsed.config.edges.length} edges.`;

    const applyDslSource = (sourceText: string): void => {
      try {
        const parsed = parseFlowDsl(sourceText);
        activeDirection = parsed.config.direction ?? 'LR';
        dslFlow?.update({
          nodes: parsed.config.nodes,
          edges: parsed.config.edges,
          groups: parsed.config.groups ?? [],
          direction: activeDirection,
          theme: currentTheme(),
        });
        dslFlow?.fitView();
        dslStatus.style.color = 'var(--text)';
        dslStatus.textContent = `Parsed ${parsed.kind} diagram: ${parsed.config.nodes.length} nodes, ${parsed.config.edges.length} edges.`;
      } catch (err) {
        const isDark = document.body.classList.contains('dark');
        dslStatus.style.color = isDark ? '#fca5a5' : '#b91c1c';
        dslStatus.textContent = err instanceof FlowDslError ? err.message : String(err);
      }
    };

    textarea.addEventListener('input', () => {
      applyDslSource(textarea.value);
    });

    const presetButtons = dslHost.querySelectorAll<HTMLButtonElement>('[data-dsl-preset]');
    presetButtons.forEach((btn) => {
      btn.addEventListener('click', () => {
        const presetId = btn.dataset.dslPreset;
        const preset = DSL_PRESETS.find((p) => p.id === presetId);
        if (!preset) return;
        presetButtons.forEach((b) => b.setAttribute('aria-pressed', b === btn ? 'true' : 'false'));
        textarea.value = preset.dsl;
        applyDslSource(preset.dsl);
      });
    });

    syncBtn.addEventListener('click', () => {
      if (!dslFlow) return;
      const st = dslFlow.getState();
      const dslOut = serializeFlowDsl({
        schemaVersion: 1,
        direction: activeDirection,
        nodes: st.nodes,
        edges: st.edges,
        groups: st.groups,
      });
      textarea.value = dslOut;
      dslStatus.style.color = 'var(--text)';
      dslStatus.textContent = `Serialized ${st.nodes.length} nodes and ${st.edges.length} edges to Flow DSL.`;
    });

    if (typeof MutationObserver !== 'undefined') {
      const obs = new MutationObserver(() => {
        const theme = currentTheme();
        flow.update({ theme });
        dslFlow?.update({ theme });
      });
      obs.observe(document.body, { attributes: true, attributeFilter: ['class'] });
    }
  }
}
