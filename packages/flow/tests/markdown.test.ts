import { describe, expect, it } from 'vitest';
import {
  DEFAULT_FLOW_FENCE_LANGUAGES,
  isFlowFenceLanguage,
  markdownItPallattuFlow,
  parseFlowBlock,
  parseFlowFenceMeta,
  remarkPallattuFlow,
  renderFlowBlockToHtml,
  renderFlowBlockToSvg,
  renderFlowBlocks,
  type MarkdownItLike,
  type RemarkMdastNode,
} from '../src/markdown.js';
import { FlowConfigError } from '../src/index.js';

describe('@pallattu/flow/markdown', () => {
  it('recognizes default flow fence languages and parses fence metadata', () => {
    expect(DEFAULT_FLOW_FENCE_LANGUAGES).toEqual([
      'pallattu-flow',
      'pflow',
      'pallattu-flow-json',
    ]);
    expect(isFlowFenceLanguage('pallattu-flow')).toBe(true);
    expect(isFlowFenceLanguage('PFLOW theme=dark')).toBe(true);
    expect(isFlowFenceLanguage('pallattu-flow-json')).toBe(true);
    expect(isFlowFenceLanguage('ts')).toBe(false);
    expect(isFlowFenceLanguage('json')).toBe(false);
    expect(isFlowFenceLanguage('')).toBe(false);
    expect(isFlowFenceLanguage('custom-flow', ['custom-flow'])).toBe(true);

    expect(
      parseFlowFenceMeta('pallattu-flow', 'theme=dark direction=TD height=440 title="Order Flow" interactive')
    ).toEqual({
      language: 'pallattu-flow',
      theme: 'dark',
      direction: 'TB',
      height: 440,
      title: 'Order Flow',
      mode: 'interactive',
    });

    expect(parseFlowFenceMeta('pallattu-flow-json height=40')).toEqual({
      language: 'pallattu-flow-json',
      format: 'json',
      height: 160,
    });

    expect(parseFlowFenceMeta('pflow height=9999 mode=web-component')).toEqual({
      language: 'pflow',
      height: 2400,
      mode: 'web-component',
    });
  });

  it('auto-detects DSL vs JSON in parseFlowBlock across diagram families and applies JSON auto-layout when unpositioned', () => {
    const flowDsl = parseFlowBlock('flow LR\na([Start]) --> b{Check}');
    expect(flowDsl.format).toBe('dsl');
    expect(flowDsl.kind).toBe('flow');
    expect(flowDsl.config.nodes).toHaveLength(2);

    const seqDsl = parseFlowBlock('sequence\nactor user\nservice api\nuser ->> api: Fetch');
    expect(seqDsl.format).toBe('dsl');
    expect(seqDsl.kind).toBe('sequence');
    expect(seqDsl.config.sequence?.messages).toHaveLength(1);

    const pktDsl = parseFlowBlock('packet\ntitle Frame\n0-15: "Src Port"\n+16: "Dst Port"');
    expect(pktDsl.format).toBe('dsl');
    expect(pktDsl.kind).toBe('packet');
    expect(pktDsl.config.packet?.fields).toHaveLength(2);

    const qdDsl = parseFlowBlock(
      'quadrant\ntitle Priorities\nx-axis Low --> High\ny-axis Low --> High\nquadrant-1 Do\nquadrant-2 Plan\nquadrant-3 Defer\nquadrant-4 Drop\nAlpha: [0.8, 0.9]'
    );
    expect(qdDsl.format).toBe('dsl');
    expect(qdDsl.kind).toBe('quadrant');
    expect(qdDsl.config.quadrant?.points).toHaveLength(1);

    const unpositionedJson = JSON.stringify({
      schemaVersion: 1,
      direction: 'LR',
      nodes: [
        { id: 'n1', label: 'Source', x: 0, y: 0 },
        { id: 'n2', label: 'Sink', x: 0, y: 0 },
      ],
      edges: [{ id: 'e1', sourceNodeId: 'n1', targetNodeId: 'n2' }],
    });
    const parsedJson = parseFlowBlock(unpositionedJson);
    expect(parsedJson.format).toBe('json');
    expect(parsedJson.kind).toBe('json');
    expect(parsedJson.config.nodes[1]!.x).toBeGreaterThan(parsedJson.config.nodes[0]!.x);

    const positionedJson = JSON.stringify({
      schemaVersion: 1,
      direction: 'LR',
      nodes: [
        { id: 'n1', label: 'Pinned A', x: 120, y: 55 },
        { id: 'n2', label: 'Pinned B', x: 420, y: 185 },
      ],
      edges: [{ id: 'e1', sourceNodeId: 'n1', targetNodeId: 'n2' }],
    });
    const parsedPinned = parseFlowBlock(positionedJson);
    expect(parsedPinned.config.nodes[0]).toMatchObject({ x: 120, y: 55 });
    expect(parsedPinned.config.nodes[1]).toMatchObject({ x: 420, y: 185 });
  });

  it('renders SVG markup headlessly in light and dark themes across DSL and JSON', () => {
    const flowSvg = renderFlowBlockToSvg('flow LR\ningest([Ingest]) --> store[(Warehouse)]', {
      theme: 'light',
      title: 'Pipeline',
    });
    expect(flowSvg).toContain('<svg');
    expect(flowSvg).toContain('Ingest');
    expect(flowSvg).toContain('Warehouse');

    const darkSeqSvg = renderFlowBlockToSvg(
      'sequence\nparticipant web\nparticipant api\nweb ->> api: Query',
      { theme: 'dark' }
    );
    expect(darkSeqSvg).toContain('<svg');
    expect(darkSeqSvg).toContain('Query');

    const jsonQuadrantSvg = renderFlowBlockToSvg(
      JSON.stringify({
        schemaVersion: 1,
        nodes: [],
        edges: [],
        quadrant: {
          title: 'Impact vs Effort',
          quadrants: ['Quick Wins', 'Big Bets', 'Fill Ins', 'Defer'],
          points: [{ id: 'p1', label: 'Caching', x: 0.75, y: 0.85 }],
        },
      }),
      { theme: 'dark' }
    );
    expect(jsonQuadrantSvg).toContain('<svg');
    expect(jsonQuadrantSvg).toContain('Caching');
  });

  it('renders HTML figures, web-component tags with script breakout escaping, and safe error fallbacks', () => {
    const figureHtml = renderFlowBlockToHtml('usecase LR\nactor(u, "User")\nusecase(login, "Sign In")\nuses(u, login)', {
      theme: 'light',
      className: 'doc-flow',
    });
    expect(figureHtml).toContain('<figure class="pf-md-diagram doc-flow"');
    expect(figureHtml).toContain('data-pallattu-flow-rendered="true"');
    expect(figureHtml).toContain('data-pf-md-kind="usecase"');
    expect(figureHtml).toContain('<svg');

    const wcHtml = renderFlowBlockToHtml(
      JSON.stringify({
        schemaVersion: 1,
        nodes: [{ id: 'n1', label: '</script><img src=x onerror=alert(1)>', x: 20, y: 20 }],
        edges: [],
      }),
      { mode: 'web-component', theme: 'dark', height: 420 }
    );
    expect(wcHtml).toContain('<pallattu-flow class="pf-md-wc" theme="dark"');
    expect(wcHtml).toContain('height:420px;');
    expect(wcHtml).toContain('<script type="application/json">');
    expect(wcHtml).toContain('<\\/script>');
    expect(wcHtml).not.toContain('</script><img');

    const errorHtml = renderFlowBlockToHtml('{"schemaVersion": 99, "bad": "<script>alert(1)</script>"}', {
      className: 'custom-err',
    });
    expect(errorHtml).toContain('role="alert"');
    expect(errorHtml).toContain('pf-md-error custom-err');
    expect(errorHtml).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(errorHtml).not.toContain('<script>alert(1)</script>');

    expect(() =>
      renderFlowBlockToHtml('{"schemaVersion": 99}', { onError: 'throw' })
    ).toThrow(FlowConfigError);
  });

  it('transforms MDAST trees with remarkPallattuFlow while preserving non-flow blocks', () => {
    const tree: RemarkMdastNode = {
      type: 'root',
      children: [
        { type: 'heading', children: [{ type: 'text', value: 'Architecture' }] },
        {
          type: 'blockquote',
          children: [
            {
              type: 'code',
              lang: 'pallattu-flow',
              meta: 'theme=dark title="Auth"',
              value: 'flow LR\nclient([Client]) --> auth[Auth Service]',
            },
          ],
        },
        {
          type: 'code',
          lang: 'pflow',
          meta: 'interactive height=360',
          value: 'gitgraph LR\ncommit id: "init"\nbranch feat\ncommit id: "f1"',
        },
        {
          type: 'code',
          lang: 'typescript',
          meta: null,
          value: 'const x: number = 1;',
        },
      ],
    };

    const transform = remarkPallattuFlow({ theme: 'light' });
    transform(tree);

    const quotedCode = tree.children![1]!.children![0]!;
    expect(quotedCode.type).toBe('html');
    expect(quotedCode.lang).toBeUndefined();
    expect(quotedCode.meta).toBeUndefined();
    expect(quotedCode.value).toContain('<figure class="pf-md-diagram"');
    expect(quotedCode.value).toContain('data-pf-md-theme="dark"');
    expect(quotedCode.value).toContain('Auth Service');

    const interactiveNode = tree.children![2]!;
    expect(interactiveNode.type).toBe('html');
    expect(interactiveNode.value).toContain('<pallattu-flow');
    expect(interactiveNode.value).toContain('height:360px;');

    const tsNode = tree.children![3]!;
    expect(tsNode.type).toBe('code');
    expect(tsNode.lang).toBe('typescript');
    expect(tsNode.value).toBe('const x: number = 1;');
  });

  it('registers markdown-it fence rules with markdownItPallattuFlow and delegates non-flow fences', () => {
    const md: MarkdownItLike = {
      renderer: {
        rules: {
          fence: (tokens, idx) => `<pre><code>${tokens[idx]?.content ?? ''}</code></pre>`,
        },
      },
    };

    markdownItPallattuFlow(md, { theme: 'light' });

    const tokens = [
      { info: 'pallattu-flow theme=dark', content: 'timeline\nsection Release\n  Q1 : Beta' },
      { info: 'pallattu-flow-json', content: '{"schemaVersion":1,"nodes":[{"id":"a","label":"Node A","x":0,"y":0}],"edges":[]}' },
      { info: 'python', content: 'print("ok")' },
    ];
    const self = { renderToken: () => '' };

    const out0 = md.renderer.rules.fence!(tokens, 0, {}, {}, self);
    expect(out0).toContain('<figure class="pf-md-diagram"');
    expect(out0).toContain('data-pf-md-kind="timeline"');
    expect(out0).toContain('data-pf-md-theme="dark"');
    expect(out0).toContain('Beta');

    const out1 = md.renderer.rules.fence!(tokens, 1, {}, {}, self);
    expect(out1).toContain('data-pf-md-format="json"');
    expect(out1).toContain('Node A');

    const out2 = md.renderer.rules.fence!(tokens, 2, {}, {}, self);
    expect(out2).toBe('<pre><code>print("ok")</code></pre>');
  });

  it('is SSR-safe when calling renderFlowBlocks in Node without document', () => {
    const res = renderFlowBlocks(null, { mode: 'interactive' });
    expect(res.rendered).toEqual([]);
    expect(res.errors).toEqual([]);
    expect(() => res.destroy()).not.toThrow();
  });
});
