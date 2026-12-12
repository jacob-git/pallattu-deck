import type { DslErrorFactory, SequenceDslParseHelpers } from './dsl-sequence.js';
import type {
  FlowGitBranch,
  FlowGitCommit,
  FlowGitCommitType,
  FlowGitGraph,
} from './types.js';

const BRANCH_RE = /^branch\s+([A-Za-z0-9_./-]+)(?:\s+(.*))?$/i;
const CHECKOUT_RE = /^(?:checkout|switch)\s+([A-Za-z0-9_./-]+)$/i;
const MERGE_RE = /^merge\s+([A-Za-z0-9_./-]+)(?:\s+(.*))?$/i;
const COMMIT_RE = /^commit(?:\s+(.*))?$/i;
const CHERRY_RE = /^cherry-pick\s+(.*)$/i;
const ATTR_PAIR_RE = /([a-zA-Z_-]+)\s*:\s*("([^"]*)"|[^\s]+)/g;

interface ParsedGitAttrs {
  id?: string;
  msg?: string;
  tag?: string;
  type?: FlowGitCommitType;
  order?: number;
  color?: string;
}

function parseGitAttrs(
  raw: string | undefined,
  unquote: (val: string) => string,
  lineNum: number,
  createError: DslErrorFactory
): ParsedGitAttrs {
  if (!raw || !raw.trim()) return {};
  const attrs: ParsedGitAttrs = {};
  ATTR_PAIR_RE.lastIndex = 0;
  let match: RegExpExecArray | null;
  let matchedChars = 0;

  while ((match = ATTR_PAIR_RE.exec(raw)) !== null) {
    matchedChars += match[0].length;
    const key = match[1]!.toLowerCase();
    const val = match[3] !== undefined ? unquote(`"${match[3]}"`) : match[2]!;
    if (key === 'id') {
      attrs.id = val;
    } else if (key === 'msg' || key === 'label') {
      attrs.msg = val;
    } else if (key === 'tag') {
      attrs.tag = val;
    } else if (key === 'color') {
      attrs.color = val;
    } else if (key === 'order') {
      const n = Number(val);
      if (!Number.isFinite(n)) {
        throw createError(`Invalid branch order "${val}".`, lineNum, 1, 'INVALID_GIT_GRAPH');
      }
      attrs.order = n;
    } else if (key === 'type') {
      const lower = val.toLowerCase();
      if (lower !== 'normal' && lower !== 'reverse' && lower !== 'highlight') {
        throw createError(`Unsupported commit type "${val}".`, lineNum, 1, 'INVALID_GIT_GRAPH');
      }
      attrs.type = lower;
    } else {
      throw createError(`Unknown gitgraph attribute "${key}".`, lineNum, 1, 'DSL_SYNTAX_ERROR');
    }
  }

  const leftover = raw.replace(ATTR_PAIR_RE, '').trim();
  if (leftover || matchedChars === 0) {
    throw createError(`Invalid gitgraph attribute syntax "${raw.trim()}".`, lineNum, 1, 'DSL_SYNTAX_ERROR');
  }

  return attrs;
}

export function parseGitGraphDslLines(
  lines: readonly string[],
  startIndex: number,
  helpers: Pick<SequenceDslParseHelpers, 'stripComment' | 'unquote' | 'createError'>,
  initialOrientation: 'LR' | 'TB' = 'LR'
): FlowGitGraph {
  const { stripComment, unquote, createError } = helpers;

  const mainBranchName = 'main';
  let orientation: 'LR' | 'TB' = initialOrientation;
  const branches: FlowGitBranch[] = [{ name: mainBranchName, order: 0 }];
  const branchMap = new Map<string, FlowGitBranch>([[mainBranchName, branches[0]!]]);
  const explicitBranches = new Set<string>();
  const headByBranch = new Map<string, string>();
  const commitById = new Map<string, FlowGitCommit>();
  const commits: FlowGitCommit[] = [];
  let activeBranch = mainBranchName;

  for (let idx = startIndex; idx < lines.length; idx++) {
    const lineNum = idx + 1;
    const stripped = stripComment(lines[idx]!).trim();
    if (!stripped) continue;

    const dirMatch = /^direction\s+(LR|TB)$/i.exec(stripped);
    if (dirMatch) {
      orientation = dirMatch[1]!.toUpperCase() === 'TB' ? 'TB' : 'LR';
      continue;
    }

    const brMatch = BRANCH_RE.exec(stripped);
    if (brMatch) {
      const name = brMatch[1]!;
      const attrs = parseGitAttrs(brMatch[2], unquote, lineNum, createError);
      if (explicitBranches.has(name)) {
        throw createError(`Duplicate branch "${name}".`, lineNum, 1, 'DUPLICATE_ID');
      }
      explicitBranches.add(name);
      const existing = branchMap.get(name);
      if (existing) {
        if (attrs.order !== undefined) existing.order = attrs.order;
        if (attrs.color) existing.color = attrs.color;
      } else {
        const entry: FlowGitBranch = {
          name,
          ...(attrs.order !== undefined ? { order: attrs.order } : { order: branches.length }),
          ...(attrs.color ? { color: attrs.color } : {}),
        };
        branches.push(entry);
        branchMap.set(name, entry);
      }
      const parentHead = headByBranch.get(activeBranch);
      if (parentHead && !headByBranch.has(name)) {
        headByBranch.set(name, parentHead);
      }
      activeBranch = name;
      continue;
    }

    const coMatch = CHECKOUT_RE.exec(stripped);
    if (coMatch) {
      const name = coMatch[1]!;
      if (!branchMap.has(name)) {
        throw createError(`Cannot checkout undeclared branch "${name}".`, lineNum, 1, 'INVALID_GIT_GRAPH');
      }
      activeBranch = name;
      continue;
    }

    const mergeMatch = MERGE_RE.exec(stripped);
    if (mergeMatch) {
      const sourceBranch = mergeMatch[1]!;
      if (!branchMap.has(sourceBranch)) {
        throw createError(`Cannot merge undeclared branch "${sourceBranch}".`, lineNum, 1, 'INVALID_GIT_GRAPH');
      }
      const sourceHead = headByBranch.get(sourceBranch);
      if (!sourceHead) {
        throw createError(`Branch "${sourceBranch}" has no commits to merge.`, lineNum, 1, 'INVALID_GIT_GRAPH');
      }
      const attrs = parseGitAttrs(mergeMatch[2], unquote, lineNum, createError);
      const id = attrs.id ?? `c${commits.length + 1}`;
      if (commitById.has(id)) {
        throw createError(`Duplicate commit id "${id}".`, lineNum, 1, 'DUPLICATE_ID');
      }
      const currentHead = headByBranch.get(activeBranch);
      const parents = currentHead && currentHead !== sourceHead ? [currentHead, sourceHead] : [sourceHead];
      const commit: FlowGitCommit = {
        id,
        branch: activeBranch,
        label: attrs.msg ?? `merge ${sourceBranch}`,
        ...(attrs.type ? { type: attrs.type } : {}),
        ...(attrs.tag ? { tag: attrs.tag } : {}),
        parents,
      };
      commits.push(commit);
      commitById.set(id, commit);
      headByBranch.set(activeBranch, id);
      continue;
    }

    const cherryMatch = CHERRY_RE.exec(stripped);
    if (cherryMatch) {
      const spec = cherryMatch[1]!.trim();
      const attrs: ParsedGitAttrs = spec.includes(':')
        ? parseGitAttrs(spec, unquote, lineNum, createError)
        : { id: unquote(spec) };
      const targetSrcId = attrs.id;
      if (!targetSrcId || !commitById.has(targetSrcId)) {
        throw createError(`Cherry-pick target commit "${targetSrcId ?? ''}" not found.`, lineNum, 1, 'INVALID_GIT_GRAPH');
      }
      const newId = `c${commits.length + 1}`;
      const currentHead = headByBranch.get(activeBranch);
      const commit: FlowGitCommit = {
        id: newId,
        branch: activeBranch,
        label: attrs.msg ?? `pick ${targetSrcId}`,
        ...(attrs.type ? { type: attrs.type } : {}),
        ...(attrs.tag ? { tag: attrs.tag } : {}),
        ...(currentHead ? { parents: [currentHead] } : {}),
        cherryPickFrom: targetSrcId,
      };
      commits.push(commit);
      commitById.set(newId, commit);
      headByBranch.set(activeBranch, newId);
      continue;
    }

    const commitMatch = COMMIT_RE.exec(stripped);
    if (commitMatch) {
      const attrs = parseGitAttrs(commitMatch[1], unquote, lineNum, createError);
      const id = attrs.id ?? `c${commits.length + 1}`;
      if (commitById.has(id)) {
        throw createError(`Duplicate commit id "${id}".`, lineNum, 1, 'DUPLICATE_ID');
      }
      const currentHead = headByBranch.get(activeBranch);
      const commit: FlowGitCommit = {
        id,
        branch: activeBranch,
        ...(attrs.msg ? { label: attrs.msg } : {}),
        ...(attrs.type ? { type: attrs.type } : {}),
        ...(attrs.tag ? { tag: attrs.tag } : {}),
        ...(currentHead ? { parents: [currentHead] } : {}),
      };
      commits.push(commit);
      commitById.set(id, commit);
      headByBranch.set(activeBranch, id);
      continue;
    }

    throw createError(`Unrecognized gitgraph statement "${stripped}".`, lineNum, 1);
  }

  return {
    mainBranchName,
    orientation,
    branches,
    commits,
  };
}

export function serializeGitGraphDsl(
  graph: FlowGitGraph,
  includeHeader: boolean,
  formatText: (text: string, forceQuote?: boolean) => string
): string {
  const lines: string[] = [];
  const orient = graph.orientation === 'TB' ? 'TB' : 'LR';
  if (includeHeader) {
    lines.push(`gitgraph ${orient}`);
  }

  const mainName = graph.mainBranchName ?? graph.branches[0]?.name ?? 'main';
  const declaredBranches = new Set<string>([mainName]);
  const mainBranch = graph.branches.find((b) => b.name === mainName);
  if (mainBranch && (mainBranch.color || (mainBranch.order !== undefined && mainBranch.order !== 0))) {
    const parts = [`branch ${mainName}`];
    if (mainBranch.order !== undefined) parts.push(`order: ${mainBranch.order}`);
    if (mainBranch.color) parts.push(`color: ${formatText(mainBranch.color, true)}`);
    lines.push(parts.join(' '));
  }

  const branchOrderMap = new Map<string, FlowGitBranch>(graph.branches.map((b) => [b.name, b]));
  const branchOfCommit = new Map<string, string>(graph.commits.map((c) => [c.id, c.branch]));
  let activeBranch = mainName;

  for (const commit of graph.commits) {
    if (!declaredBranches.has(commit.branch)) {
      declaredBranches.add(commit.branch);
      const br = branchOrderMap.get(commit.branch);
      const parts = [`branch ${commit.branch}`];
      if (br?.order !== undefined) parts.push(`order: ${br.order}`);
      if (br?.color) parts.push(`color: ${formatText(br.color, true)}`);
      lines.push(parts.join(' '));
      activeBranch = commit.branch;
    } else if (commit.branch !== activeBranch) {
      lines.push(`checkout ${commit.branch}`);
      activeBranch = commit.branch;
    }

    if (commit.cherryPickFrom) {
      const parts = [`cherry-pick id: ${formatText(commit.cherryPickFrom, true)}`];
      if (commit.tag) parts.push(`tag: ${formatText(commit.tag, true)}`);
      if (commit.label) parts.push(`msg: ${formatText(commit.label, true)}`);
      if (commit.type && commit.type !== 'normal') parts.push(`type: ${commit.type.toUpperCase()}`);
      lines.push(`  ${parts.join(' ')}`);
      continue;
    }

    const parents = commit.parents ?? [];
    if (parents.length >= 2) {
      const srcBranch = branchOfCommit.get(parents[1]!) ?? mainName;
      const parts = [`merge ${srcBranch}`, `id: ${formatText(commit.id, true)}`];
      if (commit.label) parts.push(`msg: ${formatText(commit.label, true)}`);
      if (commit.tag) parts.push(`tag: ${formatText(commit.tag, true)}`);
      if (commit.type && commit.type !== 'normal') parts.push(`type: ${commit.type.toUpperCase()}`);
      lines.push(`  ${parts.join(' ')}`);
      continue;
    }

    const parts = ['commit', `id: ${formatText(commit.id, true)}`];
    if (commit.label) parts.push(`msg: ${formatText(commit.label, true)}`);
    if (commit.tag) parts.push(`tag: ${formatText(commit.tag, true)}`);
    if (commit.type && commit.type !== 'normal') parts.push(`type: ${commit.type.toUpperCase()}`);
    lines.push(`  ${parts.join(' ')}`);
  }

  for (const br of graph.branches) {
    if (!declaredBranches.has(br.name)) {
      const parts = [`branch ${br.name}`];
      if (br.order !== undefined) parts.push(`order: ${br.order}`);
      if (br.color) parts.push(`color: ${formatText(br.color, true)}`);
      lines.push(parts.join(' '));
    }
  }

  return lines.join('\n');
}
