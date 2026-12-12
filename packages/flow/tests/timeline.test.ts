import { describe, expect, it } from 'vitest';
import {
  FlowDslError,
  parseFlowDsl,
  serializeFlowDsl,
} from '../src/dsl.js';
import {
  buildFlowSvgMarkup,
  buildTimelineSvgMarkup,
  layoutTimelineDiagram,
  parseFlowConfig,
  serializeFlowConfig,
  validateFlowGraph,
  type FlowGraphConfig,
  type FlowTimelineDiagram,
} from '../src/index.js';

describe('timeline and milestone roadmap diagrams', () => {
  it('computes section headers, period badges, spine coordinates, stacked events, and SVG markup', () => {
    const timeline: FlowTimelineDiagram = {
      title: 'Platform 2026 Roadmap',
      sections: [
        {
          id: 'foundation',
          title: 'Phase 1: Core Engine',
          periods: [
            { id: 'q1', label: 'Q1', events: ['Zero-dep schema', 'Streaming ingest'] },
            { id: 'q2', label: 'Q2', events: ['Sugiyama layout', 'Port routing'] },
          ],
        },
        {
          id: 'expansion',
          title: 'Phase 2: Diagrams',
          periods: [
            { id: 'q3', label: 'Q3', events: ['Sequence lifelines'] },
            { id: 'q4', label: 'Q4', events: ['Git & Timeline DSL', 'WCAG AA audit'] },
          ],
        },
      ],
    };

    const layout = layoutTimelineDiagram(timeline);
    expect(layout.title).toBe('Platform 2026 Roadmap');
    expect(layout.sections).toHaveLength(2);
    expect(layout.sections[0]!.periods).toHaveLength(2);
    expect(layout.sections[1]!.headerRect.x).toBeGreaterThan(
      layout.sections[0]!.headerRect.x + layout.sections[0]!.headerRect.width
    );
    expect(layout.sections[0]!.periods[0]!.events).toHaveLength(2);
    expect(layout.bounds.width).toBeGreaterThan(700);
    expect(layout.bounds.height).toBeGreaterThan(240);

    const lightSvg = buildTimelineSvgMarkup(timeline, { theme: 'light' });
    const darkSvg = buildTimelineSvgMarkup(timeline, { theme: 'dark' });
    expect(lightSvg).toContain('aria-label="Platform 2026 Roadmap"');
    expect(lightSvg).toContain('data-tl-section="foundation"');
    expect(lightSvg).toContain('data-tl-period="q1"');
    expect(lightSvg).toContain('Zero-dep schema');
    expect(darkSvg).toContain('#0f172a');

    const empty = layoutTimelineDiagram({ sections: [] });
    expect(empty.bounds).toEqual({ x: 0, y: 0, width: 240, height: 160 });
  });

  it('validates timeline configs, delegates SVG export, and round-trips JSON', () => {
    const config: FlowGraphConfig = {
      schemaVersion: 1,
      direction: 'LR',
      nodes: [],
      edges: [],
      timeline: {
        title: 'Release Milestones',
        sections: [
          {
            id: 'alpha',
            title: 'Alpha',
            periods: [{ id: 'm1', label: 'Jan', events: ['Engine preview'] }],
          },
        ],
      },
    };

    expect(validateFlowGraph(config).valid).toBe(true);
    const svg = buildFlowSvgMarkup(config, { theme: 'dark' });
    expect(svg).toContain('Engine preview');

    const restored = parseFlowConfig(serializeFlowConfig(config));
    expect(restored.timeline?.title).toBe('Release Milestones');
    expect(restored.timeline?.sections[0]?.periods[0]?.events).toEqual(['Engine preview']);

    const emptySections = validateFlowGraph({
      nodes: [],
      edges: [],
      timeline: { sections: [] },
    });
    expect(emptySections.valid).toBe(false);
    expect(emptySections.issues.some((i) => i.code === 'INVALID_TIMELINE')).toBe(true);

    const dupPeriods = validateFlowGraph({
      nodes: [],
      edges: [],
      timeline: {
        sections: [
          {
            id: 's1',
            title: 'S1',
            periods: [
              { id: 'dup', label: 'A', events: ['One'] },
              { id: 'dup', label: 'B', events: ['Two'] },
            ],
          },
        ],
      },
    });
    expect(dupPeriods.valid).toBe(false);
  });

  it('parses and round-trips timeline DSL with sections, multi-events, and continuation lines', () => {
    const dsl = `
      timeline
      title Engineering Release Timeline
      section Foundations
        2025 Q4 : Schema Engine : Async Query
        2026 Q1 : Export PDF/PPTX
          : Ingestion Pipeline
      section Visual Studio
        2026 Q2 : Sequence & Swimlane
        2026 Q3 : Git Branch Graph : Timeline Roadmap
    `;

    const parsed = parseFlowDsl(dsl);
    expect(parsed.kind).toBe('timeline');
    const tl = parsed.config.timeline!;
    expect(tl.title).toBe('Engineering Release Timeline');
    expect(tl.sections).toHaveLength(2);
    expect(tl.sections[0]!.periods[0]!.events).toEqual(['Schema Engine', 'Async Query']);
    expect(tl.sections[0]!.periods[1]!.events).toEqual(['Export PDF/PPTX', 'Ingestion Pipeline']);

    const serialized = serializeFlowDsl(parsed.config);
    expect(serialized.startsWith('timeline\n')).toBe(true);
    const roundTrip = parseFlowDsl(serialized);
    expect(roundTrip.kind).toBe('timeline');
    expect(roundTrip.config.timeline).toEqual(parsed.config.timeline);

    expect(() => parseFlowDsl('timeline\n  : Orphan event')).toThrowError(FlowDslError);
    expect(() => parseFlowDsl('timeline\nsection Empty Only')).toThrowError(FlowDslError);
  });
});
