import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import type { MarkdownItLike } from '@pallattu/flow/markdown';
import {
  DEFAULT_VSCODE_FLOW_SETTINGS,
  activate,
  createVsCodeExtension,
  createVsCodeFlowMarkdownPlugin,
  deactivate,
  readVsCodeFlowSettings,
  type VsCodeApiLike,
  type VsCodeConfigurationChangeEventLike,
} from '../src/extension.js';

function createMockMarkdownIt(
  fallback?: (tokens: readonly { info?: string; content: string }[], idx: number) => string
): MarkdownItLike {
  return {
    renderer: {
      rules: {
        fence: fallback ?? ((tokens, idx) => `<pre><code>${tokens[idx]?.content ?? ''}</code></pre>`),
      },
    },
  };
}

describe('VS Code Pallattu Flow Markdown Preview extension', () => {
  it('renders both light and dark SVGs in auto mode for DSL and JSON blocks', () => {
    const md = createMockMarkdownIt();
    const plugin = createVsCodeFlowMarkdownPlugin(() => DEFAULT_VSCODE_FLOW_SETTINGS);
    plugin(md);

    const self = { renderToken: () => '' };
    const tokens = [
      { info: 'pallattu-flow', content: 'flow LR\ningest([Ingest]) --> store[(Warehouse)]' },
      {
        info: 'pallattu-flow-json',
        content: JSON.stringify({
          schemaVersion: 1,
          direction: 'LR',
          nodes: [
            { id: 'n1', label: 'Source', x: 0, y: 0 },
            { id: 'n2', label: 'Target', x: 0, y: 0 },
          ],
          edges: [{ id: 'e1', sourceNodeId: 'n1', targetNodeId: 'n2' }],
        }),
      },
    ];

    const dslHtml = md.renderer.rules.fence!(tokens, 0, {}, {}, self);
    expect(dslHtml).toContain('class="pf-vscode-diagram"');
    expect(dslHtml).toContain('data-pf-vscode-theme="auto"');
    expect(dslHtml).toContain('class="pf-vscode-light"');
    expect(dslHtml).toContain('class="pf-vscode-dark"');
    expect(dslHtml).toContain('data-pf-md-theme="light"');
    expect(dslHtml).toContain('data-pf-md-theme="dark"');
    expect(dslHtml).toContain('Warehouse');

    const jsonHtml = md.renderer.rules.fence!(tokens, 1, {}, {}, self);
    expect(jsonHtml).toContain('data-pf-md-format="json"');
    expect(jsonHtml).toContain('class="pf-vscode-light"');
    expect(jsonHtml).toContain('class="pf-vscode-dark"');
    expect(jsonHtml).toContain('Target');
  });

  it('respects explicit fence theme overrides and renders a single XSS-safe error in auto mode', () => {
    const md = createMockMarkdownIt();
    createVsCodeFlowMarkdownPlugin(() => DEFAULT_VSCODE_FLOW_SETTINGS)(md);
    const self = { renderToken: () => '' };

    const darkOverride = md.renderer.rules.fence!(
      [{ info: 'pflow theme=dark', content: 'sequence\nactor u\nservice api\nu ->> api: Ping' }],
      0,
      {},
      {},
      self
    );
    expect(darkOverride).toContain('data-pf-vscode-theme="dark"');
    expect(darkOverride).not.toContain('class="pf-vscode-light"');
    expect(darkOverride).toContain('Ping');

    const errHtml = md.renderer.rules.fence!(
      [{ info: 'pallattu-flow', content: '{"schemaVersion": 99, "xss": "<script>alert(1)</script>"}' }],
      0,
      {},
      {},
      self
    );
    expect(errHtml).toContain('data-pf-vscode-theme="error"');
    expect(errHtml.match(/class="pf-md-error"/g)).toHaveLength(1);
    expect(errHtml).toContain('role="alert"');
    expect(errHtml).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(errHtml).not.toContain('<script>alert(1)</script>');
  });

  it('delegates non-flow fences untouched to existing fence renderer', () => {
    const prevFence = vi.fn(
      (tokens: readonly { info?: string; content: string }[], idx: number) =>
        `<pre class="ts">${tokens[idx]?.content ?? ''}</pre>`
    );
    const md = createMockMarkdownIt(prevFence);
    createVsCodeFlowMarkdownPlugin(() => DEFAULT_VSCODE_FLOW_SETTINGS)(md);

    const out = md.renderer.rules.fence!(
      [{ info: 'typescript', content: 'const x = 1;' }],
      0,
      {},
      {},
      { renderToken: () => '' }
    );
    expect(out).toBe('<pre class="ts">const x = 1;</pre>');
    expect(prevFence).toHaveBeenCalledTimes(1);
  });

  it('reads live settings via getter and refreshes preview only when pallattuFlow configuration changes', () => {
    let currentTheme = 'light';
    let currentLanguages = ['pallattu-flow'];
    let currentPadding = 48;
    let configListener: ((event: VsCodeConfigurationChangeEventLike) => void) | undefined;
    const disposeSpy = vi.fn();
    const executeCommandSpy = vi.fn();

    const vscodeMock: VsCodeApiLike = {
      workspace: {
        getConfiguration: () => ({
          get: <T>(key: string, defaultValue?: T) => {
            if (key === 'theme') return currentTheme as T;
            if (key === 'languages') return currentLanguages as T;
            if (key === 'padding') return currentPadding as T;
            return defaultValue;
          },
        }),
        onDidChangeConfiguration: (listener) => {
          configListener = listener;
          return { dispose: disposeSpy };
        },
      },
      commands: {
        executeCommand: executeCommandSpy,
      },
    };

    const subscriptions: { dispose(): void }[] = [];
    const ext = createVsCodeExtension(vscodeMock);
    const api = ext.activate({ subscriptions });
    expect(subscriptions).toHaveLength(1);

    const md = createMockMarkdownIt();
    api.extendMarkdownIt(md);
    const self = { renderToken: () => '' };

    const lightOut = md.renderer.rules.fence!(
      [{ info: 'pallattu-flow', content: 'flow LR\na --> b' }],
      0,
      {},
      {},
      self
    );
    expect(lightOut).toContain('data-pf-vscode-theme="light"');

    // Update configuration values without reactivating
    currentTheme = 'dark';
    currentLanguages = ['custom-flow'];
    currentPadding = 24;

    const customOut = md.renderer.rules.fence!(
      [{ info: 'custom-flow', content: 'flow LR\na --> b' }],
      0,
      {},
      {},
      self
    );
    expect(customOut).toContain('data-pf-vscode-theme="dark"');

    // Old language no longer matched when removed from setting
    const ignoredOut = md.renderer.rules.fence!(
      [{ info: 'pallattu-flow', content: 'flow LR\na --> b' }],
      0,
      {},
      {},
      self
    );
    expect(ignoredOut).toBe('<pre><code>flow LR\na --> b</code></pre>');

    configListener?.({ affectsConfiguration: (s) => s === 'editor' });
    expect(executeCommandSpy).not.toHaveBeenCalled();

    configListener?.({ affectsConfiguration: (s) => s === 'pallattuFlow' });
    expect(executeCommandSpy).toHaveBeenCalledWith('markdown.preview.refresh');

    subscriptions[0]?.dispose();
    expect(disposeSpy).toHaveBeenCalledTimes(1);
    ext.deactivate();
  });

  it('sanitizes invalid settings and activates cleanly in Node without vscode installed', () => {
    const sanitized = readVsCodeFlowSettings({
      workspace: {
        getConfiguration: () => ({
          get: <T>(key: string) => {
            if (key === 'theme') return 'invalid' as T;
            if (key === 'languages') return [] as T;
            if (key === 'padding') return 999 as T;
            return undefined;
          },
        }),
      },
    });
    expect(sanitized).toEqual({
      theme: 'auto',
      languages: DEFAULT_VSCODE_FLOW_SETTINGS.languages,
      padding: 128,
    });

    const api = activate();
    const md = createMockMarkdownIt();
    api.extendMarkdownIt(md);
    const html = md.renderer.rules.fence!(
      [{ info: 'pflow', content: 'flow LR\na --> b' }],
      0,
      {},
      {},
      { renderToken: () => '' }
    );
    expect(html).toContain('data-pf-vscode-theme="auto"');
    deactivate();
  });

  it('ships valid VS Code manifest, preview stylesheet, and TextMate injection grammar', () => {
    const extRoot = resolve(__dirname, '..');
    const manifest = JSON.parse(readFileSync(resolve(extRoot, 'package.json'), 'utf8')) as {
      main: string;
      dependencies: Record<string, string>;
      contributes: {
        'markdown.markdownItPlugins': boolean;
        'markdown.previewStyles': string[];
        configuration: { properties: Record<string, unknown> };
        grammars: Array<{ injectTo: string[]; scopeName: string; path: string }>;
      };
    };
    expect(manifest.main).toBe('./dist/extension.cjs');
    expect(manifest.dependencies).toEqual({});
    expect(manifest.contributes['markdown.markdownItPlugins']).toBe(true);
    expect(manifest.contributes['markdown.previewStyles']).toEqual(['./media/preview.css']);
    expect(Object.keys(manifest.contributes.configuration.properties)).toEqual([
      'pallattuFlow.theme',
      'pallattuFlow.languages',
      'pallattuFlow.padding',
    ]);
    expect(manifest.contributes.grammars[0]?.injectTo).toEqual(['text.html.markdown']);

    const grammar = JSON.parse(
      readFileSync(resolve(extRoot, 'syntaxes/pallattu-flow.tmLanguage.json'), 'utf8')
    ) as { scopeName: string; injectionSelector: string };
    expect(grammar.scopeName).toBe('markdown.pallattu-flow.codeblock');
    expect(grammar.injectionSelector).toBe('L:text.html.markdown');

    const css = readFileSync(resolve(extRoot, 'media/preview.css'), 'utf8');
    expect(css).toContain('body.vscode-dark');
    expect(css).toContain('body.vscode-high-contrast:not(.vscode-high-contrast-light)');
  });
});
