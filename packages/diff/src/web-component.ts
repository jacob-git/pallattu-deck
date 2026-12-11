import { PallattuDiff } from './diff.js';
import type { AnyDiffResult, DiffApprovalDecision } from './types.js';
import type {
  DiffDecisionEvent,
  DiffFilterKind,
  DiffLayoutMode,
  DiffTextDirection,
  DiffTheme,
  PallattuDiffOptions,
} from './ui-types.js';

export interface PallattuDiffElementAttributes {
  theme?: DiffTheme;
  dir?: DiffTextDirection;
  layout?: DiffLayoutMode;
  filter?: DiffFilterKind;
  'show-approvals'?: boolean | string;
  options?: string;
}

interface DiffReconnectSnapshot {
  diff: AnyDiffResult;
  layout: DiffLayoutMode;
  filter: DiffFilterKind;
  decisions: Record<string, DiffApprovalDecision>;
}

const VALID_LAYOUTS = new Set<DiffLayoutMode>(['side-by-side', 'unified']);
const VALID_FILTERS = new Set<DiffFilterKind>(['all', 'added', 'removed', 'modified']);

const BaseElement: typeof HTMLElement =
  typeof HTMLElement !== 'undefined' ? HTMLElement : (class {} as typeof HTMLElement);

function parseJsonOptions(raw: string): Partial<PallattuDiffOptions> {
  const parsed = JSON.parse(raw) as unknown;
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('<pallattu-diff> options JSON must be an object.');
  }
  return parsed as Partial<PallattuDiffOptions>;
}

function parseBoolAttr(raw: string | null): boolean | undefined {
  if (raw === null) return undefined;
  const trimmed = raw.trim().toLowerCase();
  if (trimmed === '' || trimmed === 'true' || trimmed === '1') return true;
  if (trimmed === 'false' || trimmed === '0') return false;
  return undefined;
}

export class PallattuDiffElement extends BaseElement {
  static observedAttributes = ['theme', 'dir', 'layout', 'filter', 'show-approvals', 'options'];

  private _viewer: PallattuDiff | null = null;
  private _options: Partial<PallattuDiffOptions> | undefined;
  private _diff: AnyDiffResult | undefined;
  private _decisions: Readonly<Record<string, DiffApprovalDecision>> | undefined;
  private _snapshot: DiffReconnectSnapshot | null = null;

  get viewer(): PallattuDiff | null {
    return this._viewer;
  }

  get options(): Partial<PallattuDiffOptions> | undefined {
    return this._options;
  }

  set options(value: Partial<PallattuDiffOptions> | string | undefined) {
    this._options = typeof value === 'string' ? parseJsonOptions(value) : value;
    this._snapshot = null;
    if (this._viewer) {
      this._viewer.update(this.buildResolvedOptions());
    }
  }

  get diff(): AnyDiffResult | undefined {
    return this._viewer ? this._viewer.getState().diff : (this._diff ?? this._options?.diff);
  }

  set diff(value: AnyDiffResult | undefined) {
    this._diff = value;
    this._snapshot = null;
    if (this._viewer) {
      this._viewer.update(this.buildResolvedOptions());
    }
  }

  get decisions(): Readonly<Record<string, DiffApprovalDecision>> | undefined {
    return this._viewer ? this._viewer.getDecisions() : (this._decisions ?? this._options?.decisions);
  }

  set decisions(value: Readonly<Record<string, DiffApprovalDecision>> | undefined) {
    this._decisions = value;
    this._snapshot = null;
    if (this._viewer) {
      this._viewer.update(this.buildResolvedOptions());
    }
  }

  connectedCallback(): void {
    if (this._viewer) return;

    if (typeof this.style !== 'undefined' && this.style && !this.style.display) {
      this.style.display = 'block';
    }

    if (!this._options && !this._snapshot) {
      const optionsAttr = this.readAttr('options')?.trim();
      if (optionsAttr) {
        this._options = parseJsonOptions(optionsAttr);
      } else if (typeof this.querySelector === 'function') {
        const scriptSlot = this.querySelector<HTMLScriptElement>('script[type="application/json"]');
        const slotJson = scriptSlot?.textContent?.trim();
        if (slotJson) {
          this._options = parseJsonOptions(slotJson);
          scriptSlot?.remove();
        }
      }
    }

    const resolved = this.buildResolvedOptions();
    if (this._snapshot) {
      resolved.diff = this._snapshot.diff;
      resolved.layout = this._snapshot.layout;
      resolved.filter = this._snapshot.filter;
      resolved.decisions = this._snapshot.decisions;
    }

    this._viewer = new PallattuDiff(this, resolved);
  }

  disconnectedCallback(): void {
    if (!this._viewer) return;
    const s = this._viewer.getState();
    this._snapshot = {
      diff: s.diff,
      layout: s.layout,
      filter: s.filter,
      decisions: s.decisions,
    };
    this._viewer.destroy();
    this._viewer = null;
  }

  attributeChangedCallback(
    name: string,
    _oldValue: string | null,
    newValue: string | null
  ): void {
    if (name === 'options' && newValue && newValue.trim()) {
      this._options = parseJsonOptions(newValue.trim());
      this._snapshot = null;
    }
    if (this._viewer) {
      this._viewer.update(this.buildResolvedOptions());
    }
  }

  private emitCustomEvent<T>(name: string, detail: T): void {
    if (typeof CustomEvent === 'undefined' || typeof this.dispatchEvent !== 'function') return;
    this.dispatchEvent(new CustomEvent(name, { detail, bubbles: true, composed: true }));
  }

  private readAttr(name: string): string | null {
    return typeof this.getAttribute === 'function' ? this.getAttribute(name) : null;
  }

  private buildResolvedOptions(): PallattuDiffOptions {
    const base = this._options ?? {};
    const themeAttr = this.readAttr('theme')?.trim();
    const dirAttr = this.readAttr('dir')?.trim();
    const layoutAttr = this.readAttr('layout')?.trim() as DiffLayoutMode | undefined;
    const filterAttr = this.readAttr('filter')?.trim() as DiffFilterKind | undefined;
    const showApprovals = parseBoolAttr(this.readAttr('show-approvals'));

    const fallbackDiff: AnyDiffResult = {
      schemaVersion: 1,
      kind: 'text',
      oldText: '',
      newText: '',
      hunks: [],
      summary: { added: 0, removed: 0, modified: 0, unchanged: 0, totalChanges: 0 },
    };

    const userOnDecisionChange = base.onDecisionChange;
    const userOnLayoutChange = base.onLayoutChange;
    const userOnFilterChange = base.onFilterChange;

    return {
      ...base,
      diff: this._diff ?? base.diff ?? fallbackDiff,
      decisions: this._decisions ?? base.decisions,
      ...(themeAttr === 'light' || themeAttr === 'dark' ? { theme: themeAttr } : {}),
      ...(dirAttr === 'ltr' || dirAttr === 'rtl' ? { dir: dirAttr } : {}),
      ...(layoutAttr && VALID_LAYOUTS.has(layoutAttr) ? { layout: layoutAttr } : {}),
      ...(filterAttr && VALID_FILTERS.has(filterAttr) ? { filter: filterAttr } : {}),
      ...(showApprovals !== undefined ? { showApprovals } : {}),
      onDecisionChange: (event: DiffDecisionEvent) => {
        userOnDecisionChange?.(event);
        this.emitCustomEvent('pdiff-decision', event);
      },
      onLayoutChange: (layout: DiffLayoutMode) => {
        userOnLayoutChange?.(layout);
        this.emitCustomEvent('pdiff-layout', { layout });
      },
      onFilterChange: (filter: DiffFilterKind) => {
        userOnFilterChange?.(filter);
        this.emitCustomEvent('pdiff-filter', { filter });
      },
    };
  }
}

export function registerPallattuDiffElement(tagName = 'pallattu-diff'): void {
  if (typeof customElements === 'undefined') return;
  if (!customElements.get(tagName)) {
    customElements.define(tagName, PallattuDiffElement);
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'pallattu-diff': PallattuDiffElement;
  }
}
