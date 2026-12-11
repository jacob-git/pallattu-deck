import { cloneQueryAst } from './serialize.js';
import type { QueryAst, QueryFieldSchema, QueryGroup, QueryNode, QueryOperator, QueryRule } from './types.js';
import { getOperatorsForFieldType } from './validate.js';

let idCounter = 1;

export function nextQueryNodeId(prefix: string): string {
  const id = `${prefix}-${idCounter}`;
  idCounter += 1;
  return id;
}

export function createDefaultRule(schema: readonly QueryFieldSchema[]): QueryRule {
  const firstField = schema[0];
  const ops: readonly QueryOperator[] = firstField
    ? (firstField.operators ?? getOperatorsForFieldType(firstField.type))
    : ['eq'];
  const op = ops[0] ?? 'eq';
  const defaultValue =
    op === 'isEmpty' || op === 'isNotEmpty'
      ? undefined
      : firstField?.options?.[0]?.value ??
        (firstField?.type === 'number'
          ? 0
          : firstField?.type === 'boolean'
            ? true
            : '');
  return {
    id: nextQueryNodeId('rule'),
    kind: 'rule',
    field: firstField?.name ?? '',
    operator: op,
    ...(defaultValue !== undefined ? { value: defaultValue } : {}),
  };
}

export function createDefaultGroup(combinator: 'and' | 'or' = 'and'): QueryGroup {
  return {
    id: nextQueryNodeId('group'),
    kind: 'group',
    combinator,
    children: [],
  };
}

function updateGroupInTree(
  group: QueryGroup,
  targetGroupId: string,
  updater: (g: QueryGroup) => QueryGroup
): QueryGroup {
  if (group.id === targetGroupId) {
    return updater(group);
  }
  let changed = false;
  const nextChildren = group.children.map((child) => {
    if (child.kind !== 'group') return child;
    const updated = updateGroupInTree(child, targetGroupId, updater);
    if (updated !== child) changed = true;
    return updated;
  });
  return changed ? { ...group, children: nextChildren } : group;
}

export function addNodeToGroup(ast: QueryAst, groupId: string, node: QueryNode): QueryAst {
  const cloned = cloneQueryAst(ast);
  return {
    ...cloned,
    root: updateGroupInTree(cloned.root, groupId, (g) => ({
      ...g,
      children: [...g.children, node],
    })),
  };
}

export function patchNodeInAst(
  ast: QueryAst,
  nodeId: string,
  updater: (node: QueryNode) => QueryNode
): QueryAst {
  const cloned = cloneQueryAst(ast);
  const walk = (node: QueryNode): QueryNode => {
    if (node.id === nodeId) {
      return updater(node);
    }
    if (node.kind === 'group') {
      let changed = false;
      const children = node.children.map((c) => {
        const next = walk(c);
        if (next !== c) changed = true;
        return next;
      });
      return changed ? { ...node, children } : node;
    }
    return node;
  };
  return {
    ...cloned,
    root: walk(cloned.root) as QueryGroup,
  };
}

export function removeNodeFromAst(ast: QueryAst, nodeId: string): QueryAst {
  const cloned = cloneQueryAst(ast);
  if (cloned.root.id === nodeId) {
    return {
      ...cloned,
      root: { ...cloned.root, children: [] },
    };
  }
  const walk = (group: QueryGroup): QueryGroup => {
    const nextChildren: QueryNode[] = [];
    for (const child of group.children) {
      if (child.id === nodeId) continue;
      nextChildren.push(child.kind === 'group' ? walk(child) : child);
    }
    return { ...group, children: nextChildren };
  };
  return {
    ...cloned,
    root: walk(cloned.root),
  };
}

export function reorderNodeInAst(
  ast: QueryAst,
  nodeId: string,
  delta: -1 | 1
): QueryAst {
  const cloned = cloneQueryAst(ast);
  const walk = (group: QueryGroup): { group: QueryGroup; moved: boolean } => {
    const idx = group.children.findIndex((c) => c.id === nodeId);
    if (idx !== -1) {
      const targetIdx = idx + delta;
      if (targetIdx < 0 || targetIdx >= group.children.length) {
        return { group, moved: false };
      }
      const next = [...group.children];
      const [item] = next.splice(idx, 1);
      next.splice(targetIdx, 0, item!);
      return { group: { ...group, children: next }, moved: true };
    }

    for (let i = 0; i < group.children.length; i++) {
      const child = group.children[i]!;
      if (child.kind === 'group') {
        const res = walk(child);
        if (res.moved) {
          const next = [...group.children];
          next[i] = res.group;
          return { group: { ...group, children: next }, moved: true };
        }
      }
    }
    return { group, moved: false };
  };

  const res = walk(cloned.root);
  return {
    ...cloned,
    root: res.group,
  };
}

export function moveNodeRelativeToTarget(
  ast: QueryAst,
  sourceNodeId: string,
  targetGroupId: string,
  targetIndex?: number
): QueryAst {
  if (sourceNodeId === targetGroupId) return ast;
  let extracted: QueryNode | null = null;
  const cloned = cloneQueryAst(ast);

  const containsId = (node: QueryNode, id: string): boolean => {
    if (node.id === id) return true;
    if (node.kind === 'group') return node.children.some((c) => containsId(c, id));
    return false;
  };

  const findAndRemove = (group: QueryGroup): QueryGroup => {
    const next: QueryNode[] = [];
    for (const child of group.children) {
      if (child.id === sourceNodeId) {
        extracted = child;
        continue;
      }
      next.push(child.kind === 'group' ? findAndRemove(child) : child);
    }
    return { ...group, children: next };
  };

  const withoutSourceRoot = findAndRemove(cloned.root);
  if (!extracted) return ast;
  if (containsId(extracted, targetGroupId)) return ast;

  const insertIntoTarget = (group: QueryGroup): QueryGroup => {
    if (group.id === targetGroupId) {
      const next = [...group.children];
      const clampedIdx =
        targetIndex === undefined
          ? next.length
          : Math.max(0, Math.min(next.length, targetIndex));
      next.splice(clampedIdx, 0, extracted!);
      return { ...group, children: next };
    }
    return {
      ...group,
      children: group.children.map((c) => (c.kind === 'group' ? insertIntoTarget(c) : c)),
    };
  };

  return {
    ...cloned,
    root: insertIntoTarget(withoutSourceRoot),
  };
}

export function flattenActiveRules(ast: QueryAst): QueryRule[] {
  const out: QueryRule[] = [];
  const walk = (node: QueryNode): void => {
    if (node.kind === 'rule') {
      out.push(node);
      return;
    }
    for (const child of node.children) walk(child);
  };
  walk(ast.root);
  return out;
}
