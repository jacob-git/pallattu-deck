import { describe, expect, it } from 'vitest';
import {
  FlowDslError,
  parseFlowDsl,
  serializeFlowDsl,
} from '../src/dsl.js';
import {
  buildFlowSvgMarkup,
  buildJourneySvgMarkup,
  layoutJourneyDiagram,
  parseFlowConfig,
  serializeFlowConfig,
  validateFlowGraph,
  type FlowGraphConfig,
  type FlowJourneyDiagram,
} from '../src/index.js';

describe('user journey map diagrams', () => {
  it('computes section headers, actor legend, sentiment Y-ordering, curve path, and SVG markup', () => {
    const journey: FlowJourneyDiagram = {
      title: 'Customer Onboarding Journey',
      sections: [
        {
          id: 'discover',
          title: 'Discovery',
          tasks: [
            { id: 't1', label: 'Find docs', score: 5, actors: ['Buyer'] },
            { id: 't2', label: 'Compare pricing', score: 3, actors: ['Buyer', 'Finance'] },
          ],
        },
        {
          id: 'setup',
          title: 'Setup',
          tasks: [
            { id: 't3', label: 'SSO config', score: 2, actors: ['Admin'] },
            { id: 't4', label: 'First dashboard', score: 5, actors: ['Buyer', 'Admin'] },
          ],
        },
      ],
    };

    const layout = layoutJourneyDiagram(journey);
    expect(layout.title).toBe('Customer Onboarding Journey');
    expect(layout.actorLegend.map((a) => a.name)).toEqual(['Buyer', 'Finance', 'Admin']);
    expect(layout.sections).toHaveLength(2);
    expect(layout.curvePath).toContain('C ');
    const highTask = layout.sections[0]!.tasks[0]!;
    const midTask = layout.sections[0]!.tasks[1]!;
    const lowTask = layout.sections[1]!.tasks[0]!;
    expect(highTask.markerY).toBeLessThan(midTask.markerY);
    expect(midTask.markerY).toBeLessThan(lowTask.markerY);
    expect(highTask.sentiment).toBe('positive');
    expect(midTask.sentiment).toBe('neutral');
    expect(lowTask.sentiment).toBe('negative');

    const lightSvg = buildJourneySvgMarkup(journey, { theme: 'light' });
    const darkSvg = buildJourneySvgMarkup(journey, { theme: 'dark' });
    expect(lightSvg).toContain('aria-label="Customer Onboarding Journey"');
    expect(lightSvg).toContain('data-jr-section="discover"');
    expect(lightSvg).toContain('data-jr-score="5"');
    expect(lightSvg).toContain('SSO config');
    expect(darkSvg).toContain('#0f172a');

    const empty = layoutJourneyDiagram({ sections: [] });
    expect(empty.bounds).toEqual({ x: 0, y: 0, width: 240, height: 160 });
  });

  it('validates journey configs, delegates SVG export, and round-trips JSON', () => {
    const config: FlowGraphConfig = {
      schemaVersion: 1,
      direction: 'LR',
      nodes: [],
      edges: [],
      journey: {
        title: 'Checkout Flow',
        sections: [
          {
            id: 'pay',
            title: 'Payment',
            tasks: [{ id: 'card', label: 'Enter card', score: 4, actors: ['Shopper'] }],
          },
        ],
      },
    };

    expect(validateFlowGraph(config).valid).toBe(true);
    const svg = buildFlowSvgMarkup(config, { theme: 'dark' });
    expect(svg).toContain('Enter card');
    expect(svg).toContain('4/5');

    const restored = parseFlowConfig(serializeFlowConfig(config));
    expect(restored.journey?.title).toBe('Checkout Flow');
    expect(restored.journey?.sections[0]?.tasks[0]?.actors).toEqual(['Shopper']);

    const badScore = validateFlowGraph({
      nodes: [],
      edges: [],
      journey: {
        sections: [
          {
            id: 's1',
            title: 'Stage',
            tasks: [{ id: 't1', label: 'Fail', score: 7, actors: [] }],
          },
        ],
      },
    });
    expect(badScore.valid).toBe(false);
    expect(badScore.issues.some((i) => i.code === 'INVALID_JOURNEY')).toBe(true);
  });

  it('parses and round-trips journey DSL with sections, scores, and actors', () => {
    const dsl = `
      journey
      title SaaS Upgrade Flow
      section Evaluate
        Review usage quota: 4: Team Lead
        Check invoice history: 2: Team Lead, Billing Admin
      section Complete
        Confirm plan switch: 5: Billing Admin
    `;

    const parsed = parseFlowDsl(dsl);
    expect(parsed.kind).toBe('journey');
    const jr = parsed.config.journey!;
    expect(jr.title).toBe('SaaS Upgrade Flow');
    expect(jr.sections).toHaveLength(2);
    expect(jr.sections[0]!.tasks[1]).toMatchObject({
      label: 'Check invoice history',
      score: 2,
      actors: ['Team Lead', 'Billing Admin'],
    });

    const serialized = serializeFlowDsl(parsed.config);
    expect(serialized.startsWith('journey\n')).toBe(true);
    const roundTrip = parseFlowDsl(serialized);
    expect(roundTrip.kind).toBe('journey');
    expect(roundTrip.config.journey).toEqual(parsed.config.journey);

    expect(() => parseFlowDsl('journey\nBad task: 9: User')).toThrowError(FlowDslError);
    expect(() => parseFlowDsl('journey\nsection Empty Only')).toThrowError(FlowDslError);
  });
});
