import { PallattuChart } from './chart.js';
import type {
  ChartDatum,
  ChartDirection,
  ChartDrillThroughEvent,
  ChartOptions,
  ChartPointSelectionEvent,
  ChartRangeSelection,
  ChartSelectEvent,
  ChartState,
  ChartType,
  ValueFormatName,
} from './types.js';

export interface PallattuChartElementAttributes {
  type?: ChartType;
  'x-field'?: string;
  'y-field'?: string;
  'size-field'?: string;
  'value-field'?: string;
  'value-format'?: ValueFormatName;
  theme?: 'light' | 'dark' | (string & {});
  dir?: ChartDirection;
  'show-legend'?: 'true' | 'false' | boolean;
  'show-grid'?: 'true' | 'false' | boolean;
  'interactive-zoom'?: 'true' | 'false' | boolean;
  'show-navigator'?: 'true' | 'false' | boolean;
  crosshair?: 'true' | 'false' | boolean;
  'shared-tooltip'?: 'true' | 'false' | boolean;
  caption?: string;
  'kpi-label'?: string;
  'kpi-subtext'?: string;
  options?: string;
}

const DARK_THEME_VARS: Record<string, string> = {
  '--pd-bg': '#020617',
  '--pd-surface': '#0f172a',
  '--pd-surface-subtle': '#1e293b',
  '--pd-border': '#334155',
  '--pd-text': '#f8fafc',
  '--pd-text-muted': '#94a3b8',
  '--pd-accent': '#3b82f6',
};

const BaseElement: typeof HTMLElement =
  typeof HTMLElement !== 'undefined' ? HTMLElement : (class {} as typeof HTMLElement);

function parseBoolAttr(val: string | null): boolean | undefined {
  if (val === null) return undefined;
  return val !== 'false';
}

function parseJsonOptions(raw: string): Partial<ChartOptions> {
  const parsed = JSON.parse(raw) as unknown;
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('<pallattu-chart> options JSON must be an object.');
  }
  return parsed as Partial<ChartOptions>;
}

export class PallattuChartElement extends BaseElement {
  static observedAttributes = [
    'type',
    'x-field',
    'y-field',
    'size-field',
    'value-field',
    'value-format',
    'theme',
    'dir',
    'show-legend',
    'show-grid',
    'interactive-zoom',
    'show-navigator',
    'crosshair',
    'shared-tooltip',
    'caption',
    'kpi-label',
    'kpi-subtext',
    'options',
  ];

  private _chart: PallattuChart | null = null;
  private _data: ChartDatum[] | undefined;
  private _chartType: ChartType | undefined;
  private _options: Partial<ChartOptions> | undefined;
  private _state: Partial<ChartState> | undefined;
  private _savedState: ChartState | undefined;
  private _hasSnapshot = false;
  private _themeName: string | undefined;

  get chart(): PallattuChart | null {
    return this._chart;
  }

  get data(): ChartDatum[] {
    return this._data ?? this._options?.data ?? [];
  }

  set data(value: ChartDatum[]) {
    this._data = Array.isArray(value) ? value : [];
    if (this._chart) {
      this._chart.update(this.buildResolvedOptions(false));
    }
  }

  get chartType(): ChartType | undefined {
    return this._chartType ?? this._options?.type;
  }

  set chartType(value: ChartType | undefined) {
    this._chartType = value;
    if (this._chart) {
      this._chart.update(this.buildResolvedOptions(false));
    }
  }

  get type(): ChartType | undefined {
    return this.chartType;
  }

  set type(value: ChartType | undefined) {
    this.chartType = value;
  }

  get options(): Partial<ChartOptions> | undefined {
    return this._options;
  }

  set options(value: Partial<ChartOptions> | string | undefined) {
    this._options = typeof value === 'string' ? parseJsonOptions(value) : value;
    this._hasSnapshot = false;
    if (this._chart) {
      this._chart.update(this.buildResolvedOptions(false));
    }
  }

  get state(): Partial<ChartState> | undefined {
    return this._chart ? this._chart.getState() : (this._state ?? this._savedState);
  }

  set state(value: Partial<ChartState> | undefined) {
    this._state = value;
    if (this._chart && value) {
      this._chart.setState(value);
    }
  }

  connectedCallback(): void {
    if (this._chart) return;

    if (typeof this.style !== 'undefined' && this.style && !this.style.display) {
      this.style.display = 'block';
    }

    if (!this._options && !this._hasSnapshot) {
      const optionsAttr = this.readAttr('options')?.trim();
      if (optionsAttr) {
        this._options = parseJsonOptions(optionsAttr);
      } else if (typeof this.querySelector === 'function') {
        const scriptSlot = this.querySelector<HTMLScriptElement>(
          'script[type="application/json"]'
        );
        const slotJson = scriptSlot?.textContent?.trim();
        if (slotJson) {
          this._options = parseJsonOptions(slotJson);
          scriptSlot?.remove();
        }
      }
    }

    const attrTheme = this.readAttr('theme');
    if (attrTheme !== null) {
      this._themeName = attrTheme.trim() || 'light';
    }
    this.applyThemeAttribute();

    this._chart = new PallattuChart(this, this.buildResolvedOptions(true));
  }

  disconnectedCallback(): void {
    if (!this._chart) return;
    this._savedState = this._chart.getState();
    this._hasSnapshot = true;
    this._chart.destroy();
    this._chart = null;
  }

  attributeChangedCallback(
    name: string,
    _oldValue: string | null,
    newValue: string | null
  ): void {
    if (name === 'theme') {
      this._themeName = newValue && newValue.trim() ? newValue.trim() : undefined;
      this.applyThemeAttribute();
      return;
    }

    if (name === 'type') {
      this._chartType = newValue && newValue.trim() ? (newValue.trim() as ChartType) : undefined;
    } else if (name === 'options' && newValue && newValue.trim()) {
      this._options = parseJsonOptions(newValue.trim());
      this._hasSnapshot = false;
    }

    if (this._chart) {
      this._chart.update(this.buildResolvedOptions(false));
    }
  }

  private applyThemeAttribute(): void {
    if (typeof this.dataset !== 'undefined' && this.dataset) {
      if (this._themeName) {
        this.dataset.theme = this._themeName;
      } else {
        delete this.dataset.theme;
      }
    }
    if (typeof this.style !== 'undefined' && this.style && typeof this.style.setProperty === 'function') {
      if (this._themeName === 'dark') {
        for (const [prop, val] of Object.entries(DARK_THEME_VARS)) {
          this.style.setProperty(prop, val);
        }
      } else {
        for (const prop of Object.keys(DARK_THEME_VARS)) {
          this.style.removeProperty(prop);
        }
      }
    }
  }

  private emitCustomEvent<T>(name: string, detail: T): void {
    if (typeof CustomEvent === 'undefined' || typeof this.dispatchEvent !== 'function') return;
    this.dispatchEvent(new CustomEvent(name, { detail, bubbles: true, composed: true }));
  }

  private readAttr(name: string): string | null {
    return typeof this.getAttribute === 'function' ? this.getAttribute(name) : null;
  }

  private buildResolvedOptions(isInitialConnect: boolean): ChartOptions {
    const base = this._options ?? {};
    const typeAttr = this.readAttr('type')?.trim() as ChartType | undefined;
    const xFieldAttr = this.readAttr('x-field')?.trim();
    const yFieldAttr = this.readAttr('y-field')?.trim();
    const sizeFieldAttr = this.readAttr('size-field')?.trim();
    const valueFieldAttr = this.readAttr('value-field')?.trim();
    const valueFormatAttr = this.readAttr('value-format')?.trim() as ValueFormatName | undefined;
    const dirAttr = this.readAttr('dir');
    const showLegendAttr = parseBoolAttr(this.readAttr('show-legend'));
    const showGridAttr = parseBoolAttr(this.readAttr('show-grid'));
    const interactiveZoomAttr = parseBoolAttr(this.readAttr('interactive-zoom'));
    const showNavigatorAttr = parseBoolAttr(this.readAttr('show-navigator'));
    const crosshairAttr = parseBoolAttr(this.readAttr('crosshair'));
    const sharedTooltipAttr = parseBoolAttr(this.readAttr('shared-tooltip'));
    const captionAttr = this.readAttr('caption');
    const kpiLabelAttr = this.readAttr('kpi-label');
    const kpiSubtextAttr = this.readAttr('kpi-subtext');

    const userOnSelect = base.onSelect;
    const userOnDrillThrough = base.onDrillThrough;
    const userOnStateChange = base.onStateChange;
    const userOnRangeSelect = base.onRangeSelect;
    const userOnPointSelectionChange = base.onPointSelectionChange;

    return {
      ...base,
      type: this._chartType ?? (typeAttr || undefined) ?? base.type ?? 'bar',
      data: this._data ?? base.data ?? [],
      ...(xFieldAttr ? { xField: xFieldAttr } : {}),
      ...(yFieldAttr ? { yField: yFieldAttr } : {}),
      ...(sizeFieldAttr ? { sizeField: sizeFieldAttr } : {}),
      ...(valueFieldAttr ? { valueField: valueFieldAttr } : {}),
      ...(valueFormatAttr ? { valueFormat: valueFormatAttr } : {}),
      ...(dirAttr === 'ltr' || dirAttr === 'rtl' ? { dir: dirAttr } : {}),
      ...(showLegendAttr !== undefined ? { showLegend: showLegendAttr } : {}),
      ...(showGridAttr !== undefined ? { showGrid: showGridAttr } : {}),
      ...(interactiveZoomAttr !== undefined ? { interactiveZoom: interactiveZoomAttr } : {}),
      ...(showNavigatorAttr !== undefined ? { showNavigator: showNavigatorAttr } : {}),
      ...(crosshairAttr !== undefined ? { crosshair: crosshairAttr } : {}),
      ...(sharedTooltipAttr !== undefined ? { sharedTooltip: sharedTooltipAttr } : {}),
      ...(captionAttr !== null ? { caption: captionAttr } : {}),
      ...(kpiLabelAttr !== null ? { kpiLabel: kpiLabelAttr } : {}),
      ...(kpiSubtextAttr !== null ? { kpiSubtext: kpiSubtextAttr } : {}),
      ...(this._state !== undefined ? { state: this._state } : {}),
      ...(isInitialConnect && this._hasSnapshot && this._savedState
        ? { initialState: this._savedState }
        : {}),
      onSelect: (event: ChartSelectEvent) => {
        userOnSelect?.(event);
        this.emitCustomEvent('pc-select', event);
      },
      onDrillThrough: (event: ChartDrillThroughEvent) => {
        userOnDrillThrough?.(event);
        this.emitCustomEvent('pc-drill-through', event);
      },
      onStateChange: (state: ChartState) => {
        userOnStateChange?.(state);
        this.emitCustomEvent('pc-state-change', { state });
      },
      onRangeSelect: (range: ChartRangeSelection | null) => {
        userOnRangeSelect?.(range);
        this.emitCustomEvent('pc-range-select', { range });
      },
      onPointSelectionChange: (event: ChartPointSelectionEvent) => {
        userOnPointSelectionChange?.(event);
        this.emitCustomEvent('pc-point-selection-change', event);
      },
    };
  }
}

export function registerPallattuChartElement(tagName = 'pallattu-chart'): void {
  if (typeof customElements === 'undefined') return;
  if (!customElements.get(tagName)) {
    customElements.define(tagName, PallattuChartElement);
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'pallattu-chart': PallattuChartElement;
  }
}
