import {
  parseFlowDsl,
  type FlowDiagramKind,
  type ParseFlowDslOptions,
} from './dsl-parser.js';
import { buildFlowSvgMarkup } from './export-svg.js';
import { autoLayoutFlowGraph } from './layout.js';
import { parseFlowConfig, serializeFlowConfig } from './serialize.js';
import type { FlowGraphConfig, FlowLayoutDirection } from './types.js';
import type { FlowTheme } from './ui-types.js';

export const DEFAULT_FLOW_FENCE_LANGUAGES: readonly string[] = [
  'pallattu-flow',
  'pflow',
  'pallattu-flow-json',
];

export const FLOW_BLOCK_RENDERED_ATTR = 'data-pallattu-flow-rendered';

export type FlowBlockFormat = 'auto' | 'dsl' | 'json';
export type FlowBlockErrorBehavior = 'fallback' | 'throw';
export type FlowBlockHtmlMode = 'svg' | 'web-component';

export interface FlowFenceMeta {
  language: string;
  format?: FlowBlockFormat;
  theme?: FlowTheme;
  direction?: FlowLayoutDirection;
  mode?: 'svg' | 'interactive' | 'web-component';
  height?: number;
  title?: string;
}

export interface ParseFlowBlockOptions {
  format?: FlowBlockFormat;
  autoLayout?: boolean;
  dslOptions?: ParseFlowDslOptions;
}

export interface ParsedFlowBlock {
  format: 'dsl' | 'json';
  kind: FlowDiagramKind | 'json';
  config: FlowGraphConfig;
}

export interface RenderFlowBlockOptions extends ParseFlowBlockOptions {
  theme?: FlowTheme;
  direction?: FlowLayoutDirection;
  padding?: number;
  title?: string;
}

export interface RenderFlowBlockHtmlOptions extends RenderFlowBlockOptions {
  className?: string;
  onError?: FlowBlockErrorBehavior;
  mode?: FlowBlockHtmlMode;
  height?: number | string;
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function escapeJsonForScriptTag(json: string): string {
  return json.replace(/<\//g, '<\\/');
}

function normalizeFenceLanguage(info: string | null | undefined): string {
  if (!info) return '';
  const trimmed = info.trim();
  if (!trimmed) return '';
  const firstToken = trimmed.split(/\s+/)[0] ?? '';
  return firstToken.toLowerCase();
}

export function isFlowFenceLanguage(
  info: string | null | undefined,
  languages: readonly string[] = DEFAULT_FLOW_FENCE_LANGUAGES
): boolean {
  const lang = normalizeFenceLanguage(info);
  if (!lang) return false;
  for (const candidate of languages) {
    if (candidate.toLowerCase() === lang) return true;
  }
  return false;
}

function tokenizeFenceMeta(raw: string): string[] {
  const tokens: string[] = [];
  let current = '';
  let quote: '"' | "'" | null = null;
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i]!;
    if (quote) {
      if (ch === '\\' && i + 1 < raw.length) {
        current += raw[i + 1]!;
        i++;
      } else if (ch === quote) {
        quote = null;
      } else {
        current += ch;
      }
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      continue;
    }
    if (/\s/.test(ch)) {
      if (current.length > 0) {
        tokens.push(current);
        current = '';
      }
      continue;
    }
    current += ch;
  }
  if (current.length > 0) tokens.push(current);
  return tokens;
}

function normalizeDirectionToken(raw: string): FlowLayoutDirection | undefined {
  const upper = raw.toUpperCase();
  if (upper === 'TD') return 'TB';
  if (upper === 'LR' || upper === 'RL' || upper === 'TB' || upper === 'BT') {
    return upper;
  }
  return undefined;
}

export function parseFlowFenceMeta(
  langOrInfo: string | null | undefined,
  meta?: string | null
): FlowFenceMeta {
  const combined = [langOrInfo ?? '', meta ?? ''].join(' ').trim();
  const tokens = tokenizeFenceMeta(combined);
  const language = (tokens[0] ?? '').toLowerCase();
  const result: FlowFenceMeta = { language };

  if (language === 'pallattu-flow-json') {
    result.format = 'json';
  }

  for (let i = 1; i < tokens.length; i++) {
    const token = tokens[i]!;
    const eqIndex = token.indexOf('=');
    if (eqIndex === -1) {
      const flag = token.toLowerCase();
      if (flag === 'interactive' || flag === 'svg' || flag === 'web-component') {
        result.mode = flag;
      }
      continue;
    }
    const key = token.slice(0, eqIndex).toLowerCase();
    const val = token.slice(eqIndex + 1);
    if (!val) continue;

    if (key === 'theme') {
      const lower = val.toLowerCase();
      if (lower === 'light' || lower === 'dark') result.theme = lower;
    } else if (key === 'direction' || key === 'dir') {
      const dir = normalizeDirectionToken(val);
      if (dir) result.direction = dir;
    } else if (key === 'mode') {
      const lower = val.toLowerCase();
      if (lower === 'svg' || lower === 'interactive' || lower === 'web-component') {
        result.mode = lower;
      }
    } else if (key === 'format') {
      const lower = val.toLowerCase();
      if (lower === 'auto' || lower === 'dsl' || lower === 'json') {
        result.format = lower;
      }
    } else if (key === 'height') {
      const parsed = Number(val);
      if (Number.isFinite(parsed) && parsed > 0) {
        result.height = Math.max(160, Math.min(2400, Math.round(parsed)));
      }
    } else if (key === 'title') {
      result.title = val;
    }
  }

  return result;
}

function hasSpecialDiagram(config: FlowGraphConfig): boolean {
  return Boolean(
    config.sequence ||
      config.gitGraph ||
      config.timeline ||
      config.journey ||
      config.packet ||
      config.quadrant
  );
}

export function parseFlowBlock(
  source: string,
  options: ParseFlowBlockOptions = {}
): ParsedFlowBlock {
  const trimmed = source.trim();
  const explicitFormat = options.format;
  const format: 'dsl' | 'json' =
    explicitFormat === 'dsl' || explicitFormat === 'json'
      ? explicitFormat
      : trimmed.startsWith('{')
        ? 'json'
        : 'dsl';

  if (format === 'json') {
    const config = parseFlowConfig(trimmed);
    const shouldAutoLayout =
      options.autoLayout !== false &&
      !hasSpecialDiagram(config) &&
      config.nodes.length > 1 &&
      (options.autoLayout === true || config.nodes.every((n) => n.x === 0 && n.y === 0));

    if (shouldAutoLayout) {
      const laidOut = autoLayoutFlowGraph(
        config.nodes,
        config.edges,
        {
          direction: config.direction,
          layoutMode: config.layoutMode,
        },
        config.groups ?? []
      );
      return {
        format: 'json',
        kind: 'json',
        config: {
          ...config,
          nodes: laidOut.nodes,
        },
      };
    }

    return {
      format: 'json',
      kind: 'json',
      config,
    };
  }

  const parsed = parseFlowDsl(source, {
    autoLayout: options.autoLayout ?? true,
    ...options.dslOptions,
  });

  return {
    format: 'dsl',
    kind: parsed.kind,
    config: parsed.config,
  };
}

export function renderFlowBlockToSvg(
  source: string,
  options: RenderFlowBlockOptions = {}
): string {
  const parsed = parseFlowBlock(source, options);
  const direction = options.direction ?? parsed.config.direction;
  const title = options.title ?? parsed.config.title;
  return buildFlowSvgMarkup(parsed.config, {
    theme: options.theme ?? 'light',
    ...(direction ? { direction } : {}),
    ...(options.padding !== undefined ? { padding: options.padding } : {}),
    ...(title ? { title } : {}),
  });
}

export function renderFlowBlockErrorHtml(
  error: unknown,
  source: string,
  className?: string
): string {
  const message = error instanceof Error ? error.message : String(error);
  const extraClass = className ? ` ${escapeHtml(className)}` : '';
  return `<div class="pf-md-error${extraClass}" role="alert" ${FLOW_BLOCK_RENDERED_ATTR}="true"><p class="pf-md-error-title">Diagram render error: ${escapeHtml(message)}</p><pre class="pf-md-error-source"><code>${escapeHtml(source)}</code></pre></div>`;
}

function formatCssHeight(height: number | string | undefined): string {
  if (typeof height === 'number' && Number.isFinite(height) && height > 0) {
    return `${Math.max(160, Math.min(2400, Math.round(height)))}px`;
  }
  if (typeof height === 'string' && /^\d+(px|rem|em|vh|%)$/.test(height.trim())) {
    return height.trim();
  }
  return '380px';
}

export function renderFlowBlockToHtml(
  source: string,
  options: RenderFlowBlockHtmlOptions = {}
): string {
  try {
    const parsed = parseFlowBlock(source, options);
    const theme: FlowTheme = options.theme ?? 'light';
    const direction = options.direction ?? parsed.config.direction ?? 'LR';
    const extraClass = options.className ? ` ${escapeHtml(options.className)}` : '';

    if (options.mode === 'web-component') {
      const json = escapeJsonForScriptTag(serializeFlowConfig(parsed.config));
      const height = formatCssHeight(options.height);
      return `<pallattu-flow class="pf-md-wc${extraClass}" theme="${escapeHtml(theme)}" direction="${escapeHtml(direction)}" style="display:block;height:${escapeHtml(height)};" ${FLOW_BLOCK_RENDERED_ATTR}="true" data-pf-md-kind="${escapeHtml(parsed.kind)}" data-pf-md-format="${escapeHtml(parsed.format)}"><script type="application/json">${json}</script></pallattu-flow>`;
    }

    const title = options.title ?? parsed.config.title;
    const svg = buildFlowSvgMarkup(parsed.config, {
      theme,
      direction,
      ...(options.padding !== undefined ? { padding: options.padding } : {}),
      ...(title ? { title } : {}),
    });
    return `<figure class="pf-md-diagram${extraClass}" ${FLOW_BLOCK_RENDERED_ATTR}="true" data-pf-md-kind="${escapeHtml(parsed.kind)}" data-pf-md-format="${escapeHtml(parsed.format)}" data-pf-md-theme="${escapeHtml(theme)}">${svg}</figure>`;
  } catch (error) {
    if (options.onError === 'throw') throw error;
    return renderFlowBlockErrorHtml(error, source, options.className);
  }
}
