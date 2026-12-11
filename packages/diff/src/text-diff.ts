import type {
  DiffApprovalDecision,
  TextDiffHunk,
  TextDiffLine,
  TextDiffOptions,
  TextDiffResult,
} from './types.js';

interface MyersOp {
  type: 'context' | 'added' | 'removed';
  oldIdx: number | null;
  newIdx: number | null;
  text: string;
}

function splitLines(text: string): string[] {
  if (text.length === 0) return [];
  return text.split(/\r\n|\n/);
}

function myersLineOps(oldLines: string[], newLines: string[], ignoreWhitespace: boolean): MyersOp[] {
  const n = oldLines.length;
  const m = newLines.length;
  const max = n + m;
  const norm = (s: string) => (ignoreWhitespace ? s.trim().replace(/\s+/g, ' ') : s);

  if (max === 0) return [];

  const offset = max;
  const v = new Int32Array(2 * max + 1);
  const trace: Int32Array[] = [];

  for (let d = 0; d <= max; d++) {
    trace.push(v.slice());
    for (let k = -d; k <= d; k += 2) {
      let x: number;
      if (k === -d || (k !== d && (v[offset + k - 1] ?? 0) < (v[offset + k + 1] ?? 0))) {
        x = v[offset + k + 1] ?? 0;
      } else {
        x = (v[offset + k - 1] ?? 0) + 1;
      }
      let y = x - k;
      while (x < n && y < m && norm(oldLines[x]!) === norm(newLines[y]!)) {
        x += 1;
        y += 1;
      }
      v[offset + k] = x;
      if (x >= n && y >= m) {
        // Backtrack trace
        const reversed: MyersOp[] = [];
        let curX = n;
        let curY = m;
        for (let step = trace.length - 1; step >= 0; step--) {
          const prevV = trace[step]!;
          const curK = curX - curY;
          let prevK: number;
          if (
            curK === -step ||
            (curK !== step && (prevV[offset + curK - 1] ?? 0) < (prevV[offset + curK + 1] ?? 0))
          ) {
            prevK = curK + 1;
          } else {
            prevK = curK - 1;
          }
          const prevX = step === 0 ? 0 : (prevV[offset + prevK] ?? 0);
          const prevY = step === 0 ? 0 : prevX - prevK;

          while (curX > prevX && curY > prevY) {
            curX -= 1;
            curY -= 1;
            reversed.push({
              type: 'context',
              oldIdx: curX,
              newIdx: curY,
              text: newLines[curY]!,
            });
          }

          if (step > 0) {
            if (curX === prevX && curY > prevY) {
              curY -= 1;
              reversed.push({
                type: 'added',
                oldIdx: null,
                newIdx: curY,
                text: newLines[curY]!,
              });
            } else if (curY === prevY && curX > prevX) {
              curX -= 1;
              reversed.push({
                type: 'removed',
                oldIdx: curX,
                newIdx: null,
                text: oldLines[curX]!,
              });
            }
          }
        }
        return reversed.reverse();
      }
    }
  }
  return [];
}

export function diffText(
  oldText: string,
  newText: string,
  options: TextDiffOptions = {}
): TextDiffResult {
  const contextLines = Math.max(0, options.contextLines ?? 3);
  const ignoreWhitespace = options.ignoreWhitespace ?? false;

  const oldLines = splitLines(oldText);
  const newLines = splitLines(newText);
  const ops = myersLineOps(oldLines, newLines, ignoreWhitespace);

  let added = 0;
  let removed = 0;
  let unchanged = 0;
  for (const op of ops) {
    if (op.type === 'added') added += 1;
    else if (op.type === 'removed') removed += 1;
    else unchanged += 1;
  }

  const changedIndices: number[] = [];
  for (let i = 0; i < ops.length; i++) {
    if (ops[i]!.type !== 'context') changedIndices.push(i);
  }

  const hunks: TextDiffHunk[] = [];
  if (changedIndices.length > 0) {
    let rangeStart = Math.max(0, changedIndices[0]! - contextLines);
    let rangeEnd = Math.min(ops.length - 1, changedIndices[0]! + contextLines);

    const flushHunk = (s: number, e: number, hunkIdx: number): void => {
      const slice = ops.slice(s, e + 1);
      const lines: TextDiffLine[] = slice.map((op) => ({
        type: op.type,
        oldLineNumber: op.oldIdx !== null ? op.oldIdx + 1 : null,
        newLineNumber: op.newIdx !== null ? op.newIdx + 1 : null,
        text: op.text,
      }));
      const oldLineNums = lines.map((l) => l.oldLineNumber).filter((v): v is number => v !== null);
      const newLineNums = lines.map((l) => l.newLineNumber).filter((v): v is number => v !== null);
      const oldStart = oldLineNums[0] ?? 1;
      const newStart = newLineNums[0] ?? 1;
      const oldCount = oldLineNums.length;
      const newCount = newLineNums.length;
      hunks.push({
        id: `hunk-${hunkIdx}`,
        oldStart,
        oldCount,
        newStart,
        newCount,
        header: `@@ -${oldStart},${oldCount} +${newStart},${newCount} @@`,
        lines,
      });
    };

    for (let i = 1; i < changedIndices.length; i++) {
      const idx = changedIndices[i]!;
      const nextStart = Math.max(0, idx - contextLines);
      if (nextStart <= rangeEnd + 1) {
        rangeEnd = Math.min(ops.length - 1, idx + contextLines);
      } else {
        flushHunk(rangeStart, rangeEnd, hunks.length + 1);
        rangeStart = nextStart;
        rangeEnd = Math.min(ops.length - 1, idx + contextLines);
      }
    }
    flushHunk(rangeStart, rangeEnd, hunks.length + 1);
  }

  return {
    schemaVersion: 1,
    kind: 'text',
    oldText,
    newText,
    hunks,
    summary: {
      added,
      removed,
      modified: 0,
      unchanged,
      totalChanges: added + removed,
    },
  };
}

export function applyTextDiffDecisions(
  diff: TextDiffResult,
  decisions: Readonly<Record<string, DiffApprovalDecision>>
): string {
  const oldLines = splitLines(diff.oldText);
  if (diff.hunks.length === 0) return diff.oldText;

  const out: string[] = [];
  let cursor = 1; // 1-based oldLineNumber cursor

  for (const hunk of diff.hunks) {
    while (cursor < hunk.oldStart && cursor <= oldLines.length) {
      out.push(oldLines[cursor - 1]!);
      cursor += 1;
    }

    const decision = decisions[hunk.id] ?? 'pending';
    for (const line of hunk.lines) {
      if (line.type === 'context') {
        out.push(line.text);
        if (line.oldLineNumber !== null) cursor = line.oldLineNumber + 1;
      } else if (line.type === 'removed') {
        if (decision !== 'accepted') {
          out.push(line.text);
        }
        if (line.oldLineNumber !== null) cursor = line.oldLineNumber + 1;
      } else if (line.type === 'added') {
        if (decision === 'accepted') {
          out.push(line.text);
        }
      }
    }
  }

  while (cursor <= oldLines.length) {
    out.push(oldLines[cursor - 1]!);
    cursor += 1;
  }

  return out.join('\n');
}
