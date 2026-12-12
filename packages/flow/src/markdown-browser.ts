import type { FlowDiagramKind, ParseFlowDslOptions } from './dsl-parser.js';
import { buildFlowSvgMarkup } from './export-svg.js';
import { PallattuFlow } from './flow.js';
import {
  FLOW_BLOCK_RENDERED_ATTR,
  escapeHtml,
  parseFlowBlock,
  renderFlowBlockErrorHtml,
  type FlowBlockErrorBehavior,
  type FlowBlockFormat,
} from './markdown-core.js';
import type { FlowLayoutDirection } from './types.js';
import type { FlowTheme, PallattuFlowOptions } from './ui-types.js';

export const DEFAULT_FLOW_BLOCK_SELECTOR = [
  'pre > code.language-pallattu-flow',
  'pre > code.language-pflow',
  'pre > code.language-pallattu-flow-json',
  'pre > code.lang-pallattu-flow',
  'pre > code.lang-pflow',
  'pre > code.lang-pallattu-flow-json',
  '.pallattu-flow',
].join(', ');

export type FlowBlockRenderMode = 'svg' | 'interactive';

export interface RenderFlowBlocksOptions {
  selector?: string;
  mode?: FlowBlockRenderMode;
  theme?: FlowTheme | 'auto';
  height?: number | string;
  padding?: number;
  className?: string;
  autoLayout?: boolean;
  dslOptions?: ParseFlowDslOptions;
  flowOptions?: Partial<
    Omit<
      PallattuFlowOptions,
      | 'nodes'
      | 'edges'
      | 'groups'
      | 'sequence'
      | 'gitGraph'
      | 'timeline'
      | 'journey'
      | 'packet'
      | 'quadrant'
    >
  >;
  onError?: FlowBlockErrorBehavior;
  onBlockError?: (error: Error, element: Element, source: string) => void;
}

export interface RenderedFlowBlockHandle {
  element: HTMLElement;
  kind: FlowDiagramKind | 'json';
  format: 'dsl' | 'json';
  mode: FlowBlockRenderMode;
  instance?: PallattuFlow;
  destroy: () => void;
}

export interface RenderFlowBlocksResult {
  rendered: RenderedFlowBlockHandle[];
  errors: Array<{ element: Element; error: Error; source: string }>;
  destroy: () => void;
}

function resolveDocumentTheme(
  root: ParentNode | null | undefined,
  themeOption: FlowTheme | 'auto' | undefined
): FlowTheme {
  if (themeOption === 'light' || themeOption === 'dark') {
    return themeOption;
  }
  if (root && 'closest' in root && typeof root.closest === 'function') {
    const ancestor = (root as Element).closest('[data-theme]');
    const attr = ancestor?.getAttribute('data-theme');
    if (attr === 'dark' || attr === 'light') return attr;
  }
  const docTheme = document.documentElement?.getAttribute('data-theme');
  if (docTheme === 'dark' || docTheme === 'light') return docTheme;
  if (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-color-scheme: dark)').matches
  ) {
    return 'dark';
  }
  return 'light';
}

function readBlockAttr(
  el: Element,
  target: Element,
  name: string
): string | null {
  return el.getAttribute(name) ?? target.getAttribute(name);
}

function resolveCssHeight(raw: number | string | null | undefined): string {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) {
    return `${Math.max(160, Math.min(2400, Math.round(raw)))}px`;
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (/^\d+$/.test(trimmed)) {
      const parsed = Number(trimmed);
      if (Number.isFinite(parsed) && parsed > 0) {
        return `${Math.max(160, Math.min(2400, Math.round(parsed)))}px`;
      }
    }
    if (/^\d+(px|rem|em|vh|%)$/.test(trimmed)) {
      return trimmed;
    }
  }
  return '380px';
}

function parseDirectionAttr(raw: string | null): FlowLayoutDirection | undefined {
  if (!raw) return undefined;
  const upper = raw.toUpperCase();
  if (upper === 'TD') return 'TB';
  if (upper === 'LR' || upper === 'RL' || upper === 'TB' || upper === 'BT') {
    return upper;
  }
  return undefined;
}

function parseFormatAttr(
  el: Element,
  target: Element
): FlowBlockFormat | undefined {
  const attr = readBlockAttr(el, target, 'data-pf-format');
  if (attr === 'dsl' || attr === 'json' || attr === 'auto') return attr;
  if (
    el.classList.contains('language-pallattu-flow-json') ||
    el.classList.contains('lang-pallattu-flow-json')
  ) {
    return 'json';
  }
  return undefined;
}

function replaceElementWithRestore(
  original: Element,
  replacement: HTMLElement,
  cleanup?: () => void
): () => void {
  const parent = original.parentNode;
  if (!parent) {
    return () => {
      cleanup?.();
    };
  }
  parent.replaceChild(replacement, original);
  let restored = false;
  return () => {
    if (restored) return;
    restored = true;
    cleanup?.();
    if (replacement.parentNode) {
      replacement.parentNode.replaceChild(original, replacement);
    }
  };
}

export function renderFlowBlocks(
  root?: ParentNode | null,
  options: RenderFlowBlocksOptions = {}
): RenderFlowBlocksResult {
  if (typeof document === 'undefined') {
    return { rendered: [], errors: [], destroy: () => {} };
  }

  const scope: ParentNode = root ?? document;
  const selector = options.selector ?? DEFAULT_FLOW_BLOCK_SELECTOR;
  const candidates = Array.from(scope.querySelectorAll(selector));
  const defaultTheme = resolveDocumentTheme(scope, options.theme);
  const rendered: RenderedFlowBlockHandle[] = [];
  const errors: Array<{ element: Element; error: Error; source: string }> = [];
  const errorCleanups: Array<() => void> = [];

  for (const el of candidates) {
    if (
      el.getAttribute(FLOW_BLOCK_RENDERED_ATTR) === 'true' ||
      el.closest(`[${FLOW_BLOCK_RENDERED_ATTR}="true"]`)
    ) {
      continue;
    }

    const target =
      el.tagName === 'CODE' && el.parentElement?.tagName === 'PRE'
        ? el.parentElement
        : el;

    if (target.getAttribute(FLOW_BLOCK_RENDERED_ATTR) === 'true') {
      continue;
    }

    const source = el.textContent ?? '';
    const modeAttr = readBlockAttr(el, target, 'data-pf-mode');
    const mode: FlowBlockRenderMode =
      modeAttr === 'interactive' || modeAttr === 'svg'
        ? modeAttr
        : (options.mode ?? 'svg');
    const themeAttr = readBlockAttr(el, target, 'data-pf-theme');
    const theme: FlowTheme =
      themeAttr === 'dark' || themeAttr === 'light' ? themeAttr : defaultTheme;
    const direction = parseDirectionAttr(readBlockAttr(el, target, 'data-pf-direction'));
    const title = readBlockAttr(el, target, 'data-pf-title') ?? undefined;
    const heightAttr = readBlockAttr(el, target, 'data-pf-height');
    const format = parseFormatAttr(el, target);

    try {
      const parsed = parseFlowBlock(source, {
        ...(format ? { format } : {}),
        ...(options.autoLayout !== undefined ? { autoLayout: options.autoLayout } : {}),
        ...(options.dslOptions ? { dslOptions: options.dslOptions } : {}),
      });

      if (mode === 'interactive') {
        const wrapper = document.createElement('div');
        wrapper.className = options.className
          ? `pf-md-interactive ${options.className}`
          : 'pf-md-interactive';
        wrapper.setAttribute(FLOW_BLOCK_RENDERED_ATTR, 'true');
        wrapper.setAttribute('data-pf-md-kind', parsed.kind);
        wrapper.setAttribute('data-pf-md-format', parsed.format);
        wrapper.setAttribute('data-pf-md-theme', theme);
        wrapper.style.height = resolveCssHeight(heightAttr ?? options.height);

        const restore = replaceElementWithRestore(target, wrapper);
        const flowOptions: PallattuFlowOptions = {
          editable: false,
          showMinimap: true,
          showFullscreen: true,
          ...options.flowOptions,
          nodes: parsed.config.nodes,
          edges: parsed.config.edges,
          groups: parsed.config.groups,
          sequence: parsed.config.sequence,
          gitGraph: parsed.config.gitGraph,
          timeline: parsed.config.timeline,
          journey: parsed.config.journey,
          packet: parsed.config.packet,
          quadrant: parsed.config.quadrant,
          layoutMode: parsed.config.layoutMode,
          direction: direction ?? parsed.config.direction,
          theme,
        };
        const instance = new PallattuFlow(wrapper, flowOptions);
        instance.fitView();

        rendered.push({
          element: wrapper,
          kind: parsed.kind,
          format: parsed.format,
          mode: 'interactive',
          instance,
          destroy: () => {
            instance.destroy();
            restore();
          },
        });
      } else {
        const svgMarkup = buildFlowSvgMarkup(parsed.config, {
          theme,
          ...(direction ?? parsed.config.direction
            ? { direction: direction ?? parsed.config.direction }
            : {}),
          ...(options.padding !== undefined ? { padding: options.padding } : {}),
          ...(title ?? parsed.config.title ? { title: title ?? parsed.config.title } : {}),
        });
        const figure = document.createElement('figure');
        figure.className = options.className
          ? `pf-md-diagram ${options.className}`
          : 'pf-md-diagram';
        figure.setAttribute(FLOW_BLOCK_RENDERED_ATTR, 'true');
        figure.setAttribute('data-pf-md-kind', parsed.kind);
        figure.setAttribute('data-pf-md-format', parsed.format);
        figure.setAttribute('data-pf-md-theme', theme);
        figure.style.margin = '0';
        figure.innerHTML = svgMarkup;
        const svgEl = figure.querySelector('svg');
        if (svgEl) {
          svgEl.style.maxWidth = '100%';
          svgEl.style.height = 'auto';
          svgEl.style.display = 'block';
        }

        const restore = replaceElementWithRestore(target, figure);
        rendered.push({
          element: figure,
          kind: parsed.kind,
          format: parsed.format,
          mode: 'svg',
          destroy: restore,
        });
      }
    } catch (err) {
      const error = err instanceof Error ? err : new Error(String(err));
      if (options.onError === 'throw') {
        throw error;
      }
      const fallbackContainer = document.createElement('div');
      fallbackContainer.innerHTML = renderFlowBlockErrorHtml(
        error,
        source,
        options.className
      );
      const fallbackEl =
        (fallbackContainer.firstElementChild as HTMLElement | null) ??
        document.createElement('div');
      fallbackEl.setAttribute(FLOW_BLOCK_RENDERED_ATTR, 'true');
      fallbackEl.setAttribute('data-pf-md-error', escapeHtml(error.message));
      const restore = replaceElementWithRestore(target, fallbackEl);
      errorCleanups.push(restore);
      errors.push({ element: el, error, source });
      options.onBlockError?.(error, el, source);
    }
  }

  return {
    rendered,
    errors,
    destroy: () => {
      for (const handle of rendered) {
        handle.destroy();
      }
      for (const restoreError of errorCleanups) {
        restoreError();
      }
    },
  };
}
