import type { DeckDensity, DeckThemeDefinition, DeckThemeTokens } from './types.js';

const themeRegistry = new Map<string, DeckThemeDefinition>();

const TOKEN_CSS_VAR_MAP: Array<[keyof Omit<DeckThemeTokens, 'chartColors'>, string]> = [
  ['fontFamily', '--pd-font-family'],
  ['bg', '--pd-bg'],
  ['surface', '--pd-surface'],
  ['surfaceSubtle', '--pd-surface-subtle'],
  ['border', '--pd-border'],
  ['text', '--pd-text'],
  ['textMuted', '--pd-text-muted'],
  ['accent', '--pd-accent'],
  ['accentHover', '--pd-accent-hover'],
  ['accentText', '--pd-accent-text'],
  ['radius', '--pd-radius'],
  ['shadow', '--pd-shadow'],
];

/**
 * Registers a named custom theme that can be referenced by `theme: '<name>'`
 * in `DeckOptions`, `DeckConfig`, or `deck.setTheme('<name>')`.
 */
export function registerTheme(definition: DeckThemeDefinition): void {
  const name = definition.name?.trim();
  if (!name) {
    throw new Error('Theme definition must have a non-empty "name".');
  }
  themeRegistry.set(name, {
    ...definition,
    name,
    base: definition.base ?? 'light',
    tokens: {
      ...definition.tokens,
      ...(definition.tokens.chartColors ? { chartColors: [...definition.tokens.chartColors] } : {}),
    },
  });
}

export function unregisterTheme(name: string): boolean {
  return themeRegistry.delete(name);
}

export function getRegisteredTheme(name: string): DeckThemeDefinition | undefined {
  return themeRegistry.get(name);
}

export function listRegisteredThemes(): DeckThemeDefinition[] {
  return Array.from(themeRegistry.values());
}

export interface ResolvedThemeAppearance {
  base: 'light' | 'dark';
  themeName: string;
  density: DeckDensity;
  tokens: DeckThemeTokens;
}

export function resolveThemeAppearance(
  themeName?: string,
  inlineTokens?: DeckThemeTokens,
  inlineDensity?: DeckDensity
): ResolvedThemeAppearance {
  const name = themeName && themeName.trim() ? themeName.trim() : 'light';
  const registered = themeRegistry.get(name);
  const base: 'light' | 'dark' =
    registered?.base ?? (name === 'dark' ? 'dark' : 'light');
  const density: DeckDensity = inlineDensity ?? registered?.density ?? 'comfortable';
  const tokens: DeckThemeTokens = {
    ...(registered?.tokens ?? {}),
    ...(inlineTokens ?? {}),
    ...(inlineTokens?.chartColors
      ? { chartColors: [...inlineTokens.chartColors] }
      : registered?.tokens.chartColors
        ? { chartColors: [...registered.tokens.chartColors] }
        : {}),
  };
  return { base, themeName: name, density, tokens };
}

/**
 * Applies `DeckThemeTokens` as `--pd-*` and `--pd-chart-1..N` CSS custom properties
 * on `el`, removing any properties from `previouslyApplied` that are no longer set.
 * Returns the list of newly applied CSS property names.
 */
export function applyThemeTokensToElement(
  el: HTMLElement,
  tokens?: DeckThemeTokens | null,
  previouslyApplied: string[] = []
): string[] {
  for (const prop of previouslyApplied) {
    el.style.removeProperty(prop);
  }
  if (!tokens) return [];

  const applied: string[] = [];
  for (const [key, cssVar] of TOKEN_CSS_VAR_MAP) {
    const val = tokens[key];
    if (typeof val === 'string' && val.trim().length > 0) {
      el.style.setProperty(cssVar, val);
      applied.push(cssVar);
    }
  }
  if (Array.isArray(tokens.chartColors) && tokens.chartColors.length > 0) {
    tokens.chartColors.forEach((color, idx) => {
      if (typeof color === 'string' && color.trim().length > 0) {
        const cssVar = `--pd-chart-${idx + 1}`;
        el.style.setProperty(cssVar, color);
        applied.push(cssVar);
      }
    });
  }
  return applied;
}
