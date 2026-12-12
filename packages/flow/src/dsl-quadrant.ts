import type { DslErrorFactory } from './dsl-sequence.js';
import type { FlowQuadrantDiagram, FlowQuadrantPoint } from './types.js';

export interface QuadrantDslParseHelpers {
  stripComment: (line: string) => string;
  unquote: (raw: string) => string;
  createError: DslErrorFactory;
}

export function parseQuadrantDslLines(
  lines: string[],
  startIndex: number,
  helpers: QuadrantDslParseHelpers
): FlowQuadrantDiagram {
  let title: string | undefined;
  let xAxis: [string, string] | undefined;
  let yAxis: [string, string] | undefined;
  const quadrants: [string, string, string, string] = [
    'Do First',
    'Schedule',
    'Delegate',
    'Eliminate',
  ];
  const points: FlowQuadrantPoint[] = [];

  for (let i = startIndex; i < lines.length; i++) {
    const lineNum = i + 1;
    const stripped = helpers.stripComment(lines[i] ?? '').trim();
    if (!stripped) continue;

    const titleMatch = /^title\s+(.+)$/i.exec(stripped);
    if (titleMatch) {
      const value = helpers.unquote(titleMatch[1]!.trim());
      if (!value) {
        throw helpers.createError('Quadrant title cannot be empty.', lineNum, 1, 'INVALID_QUADRANT_TITLE');
      }
      title = value;
      continue;
    }

    const xMatch = /^x-axis\s+(.+?)\s*-->\s*(.+)$/i.exec(stripped);
    if (xMatch) {
      xAxis = [helpers.unquote(xMatch[1]!.trim()), helpers.unquote(xMatch[2]!.trim())];
      continue;
    }

    const yMatch = /^y-axis\s+(.+?)\s*-->\s*(.+)$/i.exec(stripped);
    if (yMatch) {
      yAxis = [helpers.unquote(yMatch[1]!.trim()), helpers.unquote(yMatch[2]!.trim())];
      continue;
    }

    const quadMatch = /^quadrant-([1-4])\s+(.+)$/i.exec(stripped);
    if (quadMatch) {
      const idx = Number(quadMatch[1]) - 1;
      const lbl = helpers.unquote(quadMatch[2]!.trim());
      if (!lbl) {
        throw helpers.createError(`quadrant-${quadMatch[1]} label cannot be empty.`, lineNum, 1, 'INVALID_QUADRANT');
      }
      quadrants[idx] = lbl;
      continue;
    }

    const ptMatch = /^(.+?)\s*:\s*\[\s*([0-9]*\.?[0-9]+)\s*,\s*([0-9]*\.?[0-9]+)\s*\]$/.exec(stripped);
    if (ptMatch) {
      const label = helpers.unquote(ptMatch[1]!.trim());
      const x = Number(ptMatch[2]);
      const y = Number(ptMatch[3]);
      if (!label || Number.isNaN(x) || Number.isNaN(y) || x < 0 || x > 1 || y < 0 || y > 1) {
        throw helpers.createError(
          `Quadrant point coordinates must be between 0 and 1 (got [${ptMatch[2]}, ${ptMatch[3]}]).`,
          lineNum,
          1,
          'INVALID_QUADRANT_POINT'
        );
      }
      points.push({
        id: `qp_${points.length + 1}`,
        label,
        x,
        y,
      });
      continue;
    }

    throw helpers.createError(`Unrecognized quadrant statement "${stripped}".`, lineNum, 1, 'SYNTAX_ERROR');
  }

  return {
    ...(title ? { title } : {}),
    ...(xAxis ? { xAxis } : {}),
    ...(yAxis ? { yAxis } : {}),
    quadrants,
    points,
  };
}

export function serializeQuadrantDsl(
  quadrant: FlowQuadrantDiagram,
  includeHeader: boolean,
  formatText: (text: string, forceQuote?: boolean) => string
): string {
  const lines: string[] = [];
  if (includeHeader) lines.push('quadrant');
  if (quadrant.title) lines.push(`title ${quadrant.title}`);
  if (quadrant.xAxis) lines.push(`x-axis ${quadrant.xAxis[0]} --> ${quadrant.xAxis[1]}`);
  if (quadrant.yAxis) lines.push(`y-axis ${quadrant.yAxis[0]} --> ${quadrant.yAxis[1]}`);
  quadrant.quadrants.forEach((lbl, idx) => {
    lines.push(`quadrant-${idx + 1} ${lbl}`);
  });
  for (const pt of quadrant.points) {
    lines.push(`${formatText(pt.label, false)}: [${Number(pt.x.toFixed(2))}, ${Number(pt.y.toFixed(2))}]`);
  }
  return lines.join('\n');
}
