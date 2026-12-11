import { describe, expect, it } from 'vitest';
import { PallattuDiffElement, registerPallattuDiffElement } from '../src/index.js';

describe('<pallattu-diff> Web Component (SSR-safe)', () => {
  it('can be imported and registered safely without browser globals', () => {
    expect(PallattuDiffElement).toBeDefined();
    expect(() => registerPallattuDiffElement()).not.toThrow();
  });
});
