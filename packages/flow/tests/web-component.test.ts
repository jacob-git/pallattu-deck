import { describe, expect, it } from 'vitest';
import { PallattuFlowElement, registerPallattuFlowElement } from '../src/index.js';

describe('<pallattu-flow> Web Component (SSR-safe)', () => {
  it('can be imported and registered safely without browser globals', () => {
    expect(PallattuFlowElement).toBeDefined();
    expect(() => registerPallattuFlowElement()).not.toThrow();
  });
});
