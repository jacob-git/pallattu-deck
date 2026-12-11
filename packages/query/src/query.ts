import { compileToRestFilter, compileToSql, compileToUrlParams, formatQuerySummary } from './compile.js';
import { evaluateQueryAst } from './evaluate.js';
import { QueryHistoryStack } from './history.js';
import {
  createQueryDom,
  renderQueryBuilder,
  type AsyncOptionState,
  type QueryDomHandles,
} from './render-builder.js';
import { QUERY_SCHEMA_VERSION, cloneQueryAst } from './serialize.js';
import {
  addNodeToGroup,
  createDefaultGroup,
  createDefaultRule,
  moveNodeRelativeToTarget,
  patchNodeInAst,
  removeNodeFromAst,
  reorderNodeInAst,
} from './tree-ops.js';
import type {
  ParameterizedSqlResult,
  QueryAst,
  QueryFieldSchema,
  QueryOperator,
  QueryRuleValue,
  RestFilterResult,
  SqlCompileOptions,
} from './types.js';
import { ensureQueryStyles } from './ui-styles.js';
import {
  defaultQueryMessages,
  type PallattuQueryOptions,
  type PallattuQueryState,
  type QueryChangeAction,
  type QueryMessages,
  type QueryTextDirection,
  type QueryTheme,
  type QueryViewMode,
} from './ui-types.js';
import { getOperatorsForFieldType, validateQueryAst } from './validate.js';

function createEmptyAst(): QueryAst {
  return {
    schemaVersion: QUERY_SCHEMA_VERSION,
    root: {
      id: 'root',
      kind: 'group',
      combinator: 'and',
      children: [],
    },
  };
}

export class PallattuQuery {
  private readonly container: HTMLElement;
  private options: PallattuQueryOptions;
  private ast: QueryAst;
  private viewMode: QueryViewMode;
  private history = new QueryHistoryStack(100);
  private asyncFieldOptions = new Map<string, AsyncOptionState>();
  private asyncTokens = new Map<string, number>();
  private asyncSeq = 0;
  private draggedNodeId: string | null = null;
  private destroyed = false;

  private readonly dom: QueryDomHandles;
  private readonly onClickBound: (e: MouseEvent) => void;
  private readonly onChangeBound: (e: Event) => void;
  private readonly onKeyDownBound: (e: KeyboardEvent) => void;
  private readonly onDragStartBound: (e: DragEvent) => void;
  private readonly onDragOverBound: (e: DragEvent) => void;
  private readonly onDropBound: (e: DragEvent) => void;
  private readonly onDragEndBound: () => void;

  constructor(container: HTMLElement, options: PallattuQueryOptions) {
    if (typeof document === 'undefined') {
      throw new Error('PallattuQuery requires a browser DOM environment.');
    }
    this.container = container;
    this.options = { ...options };
    this.ast = options.ast ? cloneQueryAst(options.ast) : createEmptyAst();
    this.viewMode = options.viewMode ?? 'builder';

    const rootNode = container.getRootNode?.();
    if (typeof ShadowRoot !== 'undefined' && rootNode instanceof ShadowRoot) {
      ensureQueryStyles(rootNode);
    } else {
      ensureQueryStyles(container.ownerDocument);
    }

    this.dom = createQueryDom(container.ownerDocument);
    this.container.replaceChildren(this.dom.root);

    this.onClickBound = (e) => this.handleClick(e);
    this.onChangeBound = (e) => this.handleInputChange(e);
    this.onKeyDownBound = (e) => this.handleKeyDown(e);
    this.onDragStartBound = (e) => {
      const target = (e.target as HTMLElement | null)?.closest<HTMLElement>('[data-node-id][data-node-kind="rule"]');
      if (!target) return;
      this.draggedNodeId = target.dataset.nodeId ?? null;
      target.dataset.dragging = 'true';
    };
    this.onDragOverBound = (e) => {
      if (this.draggedNodeId) e.preventDefault();
    };
    this.onDropBound = (e) => {
      if (!this.draggedNodeId) return;
      e.preventDefault();
      const targetGroup = (e.target as HTMLElement | null)?.closest<HTMLElement>('[data-node-kind="group"]');
      const targetRule = (e.target as HTMLElement | null)?.closest<HTMLElement>('[data-node-kind="rule"]');
      const srcId = this.draggedNodeId;
      this.draggedNodeId = null;

      if (targetGroup && targetGroup.dataset.nodeId) {
        let targetIndex: number | undefined;
        if (targetRule && targetRule.dataset.nodeId && targetRule.parentElement) {
          const children = [...targetRule.parentElement.children];
          targetIndex = children.indexOf(targetRule);
        }
        const next = moveNodeRelativeToTarget(this.ast, srcId, targetGroup.dataset.nodeId, targetIndex);
        if (next !== this.ast) {
          this.commitAst(next, 'reorder', this.getMessages().movedNodeAnnouncement);
        }
      }
    };
    this.onDragEndBound = () => {
      this.draggedNodeId = null;
      this.render();
    };

    this.dom.root.addEventListener('click', this.onClickBound);
    this.dom.root.addEventListener('change', this.onChangeBound);
    this.dom.root.addEventListener('keydown', this.onKeyDownBound);
    this.dom.root.addEventListener('dragstart', this.onDragStartBound);
    this.dom.root.addEventListener('dragover', this.onDragOverBound);
    this.dom.root.addEventListener('drop', this.onDropBound);
    this.dom.root.addEventListener('dragend', this.onDragEndBound);

    this.prefetchAsyncOptions();
    this.render();
  }

  private getTheme(): QueryTheme {
    return this.options.theme ?? 'light';
  }

  private getDirection(): QueryTextDirection {
    return this.options.dir ?? 'ltr';
  }

  private isEditable(): boolean {
    return this.options.editable ?? true;
  }

  private getMaxDepth(): number {
    return Math.max(1, this.options.maxDepth ?? 6);
  }

  private getMessages(): QueryMessages {
    return { ...defaultQueryMessages, ...(this.options.messages ?? {}) };
  }

  private announce(message: string): void {
    if (!this.destroyed) {
      this.dom.liveRegion.textContent = message;
    }
  }

  private prefetchAsyncOptions(): void {
    const loader = this.options.loadFieldOptions;
    if (!loader) return;
    const fieldsToFetch = new Set<string>();
    const collect = (node: QueryAst['root']): void => {
      for (const child of node.children) {
        if (child.kind === 'rule' && child.field) fieldsToFetch.add(child.field);
        else if (child.kind === 'group') collect(child);
      }
    };
    collect(this.ast.root);
    for (const field of fieldsToFetch) {
      void this.loadOptionsForField(field);
    }
  }

  private async loadOptionsForField(fieldName: string, search = ''): Promise<void> {
    const loader = this.options.loadFieldOptions;
    if (!loader || !fieldName || this.asyncFieldOptions.get(fieldName)?.status === 'loading') {
      return;
    }
    this.asyncSeq += 1;
    const token = this.asyncSeq;
    this.asyncTokens.set(fieldName, token);
    this.asyncFieldOptions.set(fieldName, { status: 'loading' });
    this.render();

    try {
      const options = await loader(fieldName, search);
      if (this.destroyed || this.asyncTokens.get(fieldName) !== token) return;
      this.asyncFieldOptions.set(fieldName, { status: 'loaded', options });
      this.render();
    } catch (err) {
      if (this.destroyed || this.asyncTokens.get(fieldName) !== token) return;
      const error = err instanceof Error ? err : new Error(String(err));
      this.asyncFieldOptions.set(fieldName, { status: 'error', errorMessage: error.message });
      this.options.onError?.(error);
      this.render();
    }
  }

  private commitAst(nextAst: QueryAst, action: QueryChangeAction, announcement?: string): void {
    this.history.push(this.ast);
    this.ast = nextAst;
    this.prefetchAsyncOptions();
    this.render();

    const validation = validateQueryAst(this.ast, this.options.schema, { maxDepth: this.getMaxDepth() });
    const summary = formatQuerySummary(this.ast, this.options.schema);
    this.options.onChange?.({
      ast: cloneQueryAst(this.ast),
      action,
      valid: validation.valid,
      issues: validation.issues,
      summary,
    });
    if (announcement) this.announce(announcement);
  }

  private parseRuleInputValue(raw: string, fieldDef: QueryFieldSchema | undefined, operator: QueryOperator): QueryRuleValue {
    if (operator === 'in' || operator === 'notIn') {
      const parts = raw
        .split(',')
        .map((s) => s.trim())
        .filter((s) => s.length > 0);
      if (fieldDef?.type === 'number') {
        return parts.map((p) => Number(p)).filter((n) => Number.isFinite(n));
      }
      return parts;
    }
    if (fieldDef?.type === 'number') {
      const n = Number(raw);
      return Number.isFinite(n) ? n : raw;
    }
    if (fieldDef?.type === 'boolean') {
      return raw === 'true';
    }
    return raw;
  }

  private handleClick(e: MouseEvent): void {
    const btn = (e.target as HTMLElement | null)?.closest<HTMLButtonElement>('button[data-action]');
    if (!btn || btn.disabled) return;
    const action = btn.dataset.action;
    const msgs = this.getMessages();

    if (action === 'toggle-mode') {
      this.viewMode = this.viewMode === 'builder' ? 'compact' : 'builder';
      this.render();
      return;
    }
    if (action === 'undo') {
      this.undo();
      return;
    }
    if (action === 'redo') {
      this.redo();
      return;
    }
    if (action === 'clear') {
      this.commitAst(
        {
          ...cloneQueryAst(this.ast),
          root: { ...this.ast.root, children: [] },
        },
        'clear',
        msgs.clearedAnnouncement
      );
      return;
    }

    if (!this.isEditable()) return;

    if (action === 'add-rule') {
      const groupId = btn.dataset.groupId ?? this.ast.root.id;
      const rule = createDefaultRule(this.options.schema);
      this.commitAst(addNodeToGroup(this.ast, groupId, rule), 'add-rule', msgs.addedRuleAnnouncement);
      return;
    }
    if (action === 'add-group') {
      const groupId = btn.dataset.groupId ?? this.ast.root.id;
      const group = createDefaultGroup('or');
      this.commitAst(addNodeToGroup(this.ast, groupId, group), 'add-group', msgs.addedGroupAnnouncement);
      return;
    }

    const nodeId = btn.dataset.nodeId;
    if (!nodeId) return;

    if (action === 'remove-node') {
      this.commitAst(removeNodeFromAst(this.ast, nodeId), 'remove-node', msgs.removedNodeAnnouncement);
    } else if (action === 'set-combinator') {
      const comb = btn.dataset.combinator === 'or' ? 'or' : 'and';
      this.commitAst(
        patchNodeInAst(this.ast, nodeId, (node) =>
          node.kind === 'group' ? { ...node, combinator: comb } : node
        ),
        'update-node'
      );
    } else if (action === 'toggle-not') {
      this.commitAst(
        patchNodeInAst(this.ast, nodeId, (node) => ({ ...node, not: !node.not })),
        'update-node'
      );
    } else if (action === 'move-up') {
      this.commitAst(reorderNodeInAst(this.ast, nodeId, -1), 'reorder', msgs.movedNodeAnnouncement);
    } else if (action === 'move-down') {
      this.commitAst(reorderNodeInAst(this.ast, nodeId, 1), 'reorder', msgs.movedNodeAnnouncement);
    }
  }

  private handleInputChange(e: Event): void {
    if (!this.isEditable()) return;
    const target = e.target as HTMLInputElement | HTMLSelectElement | null;
    if (!target || !target.dataset.role || !target.dataset.nodeId) return;
    const nodeId = target.dataset.nodeId;
    const role = target.dataset.role;

    if (role === 'rule-field') {
      const nextField = target.value;
      const fieldDef = this.options.schema.find((f) => f.name === nextField);
      const allowedOps = fieldDef
        ? (fieldDef.operators ?? getOperatorsForFieldType(fieldDef.type))
        : (['eq'] as const);
      const nextOp = allowedOps[0] ?? 'eq';
      const defaultValue =
        fieldDef?.options?.[0]?.value ??
        (fieldDef?.type === 'number' ? 0 : fieldDef?.type === 'boolean' ? true : '');

      this.commitAst(
        patchNodeInAst(this.ast, nodeId, (node) =>
          node.kind === 'rule'
            ? { ...node, field: nextField, operator: nextOp, value: defaultValue }
            : node
        ),
        'update-node'
      );
      return;
    }

    if (role === 'rule-operator') {
      const nextOp = target.value as QueryOperator;
      this.commitAst(
        patchNodeInAst(this.ast, nodeId, (node) => {
          if (node.kind !== 'rule') return node;
          let value = node.value;
          if (nextOp === 'isEmpty' || nextOp === 'isNotEmpty') value = undefined;
          else if (nextOp === 'relativeDate') value = 'last_7_days';
          else if (nextOp === 'between') value = ['', ''];
          else if (Array.isArray(value)) value = '';
          return { ...node, operator: nextOp, value };
        }),
        'update-node'
      );
      return;
    }

    if (role === 'rule-value') {
      this.commitAst(
        patchNodeInAst(this.ast, nodeId, (node) => {
          if (node.kind !== 'rule') return node;
          const fieldDef = this.options.schema.find((f) => f.name === node.field);
          return { ...node, value: this.parseRuleInputValue(target.value, fieldDef, node.operator) };
        }),
        'update-node'
      );
      return;
    }

    if (role === 'rule-value-min' || role === 'rule-value-max') {
      const isMin = role === 'rule-value-min';
      this.commitAst(
        patchNodeInAst(this.ast, nodeId, (node) => {
          if (node.kind !== 'rule') return node;
          const fieldDef = this.options.schema.find((f) => f.name === node.field);
          const tuple = Array.isArray(node.value) ? [...node.value] : ['', ''];
          const raw = target.value;
          const parsed: string | number =
            fieldDef?.type === 'number' && raw !== '' && Number.isFinite(Number(raw))
              ? Number(raw)
              : raw;
          if (isMin) tuple[0] = parsed;
          else tuple[1] = parsed;
          return { ...node, value: [tuple[0] ?? '', tuple[1] ?? ''] };
        }),
        'update-node'
      );
    }
  }

  private handleKeyDown(e: KeyboardEvent): void {
    const isMeta = e.ctrlKey || e.metaKey;
    if (isMeta && e.key.toLowerCase() === 'z' && !e.shiftKey) {
      e.preventDefault();
      this.undo();
      return;
    }
    if ((isMeta && e.key.toLowerCase() === 'y') || (isMeta && e.key.toLowerCase() === 'z' && e.shiftKey)) {
      e.preventDefault();
      this.redo();
      return;
    }

    if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown') && this.isEditable()) {
      const targetNode = (e.target as HTMLElement | null)?.closest<HTMLElement>('[data-node-id]');
      const nodeId = targetNode?.dataset.nodeId;
      if (nodeId && nodeId !== this.ast.root.id) {
        e.preventDefault();
        this.commitAst(
          reorderNodeInAst(this.ast, nodeId, e.key === 'ArrowUp' ? -1 : 1),
          'reorder',
          this.getMessages().movedNodeAnnouncement
        );
      }
    }
  }

  update(nextOptions: Partial<PallattuQueryOptions>): void {
    if (this.destroyed) return;
    const prevAst = this.options.ast;
    this.options = { ...this.options, ...nextOptions };
    if (nextOptions.ast && nextOptions.ast !== prevAst) {
      this.ast = cloneQueryAst(nextOptions.ast);
      this.history.clear();
      this.prefetchAsyncOptions();
    }
    if (nextOptions.viewMode) {
      this.viewMode = nextOptions.viewMode;
    }
    this.render();
  }

  getAst(): QueryAst {
    return cloneQueryAst(this.ast);
  }

  setAst(ast: QueryAst): void {
    if (this.destroyed) return;
    this.commitAst(cloneQueryAst(ast), 'api');
  }

  setViewMode(mode: QueryViewMode): void {
    if (this.destroyed) return;
    this.viewMode = mode;
    this.render();
  }

  setTheme(theme: QueryTheme): void {
    this.update({ theme });
  }

  setDirection(dir: QueryTextDirection): void {
    this.update({ dir });
  }

  undo(): boolean {
    if (this.destroyed || !this.isEditable()) return false;
    const prev = this.history.undo(this.ast);
    if (!prev) return false;
    this.ast = prev;
    this.render();
    const validation = validateQueryAst(this.ast, this.options.schema, { maxDepth: this.getMaxDepth() });
    this.options.onChange?.({
      ast: cloneQueryAst(this.ast),
      action: 'undo',
      valid: validation.valid,
      issues: validation.issues,
      summary: formatQuerySummary(this.ast, this.options.schema),
    });
    this.announce(this.getMessages().undidAnnouncement);
    return true;
  }

  redo(): boolean {
    if (this.destroyed || !this.isEditable()) return false;
    const next = this.history.redo(this.ast);
    if (!next) return false;
    this.ast = next;
    this.render();
    const validation = validateQueryAst(this.ast, this.options.schema, { maxDepth: this.getMaxDepth() });
    this.options.onChange?.({
      ast: cloneQueryAst(this.ast),
      action: 'redo',
      valid: validation.valid,
      issues: validation.issues,
      summary: formatQuerySummary(this.ast, this.options.schema),
    });
    this.announce(this.getMessages().redidAnnouncement);
    return true;
  }

  getState(): PallattuQueryState {
    const validation = validateQueryAst(this.ast, this.options.schema, { maxDepth: this.getMaxDepth() });
    return {
      ast: cloneQueryAst(this.ast),
      viewMode: this.viewMode,
      valid: validation.valid,
      issues: validation.issues,
      summary: formatQuerySummary(this.ast, this.options.schema),
      canUndo: this.history.canUndo(),
      canRedo: this.history.canRedo(),
    };
  }

  evaluate<T extends Record<string, unknown>>(records: readonly T[], nowMs?: number): T[] {
    return evaluateQueryAst(this.ast, records, this.options.schema, nowMs);
  }

  toSql(options?: SqlCompileOptions): ParameterizedSqlResult {
    return compileToSql(this.ast, this.options.schema, options);
  }

  toRestFilter(): RestFilterResult {
    return compileToRestFilter(this.ast);
  }

  toUrlParams(): string {
    return compileToUrlParams(this.ast);
  }

  getSummary(): string {
    return formatQuerySummary(this.ast, this.options.schema);
  }

  private render(): void {
    if (this.destroyed) return;
    const validation = validateQueryAst(this.ast, this.options.schema, { maxDepth: this.getMaxDepth() });
    renderQueryBuilder(this.dom, {
      ast: this.ast,
      schema: this.options.schema,
      theme: this.getTheme(),
      dir: this.getDirection(),
      viewMode: this.viewMode,
      editable: this.isEditable(),
      showSummary: this.options.showSummary ?? true,
      maxDepth: this.getMaxDepth(),
      canUndo: this.history.canUndo(),
      canRedo: this.history.canRedo(),
      valid: validation.valid,
      issues: validation.issues,
      messages: this.getMessages(),
      asyncFieldOptions: this.asyncFieldOptions,
    });
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.dom.root.removeEventListener('click', this.onClickBound);
    this.dom.root.removeEventListener('change', this.onChangeBound);
    this.dom.root.removeEventListener('keydown', this.onKeyDownBound);
    this.dom.root.removeEventListener('dragstart', this.onDragStartBound);
    this.dom.root.removeEventListener('dragover', this.onDragOverBound);
    this.dom.root.removeEventListener('drop', this.onDropBound);
    this.dom.root.removeEventListener('dragend', this.onDragEndBound);
    this.container.replaceChildren();
  }
}
