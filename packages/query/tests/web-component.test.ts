import { describe, expect, it } from 'vitest';
import { PallattuQueryElement, registerPallattuQueryElement } from '../src/index.js';

describe('<pallattu-query> Web Component (SSR-safe)', () => {
  it('can be imported and registered safely without browser globals', () => {
    expect(PallattuQueryElement).toBeDefined();
    expect(() => registerPallattuQueryElement()).not.toThrow();
  });
});
