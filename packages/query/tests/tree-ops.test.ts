import { describe, expect, it } from 'vitest';
import {
  QUERY_SCHEMA_VERSION,
  QueryHistoryStack,
  addNodeToGroup,
  createDefaultGroup,
  createDefaultRule,
  moveNodeRelativeToTarget,
  patchNodeInAst,
  removeNodeFromAst,
  reorderNodeInAst,
  type QueryAst,
  type QueryFieldSchema,
} from '../src/index.js';

const schema: QueryFieldSchema[] = [
  { name: 'status', label: 'Status', type: 'enum', options: [{ value: 'open', label: 'Open' }] },
  { name: 'amount', label: 'Amount', type: 'number' },
];

describe('@pallattu/query tree-ops & QueryHistoryStack', () => {
  const baseAst: QueryAst = {
    schemaVersion: QUERY_SCHEMA_VERSION,
    root: {
      id: 'root',
      kind: 'group',
      combinator: 'and',
      children: [
        { id: 'r1', kind: 'rule', field: 'status', operator: 'eq', value: 'open' },
        { id: 'r2', kind: 'rule', field: 'amount', operator: 'gte', value: 100 },
      ],
    },
  };

  it('adds, patches, reorders, moves across groups, and removes nodes immutably', () => {
    const newGroup = createDefaultGroup('or');
    const withGroup = addNodeToGroup(baseAst, 'root', newGroup);
    expect(withGroup.root.children).toHaveLength(3);

    const moved = moveNodeRelativeToTarget(withGroup, 'r2', newGroup.id, 0);
    expect(moved.root.children).toHaveLength(2);
    const innerGroup = moved.root.children[1];
    expect(innerGroup?.kind === 'group' && innerGroup.children[0]?.id).toBe('r2');

    const reordered = reorderNodeInAst(baseAst, 'r1', 1);
    expect(reordered.root.children.map((c) => c.id)).toEqual(['r2', 'r1']);

    const patched = patchNodeInAst(baseAst, 'r2', (n) =>
      n.kind === 'rule' ? { ...n, value: 500 } : n
    );
    expect(patched.root.children[1]?.kind === 'rule' && patched.root.children[1].value).toBe(500);

    const removed = removeNodeFromAst(patched, 'r1');
    expect(removed.root.children.map((c) => c.id)).toEqual(['r2']);

    const defRule = createDefaultRule(schema);
    expect(defRule.field).toBe('status');
    expect(defRule.value).toBe('open');
  });

  it('supports undo and redo snapshots', () => {
    const history = new QueryHistoryStack(20);
    expect(history.canUndo()).toBe(false);
    history.push(baseAst);
    const nextAst = addNodeToGroup(baseAst, 'root', createDefaultRule(schema));
    const undone = history.undo(nextAst);
    expect(undone?.root.children).toHaveLength(2);
    const redone = history.redo(undone!);
    expect(redone?.root.children).toHaveLength(3);
  });
});
