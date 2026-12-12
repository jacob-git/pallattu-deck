import type { SequenceDslParseHelpers } from './dsl-sequence.js';
import type {
  FlowTimelineDiagram,
  FlowTimelinePeriod,
  FlowTimelineSection,
} from './types.js';

function makeSlug(label: string, fallback: string, used: Set<string>): string {
  const base =
    label
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '') || fallback;
  let candidate = base;
  let n = 2;
  while (used.has(candidate)) {
    candidate = `${base}_${n}`;
    n += 1;
  }
  used.add(candidate);
  return candidate;
}

export function parseTimelineDslLines(
  lines: readonly string[],
  startIndex: number,
  helpers: Pick<SequenceDslParseHelpers, 'stripComment' | 'unquote' | 'createError'>
): FlowTimelineDiagram {
  const { stripComment, unquote, createError } = helpers;

  let title: string | undefined;
  const sections: FlowTimelineSection[] = [];
  const usedSecIds = new Set<string>();
  const usedPeriodIds = new Set<string>();
  let currentSection: FlowTimelineSection | null = null;
  let currentPeriod: FlowTimelinePeriod | null = null;

  const ensureSection = (secTitle: string): FlowTimelineSection => {
    const sec: FlowTimelineSection = {
      id: makeSlug(secTitle, 'section', usedSecIds),
      title: secTitle,
      periods: [],
    };
    sections.push(sec);
    currentSection = sec;
    currentPeriod = null;
    return sec;
  };

  for (let idx = startIndex; idx < lines.length; idx++) {
    const lineNum = idx + 1;
    const stripped = stripComment(lines[idx]!).trim();
    if (!stripped) continue;

    const titleMatch = /^title\s+(.+)$/i.exec(stripped);
    if (titleMatch) {
      title = unquote(titleMatch[1]!);
      continue;
    }

    const secMatch = /^section\s+(.+)$/i.exec(stripped);
    if (secMatch) {
      const secTitle = unquote(secMatch[1]!);
      if (!secTitle) {
        throw createError('Timeline section title cannot be empty.', lineNum, 1, 'INVALID_TIMELINE');
      }
      ensureSection(secTitle);
      continue;
    }

    if (stripped.startsWith(':')) {
      if (!currentPeriod) {
        throw createError(
          'Continuation event line ": ..." must follow a timeline period.',
          lineNum,
          1,
          'DSL_SYNTAX_ERROR'
        );
      }
      const evParts = stripped
        .slice(1)
        .split(':')
        .map((p) => unquote(p))
        .filter((p) => p.length > 0);
      if (evParts.length === 0) {
        throw createError('Expected event text after ":".', lineNum, 1, 'INVALID_TIMELINE');
      }
      currentPeriod.events.push(...evParts);
      continue;
    }

    const colonIdx = stripped.indexOf(':');
    if (colonIdx > 0) {
      const periodLabel = unquote(stripped.slice(0, colonIdx));
      const events = stripped
        .slice(colonIdx + 1)
        .split(':')
        .map((p) => unquote(p))
        .filter((p) => p.length > 0);
      if (!periodLabel || events.length === 0) {
        throw createError(
          `Expected "<period> : <event>" in "${stripped}".`,
          lineNum,
          1,
          'INVALID_TIMELINE'
        );
      }
      if (!currentSection) {
        ensureSection('Milestones');
      }
      const period: FlowTimelinePeriod = {
        id: makeSlug(periodLabel, 'period', usedPeriodIds),
        label: periodLabel,
        events,
      };
      currentSection!.periods.push(period);
      currentPeriod = period;
      continue;
    }

    throw createError(`Unrecognized timeline statement "${stripped}".`, lineNum, 1);
  }

  for (const sec of sections) {
    if (sec.periods.length === 0) {
      throw createError(`Timeline section "${sec.title}" has no periods.`, 1, 1, 'INVALID_TIMELINE');
    }
  }

  return {
    ...(title ? { title } : {}),
    sections,
  };
}

export function serializeTimelineDsl(
  timeline: FlowTimelineDiagram,
  includeHeader: boolean
): string {
  const lines: string[] = [];
  if (includeHeader) {
    lines.push('timeline');
  }
  if (timeline.title) {
    lines.push(`title ${timeline.title}`);
  }
  for (const sec of timeline.sections) {
    lines.push(`section ${sec.title}`);
    for (const p of sec.periods) {
      const firstEv = p.events[0] ?? '';
      lines.push(`  ${p.label} : ${firstEv}`);
      for (let i = 1; i < p.events.length; i++) {
        lines.push(`    : ${p.events[i]!}`);
      }
    }
  }
  return lines.join('\n');
}
