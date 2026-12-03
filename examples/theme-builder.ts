import { PallattuChart } from '@pallattu/charts';
import { applyThemeTokensToElement, type DeckDensity, type DeckThemeTokens } from '@pallattu/deck';
import { PallattuTable } from '@pallattu/table';

export interface ThemeBuilderOptions {
  onApplyToSite?: (tokens: DeckThemeTokens, density: DeckDensity) => void;
}

interface BuilderState {
  name: string;
  base: 'light' | 'dark';
  density: DeckDensity;
  accent: string;
  surface: string;
  border: string;
  text: string;
  fontFamily: string;
  radius: string;
  paletteKey: 'ocean' | 'emerald' | 'warm' | 'vivid';
}

const PALETTES: Record<BuilderState['paletteKey'], string[]> = {
  ocean: ['#2563eb', '#0891b2', '#6366f1', '#0ea5e9', '#14b8a6', '#8b5cf6'],
  emerald: ['#059669', '#0d9488', '#0284c7', '#65a30d', '#d97706', '#0f766e'],
  warm: ['#c2410c', '#d97706', '#be123c', '#0f766e', '#7c3aed', '#65a30d'],
  vivid: ['#7c3aed', '#db2777', '#2563eb', '#059669', '#ea580c', '#0891b2'],
};

export function mountThemeBuilder(
  container: HTMLElement,
  options: ThemeBuilderOptions = {}
): () => void {
  const state: BuilderState = {
    name: 'acme-brand',
    base: 'light',
    density: 'comfortable',
    accent: '#059669',
    surface: '#ffffff',
    border: '#cbd5e1',
    text: '#0f172a',
    fontFamily: 'system-ui, -apple-system, sans-serif',
    radius: '10px',
    paletteKey: 'emerald',
  };

  container.innerHTML = '';
  const root = document.createElement('div');
  root.className = 'tb-shell';

  // Left: Controls
  const controls = document.createElement('div');
  controls.className = 'tb-controls';
  controls.innerHTML = `
    <div class="tb-grid">
      <label class="tb-field">
        <span>Theme Name</span>
        <input type="text" data-tb="name" value="${state.name}" />
      </label>
      <label class="tb-field">
        <span>Density</span>
        <select data-tb="density">
          <option value="compact">Compact (30px rows)</option>
          <option value="comfortable" selected>Comfortable (36px rows)</option>
          <option value="spacious">Spacious (44px rows)</option>
        </select>
      </label>
      <label class="tb-field">
        <span>Brand Accent</span>
        <input type="color" data-tb="accent" value="${state.accent}" />
      </label>
      <label class="tb-field">
        <span>Surface</span>
        <input type="color" data-tb="surface" value="${state.surface}" />
      </label>
      <label class="tb-field">
        <span>Border</span>
        <input type="color" data-tb="border" value="${state.border}" />
      </label>
      <label class="tb-field">
        <span>Text</span>
        <input type="color" data-tb="text" value="${state.text}" />
      </label>
      <label class="tb-field">
        <span>Font Family</span>
        <select data-tb="fontFamily">
          <option value="system-ui, -apple-system, sans-serif" selected>System Sans</option>
          <option value="Georgia, 'Times New Roman', serif">Editorial Serif</option>
          <option value="ui-monospace, SFMono-Regular, Menlo, monospace">Technical Mono</option>
        </select>
      </label>
      <label class="tb-field">
        <span>Border Radius</span>
        <select data-tb="radius">
          <option value="2px">Sharp (2px)</option>
          <option value="6px">Balanced (6px)</option>
          <option value="10px" selected>Rounded (10px)</option>
          <option value="14px">Soft (14px)</option>
        </select>
      </label>
      <label class="tb-field" style="grid-column: 1 / -1;">
        <span>Chart Series Palette</span>
        <select data-tb="paletteKey">
          <option value="ocean">Ocean Blue</option>
          <option value="emerald" selected>Emerald Fintech</option>
          <option value="warm">Warm Terracotta</option>
          <option value="vivid">Vivid Spectrum</option>
        </select>
      </label>
    </div>
    <div class="tb-actions">
      <button type="button" class="demo-btn primary" data-tb-action="apply-site">Apply to Entire Demo</button>
      <button type="button" class="demo-btn" data-tb-action="copy-ts">Copy TypeScript</button>
      <button type="button" class="demo-btn" data-tb-action="copy-css">Copy CSS</button>
    </div>
    <pre class="tb-code" data-tb-code></pre>
  `;

  // Right: Live Preview
  const preview = document.createElement('div');
  preview.className = 'tb-preview';
  preview.innerHTML = `
    <div class="tb-preview-label">Live Preview (@pallattu/charts + @pallattu/table)</div>
    <div class="tb-preview-chart" style="height:210px;"></div>
    <div class="tb-preview-table" style="height:210px;"></div>
  `;

  root.append(controls, preview);
  container.appendChild(root);

  const chartHost = preview.querySelector<HTMLElement>('.tb-preview-chart')!;
  const tableHost = preview.querySelector<HTMLElement>('.tb-preview-table')!;
  const codeEl = controls.querySelector<HTMLElement>('[data-tb-code]')!;

  const previewChart = new PallattuChart(chartHost, {
    type: 'stackedBar',
    xField: 'quarter',
    series: [
      { key: 'Core', label: 'Core' },
      { key: 'Addons', label: 'Add-ons' },
      { key: 'Services', label: 'Services' },
    ],
    valueFormat: 'currency',
    data: [
      { quarter: 'Q1', Core: 120000, Addons: 48000, Services: 24000 },
      { quarter: 'Q2', Core: 145000, Addons: 62000, Services: 31000 },
      { quarter: 'Q3', Core: 172000, Addons: 79000, Services: 36000 },
      { quarter: 'Q4', Core: 205000, Addons: 94000, Services: 42000 },
    ],
  });

  const previewRows = [
    { id: '1', account: 'Northwind Bio', tier: 'Enterprise', arr: 184000, growth: 0.24 },
    { id: '2', account: 'Helios Cloud', tier: 'Enterprise', arr: 142000, growth: 0.18 },
    { id: '3', account: 'Kestrel Labs', tier: 'Growth', arr: 78500, growth: 0.31 },
    { id: '4', account: 'Verve Health', tier: 'Growth', arr: 64200, growth: 0.14 },
  ];

  const previewTable = new PallattuTable(tableHost, {
    rows: previewRows,
    density: state.density,
    columns: [
      { key: 'account', label: 'Account', width: 150 },
      { key: 'tier', label: 'Tier', width: 100 },
      { key: 'arr', label: 'ARR', type: 'number', valueFormat: 'currency', width: 110 },
      { key: 'growth', label: 'YoY', type: 'number', valueFormat: 'percent', width: 80 },
    ],
  });

  let appliedPreviewProps: string[] = [];

  function buildTokens(): DeckThemeTokens {
    return {
      fontFamily: state.fontFamily,
      surface: state.surface,
      border: state.border,
      text: state.text,
      accent: state.accent,
      radius: state.radius,
      chartColors: [...PALETTES[state.paletteKey]],
    };
  }

  function formatTsSnippet(tokens: DeckThemeTokens): string {
    return `import { PallattuDeck, registerTheme } from '@pallattu/deck';

registerTheme({
  name: '${state.name.replace(/'/g, '') || 'custom-brand'}',
  base: '${state.base}',
  density: '${state.density}',
  tokens: ${JSON.stringify(tokens, null, 2).replace(/\n/g, '\n  ')},
});

const deck = new PallattuDeck({ theme: '${state.name.replace(/'/g, '') || 'custom-brand'}' }).mount('#app');`;
  }

  function formatCssSnippet(tokens: DeckThemeTokens): string {
    const lines = [
      `:root {`,
      `  --pd-font-family: ${tokens.fontFamily};`,
      `  --pd-surface: ${tokens.surface};`,
      `  --pd-border: ${tokens.border};`,
      `  --pd-text: ${tokens.text};`,
      `  --pd-accent: ${tokens.accent};`,
      `  --pd-radius: ${tokens.radius};`,
      ...(tokens.chartColors ?? []).map((c, idx) => `  --pd-chart-${idx + 1}: ${c};`),
      `}`,
    ];
    return lines.join('\n');
  }

  function syncPreview(): void {
    const tokens = buildTokens();
    appliedPreviewProps = applyThemeTokensToElement(preview, tokens, appliedPreviewProps);
    preview.style.background = tokens.surface ?? '#ffffff';
    preview.style.borderColor = tokens.border ?? '#cbd5e1';
    preview.style.borderRadius = tokens.radius ?? '10px';
    preview.style.fontFamily = tokens.fontFamily ?? 'inherit';
    preview.style.color = tokens.text ?? '#0f172a';

    previewChart.resize();
    previewTable.update({
      rows: previewRows,
      density: state.density,
      theme: tokens,
      columns: [
        { key: 'account', label: 'Account', width: 150 },
        { key: 'tier', label: 'Tier', width: 100 },
        { key: 'arr', label: 'ARR', type: 'number', valueFormat: 'currency', width: 110 },
        { key: 'growth', label: 'YoY', type: 'number', valueFormat: 'percent', width: 80 },
      ],
    });
    codeEl.textContent = formatTsSnippet(tokens);
  }

  controls.querySelectorAll<HTMLInputElement | HTMLSelectElement>('[data-tb]').forEach((input) => {
    input.addEventListener('input', () => {
      const key = input.dataset.tb as keyof BuilderState;
      (state as unknown as Record<string, string>)[key] = input.value;
      syncPreview();
    });
    input.addEventListener('change', () => {
      const key = input.dataset.tb as keyof BuilderState;
      (state as unknown as Record<string, string>)[key] = input.value;
      syncPreview();
    });
  });

  controls.querySelector('[data-tb-action="apply-site"]')?.addEventListener('click', () => {
    options.onApplyToSite?.(buildTokens(), state.density);
  });

  controls.querySelector('[data-tb-action="copy-ts"]')?.addEventListener('click', async (ev) => {
    const btn = ev.currentTarget as HTMLButtonElement;
    const text = formatTsSnippet(buildTokens());
    codeEl.textContent = text;
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // Clipboard may be unavailable in non-HTTPS contexts
    }
    const orig = btn.textContent;
    btn.textContent = 'Copied TS!';
    setTimeout(() => {
      btn.textContent = orig;
    }, 1500);
  });

  controls.querySelector('[data-tb-action="copy-css"]')?.addEventListener('click', async (ev) => {
    const btn = ev.currentTarget as HTMLButtonElement;
    const text = formatCssSnippet(buildTokens());
    codeEl.textContent = text;
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // Clipboard may be unavailable in non-HTTPS contexts
    }
    const orig = btn.textContent;
    btn.textContent = 'Copied CSS!';
    setTimeout(() => {
      btn.textContent = orig;
    }, 1500);
  });

  syncPreview();

  return () => {
    previewChart.destroy();
    previewTable.destroy();
  };
}
