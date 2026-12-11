import { formatQuerySummary } from './compile.js';
import type {
  QueryAst,
  QueryFieldOption,
  QueryFieldSchema,
  QueryGroup,
  QueryNode,
  QueryOperator,
  QueryRule,
  QueryValidationIssue,
  RelativeDatePreset,
} from './types.js';
import type {
  QueryMessages,
  QueryTextDirection,
  QueryTheme,
  QueryViewMode,
} from './ui-types.js';
import { getOperatorsForFieldType } from './validate.js';

export interface AsyncOptionState {
  status: 'loading' | 'loaded' | 'error';
  options?: readonly QueryFieldOption[];
  errorMessage?: string;
}

export interface QueryRenderContext {
  ast: QueryAst;
  schema: readonly QueryFieldSchema[];
  theme: QueryTheme;
  dir: QueryTextDirection;
  viewMode: QueryViewMode;
  editable: boolean;
  showSummary: boolean;
  maxDepth: number;
  canUndo: boolean;
  canRedo: boolean;
  valid: boolean;
  issues: readonly QueryValidationIssue[];
  messages: QueryMessages;
  asyncFieldOptions: ReadonlyMap<string, AsyncOptionState>;
}

export interface QueryDomHandles {
  root: HTMLElement;
  toolbar: HTMLElement;
  body: HTMLElement;
  summaryEl: HTMLElement;
  issuesEl: HTMLElement;
  liveRegion: HTMLElement;
}

const OPERATOR_LABELS: Record<QueryOperator, string> = {
  eq: 'equals',
  neq: 'does not equal',
  gt: '>',
  gte: '>=',
  lt: '<',
  lte: '<=',
  contains: 'contains',
  notContains: 'does not contain',
  startsWith: 'starts with',
  endsWith: 'ends with',
  in: 'in list',
  notIn: 'not in list',
  between: 'between',
  isEmpty: 'is empty',
  isNotEmpty: 'is not empty',
  relativeDate: 'relative date',
};

const RELATIVE_PRESET_LABELS: ReadonlyArray<{ value: RelativeDatePreset; label: string }> = [
  { value: 'today', label: 'Today' },
  { value: 'yesterday', label: 'Yesterday' },
  { value: 'last_7_days', label: 'Last 7 days' },
  { value: 'last_30_days', label: 'Last 30 days' },
  { value: 'last_90_days', label: 'Last 90 days' },
  { value: 'this_month', label: 'This month' },
  { value: 'this_quarter', label: 'This quarter' },
  { value: 'this_year', label: 'This year' },
];

export function createQueryDom(doc: Document): QueryDomHandles {
  const root = doc.createElement('div');
  root.className = 'pq-root';
  root.setAttribute('role', 'region');

  const toolbar = doc.createElement('div');
  toolbar.className = 'pq-toolbar';
  toolbar.setAttribute('role', 'toolbar');

  const body = doc.createElement('div');
  body.className = 'pq-body';

  const summaryEl = doc.createElement('div');
  summaryEl.className = 'pq-summary';

  const issuesEl = doc.createElement('div');
  issuesEl.className = 'pq-issues';

  const liveRegion = doc.createElement('div');
  liveRegion.className = 'pq-sr-only';
  liveRegion.setAttribute('aria-live', 'polite');
  liveRegion.setAttribute('aria-atomic', 'true');

  root.appendChild(toolbar);
  root.appendChild(body);
  root.appendChild(summaryEl);
  root.appendChild(issuesEl);
  root.appendChild(liveRegion);

  return { root, toolbar, body, summaryEl, issuesEl, liveRegion };
}

function captureFocusKey(root: HTMLElement): string | null {
  const active = root.ownerDocument.activeElement;
  if (!active || !(active instanceof HTMLElement) || !root.contains(active)) return null;
  return active.dataset.pqFocusKey ?? null;
}

function restoreFocusKey(root: HTMLElement, focusKey: string | null): void {
  if (!focusKey) return;
  const escaped = focusKey.replace(/"/g, '\\"');
  const candidate = root.querySelector<HTMLElement>(`[data-pq-focus-key="${escaped}"]`);
  if (candidate && candidate !== root.ownerDocument.activeElement) {
    candidate.focus({ preventScroll: true });
  }
}

function renderValueEditor(
  doc: Document,
  rule: QueryRule,
  fieldDef: QueryFieldSchema | undefined,
  ctx: QueryRenderContext
): HTMLElement {
  const wrap = doc.createElement('span');
  wrap.style.display = 'inline-flex';
  wrap.style.alignItems = 'center';
  wrap.style.gap = '4px';

  if (rule.operator === 'isEmpty' || rule.operator === 'isNotEmpty') {
    return wrap;
  }

  if (rule.operator === 'relativeDate') {
    const sel = doc.createElement('select');
    sel.className = 'pq-select';
    sel.dataset.role = 'rule-value';
    sel.dataset.nodeId = rule.id;
    sel.dataset.pqFocusKey = `value:${rule.id}`;
    sel.setAttribute('aria-label', ctx.messages.valueLabel);
    sel.disabled = !ctx.editable;
    for (const p of RELATIVE_PRESET_LABELS) {
      const opt = doc.createElement('option');
      opt.value = p.value;
      opt.textContent = p.label;
      opt.selected = rule.value === p.value;
      sel.appendChild(opt);
    }
    wrap.appendChild(sel);
    return wrap;
  }

  if (rule.operator === 'between') {
    const tuple = Array.isArray(rule.value) ? rule.value : ['', ''];
    const inputType = fieldDef?.type === 'date' ? 'date' : fieldDef?.type === 'number' ? 'number' : 'text';

    const minInput = doc.createElement('input');
    minInput.type = inputType;
    minInput.className = 'pq-input';
    minInput.dataset.role = 'rule-value-min';
    minInput.dataset.nodeId = rule.id;
    minInput.dataset.pqFocusKey = `min:${rule.id}`;
    minInput.setAttribute('aria-label', ctx.messages.minValueLabel);
    minInput.value = tuple[0] === undefined || tuple[0] === null ? '' : String(tuple[0]);
    minInput.disabled = !ctx.editable;

    const sep = doc.createElement('span');
    sep.textContent = '..';
    sep.style.color = 'var(--pq-text-muted)';

    const maxInput = doc.createElement('input');
    maxInput.type = inputType;
    maxInput.className = 'pq-input';
    maxInput.dataset.role = 'rule-value-max';
    maxInput.dataset.nodeId = rule.id;
    maxInput.dataset.pqFocusKey = `max:${rule.id}`;
    maxInput.setAttribute('aria-label', ctx.messages.maxValueLabel);
    maxInput.value = tuple[1] === undefined || tuple[1] === null ? '' : String(tuple[1]);
    maxInput.disabled = !ctx.editable;

    wrap.appendChild(minInput);
    wrap.appendChild(sep);
    wrap.appendChild(maxInput);
    return wrap;
  }

  if (fieldDef?.type === 'boolean') {
    const sel = doc.createElement('select');
    sel.className = 'pq-select';
    sel.dataset.role = 'rule-value';
    sel.dataset.nodeId = rule.id;
    sel.dataset.pqFocusKey = `value:${rule.id}`;
    sel.setAttribute('aria-label', ctx.messages.valueLabel);
    sel.disabled = !ctx.editable;
    for (const v of ['true', 'false']) {
      const opt = doc.createElement('option');
      opt.value = v;
      opt.textContent = v;
      opt.selected = String(rule.value) === v;
      sel.appendChild(opt);
    }
    wrap.appendChild(sel);
    return wrap;
  }

  const asyncState = ctx.asyncFieldOptions.get(rule.field);
  const options = asyncState?.options ?? fieldDef?.options;
  if (asyncState?.status === 'loading') {
    const loadTag = doc.createElement('span');
    loadTag.className = 'pq-empty';
    loadTag.textContent = ctx.messages.loadingOptions;
    wrap.appendChild(loadTag);
    return wrap;
  }

  if (options && options.length > 0 && rule.operator !== 'in' && rule.operator !== 'notIn') {
    const sel = doc.createElement('select');
    sel.className = 'pq-select';
    sel.dataset.role = 'rule-value';
    sel.dataset.nodeId = rule.id;
    sel.dataset.pqFocusKey = `value:${rule.id}`;
    sel.setAttribute('aria-label', ctx.messages.valueLabel);
    sel.disabled = !ctx.editable;
    for (const o of options) {
      const opt = doc.createElement('option');
      opt.value = String(o.value);
      opt.textContent = o.label;
      opt.selected = String(rule.value ?? '') === String(o.value);
      sel.appendChild(opt);
    }
    wrap.appendChild(sel);
    return wrap;
  }

  const input = doc.createElement('input');
  input.className = 'pq-input';
  input.dataset.role = 'rule-value';
  input.dataset.nodeId = rule.id;
  input.dataset.pqFocusKey = `value:${rule.id}`;
  input.setAttribute('aria-label', ctx.messages.valueLabel);
  input.disabled = !ctx.editable;
  if (rule.operator === 'in' || rule.operator === 'notIn') {
    input.type = 'text';
    input.placeholder = 'comma, separated, values';
    input.value = Array.isArray(rule.value) ? rule.value.join(', ') : String(rule.value ?? '');
  } else {
    input.type = fieldDef?.type === 'number' ? 'number' : fieldDef?.type === 'date' ? 'date' : 'text';
    input.value = rule.value === undefined || rule.value === null ? '' : String(rule.value);
  }
  wrap.appendChild(input);
  return wrap;
}

function renderRuleRow(
  doc: Document,
  rule: QueryRule,
  index: number,
  siblingCount: number,
  ctx: QueryRenderContext
): HTMLElement {
  const row = doc.createElement('div');
  row.className = 'pq-rule';
  row.dataset.nodeId = rule.id;
  row.dataset.nodeKind = 'rule';
  row.draggable = ctx.editable;

  const dragHandle = doc.createElement('span');
  dragHandle.className = 'pq-drag-handle';
  dragHandle.setAttribute('aria-hidden', 'true');
  dragHandle.textContent = '::';
  row.appendChild(dragHandle);

  const notBtn = doc.createElement('button');
  notBtn.type = 'button';
  notBtn.className = 'pq-btn';
  notBtn.dataset.action = 'toggle-not';
  notBtn.dataset.nodeId = rule.id;
  notBtn.dataset.pqFocusKey = `not:${rule.id}`;
  notBtn.setAttribute('aria-pressed', rule.not ? 'true' : 'false');
  notBtn.textContent = ctx.messages.notLabel;
  notBtn.disabled = !ctx.editable;
  row.appendChild(notBtn);

  const fieldSelect = doc.createElement('select');
  fieldSelect.className = 'pq-select';
  fieldSelect.dataset.role = 'rule-field';
  fieldSelect.dataset.nodeId = rule.id;
  fieldSelect.dataset.pqFocusKey = `field:${rule.id}`;
  fieldSelect.setAttribute('aria-label', ctx.messages.fieldLabel);
  fieldSelect.disabled = !ctx.editable;
  for (const field of ctx.schema) {
    const opt = doc.createElement('option');
    opt.value = field.name;
    opt.textContent = field.label;
    opt.selected = field.name === rule.field;
    fieldSelect.appendChild(opt);
  }
  row.appendChild(fieldSelect);

  const fieldDef = ctx.schema.find((f) => f.name === rule.field);
  const ops = fieldDef
    ? (fieldDef.operators ?? getOperatorsForFieldType(fieldDef.type))
    : ([rule.operator] as const);

  const opSelect = doc.createElement('select');
  opSelect.className = 'pq-select';
  opSelect.dataset.role = 'rule-operator';
  opSelect.dataset.nodeId = rule.id;
  opSelect.dataset.pqFocusKey = `op:${rule.id}`;
  opSelect.setAttribute('aria-label', ctx.messages.operatorLabel);
  opSelect.disabled = !ctx.editable;
  for (const op of ops) {
    const opt = doc.createElement('option');
    opt.value = op;
    opt.textContent = OPERATOR_LABELS[op] ?? op;
    opt.selected = op === rule.operator;
    opSelect.appendChild(opt);
  }
  row.appendChild(opSelect);

  row.appendChild(renderValueEditor(doc, rule, fieldDef, ctx));

  const moveUpBtn = doc.createElement('button');
  moveUpBtn.type = 'button';
  moveUpBtn.className = 'pq-btn';
  moveUpBtn.dataset.action = 'move-up';
  moveUpBtn.dataset.nodeId = rule.id;
  moveUpBtn.dataset.pqFocusKey = `up:${rule.id}`;
  moveUpBtn.textContent = 'Up';
  moveUpBtn.setAttribute('aria-label', ctx.messages.moveUp);
  moveUpBtn.disabled = !ctx.editable || index === 0;
  row.appendChild(moveUpBtn);

  const moveDownBtn = doc.createElement('button');
  moveDownBtn.type = 'button';
  moveDownBtn.className = 'pq-btn';
  moveDownBtn.dataset.action = 'move-down';
  moveDownBtn.dataset.nodeId = rule.id;
  moveDownBtn.dataset.pqFocusKey = `down:${rule.id}`;
  moveDownBtn.textContent = 'Down';
  moveDownBtn.setAttribute('aria-label', ctx.messages.moveDown);
  moveDownBtn.disabled = !ctx.editable || index >= siblingCount - 1;
  row.appendChild(moveDownBtn);

  const removeBtn = doc.createElement('button');
  removeBtn.type = 'button';
  removeBtn.className = 'pq-btn pq-btn-danger';
  removeBtn.dataset.action = 'remove-node';
  removeBtn.dataset.nodeId = rule.id;
  removeBtn.dataset.pqFocusKey = `remove:${rule.id}`;
  removeBtn.textContent = ctx.messages.removeNode;
  removeBtn.disabled = !ctx.editable;
  row.appendChild(removeBtn);

  return row;
}

function renderGroupNode(
  doc: Document,
  group: QueryGroup,
  depth: number,
  isRoot: boolean,
  index: number,
  siblingCount: number,
  ctx: QueryRenderContext
): HTMLElement {
  const wrap = doc.createElement('div');
  wrap.className = 'pq-group';
  wrap.dataset.nodeId = group.id;
  wrap.dataset.nodeKind = 'group';
  wrap.dataset.depth = String(depth);

  const header = doc.createElement('div');
  header.className = 'pq-group-header';

  const left = doc.createElement('div');
  left.className = 'pq-toolbar-group';

  const andBtn = doc.createElement('button');
  andBtn.type = 'button';
  andBtn.className = 'pq-btn';
  andBtn.dataset.action = 'set-combinator';
  andBtn.dataset.combinator = 'and';
  andBtn.dataset.nodeId = group.id;
  andBtn.dataset.pqFocusKey = `and:${group.id}`;
  andBtn.setAttribute('aria-pressed', group.combinator === 'and' ? 'true' : 'false');
  andBtn.textContent = ctx.messages.andLabel;
  andBtn.disabled = !ctx.editable;

  const orBtn = doc.createElement('button');
  orBtn.type = 'button';
  orBtn.className = 'pq-btn';
  orBtn.dataset.action = 'set-combinator';
  orBtn.dataset.combinator = 'or';
  orBtn.dataset.nodeId = group.id;
  orBtn.dataset.pqFocusKey = `or:${group.id}`;
  orBtn.setAttribute('aria-pressed', group.combinator === 'or' ? 'true' : 'false');
  orBtn.textContent = ctx.messages.orLabel;
  orBtn.disabled = !ctx.editable;

  const notBtn = doc.createElement('button');
  notBtn.type = 'button';
  notBtn.className = 'pq-btn';
  notBtn.dataset.action = 'toggle-not';
  notBtn.dataset.nodeId = group.id;
  notBtn.dataset.pqFocusKey = `not:${group.id}`;
  notBtn.setAttribute('aria-pressed', group.not ? 'true' : 'false');
  notBtn.textContent = ctx.messages.notLabel;
  notBtn.disabled = !ctx.editable;

  left.appendChild(andBtn);
  left.appendChild(orBtn);
  left.appendChild(notBtn);

  const right = doc.createElement('div');
  right.className = 'pq-toolbar-group';

  const addRuleBtn = doc.createElement('button');
  addRuleBtn.type = 'button';
  addRuleBtn.className = 'pq-btn pq-btn-primary';
  addRuleBtn.dataset.action = 'add-rule';
  addRuleBtn.dataset.groupId = group.id;
  addRuleBtn.dataset.pqFocusKey = `add-rule:${group.id}`;
  addRuleBtn.textContent = ctx.messages.addRule;
  addRuleBtn.disabled = !ctx.editable || ctx.schema.length === 0;
  right.appendChild(addRuleBtn);

  if (depth < ctx.maxDepth) {
    const addGroupBtn = doc.createElement('button');
    addGroupBtn.type = 'button';
    addGroupBtn.className = 'pq-btn';
    addGroupBtn.dataset.action = 'add-group';
    addGroupBtn.dataset.groupId = group.id;
    addGroupBtn.dataset.pqFocusKey = `add-group:${group.id}`;
    addGroupBtn.textContent = ctx.messages.addGroup;
    addGroupBtn.disabled = !ctx.editable;
    right.appendChild(addGroupBtn);
  }

  if (!isRoot) {
    const moveUpBtn = doc.createElement('button');
    moveUpBtn.type = 'button';
    moveUpBtn.className = 'pq-btn';
    moveUpBtn.dataset.action = 'move-up';
    moveUpBtn.dataset.nodeId = group.id;
    moveUpBtn.dataset.pqFocusKey = `up:${group.id}`;
    moveUpBtn.textContent = 'Up';
    moveUpBtn.setAttribute('aria-label', ctx.messages.moveUp);
    moveUpBtn.disabled = !ctx.editable || index === 0;
    right.appendChild(moveUpBtn);

    const moveDownBtn = doc.createElement('button');
    moveDownBtn.type = 'button';
    moveDownBtn.className = 'pq-btn';
    moveDownBtn.dataset.action = 'move-down';
    moveDownBtn.dataset.nodeId = group.id;
    moveDownBtn.dataset.pqFocusKey = `down:${group.id}`;
    moveDownBtn.textContent = 'Down';
    moveDownBtn.setAttribute('aria-label', ctx.messages.moveDown);
    moveDownBtn.disabled = !ctx.editable || index >= siblingCount - 1;
    right.appendChild(moveDownBtn);

    const removeBtn = doc.createElement('button');
    removeBtn.type = 'button';
    removeBtn.className = 'pq-btn pq-btn-danger';
    removeBtn.dataset.action = 'remove-node';
    removeBtn.dataset.nodeId = group.id;
    removeBtn.dataset.pqFocusKey = `remove:${group.id}`;
    removeBtn.textContent = ctx.messages.removeNode;
    removeBtn.disabled = !ctx.editable;
    right.appendChild(removeBtn);
  }

  header.appendChild(left);
  header.appendChild(right);
  wrap.appendChild(header);

  const childrenEl = doc.createElement('div');
  childrenEl.className = 'pq-group-children';
  if (group.children.length === 0) {
    const empty = doc.createElement('div');
    empty.className = 'pq-empty';
    empty.textContent = ctx.messages.emptyRules;
    childrenEl.appendChild(empty);
  } else {
    for (let i = 0; i < group.children.length; i++) {
      const child = group.children[i]!;
      if (child.kind === 'rule') {
        childrenEl.appendChild(renderRuleRow(doc, child, i, group.children.length, ctx));
      } else {
        childrenEl.appendChild(
          renderGroupNode(doc, child, depth + 1, false, i, group.children.length, ctx)
        );
      }
    }
  }
  wrap.appendChild(childrenEl);

  return wrap;
}

function renderCompactChips(doc: Document, ctx: QueryRenderContext): HTMLElement {
  const chipsWrap = doc.createElement('div');
  chipsWrap.className = 'pq-chips';

  const collectRules = (node: QueryNode): QueryRule[] => {
    if (node.kind === 'rule') return [node];
    return node.children.flatMap(collectRules);
  };
  const rules = collectRules(ctx.ast.root);
  if (rules.length === 0) {
    const empty = doc.createElement('div');
    empty.className = 'pq-empty';
    empty.textContent = ctx.messages.emptyRules;
    chipsWrap.appendChild(empty);
    return chipsWrap;
  }

  const labelMap = new Map(ctx.schema.map((f) => [f.name, f.label]));
  for (const rule of rules) {
    const chip = doc.createElement('span');
    chip.className = 'pq-chip';
    chip.dataset.nodeId = rule.id;
    const text = doc.createElement('span');
    const fieldLabel = labelMap.get(rule.field) ?? rule.field;
    const valStr =
      rule.operator === 'isEmpty' || rule.operator === 'isNotEmpty'
        ? ''
        : ` ${Array.isArray(rule.value) ? rule.value.join('..') : String(rule.value ?? '')}`;
    text.textContent = `${rule.not ? 'NOT ' : ''}${fieldLabel} ${OPERATOR_LABELS[rule.operator] ?? rule.operator}${valStr}`;
    chip.appendChild(text);

    if (ctx.editable) {
      const del = doc.createElement('button');
      del.type = 'button';
      del.className = 'pq-chip-remove';
      del.dataset.action = 'remove-node';
      del.dataset.nodeId = rule.id;
      del.setAttribute('aria-label', `${ctx.messages.removeNode} ${fieldLabel}`);
      del.textContent = '×';
      chip.appendChild(del);
    }

    chipsWrap.appendChild(chip);
  }
  return chipsWrap;
}

export function renderQueryBuilder(dom: QueryDomHandles, ctx: QueryRenderContext): void {
  const doc = dom.root.ownerDocument;
  const focusKey = captureFocusKey(dom.root);

  dom.root.dataset.theme = ctx.theme;
  dom.root.dir = ctx.dir;
  dom.root.setAttribute('aria-label', ctx.messages.regionLabel);

  // Toolbar
  dom.toolbar.setAttribute('aria-label', ctx.messages.toolbarLabel);
  dom.toolbar.replaceChildren();

  const leftGroup = doc.createElement('div');
  leftGroup.className = 'pq-toolbar-group';

  const modeBtn = doc.createElement('button');
  modeBtn.type = 'button';
  modeBtn.className = 'pq-btn';
  modeBtn.dataset.action = 'toggle-mode';
  modeBtn.dataset.pqFocusKey = 'toolbar:mode';
  modeBtn.setAttribute('aria-pressed', ctx.viewMode === 'compact' ? 'true' : 'false');
  modeBtn.textContent =
    ctx.viewMode === 'compact' ? ctx.messages.builderMode : ctx.messages.compactMode;
  leftGroup.appendChild(modeBtn);

  const rightGroup = doc.createElement('div');
  rightGroup.className = 'pq-toolbar-group';

  const undoBtn = doc.createElement('button');
  undoBtn.type = 'button';
  undoBtn.className = 'pq-btn';
  undoBtn.dataset.action = 'undo';
  undoBtn.dataset.pqFocusKey = 'toolbar:undo';
  undoBtn.textContent = ctx.messages.undo;
  undoBtn.disabled = !ctx.editable || !ctx.canUndo;
  rightGroup.appendChild(undoBtn);

  const redoBtn = doc.createElement('button');
  redoBtn.type = 'button';
  redoBtn.className = 'pq-btn';
  redoBtn.dataset.action = 'redo';
  redoBtn.dataset.pqFocusKey = 'toolbar:redo';
  redoBtn.textContent = ctx.messages.redo;
  redoBtn.disabled = !ctx.editable || !ctx.canRedo;
  rightGroup.appendChild(redoBtn);

  const clearBtn = doc.createElement('button');
  clearBtn.type = 'button';
  clearBtn.className = 'pq-btn pq-btn-danger';
  clearBtn.dataset.action = 'clear';
  clearBtn.dataset.pqFocusKey = 'toolbar:clear';
  clearBtn.textContent = ctx.messages.clearAll;
  clearBtn.disabled = !ctx.editable || ctx.ast.root.children.length === 0;
  rightGroup.appendChild(clearBtn);

  dom.toolbar.appendChild(leftGroup);
  dom.toolbar.appendChild(rightGroup);

  // Body
  dom.body.replaceChildren();
  if (ctx.viewMode === 'compact') {
    dom.body.appendChild(renderCompactChips(doc, ctx));
  } else {
    dom.body.appendChild(renderGroupNode(doc, ctx.ast.root, 1, true, 0, 1, ctx));
  }

  // Summary
  const summary = formatQuerySummary(ctx.ast, ctx.schema);
  dom.summaryEl.hidden = !ctx.showSummary;
  if (ctx.showSummary) {
    dom.summaryEl.textContent = `${ctx.messages.summaryPrefix} ${summary || ctx.messages.emptyRules}`;
  }

  // Issues
  dom.issuesEl.hidden = ctx.issues.length === 0;
  dom.issuesEl.textContent = ctx.issues[0]?.message ?? '';

  restoreFocusKey(dom.root, focusKey);
}
