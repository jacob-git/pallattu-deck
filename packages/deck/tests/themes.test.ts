import { afterEach, describe, expect, it } from 'vitest';
import {
  createDefaultConfig,
  getRegisteredTheme,
  listRegisteredThemes,
  parseDeckConfig,
  registerTheme,
  resolveThemeAppearance,
  serializeDeckConfig,
  unregisterTheme,
  validateDeckConfig,
} from '../src/index.js';

describe('custom themes and density', () => {
  afterEach(() => {
    unregisterTheme('acme-brand');
    unregisterTheme('acme-dark');
  });

  it('registers, lists, resolves, and unregisters named themes', () => {
    registerTheme({
      name: 'acme-brand',
      base: 'light',
      density: 'compact',
      tokens: {
        accent: '#059669',
        fontFamily: 'Georgia, serif',
        chartColors: ['#059669', '#0d9488'],
      },
    });

    expect(getRegisteredTheme('acme-brand')?.tokens.accent).toBe('#059669');
    expect(listRegisteredThemes().some((t) => t.name === 'acme-brand')).toBe(true);

    const resolved = resolveThemeAppearance('acme-brand', { radius: '12px' });
    expect(resolved.base).toBe('light');
    expect(resolved.themeName).toBe('acme-brand');
    expect(resolved.density).toBe('compact');
    expect(resolved.tokens.accent).toBe('#059669');
    expect(resolved.tokens.radius).toBe('12px');
    expect(resolved.tokens.chartColors).toEqual(['#059669', '#0d9488']);

    expect(unregisterTheme('acme-brand')).toBe(true);
    expect(getRegisteredTheme('acme-brand')).toBeUndefined();
  });

  it('validates and round-trips custom theme, themeTokens, and density in DeckConfig JSON', () => {
    const cfg = createDefaultConfig({
      id: 'themed-deck',
      title: 'Branded Dashboard',
      theme: 'acme-dark',
      density: 'spacious',
      themeTokens: {
        accent: '#10b981',
        radius: '10px',
        chartColors: ['#10b981', '#38bdf8', '#fbbf24'],
      },
    });

    const validation = validateDeckConfig(cfg);
    expect(validation.valid).toBe(true);

    const json = serializeDeckConfig(cfg);
    const parsed = parseDeckConfig(json);
    expect(parsed.theme).toBe('acme-dark');
    expect(parsed.density).toBe('spacious');
    expect(parsed.themeTokens?.accent).toBe('#10b981');
    expect(parsed.themeTokens?.chartColors).toEqual(['#10b981', '#38bdf8', '#fbbf24']);
  });

  it('rejects invalid themeTokens and density values', () => {
    const bad = {
      ...createDefaultConfig(),
      theme: '',
      density: 'ultra',
      themeTokens: {
        accent: 123,
        chartColors: [''],
      },
    };
    const result = validateDeckConfig(bad);
    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => e.includes('theme'))).toBe(true);
    expect(result.errors.some((e) => e.includes('density'))).toBe(true);
    expect(result.errors.some((e) => e.includes('themeTokens.accent'))).toBe(true);
    expect(result.errors.some((e) => e.includes('themeTokens.chartColors'))).toBe(true);
  });
});
