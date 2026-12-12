import {
  DEFAULT_FLOW_FENCE_LANGUAGES,
  isFlowFenceLanguage,
  parseFlowFenceMeta,
  renderFlowBlockErrorHtml,
  renderFlowBlockToHtml,
  type MarkdownItLike,
  type RenderFlowBlockHtmlOptions,
} from '@pallattu/flow/markdown';

export type VsCodeFlowThemeSetting = 'auto' | 'light' | 'dark';

export interface VsCodeFlowSettings {
  theme: VsCodeFlowThemeSetting;
  languages: readonly string[];
  padding: number;
}

export const DEFAULT_VSCODE_FLOW_SETTINGS: VsCodeFlowSettings = {
  theme: 'auto',
  languages: DEFAULT_FLOW_FENCE_LANGUAGES,
  padding: 32,
};

function buildBaseRenderOptions(
  info: string | undefined,
  padding: number
): Omit<RenderFlowBlockHtmlOptions, 'theme' | 'mode' | 'onError'> {
  const meta = parseFlowFenceMeta(info);
  return {
    padding,
    ...(meta.format ? { format: meta.format } : {}),
    ...(meta.direction ? { direction: meta.direction } : {}),
    ...(meta.title ? { title: meta.title } : {}),
  };
}

export function createVsCodeFlowMarkdownPlugin(
  getSettings: () => VsCodeFlowSettings = () => DEFAULT_VSCODE_FLOW_SETTINGS
): (md: MarkdownItLike) => MarkdownItLike {
  return (md: MarkdownItLike): MarkdownItLike => {
    const prevFence = md.renderer.rules.fence;
    md.renderer.rules.fence = (tokens, idx, mdOptions, env, self) => {
      const token = tokens[idx];
      const settings = getSettings();
      if (!token || !isFlowFenceLanguage(token.info, settings.languages)) {
        return prevFence
          ? prevFence(tokens, idx, mdOptions, env, self)
          : self.renderToken(tokens, idx, mdOptions);
      }

      const meta = parseFlowFenceMeta(token.info);
      const effectiveTheme: VsCodeFlowThemeSetting = meta.theme ?? settings.theme;
      const baseOptions = buildBaseRenderOptions(token.info, settings.padding);

      if (effectiveTheme === 'auto') {
        try {
          const lightHtml = renderFlowBlockToHtml(token.content, {
            ...baseOptions,
            theme: 'light',
            mode: 'svg',
            onError: 'throw',
          });
          const darkHtml = renderFlowBlockToHtml(token.content, {
            ...baseOptions,
            theme: 'dark',
            mode: 'svg',
            onError: 'throw',
          });
          return `<div class="pf-vscode-diagram" data-pf-vscode-theme="auto"><div class="pf-vscode-light">${lightHtml}</div><div class="pf-vscode-dark">${darkHtml}</div></div>`;
        } catch (error) {
          return `<div class="pf-vscode-diagram" data-pf-vscode-theme="error">${renderFlowBlockErrorHtml(error, token.content)}</div>`;
        }
      }

      const html = renderFlowBlockToHtml(token.content, {
        ...baseOptions,
        theme: effectiveTheme,
        mode: 'svg',
        onError: 'fallback',
      });
      return `<div class="pf-vscode-diagram" data-pf-vscode-theme="${effectiveTheme}">${html}</div>`;
    };
    return md;
  };
}
