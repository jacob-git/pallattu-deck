import { describe, expect, it } from 'vitest';
import { PallattuFormElement, registerPallattuFormElement } from '../src/index.js';

describe('<pallattu-form> Web Component (SSR-safe)', () => {
  it('can be imported and registered safely without browser globals', () => {
    expect(PallattuFormElement).toBeDefined();
    expect(() => registerPallattuFormElement()).not.toThrow();
  });
});
