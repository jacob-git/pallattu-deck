import { describe, expect, it } from 'vitest';
import {
  FlowDslError,
  parseFlowDsl,
  serializeFlowDsl,
} from '../src/dsl.js';
import {
  buildFlowSvgMarkup,
  buildGitGraphSvgMarkup,
  layoutGitGraph,
  parseFlowConfig,
  serializeFlowConfig,
  validateFlowGraph,
  type FlowGitGraph,
  type FlowGraphConfig,
} from '../src/index.js';

describe('git branch and commit graph diagrams', () => {
  it('computes LR and TB layouts, merges, cherry-picks, tags, and commit shapes', () => {
    const graph: FlowGitGraph = {
      mainBranchName: 'main',
      orientation: 'LR',
      branches: [
        { name: 'main', order: 0 },
        { name: 'develop', order: 1 },
        { name: 'feature/auth', order: 2 },
      ],
      commits: [
        { id: 'c1', branch: 'main', label: 'Init repo', tag: 'v0.1' },
        { id: 'c2', branch: 'develop', label: 'Scaffold API', parents: ['c1'] },
        { id: 'c3', branch: 'feature/auth', label: 'Add OAuth', parents: ['c2'], type: 'highlight' },
        { id: 'c4', branch: 'feature/auth', label: 'Revert mock', parents: ['c3'], type: 'reverse' },
        { id: 'c5', branch: 'develop', label: 'Merge auth', parents: ['c2', 'c4'] },
        { id: 'c6', branch: 'main', label: 'Release prep', parents: ['c1'], cherryPickFrom: 'c3', tag: 'v1.0' },
      ],
    };

    const lrLayout = layoutGitGraph(graph);
    expect(lrLayout.orientation).toBe('LR');
    expect(lrLayout.branches).toHaveLength(3);
    expect(lrLayout.commits).toHaveLength(6);
    expect(lrLayout.edges.some((e) => e.kind === 'merge')).toBe(true);
    expect(lrLayout.edges.some((e) => e.kind === 'cherry-pick')).toBe(true);
    expect(lrLayout.commits[0]!.x).toBeLessThan(lrLayout.commits[1]!.x);
    expect(lrLayout.branches[0]!.labelBox.y).toBeLessThan(lrLayout.branches[1]!.labelBox.y);

    const tbLayout = layoutGitGraph({ ...graph, orientation: 'TB' });
    expect(tbLayout.orientation).toBe('TB');
    expect(tbLayout.commits[0]!.y).toBeLessThan(tbLayout.commits[1]!.y);
    expect(tbLayout.branches[0]!.labelBox.x).toBeLessThan(tbLayout.branches[1]!.labelBox.x);

    const lightSvg = buildGitGraphSvgMarkup(graph, { theme: 'light', title: 'Release Flow' });
    const darkSvg = buildGitGraphSvgMarkup(graph, { theme: 'dark' });
    expect(lightSvg).toContain('aria-label="Release Flow"');
    expect(lightSvg).toContain('data-git-branch="feature/auth"');
    expect(lightSvg).toContain('data-git-edge-kind="cherry-pick"');
    expect(lightSvg).toContain('v1.0');
    expect(darkSvg).toContain('#0f172a');

    const empty = layoutGitGraph({ branches: [], commits: [] });
    expect(empty.bounds).toEqual({ x: 0, y: 0, width: 240, height: 160 });
  });

  it('validates gitGraph configs, delegates SVG export, and round-trips JSON', () => {
    const config: FlowGraphConfig = {
      schemaVersion: 1,
      direction: 'LR',
      nodes: [],
      edges: [],
      gitGraph: {
        mainBranchName: 'main',
        orientation: 'LR',
        branches: [
          { name: 'main', order: 0 },
          { name: 'release', order: 1 },
        ],
        commits: [
          { id: 'c1', branch: 'main', label: 'Base', type: 'normal' },
          { id: 'c2', branch: 'release', label: 'Cut v1', parents: ['c1'], tag: 'v1.0', type: 'highlight' },
        ],
      },
    };

    expect(validateFlowGraph(config).valid).toBe(true);
    const svg = buildFlowSvgMarkup(config, { theme: 'dark' });
    expect(svg).toContain('Cut v1');
    expect(svg).toContain('v1.0');

    const restored = parseFlowConfig(serializeFlowConfig(config));
    expect(restored.gitGraph?.commits).toHaveLength(2);
    expect(restored.gitGraph?.commits[1]?.tag).toBe('v1.0');

    const unknownBranch = validateFlowGraph({
      nodes: [],
      edges: [],
      gitGraph: {
        branches: [{ name: 'main' }],
        commits: [{ id: 'c1', branch: 'missing' }],
      },
    });
    expect(unknownBranch.valid).toBe(false);
    expect(unknownBranch.issues.some((i) => i.code === 'INVALID_GIT_GRAPH')).toBe(true);

    const badParent = validateFlowGraph({
      nodes: [],
      edges: [],
      gitGraph: {
        branches: [{ name: 'main' }],
        commits: [{ id: 'c1', branch: 'main', parents: ['future'] }],
      },
    });
    expect(badParent.valid).toBe(false);
  });

  it('parses and round-trips gitgraph DSL with branches, checkouts, merges, tags, and cherry-picks', () => {
    const dsl = `
      gitgraph LR
      commit id: "init" msg: "Initial" tag: "v0.1"
      branch develop order: 1
      commit id: "dev1" msg: "API core"
      branch feature/oauth order: 2
      commit id: "oauth" msg: "OAuth2 PKCE" type: HIGHLIGHT
      commit id: "fix_tok" msg: "Revert debug" type: REVERSE
      checkout develop
      merge feature/oauth id: "m_oauth" tag: "beta.1"
      checkout main
      cherry-pick id: "oauth" tag: "v0.2"
    `;

    const parsed = parseFlowDsl(dsl);
    expect(parsed.kind).toBe('gitgraph');
    const gg = parsed.config.gitGraph!;
    expect(gg.orientation).toBe('LR');
    expect(gg.branches.map((b) => b.name)).toEqual(['main', 'develop', 'feature/oauth']);
    expect(gg.commits).toHaveLength(6);
    expect(gg.commits[2]).toMatchObject({ id: 'oauth', branch: 'feature/oauth', type: 'highlight', parents: ['dev1'] });
    expect(gg.commits[3]).toMatchObject({ id: 'fix_tok', type: 'reverse' });
    expect(gg.commits[4]).toMatchObject({ id: 'm_oauth', branch: 'develop', parents: ['dev1', 'fix_tok'], tag: 'beta.1' });
    expect(gg.commits[5]).toMatchObject({ branch: 'main', cherryPickFrom: 'oauth', tag: 'v0.2' });

    const serialized = serializeFlowDsl(parsed.config);
    expect(serialized.startsWith('gitgraph LR\n')).toBe(true);
    const roundTrip = parseFlowDsl(serialized);
    expect(roundTrip.kind).toBe('gitgraph');
    expect(roundTrip.config.gitGraph).toEqual(parsed.config.gitGraph);

    expect(() => parseFlowDsl('gitgraph LR\ncheckout nope')).toThrowError(FlowDslError);
    expect(() => parseFlowDsl('gitgraph LR\ncommit id: "a"\ncherry-pick id: "missing"')).toThrowError(FlowDslError);
  });
});
