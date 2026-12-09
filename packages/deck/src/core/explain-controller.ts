import {
  DataEngine,
  decodeQuestionFromHash,
  encodeQuestionToHash,
  explainQueryMetric,
  formatFieldLabel,
  parseMetricQuestion,
  reopenMetricQuestion,
  sanitizeMetricQuestion,
} from '@pallattu/data';
import {
  renderExplainDrawer,
  type ExplainHostDetailState,
} from '../ui/explain-drawer.js';
import { cloneConfig } from './config.js';
import {
  buildQuestionFromExplanation,
  type DeckExplainDetailProvider,
  type DeckOpenAnalysisEvent,
} from './explain.js';
import { resolveQueryWithParameters, resolveWidgetWithParameters } from './parameters.js';
import type {
  DeckConfig,
  DeckParameterValue,
  ExplainMetricContext,
  FilterRule,
  MetricExplanation,
  QuerySpec,
  SavedMetricQuestion,
  WidgetConfig,
} from './types.js';

export interface ExplainControllerDeps {
  getConfig: () => DeckConfig;
  getParameterValues: () => Record<string, DeckParameterValue>;
  getDataEngine: () => DataEngine;
  filterRulesForWidget: (datasetId: string, widgetId?: string) => FilterRule[];
  isEnableExplain: () => boolean;
  getOnExplainDetail: () => DeckExplainDetailProvider | undefined;
  getOnOpenAnalysis: () => ((event: DeckOpenAnalysisEvent) => void) | undefined;
  saveMetricQuestion: (question: SavedMetricQuestion) => void;
  emitExplainMetric: (payload: { widgetId: string; explanation: MetricExplanation }) => void;
  emitOpenAnalysis: (event: DeckOpenAnalysisEvent) => void;
  announce: (message: string) => void;
}

/**
 * Owns the "Explain this number" drawer state, host detail fetches,
 * breakdown splitting, and saved-question lifecycle for PallattuDeck.
 */
export class ExplainController {
  private deps: ExplainControllerDeps;
  private backdropEl: HTMLElement | null = null;
  private drawerEl: HTMLElement | null = null;
  private abortController: AbortController | null = null;
  private activeWidgetId: string | null = null;
  private triggerEl: HTMLElement | null = null;
  private currentExplanation: MetricExplanation | null = null;
  private currentQuestion: SavedMetricQuestion | null = null;
  private activeTab: 'records' | 'numerator' | 'denominator' = 'records';
  private hostDetailState: ExplainHostDetailState = { status: 'none' };
  private shareHash: string | undefined = undefined;

  constructor(deps: ExplainControllerDeps) {
    this.deps = deps;
  }

  attachElements(backdropEl: HTMLElement, drawerEl: HTMLElement): void {
    this.backdropEl = backdropEl;
    this.drawerEl = drawerEl;
  }

  unmount(): void {
    this.abortController?.abort();
    this.abortController = null;
    this.backdropEl?.remove();
    this.backdropEl = null;
    this.drawerEl = null;
    this.currentExplanation = null;
    this.currentQuestion = null;
  }

  hasOpenExplanation(): boolean {
    return this.currentExplanation !== null;
  }

  isWidgetExplainable(widget: WidgetConfig): boolean {
    if (!(this.deps.isEnableExplain() || widget.options?.explainable === true)) return false;
    if (widget.type !== 'kpi' && widget.type !== 'chart' && widget.type !== 'table') {
      return false;
    }
    return Boolean(widget.query || widget.datasetId);
  }

  private resolveWidgetQueryForExplain(widget: WidgetConfig): {
    resolvedWidget: WidgetConfig;
    spec: QuerySpec;
  } | null {
    const config = this.deps.getConfig();
    const params = this.deps.getParameterValues();
    const resolvedWidget = resolveWidgetWithParameters(widget, config.parameters, params).widget;
    const rawSpec =
      resolvedWidget.query ??
      (resolvedWidget.datasetId ? { datasetId: resolvedWidget.datasetId } : null);
    if (!rawSpec || !rawSpec.datasetId) return null;
    const spec = resolveQueryWithParameters(rawSpec, params);
    return { resolvedWidget, spec };
  }

  explainWidgetMetric(
    widgetId: string,
    selection?: {
      measureField?: string;
      measureLabel?: string;
      groupValues?: Record<string, unknown>;
      title?: string;
      splitByField?: string;
      triggerEl?: HTMLElement | null;
    }
  ): MetricExplanation | null {
    const widget = this.deps.getConfig().widgets.find((w) => w.id === widgetId);
    if (!widget) return null;
    const resolved = this.resolveWidgetQueryForExplain(widget);
    if (!resolved) return null;
    const { resolvedWidget, spec } = resolved;

    const optsYField =
      typeof resolvedWidget.options?.yField === 'string' && resolvedWidget.options.yField
        ? resolvedWidget.options.yField
        : undefined;
    const firstPostCalc = spec.postCalculatedFields?.[0]?.as;
    const firstAgg = spec.aggregations?.[0]?.as ?? spec.aggregations?.[0]?.field;
    const dataEngine = this.deps.getDataEngine();
    const dataset = dataEngine.getDataset(spec.datasetId);
    const firstKey = dataset?.rows[0] ? Object.keys(dataset.rows[0])[0] : undefined;
    const measureField =
      selection?.measureField ?? optsYField ?? firstPostCalc ?? firstAgg ?? firstKey;
    if (!measureField) return null;

    const explanation = explainQueryMetric(dataEngine, spec, {
      measureField,
      measureLabel: selection?.measureLabel ?? resolvedWidget.title,
      groupValues: selection?.groupValues,
      globalFilters: this.deps.filterRulesForWidget(spec.datasetId, widget.id),
      title: selection?.title ?? resolvedWidget.title,
      splitByField: selection?.splitByField,
    });

    this.activeWidgetId = widget.id;
    this.triggerEl =
      selection?.triggerEl ??
      (typeof document !== 'undefined' && document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null);
    this.currentExplanation = explanation;
    this.currentQuestion = null;
    this.activeTab = 'records';
    this.shareHash = undefined;
    this.hostDetailState = { status: 'none' };

    this.renderCurrentDrawer(true);
    this.loadHostExplainDetail(explanation);
    this.deps.emitExplainMetric({ widgetId: widget.id, explanation });
    this.deps.announce(`Opened explanation for ${explanation.title}.`);
    return explanation;
  }

  openSavedQuestion(
    questionOrRaw: SavedMetricQuestion | string,
    triggerEl?: HTMLElement | null
  ): MetricExplanation | null {
    let question: SavedMetricQuestion | null = null;
    if (typeof questionOrRaw === 'string') {
      const trimmed = questionOrRaw.trim();
      if (trimmed.startsWith('#question=') || trimmed.startsWith('question=')) {
        question = decodeQuestionFromHash(trimmed);
      } else {
        question = parseMetricQuestion(trimmed);
      }
    } else if (questionOrRaw && typeof questionOrRaw === 'object') {
      question = sanitizeMetricQuestion(questionOrRaw);
    }
    if (!question) return null;

    const explanation = reopenMetricQuestion(question, this.deps.getDataEngine());
    this.activeWidgetId = null;
    this.triggerEl =
      triggerEl ??
      (typeof document !== 'undefined' && document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null);
    this.currentExplanation = explanation;
    this.currentQuestion = question;
    this.activeTab = 'records';
    this.shareHash = undefined;
    this.hostDetailState = { status: 'none' };

    this.renderCurrentDrawer(true);
    if (question.freshnessMode !== 'snapshot') {
      this.loadHostExplainDetail(explanation);
    }
    this.deps.emitExplainMetric({ widgetId: question.id, explanation });
    this.deps.announce(`Opened saved question: ${question.title}.`);
    return explanation;
  }

  close(restoreFocus = false): void {
    this.abortController?.abort();
    this.abortController = null;
    this.currentExplanation = null;
    this.currentQuestion = null;
    this.activeWidgetId = null;
    this.shareHash = undefined;
    this.hostDetailState = { status: 'none' };
    if (this.backdropEl) {
      this.backdropEl.hidden = true;
      this.backdropEl.style.display = 'none';
      this.backdropEl.classList.remove('pd-explain-open');
    }
    if (this.drawerEl) {
      this.drawerEl.innerHTML = '';
    }
    if (restoreFocus && this.triggerEl && this.triggerEl.isConnected) {
      this.triggerEl.focus();
    }
    this.triggerEl = null;
    this.deps.announce('Closed explanation drawer.');
  }

  private collectSplitFieldsForQuery(
    datasetId: string,
    joinRelationshipIds: string[] | undefined,
    grouping: Array<{ field: string; value: unknown }>
  ): Array<{ name: string; label: string }> {
    const excluded = new Set(grouping.map((g) => g.field));
    const seen = new Set<string>();
    const results: Array<{ name: string; label: string }> = [];
    const dsIds = [datasetId];
    const dataEngine = this.deps.getDataEngine();

    if (joinRelationshipIds && joinRelationshipIds.length > 0) {
      const relMap = new Map(dataEngine.getRelationships().map((r) => [r.id, r]));
      for (const relId of joinRelationshipIds) {
        const rel = relMap.get(relId);
        if (rel && !dsIds.includes(rel.toDataset)) {
          dsIds.push(rel.toDataset);
        }
      }
    }

    for (const id of dsIds) {
      const ds = dataEngine.getDataset(id);
      if (!ds) continue;
      for (const col of ds.schema) {
        if (excluded.has(col.name) || seen.has(col.name)) continue;
        if (col.type === 'string' || col.type === 'boolean' || col.type === 'date') {
          if (/(_id|^id)$/i.test(col.name)) continue;
          seen.add(col.name);
          results.push({ name: col.name, label: col.label ?? formatFieldLabel(col.name) });
        }
      }
    }
    return results;
  }

  private resolveExplainValueFormat(
    widget: WidgetConfig | undefined,
    explanation: MetricExplanation
  ): 'percent' | 'currency' | 'number' {
    const rawFormat = widget?.options?.valueFormat;
    if (rawFormat === 'percent') return 'percent';
    if (rawFormat === 'currency') return 'currency';
    if (rawFormat && typeof rawFormat === 'object') {
      const style = (rawFormat as { style?: unknown }).style;
      if (style === 'percent') return 'percent';
      if (style === 'currency') return 'currency';
    }
    if (explanation.ratio || /rate|pct|percent|share|margin/i.test(explanation.measureField)) {
      return 'percent';
    }
    return 'number';
  }

  private getSyntheticOrActiveWidget(explanation: MetricExplanation): WidgetConfig | null {
    if (this.activeWidgetId) {
      const existing = this.deps.getConfig().widgets.find((w) => w.id === this.activeWidgetId);
      if (existing) {
        return this.resolveWidgetQueryForExplain(existing)?.resolvedWidget ?? existing;
      }
    }
    if (this.currentQuestion) {
      return {
        id: this.currentQuestion.id,
        type: 'kpi',
        title: explanation.title,
        position: { x: 0, y: 0, w: 4, h: 2 },
        datasetId: explanation.datasetId,
        query: cloneConfig(this.currentQuestion.query),
      };
    }
    return null;
  }

  private renderCurrentDrawer(focusInitial = false): void {
    if (!this.backdropEl || !this.drawerEl || !this.currentExplanation) return;
    const explanation = this.currentExplanation;
    const activeWidget = this.getSyntheticOrActiveWidget(explanation);
    const query = activeWidget?.query ?? { datasetId: explanation.datasetId };
    const availableSplitFields = this.collectSplitFieldsForQuery(
      explanation.datasetId,
      query.joinRelationshipIds,
      explanation.grouping
    );
    const valueFormat = this.resolveExplainValueFormat(activeWidget ?? undefined, explanation);

    renderExplainDrawer(this.backdropEl, this.drawerEl, explanation, {
      availableSplitFields,
      activeTab: this.activeTab,
      valueFormat,
      hostDetailState: this.hostDetailState,
      shareHash: this.shareHash,
      onSelectTab: (tab) => {
        this.activeTab = tab;
        this.renderCurrentDrawer(false);
      },
      onSplitChange: (splitField) => {
        const groupValues: Record<string, unknown> = {};
        for (const g of explanation.grouping) {
          groupValues[g.field] = g.value;
        }
        const nextSpec = cloneConfig(query);
        const nextExplanation = explainQueryMetric(this.deps.getDataEngine(), nextSpec, {
          measureField: explanation.measureField,
          measureLabel: explanation.measureLabel,
          groupValues: Object.keys(groupValues).length > 0 ? groupValues : undefined,
          globalFilters: this.activeWidgetId
            ? this.deps.filterRulesForWidget(nextSpec.datasetId, this.activeWidgetId)
            : (this.currentQuestion?.filters ?? []),
          title: explanation.title,
          splitByField: splitField || undefined,
        });
        this.currentExplanation = nextExplanation;
        this.renderCurrentDrawer(false);
        this.loadHostExplainDetail(nextExplanation);
      },
      onRetryHostDetail: () => {
        if (this.currentExplanation) {
          this.loadHostExplainDetail(this.currentExplanation);
        }
      },
      onOpenAnalysis: (target) => {
        const widgetForQuestion: WidgetConfig = activeWidget ?? {
          id: explanation.measureField,
          type: 'kpi',
          title: explanation.title,
          position: { x: 0, y: 0, w: 4, h: 2 },
          datasetId: explanation.datasetId,
          query,
        };
        const question = buildQuestionFromExplanation({
          widget: widgetForQuestion,
          explanation,
          freshnessMode: this.currentQuestion?.freshnessMode ?? 'live',
        });
        const event: DeckOpenAnalysisEvent = {
          target,
          question,
          explanation,
        };
        this.deps.emitOpenAnalysis(event);
        this.deps.getOnOpenAnalysis()?.(event);
      },
      onSaveQuestion: (mode) => {
        const widgetForQuestion: WidgetConfig = activeWidget ?? {
          id: explanation.measureField,
          type: 'kpi',
          title: explanation.title,
          position: { x: 0, y: 0, w: 4, h: 2 },
          datasetId: explanation.datasetId,
          query,
        };
        const question = buildQuestionFromExplanation({
          widget: widgetForQuestion,
          explanation,
          freshnessMode: mode,
        });
        this.deps.saveMetricQuestion(question);
        this.currentQuestion = question;
        return question;
      },
      onShareQuestion: () => {
        const widgetForQuestion: WidgetConfig = activeWidget ?? {
          id: explanation.measureField,
          type: 'kpi',
          title: explanation.title,
          position: { x: 0, y: 0, w: 4, h: 2 },
          datasetId: explanation.datasetId,
          query,
        };
        const question = buildQuestionFromExplanation({
          widget: widgetForQuestion,
          explanation,
          freshnessMode: this.currentQuestion?.freshnessMode ?? 'live',
        });
        const hash = encodeQuestionToHash(question);
        this.shareHash = hash;
        this.renderCurrentDrawer(false);
        return hash;
      },
      onClose: () => {
        this.close(true);
      },
    });

    this.backdropEl.hidden = false;
    this.backdropEl.style.display = 'flex';
    this.backdropEl.classList.add('pd-explain-open');
    if (focusInitial) {
      const closeBtn = this.drawerEl.querySelector<HTMLElement>('.pd-explain-close');
      closeBtn?.focus();
    }
  }

  private loadHostExplainDetail(explanation: MetricExplanation): void {
    this.abortController?.abort();
    this.abortController = null;
    const provider = this.deps.getOnExplainDetail();
    if (!provider) {
      this.hostDetailState = { status: 'none' };
      return;
    }

    const controller = new AbortController();
    this.abortController = controller;
    this.hostDetailState = { status: 'loading' };
    this.renderCurrentDrawer(false);

    const groupValues: Record<string, unknown> = {};
    for (const g of explanation.grouping) {
      groupValues[g.field] = g.value;
    }
    const activeWidget = this.getSyntheticOrActiveWidget(explanation);
    const context: ExplainMetricContext = {
      title: explanation.title,
      datasetId: explanation.datasetId,
      measureField: explanation.measureField,
      measureLabel: explanation.measureLabel,
      aggregation: explanation.aggregationSummary,
      ...(explanation.expression ? { expression: explanation.expression } : {}),
      ...(Object.keys(groupValues).length > 0 ? { groupValues } : {}),
      ...(explanation.dateRange ? { dateRange: explanation.dateRange } : {}),
      filters: explanation.activeFilters,
      ...(this.activeWidgetId ? { sourceWidgetId: this.activeWidgetId } : {}),
      ...(activeWidget &&
      (activeWidget.type === 'kpi' || activeWidget.type === 'chart' || activeWidget.type === 'table')
        ? { sourceKind: activeWidget.type }
        : {}),
    };

    Promise.resolve(provider(context, controller.signal))
      .then((result) => {
        if (controller.signal.aborted || this.currentExplanation === null) return;
        this.hostDetailState = result;
        this.renderCurrentDrawer(false);
      })
      .catch((err) => {
        if (controller.signal.aborted || this.currentExplanation === null) return;
        const message = err instanceof Error ? err.message : String(err);
        this.hostDetailState = { status: 'error', message };
        this.renderCurrentDrawer(false);
      });
  }
}
