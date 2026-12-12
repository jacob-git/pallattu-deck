import type { MarkdownItLike } from '@pallattu/flow/markdown';
import {
  DEFAULT_VSCODE_FLOW_SETTINGS,
  createVsCodeFlowMarkdownPlugin,
  type VsCodeFlowSettings,
  type VsCodeFlowThemeSetting,
} from './preview-plugin.js';

export interface VsCodeDisposableLike {
  dispose(): void;
}

export interface VsCodeExtensionContextLike {
  subscriptions: VsCodeDisposableLike[];
}

export interface VsCodeConfigurationLike {
  get<T>(section: string, defaultValue?: T): T | undefined;
}

export interface VsCodeConfigurationChangeEventLike {
  affectsConfiguration(section: string): boolean;
}

export interface VsCodeApiLike {
  workspace?: {
    getConfiguration(section?: string): VsCodeConfigurationLike;
    onDidChangeConfiguration?: (
      listener: (event: VsCodeConfigurationChangeEventLike) => void
    ) => VsCodeDisposableLike;
  };
  commands?: {
    executeCommand(command: string, ...rest: unknown[]): unknown;
  };
}

export interface VsCodeMarkdownExtensionExports {
  extendMarkdownIt(md: MarkdownItLike): MarkdownItLike;
}

declare const require: ((id: string) => unknown) | undefined;

function tryLoadVsCode(): VsCodeApiLike | undefined {
  if (typeof require !== 'function') return undefined;
  try {
    const mod = require('vscode');
    return typeof mod === 'object' && mod !== null ? (mod as VsCodeApiLike) : undefined;
  } catch {
    return undefined;
  }
}

function normalizeThemeSetting(raw: unknown): VsCodeFlowThemeSetting {
  if (raw === 'light' || raw === 'dark' || raw === 'auto') {
    return raw;
  }
  return DEFAULT_VSCODE_FLOW_SETTINGS.theme;
}

function normalizeLanguagesSetting(raw: unknown): readonly string[] {
  if (!Array.isArray(raw)) {
    return DEFAULT_VSCODE_FLOW_SETTINGS.languages;
  }
  const cleaned = raw
    .filter((item): item is string => typeof item === 'string')
    .map((item) => item.trim())
    .filter((item) => item.length > 0);
  return cleaned.length > 0 ? cleaned : DEFAULT_VSCODE_FLOW_SETTINGS.languages;
}

function normalizePaddingSetting(raw: unknown): number {
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    return Math.max(16, Math.min(128, Math.round(raw)));
  }
  return DEFAULT_VSCODE_FLOW_SETTINGS.padding;
}

export function readVsCodeFlowSettings(vscodeApi?: VsCodeApiLike): VsCodeFlowSettings {
  const cfg = vscodeApi?.workspace?.getConfiguration('pallattuFlow');
  if (!cfg) {
    return { ...DEFAULT_VSCODE_FLOW_SETTINGS };
  }
  return {
    theme: normalizeThemeSetting(cfg.get('theme', DEFAULT_VSCODE_FLOW_SETTINGS.theme)),
    languages: normalizeLanguagesSetting(
      cfg.get('languages', DEFAULT_VSCODE_FLOW_SETTINGS.languages)
    ),
    padding: normalizePaddingSetting(cfg.get('padding', DEFAULT_VSCODE_FLOW_SETTINGS.padding)),
  };
}

export function createVsCodeExtension(vscodeApi?: VsCodeApiLike): {
  activate(context?: VsCodeExtensionContextLike): VsCodeMarkdownExtensionExports;
  deactivate(): void;
} {
  return {
    activate(context?: VsCodeExtensionContextLike): VsCodeMarkdownExtensionExports {
      const disposable = vscodeApi?.workspace?.onDidChangeConfiguration?.((event) => {
        if (event.affectsConfiguration('pallattuFlow')) {
          void vscodeApi?.commands?.executeCommand('markdown.preview.refresh');
        }
      });
      if (disposable && context?.subscriptions) {
        context.subscriptions.push(disposable);
      }

      const plugin = createVsCodeFlowMarkdownPlugin(() => readVsCodeFlowSettings(vscodeApi));
      return {
        extendMarkdownIt(md: MarkdownItLike): MarkdownItLike {
          return plugin(md);
        },
      };
    },
    deactivate(): void {
      // Disposables registered in context.subscriptions are cleaned up by VS Code.
    },
  };
}

export function activate(context?: VsCodeExtensionContextLike): VsCodeMarkdownExtensionExports {
  return createVsCodeExtension(tryLoadVsCode()).activate(context);
}

export function deactivate(): void {
  // No-op teardown; subscriptions are released via context.subscriptions.
}

export {
  DEFAULT_VSCODE_FLOW_SETTINGS,
  createVsCodeFlowMarkdownPlugin,
  type VsCodeFlowSettings,
  type VsCodeFlowThemeSetting,
} from './preview-plugin.js';
