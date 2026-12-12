import type { SequenceDslParseHelpers } from './dsl-sequence.js';
import type {
  FlowJourneyDiagram,
  FlowJourneySection,
  FlowJourneyTask,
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

export function parseJourneyDslLines(
  lines: readonly string[],
  startIndex: number,
  helpers: Pick<SequenceDslParseHelpers, 'stripComment' | 'unquote' | 'createError'>
): FlowJourneyDiagram {
  const { stripComment, unquote, createError } = helpers;

  let title: string | undefined;
  const sections: FlowJourneySection[] = [];
  const usedSecIds = new Set<string>();
  const usedTaskIds = new Set<string>();
  let currentSection: FlowJourneySection | null = null;

  const ensureSection = (secTitle: string): FlowJourneySection => {
    const sec: FlowJourneySection = {
      id: makeSlug(secTitle, 'stage', usedSecIds),
      title: secTitle,
      tasks: [],
    };
    sections.push(sec);
    currentSection = sec;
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
        throw createError('Journey section title cannot be empty.', lineNum, 1, 'INVALID_JOURNEY');
      }
      ensureSection(secTitle);
      continue;
    }

    const parts = stripped.split(':');
    if (parts.length >= 2 && parts.length <= 3) {
      const taskLabel = unquote(parts[0]!);
      const rawScore = parts[1]!.trim();
      const score = Number(rawScore);
      if (!taskLabel) {
        throw createError('Journey task label cannot be empty.', lineNum, 1, 'INVALID_JOURNEY');
      }
      if (!Number.isInteger(score) || score < 1 || score > 5) {
        throw createError(
          `Journey task score "${rawScore}" must be an integer between 1 and 5.`,
          lineNum,
          1,
          'INVALID_JOURNEY'
        );
      }
      const actors =
        parts[2] !== undefined
          ? parts[2]
              .split(',')
              .map((a) => unquote(a))
              .filter((a) => a.length > 0)
          : [];

      if (!currentSection) {
        ensureSection('Journey');
      }
      const task: FlowJourneyTask = {
        id: makeSlug(taskLabel, 'task', usedTaskIds),
        label: taskLabel,
        score,
        actors,
      };
      currentSection!.tasks.push(task);
      continue;
    }

    throw createError(`Unrecognized journey statement "${stripped}".`, lineNum, 1);
  }

  for (const sec of sections) {
    if (sec.tasks.length === 0) {
      throw createError(`Journey section "${sec.title}" has no tasks.`, 1, 1, 'INVALID_JOURNEY');
    }
  }

  return {
    ...(title ? { title } : {}),
    sections,
  };
}

export function serializeJourneyDsl(
  journey: FlowJourneyDiagram,
  includeHeader: boolean
): string {
  const lines: string[] = [];
  if (includeHeader) {
    lines.push('journey');
  }
  if (journey.title) {
    lines.push(`title ${journey.title}`);
  }
  for (const sec of journey.sections) {
    lines.push(`section ${sec.title}`);
    for (const task of sec.tasks) {
      const actorPart = task.actors.length > 0 ? `: ${task.actors.join(', ')}` : '';
      lines.push(`  ${task.label}: ${task.score}${actorPart}`);
    }
  }
  return lines.join('\n');
}
