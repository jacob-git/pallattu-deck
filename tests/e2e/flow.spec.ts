import { expect, test, type Locator } from '@playwright/test';

const FLOW_URL = 'http://127.0.0.1:4179/flow-only.html';

async function expectContrastAtLeast(locator: Locator, minRatio = 4.5): Promise<void> {
  await expect
    .poll(
      () =>
        locator.evaluate((el) => {
          const parseColor = (raw: string): [number, number, number, number] => {
            const m = raw.match(/rgba?\(([^)]+)\)/);
            if (!m) return [0, 0, 0, 0];
            const parts = m[1]!.split(',').map((p) => Number.parseFloat(p.trim()));
            return [parts[0] ?? 0, parts[1] ?? 0, parts[2] ?? 0, parts[3] ?? 1];
          };
          const compositeOver = (
            fg: [number, number, number, number],
            bg: [number, number, number]
          ): [number, number, number] => {
            const a = fg[3];
            return [
              fg[0] * a + bg[0] * (1 - a),
              fg[1] * a + bg[1] * (1 - a),
              fg[2] * a + bg[2] * (1 - a),
            ];
          };
          const luminance = ([r, g, b]: [number, number, number]): number => {
            const ch = [r, g, b].map((v) => {
              const s = v / 255;
              return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
            });
            return 0.2126 * ch[0]! + 0.7152 * ch[1]! + 0.0722 * ch[2]!;
          };

          const isDark =
            document.documentElement.getAttribute('data-theme') === 'dark' ||
            document.body.getAttribute('data-theme') === 'dark';
          let bg: [number, number, number] = isDark ? [15, 23, 42] : [255, 255, 255];
          const chain: Element[] = [];
          for (let cur: Element | null = el; cur; cur = cur.parentElement) {
            chain.push(cur);
          }
          chain.reverse();
          for (const node of chain) {
            const parsed = parseColor(getComputedStyle(node).backgroundColor);
            if (parsed[3] > 0) bg = compositeOver(parsed, bg);
          }

          const fgRaw = parseColor(getComputedStyle(el).color);
          const fg =
            fgRaw[3] < 1
              ? compositeOver(fgRaw, bg)
              : ([fgRaw[0], fgRaw[1], fgRaw[2]] as [number, number, number]);
          const l1 = luminance(fg);
          const l2 = luminance(bg);
          return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
        }),
      { timeout: 2000 }
    )
    .toBeGreaterThanOrEqual(minRatio);
}

test.describe('Standalone PallattuFlow E2E & WCAG 2.2 AA (@pallattu/flow)', () => {
  test('renders canvas, supports drag + alignment guides, port connections, marquee, minimap, keyboard & SVG export', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.goto(FLOW_URL);
    const host = page.locator('#mount');
    await host.locator('.pf-root').waitFor();

    const metrics0 = JSON.parse((await page.locator('#metrics').textContent()) || '{}');
    expect(metrics0.hasStudioCss).toBe(false);
    expect(metrics0.nodes).toHaveLength(4);
    expect(metrics0.edges).toHaveLength(1);

    await expect(host.locator('.pf-node')).toHaveCount(4);
    await expect(host.locator('.pf-edge-group')).toHaveCount(1);
    await expect(host.locator('.pf-group')).toHaveCount(1);
    await expect(host.locator('.pf-minimap svg')).toBeVisible();

    // Drag node n4 horizontally near n3? Better: drag n4 vertically toward y=80 (within 6px) or drag n1 toward y=230 to trigger guide with n4
    const n4Card = host.locator('.pf-node[data-node-id="n4"]');
    await n4Card.click();
    // Locked node shouldn't move on drag
    const n4Box = (await n4Card.boundingBox())!;
    await page.mouse.move(n4Box.x + 40, n4Box.y + 30);
    await page.mouse.down();
    await page.mouse.move(n4Box.x + 120, n4Box.y + 30, { steps: 4 });
    await page.mouse.up();
    const afterLockedAttempt = JSON.parse((await page.locator('#metrics').textContent()) || '{}');
    expect(afterLockedAttempt.nodes.find((n: { id: string }) => n.id === 'n4').x).toBe(300);

    // Drag n3 horizontally so its X aligns cleanly near 580 and vertically to y=230 (matching locked n4 y=230!)
    const n3Card = host.locator('.pf-node[data-node-id="n3"]');
    const n3Box = (await n3Card.boundingBox())!;
    await page.mouse.move(n3Box.x + 40, n3Box.y + 30);
    await page.mouse.down();
    await page.mouse.move(n3Box.x + 40, n3Box.y + 30 + 148, { steps: 6 });
    await expect(host.locator('.pf-guide-line[data-guide-orientation="horizontal"]')).toHaveCount(1);
    await page.mouse.up();

    const afterMove = JSON.parse((await page.locator('#metrics').textContent()) || '{}');
    const n3Moved = afterMove.nodes.find((n: { id: string }) => n.id === 'n3');
    expect(n3Moved.y).toBe(230); // aligned & snapped to n4.y!
    expect(afterMove.canUndo).toBe(true);

    // Undo move via toolbar button -> back to y=80
    await host.locator('button[data-action="undo"]').click();
    const afterUndo = JSON.parse((await page.locator('#metrics').textContent()) || '{}');
    expect(afterUndo.nodes.find((n: { id: string }) => n.id === 'n3').y).toBe(80);
    expect(afterUndo.canRedo).toBe(true);

    // Redo move
    await host.locator('button[data-action="redo"]').click();
    const afterRedo = JSON.parse((await page.locator('#metrics').textContent()) || '{}');
    expect(afterRedo.nodes.find((n: { id: string }) => n.id === 'n3').y).toBe(230);
    await host.locator('button[data-action="undo"]').click(); // restore clean layout

    // Drag from n2 out-table port -> n3 in-table port (compatible!)
    const srcOutPort = host.locator('.pf-port[data-node-id="n2"][data-port-id="out-table"]');
    const tgtInPort = host.locator('.pf-port[data-node-id="n3"][data-port-id="in-table"]');
    const tgtInvalidPort = host.locator('.pf-port[data-node-id="n3"][data-port-id="in-config"]');

    const srcBox = (await srcOutPort.boundingBox())!;
    const tgtBox = (await tgtInPort.boundingBox())!;
    const badBox = (await tgtInvalidPort.boundingBox())!;

    await page.mouse.move(srcBox.x + srcBox.width / 2, srcBox.y + srcBox.height / 2);
    await page.mouse.down();
    await page.mouse.move(badBox.x + badBox.width / 2, badBox.y + badBox.height / 2, { steps: 5 });
    await expect(tgtInvalidPort).toHaveAttribute('data-port-candidate', 'invalid');
    await expect(tgtInPort).toHaveAttribute('data-port-candidate', 'valid');
    await page.mouse.up();

    // Connection should NOT have been created on incompatible port
    const afterBadConnect = JSON.parse((await page.locator('#metrics').textContent()) || '{}');
    expect(afterBadConnect.edges).toHaveLength(1);
    await expect(host.locator('.pf-sr-only')).toContainText('Cannot connect ports');

    // Now drag from n2 out-table -> n3 in-table (compatible)
    await page.mouse.move(srcBox.x + srcBox.width / 2, srcBox.y + srcBox.height / 2);
    await page.mouse.down();
    await page.mouse.move((srcBox.x + tgtBox.x) / 2, srcBox.y + 30, { steps: 3 });
    await expect(host.locator('.pf-draft-edge')).toBeVisible();
    await expect(host.locator('.pf-draft-edge')).toHaveAttribute('data-valid', 'true');
    await page.mouse.move(tgtBox.x + tgtBox.width / 2, tgtBox.y + tgtBox.height / 2, { steps: 4 });
    await page.mouse.up();

    const afterGoodConnect = JSON.parse((await page.locator('#metrics').textContent()) || '{}');
    expect(afterGoodConnect.edges).toHaveLength(2);
    await expect(host.locator('.pf-edge-group')).toHaveCount(2);

    // Shift+drag marquee box select over n1 and n2
    const vpBox = (await host.locator('.pf-viewport').boundingBox())!;
    await page.keyboard.down('Shift');
    await page.mouse.move(vpBox.x + 20, vpBox.y + 40);
    await page.mouse.down();
    await page.mouse.move(vpBox.x + 520, vpBox.y + 190, { steps: 5 });
    await page.mouse.up();
    await page.keyboard.up('Shift');

    const afterMarquee = JSON.parse((await page.locator('#metrics').textContent()) || '{}');
    expect(afterMarquee.selectedNodeIds).toContain('n1');
    expect(afterMarquee.selectedNodeIds).toContain('n2');

    // Keyboard nudge (ArrowRight) moves both selected unlocked nodes cleanly
    await host.locator('.pf-node[data-node-id="n1"]').click();
    await page.keyboard.press('ArrowRight');
    const afterNudge = JSON.parse((await page.locator('#metrics').textContent()) || '{}');
    expect(afterNudge.nodes.find((n: { id: string }) => n.id === 'n1').x).toBeGreaterThan(40);

    // Delete newly selected edge then undo
    await page.locator('.pf-edge-hit').nth(1).click({ force: true });
    await page.keyboard.press('Delete');
    await expect(host.locator('.pf-edge-group')).toHaveCount(1);
    await page.keyboard.press('Control+z');
    await expect(host.locator('.pf-edge-group')).toHaveCount(2);

    // Zoom in, minimap click, fit view
    await host.locator('button[data-action="zoom-in"]').click();
    const afterZoomIn = JSON.parse((await page.locator('#metrics').textContent()) || '{}');
    expect(afterZoomIn.viewport.zoom).toBeGreaterThan(1);

    const mmBox = (await host.locator('.pf-minimap').boundingBox())!;
    await page.mouse.click(mmBox.x + mmBox.width * 0.25, mmBox.y + mmBox.height * 0.25);
    await host.locator('button[data-action="fit-view"]').click();

    // Standalone SVG export
    await page.locator('#btn-export').click();
    const svgText = await page.locator('#svg-preview').textContent();
    expect(svgText).toContain('<svg xmlns="http://www.w3.org/2000/svg"');
    expect(svgText).toContain('CSV Source');

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('passes WCAG 2.2 AA contrast in light & dark themes, RTL, and clean remounts', async ({ page }) => {
    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });

    await page.goto(FLOW_URL);
    const host = page.locator('#mount');
    await host.locator('.pf-root').waitFor();

    // Light theme WCAG contrast checks >= 4.5:1
    await expectContrastAtLeast(host.locator('.pf-btn').first());
    await expectContrastAtLeast(host.locator('.pf-node-title').first());
    await expectContrastAtLeast(host.locator('.pf-node-type').first());
    await expectContrastAtLeast(host.locator('.pf-group-label').first());

    // Dark theme WCAG contrast checks >= 4.5:1
    await page.locator('#btn-theme').click();
    await expect(host.locator('.pf-root')).toHaveAttribute('data-theme', 'dark');
    await expectContrastAtLeast(host.locator('.pf-btn').first());
    await expectContrastAtLeast(host.locator('.pf-node-title').first());
    await expectContrastAtLeast(host.locator('.pf-node-type').first());
    await expectContrastAtLeast(host.locator('.pf-group-label').first());

    // RTL check
    await page.locator('#btn-rtl').click();
    await expect(host.locator('.pf-root')).toHaveAttribute('dir', 'rtl');

    // 3x mount/destroy leak check
    await page.locator('#btn-remount').click();
    await expect(host.locator('.pf-root')).toHaveCount(1);
    const metricsRemount = JSON.parse((await page.locator('#metrics').textContent()) || '{}');
    expect(metricsRemount.remountCycles).toBe(3);

    // <pallattu-flow> Web Component mounts, handles keyboard nudge (pf-change) and preserves state across reconnect
    const wcHost = page.locator('#flow-wc');
    await expect(wcHost.locator('.pf-root')).toHaveCount(1);
    const wcNode1 = wcHost.locator('.pf-node[data-node-id="wn1"]');
    await wcNode1.click();
    await page.keyboard.press('ArrowRight');
    const wcBefore = JSON.parse((await page.locator('#wc-metrics').textContent()) || '{}');
    expect(wcBefore.wcMounted).toBe(true);
    expect(wcBefore.wcEvents).toBeGreaterThanOrEqual(1);

    await page.locator('#btn-wc-reconnect').click();
    const wcAfter = JSON.parse((await page.locator('#wc-metrics').textContent()) || '{}');
    expect(wcAfter.wcMounted).toBe(true);
    expect(wcAfter.wcReconnectX).toBeGreaterThan(40);

    expect(consoleErrors).toEqual([]);
  });

  test('supports keyboard and click-to-connect port workflows with compatibility checks and Escape cancel', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });

    await page.goto('http://127.0.0.1:4173/');
    await page.evaluate(async () => {
      const { PallattuFlow } = await import('/packages/flow/src/index.ts');
      const host = document.createElement('div');
      host.id = 'flow-kbd-connect-host';
      host.style.cssText = 'position:fixed;inset:0;width:760px;height:420px;background:#fff;z-index:10000;';
      document.body.innerHTML = '';
      document.body.appendChild(host);

      const flow = new PallattuFlow(host, {
        nodes: [
          {
            id: 'n1',
            label: 'Source',
            x: 40,
            y: 80,
            ports: [{ id: 'out-table', direction: 'out', dataType: 'table', label: 'Table Out' }],
          },
          {
            id: 'n2',
            label: 'Bad Target',
            x: 280,
            y: 40,
            ports: [{ id: 'in-num', direction: 'in', dataType: 'number', label: 'Num In' }],
          },
          {
            id: 'n3',
            label: 'Good Target',
            x: 280,
            y: 200,
            ports: [{ id: 'in-table', direction: 'in', dataType: 'table', label: 'Table In' }],
          },
        ],
        edges: [],
      });
      (window as unknown as Record<string, unknown>).__flowKbd = flow;
    });

    const host = page.locator('#flow-kbd-connect-host');
    const outPort = host.locator('.pf-port[data-node-id="n1"][data-port-id="out-table"]');
    const badInPort = host.locator('.pf-port[data-node-id="n2"][data-port-id="in-num"]');
    const goodInPort = host.locator('.pf-port[data-node-id="n3"][data-port-id="in-table"]');

    // 1. Keyboard start + Escape cancel
    await outPort.focus();
    await page.keyboard.press('Enter');
    await expect(outPort).toHaveAttribute('aria-pressed', 'true');
    await expect(goodInPort).toHaveAttribute('data-port-candidate', 'valid');
    await expect(badInPort).toHaveAttribute('data-port-candidate', 'invalid');
    await page.keyboard.press('Escape');
    await expect(outPort).toHaveAttribute('aria-pressed', 'false');

    // 2. Keyboard incompatible rejection
    await outPort.focus();
    await page.keyboard.press(' ');
    await badInPort.focus();
    await page.keyboard.press('Enter');
    await expect(host.locator('.pf-edge-group')).toHaveCount(0);
    await expect(host.locator('[aria-live="polite"]')).toContainText('Cannot connect ports');
    await expect(host.locator('[aria-live="polite"]')).toContainText('dataType mismatch');

    // 3. Click-to-connect valid edge without dragging
    await outPort.click();
    await expect(outPort).toHaveAttribute('aria-pressed', 'true');
    await goodInPort.click();
    await expect(host.locator('.pf-edge-group')).toHaveCount(1);

    expect(consoleErrors).toEqual([]);
  });

  test('renders diagram shapes, edge markers, and group-aware layout across light and dark themes', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });

    await page.goto('http://127.0.0.1:4173/');
    const svgCheck = await page.evaluate(async () => {
      const { PallattuFlow } = await import('/packages/flow/src/index.ts');
      const { parseFlowDsl } = await import('/packages/flow/src/dsl.ts');

      const parsed = parseFlowDsl(`
        er LR
        group core "Core" {
          entity customers "Customers" {
            PK id uuid
            UK email string
            bio text?
          }
          entity orders "Orders" {
            PK id uuid
            FK customer_id uuid
          }
        }
        group ops "Ops" {
          start([Webhook])::trigger
          gate{Valid?}
          db[(Archive)]
        }
        customers ||--o{ orders : places
        start --> gate -.-> db
      `);

      const host = document.createElement('div');
      host.id = 'flow-shapes-host';
      host.style.cssText = 'position:fixed;inset:0;width:960px;height:520px;background:#fff;z-index:10000;';
      document.body.innerHTML = '';
      document.body.appendChild(host);

      const flow = new PallattuFlow(host, {
        nodes: parsed.config.nodes,
        edges: parsed.config.edges,
        groups: parsed.config.groups,
        direction: parsed.config.direction,
        theme: 'light',
      });
      flow.fitView();
      (window as unknown as Record<string, unknown>).__flowShapes = flow;
      return {
        svg: flow.exportSvg(),
        groupBounds: parsed.layout?.groupBounds ?? [],
      };
    });

    expect(svgCheck.groupBounds).toHaveLength(2);
    const [g1, g2] = svgCheck.groupBounds;
    const groupsOverlap =
      g1.x < g2.x + g2.width &&
      g2.x < g1.x + g1.width &&
      g1.y < g2.y + g2.height &&
      g2.y < g1.y + g1.height;
    expect(groupsOverlap).toBe(false);

    expect(svgCheck.svg).toContain('<polygon');
    expect(svgCheck.svg).toContain('<ellipse');
    expect(svgCheck.svg).toContain('PK  id');
    expect(svgCheck.svg).toContain('id="pf-marker-zeroOrMany"');

    const host = page.locator('#flow-shapes-host');
    await expect(host.locator('.pf-node[data-shape="entity"]')).toHaveCount(2);
    await expect(host.locator('.pf-node[data-shape="diamond"]')).toHaveCount(1);
    await expect(host.locator('.pf-node[data-shape="cylinder"]')).toHaveCount(1);
    await expect(host.locator('.pf-node[data-shape="stadium"]')).toHaveCount(1);
    await expect(host.locator('.pf-edge-group[data-line-style="dashed"]')).toHaveCount(1);
    await expect(host.locator('.pf-edge-group[data-marker-end="zeroOrMany"]')).toHaveCount(1);

    await expectContrastAtLeast(host.locator('.pf-node[data-shape="entity"] .pf-entity-name').first(), 4.5);
    await expectContrastAtLeast(host.locator('.pf-node[data-shape="diamond"] .pf-node-title').first(), 4.5);

    // Switch to dark theme and re-verify contrast
    await page.evaluate(() => {
      document.documentElement.setAttribute('data-theme', 'dark');
      const flow = (window as unknown as Record<string, { update: (o: { theme: string }) => void }>).__flowShapes;
      flow.update({ theme: 'dark' });
    });
    await expectContrastAtLeast(host.locator('.pf-node[data-shape="entity"] .pf-entity-name').first(), 4.5);
    await expectContrastAtLeast(host.locator('.pf-node[data-shape="diamond"] .pf-node-title').first(), 4.5);

    expect(consoleErrors).toEqual([]);
  });

  test('renders dedicated Flow example pages (shapes, flowchart DSL, state DSL, ER DSL) and split API docs', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => pageErrors.push(err.message));

    // 1. Dedicated Diagram Shapes & Edge Markers page
    await page.goto('http://127.0.0.1:4173/#example/standalone-flow-shapes');
    const shapesCard = page.locator('#standalone-flow-shapes');
    await shapesCard.locator('#flow-shapes-mount .pf-root').waitFor();
    for (const shape of ['stadium', 'rect', 'diamond', 'hexagon', 'cylinder', 'rounded', 'circle', 'entity']) {
      await expect(shapesCard.locator(`.pf-node[data-shape="${shape}"]`)).toHaveCount(1);
    }
    await expect(shapesCard.locator('.pf-edge-group[data-line-style="dashed"]')).toHaveCount(1);
    await expect(shapesCard.locator('.pf-edge-group[data-line-style="dotted"]')).toHaveCount(1);
    await expect(shapesCard.locator('.pf-edge-group[data-stroke-width="thick"]')).toHaveCount(1);

    // 2. Dedicated Flowchart Diagram page with Flow DSL | JSON tabs on one action row
    await page.goto('http://127.0.0.1:4173/#example/standalone-flow-dsl-flowchart');
    const flowchartCard = page.locator('#standalone-flow-dsl-flowchart');
    await flowchartCard.locator('#flow-dsl-canvas-flowchart .pf-root').waitFor();
    await expect(flowchartCard.locator('.pf-node[data-shape="diamond"]')).toHaveCount(1);
    await expect(flowchartCard.locator('.pf-node[data-shape="cylinder"]')).toHaveCount(1);

    const rowBoxes = await Promise.all([
      flowchartCard.locator('#btn-flow-tab-dsl-flowchart').boundingBox(),
      flowchartCard.locator('#btn-flow-tab-json-flowchart').boundingBox(),
      flowchartCard.locator('#flow-dsl-label-flowchart').boundingBox(),
      flowchartCard.locator('#btn-flow-dsl-reset-flowchart').boundingBox(),
      flowchartCard.locator('#btn-flow-dsl-sync-flowchart').boundingBox(),
      flowchartCard.locator('button[data-doc="flow-dsl-api"]').boundingBox(),
    ]);
    const tabCenterY = rowBoxes[0]!.y + rowBoxes[0]!.height / 2;
    for (const box of rowBoxes) {
      expect(box).not.toBeNull();
      expect(Math.abs(box!.y + box!.height / 2 - tabCenterY)).toBeLessThanOrEqual(2);
    }
    const flowTextareaBox = await flowchartCard.locator('#flow-dsl-input-flowchart').boundingBox();
    const flowCanvasBox = await flowchartCard.locator('#flow-dsl-canvas-flowchart .pf-root').boundingBox();
    expect(Math.abs(flowTextareaBox!.y - flowCanvasBox!.y)).toBeLessThanOrEqual(2);

    const flowRoot = flowchartCard.locator('#flow-dsl-canvas-flowchart .pf-root');
    const mmBtn = flowRoot.locator('button[data-action="toggle-minimap"]');
    await expect(mmBtn).toHaveAttribute('aria-pressed', 'true');
    await expect(flowRoot.locator('.pf-minimap')).toBeVisible();
    await mmBtn.click();
    await expect(mmBtn).toHaveAttribute('aria-pressed', 'false');
    await expect(flowRoot.locator('.pf-minimap')).toBeHidden();
    await expect(flowRoot.locator('[aria-live="polite"]')).toContainText('Minimap hidden');
    await mmBtn.click();
    await expect(mmBtn).toHaveAttribute('aria-pressed', 'true');
    await expect(flowRoot.locator('.pf-minimap')).toBeVisible();
    await expect(flowRoot.locator('[aria-live="polite"]')).toContainText('Minimap shown');

    const flowInput = flowchartCard.locator('#flow-dsl-input-flowchart');
    await flowInput.fill('flow TB\na([Start]) --> b{Ready?}\nb -->|yes| c((Done))');
    await expect(flowchartCard.locator('.pf-node')).toHaveCount(3);
    await expect(flowchartCard.locator('#flow-dsl-status-flowchart')).toContainText(
      'Parsed flow diagram: 3 nodes, 2 edges'
    );

    // Switch to JSON tab, verify schemaVersion 1, edit JSON live, and switch back to Flow DSL
    await flowchartCard.locator('#btn-flow-tab-json-flowchart').click();
    const jsonVal = await flowInput.inputValue();
    expect(jsonVal).toContain('"schemaVersion": 1');
    const parsedJson = JSON.parse(jsonVal) as {
      schemaVersion: number;
      direction: string;
      nodes: Array<{ id: string; label: string }>;
      edges: unknown[];
    };
    parsedJson.nodes[1]!.label = 'Approved?';
    await flowInput.fill(JSON.stringify(parsedJson, null, 2));
    await expect(flowchartCard.locator('#flow-dsl-status-flowchart')).toContainText('Parsed JSON config');
    await expect(flowchartCard.locator('.pf-node[data-node-id="b"] .pf-node-title')).toHaveText('Approved?');

    // Invalid JSON shows validation error cleanly
    await flowInput.fill('{bad json');
    await expect(flowchartCard.locator('#flow-dsl-status-flowchart')).toContainText('Failed to parse flow config JSON');

    // Restore valid JSON, switch back to Flow DSL tab, and verify round-trip label
    await flowInput.fill(JSON.stringify(parsedJson, null, 2));
    await flowchartCard.locator('#btn-flow-tab-dsl-flowchart').click();
    const syncedDsl = await flowInput.inputValue();
    expect(syncedDsl).toContain('flow TB');
    expect(syncedDsl).toContain('b{Approved?}');

    await flowchartCard.locator('#btn-flow-dsl-sync-flowchart').click();
    await expect(flowchartCard.locator('#flow-dsl-status-flowchart')).toContainText('Synced 3 nodes');

    await flowInput.fill('flow LR\nbad[Unclosed');
    await expect(flowchartCard.locator('#flow-dsl-status-flowchart')).toContainText('Line 2:');

    // 3. Dedicated State Machine Diagram page
    await page.goto('http://127.0.0.1:4173/#example/standalone-flow-dsl-state');
    const stateCard = page.locator('#standalone-flow-dsl-state');
    await stateCard.locator('#flow-dsl-canvas-state .pf-root').waitFor();
    await expect(stateCard.locator('.pf-node[data-shape="circle"]')).toHaveCount(2);
    await expect(stateCard.locator('#flow-dsl-status-state')).toContainText('Parsed state diagram');

    // 4. Dedicated ER Schema Diagram page + dark theme contrast
    await page.goto('http://127.0.0.1:4173/#example/standalone-flow-dsl-er');
    const erCard = page.locator('#standalone-flow-dsl-er');
    await erCard.locator('#flow-dsl-canvas-er .pf-root').waitFor();
    await expect(erCard.locator('.pf-node[data-shape="entity"]')).toHaveCount(3);
    await expect(erCard.locator('#flow-dsl-status-er')).toContainText('Parsed er diagram');

    await page.locator('#btn-toggle-theme').click();
    await expect(erCard.locator('#flow-dsl-canvas-er .pf-root')).toHaveAttribute('data-theme', 'dark');
    await expectContrastAtLeast(
      erCard.locator('#flow-dsl-canvas-er .pf-node[data-shape="entity"] .pf-entity-name').first(),
      4.5
    );

    // 5. Dedicated Class Diagram page (stereotypes, members, UML markers, dark contrast)
    await page.goto('http://127.0.0.1:4173/#example/standalone-flow-class');
    const classCard = page.locator('#standalone-flow-class');
    await classCard.locator('#flow-dsl-canvas-class .pf-root').waitFor();
    await expect(classCard.locator('.pf-node[data-shape="class"]')).toHaveCount(4);
    await expect(classCard.locator('.pf-class-stereotype').first()).toContainText('<<');
    await expect(classCard.locator('.pf-class-member[data-static="true"]')).toHaveCount(1);
    await expect(classCard.locator('.pf-edge-group[data-marker-start="openTriangle"]')).toHaveCount(1);
    await expect(classCard.locator('.pf-edge-group[data-marker-end="openTriangle"]')).toHaveCount(1);
    await expect(classCard.locator('.pf-edge-group[data-marker-start="diamond"]')).toHaveCount(1);
    await expectContrastAtLeast(
      classCard.locator('.pf-node[data-shape="class"] .pf-class-member-name').first(),
      4.5
    );

    // 6. Dedicated System Architecture page (subtitles & groups)
    await page.goto('http://127.0.0.1:4173/#example/standalone-flow-architecture');
    const archCard = page.locator('#standalone-flow-architecture');
    await archCard.locator('#flow-dsl-canvas-architecture .pf-root').waitFor();
    await expect(archCard.locator('.pf-group')).toHaveCount(2);
    await expect(archCard.locator('.pf-node-subtitle')).toHaveCount(4);
    await expect(archCard.locator('#flow-dsl-status-architecture')).toContainText('Parsed architecture diagram');

    // 7. Dedicated Mindmap Tree page (DSL & JSON round-trip)
    await page.goto('http://127.0.0.1:4173/#example/standalone-flow-mindmap');
    const mindCard = page.locator('#standalone-flow-mindmap');
    await mindCard.locator('#flow-dsl-canvas-mindmap .pf-root').waitFor();
    await expect(mindCard.locator('.pf-node')).toHaveCount(9);
    await expect(mindCard.locator('.pf-edge-group[data-marker-end="none"]')).toHaveCount(8);
    await mindCard.locator('#btn-flow-tab-json-mindmap').click();
    expect(await mindCard.locator('#flow-dsl-input-mindmap').inputValue()).toContain('"schemaVersion": 1');

    // 8. Dedicated Sequence Diagram page + Fullscreen toggle & Escape exit + dark contrast
    await page.goto('http://127.0.0.1:4173/#example/standalone-flow-sequence');
    const seqCard = page.locator('#standalone-flow-sequence');
    const seqRoot = seqCard.locator('#flow-dsl-canvas-sequence .pf-root');
    await seqRoot.waitFor();
    await expect(seqCard.locator('[data-seq-participant]')).toHaveCount(4);
    await expect(seqCard.locator('[data-seq-activation]')).toHaveCount(3);
    await expect(seqCard.locator('[data-seq-frame]')).toHaveCount(2);
    await expect(seqCard.locator('[data-seq-note]')).toHaveCount(1);
    await expect(seqCard.locator('[data-seq-message]')).toHaveCount(8);
    await expect(seqCard.locator('#flow-dsl-status-sequence')).toContainText('4 participants, 8 messages');

    const seqTextFill = await seqCard
      .locator('[data-seq-participant="gateway"] text')
      .last()
      .evaluate((el) => getComputedStyle(el).fill);
    expect(seqTextFill).not.toBe('rgb(15, 23, 42)');

    const fsBtn = seqRoot.locator('button[data-action="toggle-fullscreen"]');
    await expect(fsBtn).toHaveAttribute('aria-pressed', 'false');
    await fsBtn.click();
    await expect(seqRoot).toHaveAttribute('data-fullscreen', 'true');
    await expect(fsBtn).toHaveAttribute('aria-pressed', 'true');
    await expect(seqRoot.locator('[aria-live="polite"]')).toContainText('Entered fullscreen mode');
    const fsBox = await seqRoot.boundingBox();
    const viewport = page.viewportSize()!;
    expect(fsBox!.width).toBeGreaterThan(viewport.width * 0.9);
    expect(fsBox!.height).toBeGreaterThan(viewport.height * 0.85);
    await page.keyboard.press('Escape');
    await expect(seqRoot).toHaveAttribute('data-fullscreen', 'false');
    await expect(fsBtn).toHaveAttribute('aria-pressed', 'false');

    await seqCard.locator('#btn-flow-tab-json-sequence').click();
    expect(await seqCard.locator('#flow-dsl-input-sequence').inputValue()).toContain('"sequence"');

    const seqRowBoxes = await Promise.all([
      seqCard.locator('#btn-flow-tab-dsl-sequence').boundingBox(),
      seqCard.locator('#btn-flow-tab-json-sequence').boundingBox(),
      seqCard.locator('#flow-dsl-label-sequence').boundingBox(),
      seqCard.locator('#btn-flow-dsl-reset-sequence').boundingBox(),
      seqCard.locator('#btn-flow-dsl-sync-sequence').boundingBox(),
      seqCard.locator('button[data-doc="flow-sequence-swimlane-api"]').boundingBox(),
    ]);
    const seqTabCenterY = seqRowBoxes[0]!.y + seqRowBoxes[0]!.height / 2;
    for (const box of seqRowBoxes) {
      expect(box).not.toBeNull();
      expect(Math.abs(box!.y + box!.height / 2 - seqTabCenterY)).toBeLessThanOrEqual(2);
    }
    const seqTextareaBox = await seqCard.locator('#flow-dsl-input-sequence').boundingBox();
    const seqCanvasBox = await seqCard.locator('#flow-dsl-canvas-sequence .pf-root').boundingBox();
    expect(Math.abs(seqTextareaBox!.y - seqCanvasBox!.y)).toBeLessThanOrEqual(2);
    await seqCard.locator('button[data-doc="flow-sequence-swimlane-api"]').click();
    await expect(page.locator('#docs-content-root')).toContainText('Fullscreen Canvas Mode');

    // 9. Dedicated Swimlane Process page
    await page.goto('http://127.0.0.1:4173/#example/standalone-flow-swimlane');
    const swimCard = page.locator('#standalone-flow-swimlane');
    await swimCard.locator('#flow-dsl-canvas-swimlane .pf-root').waitFor();
    await expect(swimCard.locator('.pf-group[data-lane="true"]')).toHaveCount(3);
    await expectContrastAtLeast(swimCard.locator('.pf-group[data-lane="true"] .pf-group-label').first(), 4.5);
    await swimCard.locator('#btn-flow-tab-json-swimlane').click();
    expect(await swimCard.locator('#flow-dsl-input-swimlane').inputValue()).toContain('"layoutMode": "swimlane"');

    // 10. Dedicated Org Chart page
    await page.goto('http://127.0.0.1:4173/#example/standalone-flow-orgchart');
    const orgCard = page.locator('#standalone-flow-orgchart');
    await orgCard.locator('#flow-dsl-canvas-orgchart .pf-root').waitFor();
    await expect(orgCard.locator('.pf-node')).toHaveCount(7);
    await expect(orgCard.locator('.pf-node-subtitle')).toHaveCount(7);
    await orgCard.locator('#btn-flow-tab-json-orgchart').click();
    expect(await orgCard.locator('#flow-dsl-input-orgchart').inputValue()).toContain('"direction": "TB"');

    // 10b. Dedicated Git Branch Graph page + dark SVG contrast + toolbar/top alignment
    await page.goto('http://127.0.0.1:4173/#example/standalone-flow-gitgraph');
    const gitCard = page.locator('#standalone-flow-gitgraph');
    await gitCard.locator('#flow-dsl-canvas-gitgraph .pf-root').waitFor();
    await expect(gitCard.locator('[data-git-branch]')).toHaveCount(4);
    await expect(gitCard.locator('[data-git-commit]')).toHaveCount(7);
    await expect(gitCard.locator('[data-git-tag]')).toHaveCount(4);
    await expect(gitCard.locator('[data-git-edge-kind="merge"]')).toHaveCount(2);
    await expect(gitCard.locator('[data-git-edge-kind="cherry-pick"]')).toHaveCount(1);
    await expect(gitCard.locator('#flow-dsl-status-gitgraph')).toContainText('4 branches, 7 commits');
    const gitTextFill = await gitCard
      .locator('[data-git-branch="main"] text')
      .evaluate((el) => getComputedStyle(el).fill);
    expect(gitTextFill).not.toBe('rgb(15, 23, 42)');
    const gitTextareaBox = await gitCard.locator('#flow-dsl-input-gitgraph').boundingBox();
    const gitCanvasBox = await gitCard.locator('#flow-dsl-canvas-gitgraph .pf-root').boundingBox();
    expect(Math.abs(gitTextareaBox!.y - gitCanvasBox!.y)).toBeLessThanOrEqual(2);
    await gitCard.locator('#btn-flow-tab-json-gitgraph').click();
    expect(await gitCard.locator('#flow-dsl-input-gitgraph').inputValue()).toContain('"gitGraph"');

    // 10c. Dedicated Timeline Roadmap page + dark SVG contrast + top alignment
    await page.goto('http://127.0.0.1:4173/#example/standalone-flow-timeline');
    const tlCard = page.locator('#standalone-flow-timeline');
    await tlCard.locator('#flow-dsl-canvas-timeline .pf-root').waitFor();
    await expect(tlCard.locator('[data-tl-section]')).toHaveCount(2);
    await expect(tlCard.locator('[data-tl-period]')).toHaveCount(4);
    await expect(tlCard.locator('[data-tl-event]')).toHaveCount(8);
    await expect(tlCard.locator('#flow-dsl-status-timeline')).toContainText('2 sections, 4 periods');
    const tlTextFill = await tlCard
      .locator('[data-tl-event] text')
      .first()
      .evaluate((el) => getComputedStyle(el).fill);
    expect(tlTextFill).not.toBe('rgb(15, 23, 42)');
    const tlTextareaBox = await tlCard.locator('#flow-dsl-input-timeline').boundingBox();
    const tlCanvasBox = await tlCard.locator('#flow-dsl-canvas-timeline .pf-root').boundingBox();
    expect(Math.abs(tlTextareaBox!.y - tlCanvasBox!.y)).toBeLessThanOrEqual(2);
    await tlCard.locator('#btn-flow-tab-json-timeline').click();
    expect(await tlCard.locator('#flow-dsl-input-timeline').inputValue()).toContain('"timeline"');

    // 10d. Dedicated User Journey Map page + dark SVG contrast + top alignment
    await page.goto('http://127.0.0.1:4173/#example/standalone-flow-journey');
    const jrCard = page.locator('#standalone-flow-journey');
    await jrCard.locator('#flow-dsl-canvas-journey .pf-root').waitFor();
    await expect(jrCard.locator('[data-jr-section]')).toHaveCount(3);
    await expect(jrCard.locator('[data-jr-task]')).toHaveCount(5);
    await expect(jrCard.locator('[data-jr-actor]')).toHaveCount(3);
    await expect(jrCard.locator('[data-jr-score="5"]')).toHaveCount(2);
    await expect(jrCard.locator('#flow-dsl-status-journey')).toContainText('3 stages, 5 steps');
    const jrTextFill = await jrCard
      .locator('[data-jr-task] text')
      .first()
      .evaluate((el) => getComputedStyle(el).fill);
    expect(jrTextFill).not.toBe('rgb(15, 23, 42)');
    const jrTextareaBox = await jrCard.locator('#flow-dsl-input-journey').boundingBox();
    const jrCanvasBox = await jrCard.locator('#flow-dsl-canvas-journey .pf-root').boundingBox();
    expect(Math.abs(jrTextareaBox!.y - jrCanvasBox!.y)).toBeLessThanOrEqual(2);
    await jrCard.locator('#btn-flow-tab-json-journey').click();
    expect(await jrCard.locator('#flow-dsl-input-journey').inputValue()).toContain('"journey"');

    // 10e. Dedicated C4 Architecture page + dark contrast + top alignment
    await page.goto('http://127.0.0.1:4173/#example/standalone-flow-c4');
    const c4Card = page.locator('#standalone-flow-c4');
    await c4Card.locator('#flow-dsl-canvas-c4 .pf-root').waitFor();
    await expect(c4Card.locator('.pf-group')).toHaveCount(1);
    await expect(c4Card.locator('.pf-node[data-shape="stadium"]')).toHaveCount(1);
    await expect(c4Card.locator('.pf-node[data-shape="cylinder"]')).toHaveCount(1);
    await expect(c4Card.locator('.pf-node[data-shape="hexagon"]')).toHaveCount(1);
    await expect(c4Card.locator('.pf-node-subtitle')).toHaveCount(6);
    await expect(c4Card.locator('#flow-dsl-status-c4')).toContainText('6 nodes, 5 edges');
    const c4TitleColor = await c4Card
      .locator('.pf-node-title')
      .first()
      .evaluate((el) => getComputedStyle(el).color);
    expect(c4TitleColor).not.toBe('rgb(15, 23, 42)');
    const c4TextareaBox = await c4Card.locator('#flow-dsl-input-c4').boundingBox();
    const c4CanvasBox = await c4Card.locator('#flow-dsl-canvas-c4 .pf-root').boundingBox();
    expect(Math.abs(c4TextareaBox!.y - c4CanvasBox!.y)).toBeLessThanOrEqual(2);
    const firstToolbarBtnBox = await c4Card.locator('.pf-toolbar button').first().boundingBox();
    const lastToolbarBtnBox = await c4Card.locator('.pf-toolbar button').last().boundingBox();
    expect(Math.abs(firstToolbarBtnBox!.y - lastToolbarBtnBox!.y)).toBeLessThanOrEqual(2);
    await c4Card.locator('#btn-flow-tab-json-c4').click();
    expect(await c4Card.locator('#flow-dsl-input-c4').inputValue()).toContain('"container_db"');

    // 10f. Dedicated Cloud & K8s Deploy page + SVG icons + dark contrast + single-row toolbar
    await page.goto('http://127.0.0.1:4173/#example/standalone-flow-deploy');
    const deployCard = page.locator('#standalone-flow-deploy');
    await deployCard.locator('#flow-dsl-canvas-deploy .pf-root').waitFor();
    await expect(deployCard.locator('.pf-group')).toHaveCount(2);
    await expect(deployCard.locator('.pf-node-icon')).toHaveCount(10);
    await expect(deployCard.locator('.pf-node[data-icon="pod"]')).toHaveCount(1);
    await expect(deployCard.locator('.pf-node[data-icon="db"]')).toHaveCount(1);
    await expect(deployCard.locator('.pf-node[data-icon="firewall"]')).toHaveCount(1);
    await expect(deployCard.locator('#flow-dsl-status-deploy')).toContainText('10 nodes, 9 edges');
    const deployTitleColor = await deployCard
      .locator('.pf-node-title')
      .first()
      .evaluate((el) => getComputedStyle(el).color);
    expect(deployTitleColor).not.toBe('rgb(15, 23, 42)');
    const deployTextareaBox = await deployCard.locator('#flow-dsl-input-deploy').boundingBox();
    const deployCanvasBox = await deployCard.locator('#flow-dsl-canvas-deploy .pf-root').boundingBox();
    expect(Math.abs(deployTextareaBox!.y - deployCanvasBox!.y)).toBeLessThanOrEqual(2);
    const deployBtnFirst = await deployCard.locator('.pf-toolbar button').first().boundingBox();
    const deployBtnLast = await deployCard.locator('.pf-toolbar button').last().boundingBox();
    expect(Math.abs(deployBtnFirst!.y - deployBtnLast!.y)).toBeLessThanOrEqual(2);
    await deployCard.locator('#btn-flow-tab-json-deploy').click();
    expect(await deployCard.locator('#flow-dsl-input-deploy').inputValue()).toContain('"icon": "pod"');

    // 10g. Dedicated Packet Bit-Field page + dark contrast + single-row toolbar
    await page.goto('http://127.0.0.1:4173/#example/standalone-flow-packet');
    const pktCard = page.locator('#standalone-flow-packet');
    await pktCard.locator('#flow-dsl-canvas-packet .pf-root').waitFor();
    await expect(pktCard.locator('[data-pkt-bit-ruler="true"]')).toHaveCount(1);
    await expect(pktCard.locator('[data-pkt-field]')).toHaveCount(17);
    await expect(pktCard.locator('[data-pkt-row]')).toHaveCount(5);
    await expect(pktCard.locator('#flow-dsl-status-packet')).toContainText('17 fields, 160 bits');
    const pktTextFill = await pktCard
      .locator('[data-pkt-field] .pf-pkt-label')
      .first()
      .evaluate((el) => getComputedStyle(el).fill);
    expect(pktTextFill).not.toBe('rgb(15, 23, 42)');
    const pktTextareaBox = await pktCard.locator('#flow-dsl-input-packet').boundingBox();
    const pktCanvasBox = await pktCard.locator('#flow-dsl-canvas-packet .pf-root').boundingBox();
    expect(Math.abs(pktTextareaBox!.y - pktCanvasBox!.y)).toBeLessThanOrEqual(2);
    const pktBtnFirst = await pktCard.locator('.pf-toolbar button').first().boundingBox();
    const pktBtnLast = await pktCard.locator('.pf-toolbar button').last().boundingBox();
    expect(Math.abs(pktBtnFirst!.y - pktBtnLast!.y)).toBeLessThanOrEqual(2);
    await pktCard.locator('#btn-flow-tab-json-packet').click();
    expect(await pktCard.locator('#flow-dsl-input-packet').inputValue()).toContain('"packet"');

    // 10h. Dedicated BPMN 2.0 Process page + rings + dark contrast + single-row toolbar
    await page.goto('http://127.0.0.1:4173/#example/standalone-flow-bpmn');
    const bpmnCard = page.locator('#standalone-flow-bpmn');
    await bpmnCard.locator('#flow-dsl-canvas-bpmn .pf-root').waitFor();
    await expect(bpmnCard.locator('.pf-group')).toHaveCount(2);
    await expect(bpmnCard.locator('.pf-bpmn-inner-ring')).toHaveCount(1);
    await expect(bpmnCard.locator('.pf-node[data-bpmn="start_event"]')).toHaveCount(1);
    await expect(bpmnCard.locator('.pf-node[data-bpmn="end_event"]')).toHaveCount(1);
    await expect(bpmnCard.locator('.pf-node[data-bpmn="xor_gateway"]')).toHaveCount(1);
    await expect(bpmnCard.locator('#flow-dsl-status-bpmn')).toContainText('7 nodes, 6 edges');
    const bpmnTitleColor = await bpmnCard
      .locator('.pf-node-title')
      .first()
      .evaluate((el) => getComputedStyle(el).color);
    expect(bpmnTitleColor).not.toBe('rgb(15, 23, 42)');
    const bpmnTextareaBox = await bpmnCard.locator('#flow-dsl-input-bpmn').boundingBox();
    const bpmnCanvasBox = await bpmnCard.locator('#flow-dsl-canvas-bpmn .pf-root').boundingBox();
    expect(Math.abs(bpmnTextareaBox!.y - bpmnCanvasBox!.y)).toBeLessThanOrEqual(2);
    const bpmnBtnFirst = await bpmnCard.locator('.pf-toolbar button').first().boundingBox();
    const bpmnBtnLast = await bpmnCard.locator('.pf-toolbar button').last().boundingBox();
    expect(Math.abs(bpmnBtnFirst!.y - bpmnBtnLast!.y)).toBeLessThanOrEqual(2);
    await bpmnCard.locator('#btn-flow-tab-json-bpmn').click();
    expect(await bpmnCard.locator('#flow-dsl-input-bpmn').inputValue()).toContain('"start_event"');

    // 10i. Dedicated Requirement & Block Traceability page + dark contrast + single-row toolbar
    await page.goto('http://127.0.0.1:4173/#example/standalone-flow-req');
    const reqCard = page.locator('#standalone-flow-req');
    await reqCard.locator('#flow-dsl-canvas-req .pf-root').waitFor();
    await expect(reqCard.locator('.pf-group')).toHaveCount(1);
    await expect(reqCard.locator('.pf-class-stereotype')).toHaveCount(4);
    await expect(reqCard.locator('#flow-dsl-status-req')).toContainText('4 nodes, 4 edges');
    const reqTitleColor = await reqCard
      .locator('.pf-node-title')
      .first()
      .evaluate((el) => getComputedStyle(el).color);
    expect(reqTitleColor).not.toBe('rgb(15, 23, 42)');
    const reqTextareaBox = await reqCard.locator('#flow-dsl-input-req').boundingBox();
    const reqCanvasBox = await reqCard.locator('#flow-dsl-canvas-req .pf-root').boundingBox();
    expect(Math.abs(reqTextareaBox!.y - reqCanvasBox!.y)).toBeLessThanOrEqual(2);
    const reqBtnFirst = await reqCard.locator('.pf-toolbar button').first().boundingBox();
    const reqBtnLast = await reqCard.locator('.pf-toolbar button').last().boundingBox();
    expect(Math.abs(reqBtnFirst!.y - reqBtnLast!.y)).toBeLessThanOrEqual(2);
    await reqCard.locator('#btn-flow-tab-json-req').click();
    expect(await reqCard.locator('#flow-dsl-input-req').inputValue()).toContain('"functionalRequirement"');

    // 10j. Dedicated Quadrant Matrix page + dark contrast + single-row toolbar
    await page.goto('http://127.0.0.1:4173/#example/standalone-flow-quadrant');
    const qdCard = page.locator('#standalone-flow-quadrant');
    await qdCard.locator('#flow-dsl-canvas-quadrant .pf-root').waitFor();
    await expect(qdCard.locator('[data-quad-cell]')).toHaveCount(4);
    await expect(qdCard.locator('[data-quad-point]')).toHaveCount(6);
    await expect(qdCard.locator('#flow-dsl-status-quadrant')).toContainText('6 plotted items');
    const qdTextFill = await qdCard
      .locator('.pf-quad-point-label')
      .first()
      .evaluate((el) => getComputedStyle(el).fill);
    expect(qdTextFill).not.toBe('rgb(15, 23, 42)');
    const qdTextareaBox = await qdCard.locator('#flow-dsl-input-quadrant').boundingBox();
    const qdCanvasBox = await qdCard.locator('#flow-dsl-canvas-quadrant .pf-root').boundingBox();
    expect(Math.abs(qdTextareaBox!.y - qdCanvasBox!.y)).toBeLessThanOrEqual(2);
    const qdBtnFirst = await qdCard.locator('.pf-toolbar button').first().boundingBox();
    const qdBtnLast = await qdCard.locator('.pf-toolbar button').last().boundingBox();
    expect(Math.abs(qdBtnFirst!.y - qdBtnLast!.y)).toBeLessThanOrEqual(2);
    await qdCard.locator('#btn-flow-tab-json-quadrant').click();
    expect(await qdCard.locator('#flow-dsl-input-quadrant').inputValue()).toContain('"quadrant"');

    // 10k. Dedicated UML Use-Case page + actor icons + dark contrast + single-row toolbar
    await page.goto('http://127.0.0.1:4173/#example/standalone-flow-usecase');
    const ucCard = page.locator('#standalone-flow-usecase');
    await ucCard.locator('#flow-dsl-canvas-usecase .pf-root').waitFor();
    await expect(ucCard.locator('.pf-group')).toHaveCount(1);
    await expect(ucCard.locator('.pf-node[data-icon="actor"]')).toHaveCount(2);
    await expect(ucCard.locator('.pf-node[data-shape="stadium"]')).toHaveCount(5);
    await expect(ucCard.locator('#flow-dsl-status-usecase')).toContainText('7 nodes, 6 edges');
    const ucTitleColor = await ucCard
      .locator('.pf-node-title')
      .first()
      .evaluate((el) => getComputedStyle(el).color);
    expect(ucTitleColor).not.toBe('rgb(15, 23, 42)');
    const ucTextareaBox = await ucCard.locator('#flow-dsl-input-usecase').boundingBox();
    const ucCanvasBox = await ucCard.locator('#flow-dsl-canvas-usecase .pf-root').boundingBox();
    expect(Math.abs(ucTextareaBox!.y - ucCanvasBox!.y)).toBeLessThanOrEqual(2);
    const ucBtnFirst = await ucCard.locator('.pf-toolbar button').first().boundingBox();
    const ucBtnLast = await ucCard.locator('.pf-toolbar button').last().boundingBox();
    expect(Math.abs(ucBtnFirst!.y - ucBtnLast!.y)).toBeLessThanOrEqual(2);
    await ucCard.locator('#btn-flow-tab-json-usecase').click();
    expect(await ucCard.locator('#flow-dsl-input-usecase').inputValue()).toContain('"uc_actor"');

    // 10l. Dedicated Markdown Embedding page (Static SVG + Interactive Canvas + dark contrast)
    await page.goto('http://127.0.0.1:4173/#example/standalone-flow-markdown');
    const mdCard = page.locator('#standalone-flow-markdown');
    await mdCard.locator('.pf-md-diagram svg').first().waitFor();
    await expect(mdCard.locator('.pf-md-diagram svg')).toHaveCount(2);
    await expect(mdCard.locator('#flow-md-preview code.language-ts')).toHaveCount(1);
    await expect(mdCard.locator('#flow-md-status')).toContainText('Hydrated 2 diagrams (static SVG)');
    await mdCard.locator('#btn-flow-md-interactive').click();
    await mdCard.locator('.pf-md-interactive .pf-root').first().waitFor();
    await expect(mdCard.locator('.pf-md-interactive .pf-root')).toHaveCount(2);
    await expect(mdCard.locator('#flow-md-status')).toContainText('Hydrated 2 diagrams (interactive canvas)');
    const mdNodeTitleColor = await mdCard
      .locator('.pf-md-interactive .pf-node-title')
      .first()
      .evaluate((el) => getComputedStyle(el).color);
    expect(mdNodeTitleColor).not.toBe('rgb(15, 23, 42)');
    await expect(mdCard.locator('.pf-md-interactive').first().locator('.pf-toolbar button').first()).toBeVisible();
    const mdBtnYs = await mdCard
      .locator('.pf-md-interactive')
      .first()
      .locator('.pf-toolbar button')
      .evaluateAll((buttons) => buttons.map((b) => b.getBoundingClientRect().y));
    expect(mdBtnYs.length).toBeGreaterThanOrEqual(4);
    expect(Math.abs(mdBtnYs[0]! - mdBtnYs[mdBtnYs.length - 1]!)).toBeLessThanOrEqual(2);

    // 11. Split Flow API documentation sidebar entries
    const flowSidebar = page.locator('.sidebar-product-panel[data-sidebar-product="flow"]');
    await flowSidebar.locator('button[data-doc="flow-shapes-edges-api"]').click();
    await expect(page.locator('#docs-content-root h2')).toHaveText('Diagram Shapes & Edge Markers');
    await flowSidebar.locator('button[data-doc="flow-dsl-api"]').click();
    await expect(page.locator('#docs-content-root')).toContainText('Two-Way Text & Visual Diagram Authoring');
    await flowSidebar.locator('button[data-doc="flow-sequence-swimlane-api"]').click();
    await expect(page.locator('#docs-content-root')).toContainText('Fullscreen Canvas Mode');
    await flowSidebar.locator('button[data-doc="flow-gitgraph-api"]').click();
    await expect(page.locator('#docs-content-root')).toContainText('layoutGitGraph');
    await flowSidebar.locator('button[data-doc="flow-timeline-api"]').click();
    await expect(page.locator('#docs-content-root')).toContainText('layoutTimelineDiagram');
    await flowSidebar.locator('button[data-doc="flow-journey-api"]').click();
    await expect(page.locator('#docs-content-root')).toContainText('layoutJourneyDiagram');
    await flowSidebar.locator('button[data-doc="flow-c4-api"]').click();
    await expect(page.locator('#docs-content-root')).toContainText('system_boundary');
    await flowSidebar.locator('button[data-doc="flow-deploy-api"]').click();
    await expect(page.locator('#docs-content-root')).toContainText('FlowNodeIcon');
    await flowSidebar.locator('button[data-doc="flow-packet-api"]').click();
    await expect(page.locator('#docs-content-root')).toContainText('layoutPacketDiagram');
    await flowSidebar.locator('button[data-doc="flow-bpmn-api"]').click();
    await expect(page.locator('#docs-content-root')).toContainText('xor_gateway');
    await flowSidebar.locator('button[data-doc="flow-req-api"]').click();
    await expect(page.locator('#docs-content-root')).toContainText('verifymethod');
    await flowSidebar.locator('button[data-doc="flow-quadrant-api"]').click();
    await expect(page.locator('#docs-content-root')).toContainText('layoutQuadrantDiagram');
    await flowSidebar.locator('button[data-doc="flow-usecase-api"]').click();
    await expect(page.locator('#docs-content-root')).toContainText('generalizes');
    await flowSidebar.locator('button[data-doc="flow-markdown-api"]').click();
    const mdDocs = page.locator('#docs-content-root');
    await expect(mdDocs).toContainText('renderFlowBlockToSvg');
    await expect(mdDocs).toContainText('renderFlowBlocks');
    await expect(mdDocs).toContainText('remarkPallattuFlow');
    await expect(mdDocs).toContainText('markdownItPallattuFlow');
    await flowSidebar.locator('button[data-doc="flow-ui-wc-api"]').click();
    const wcDocs = page.locator('#docs-content-root');
    await expect(wcDocs).toContainText('showMinimap');
    await expect(wcDocs).toContainText('toggleMinimap');
    await expect(wcDocs).toContainText('snapToGrid');
    await expect(wcDocs).toContainText('show-fullscreen');

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
