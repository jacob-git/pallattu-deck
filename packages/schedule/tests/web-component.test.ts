import { describe, expect, it } from 'vitest';
import { PallattuScheduleElement, registerPallattuScheduleElement } from '../src/web-component.js';

describe('PallattuScheduleElement SSR safety', () => {
  it('can be imported and registered safely in Node without DOM globals', () => {
    expect(typeof PallattuScheduleElement).toBe('function');
    expect(PallattuScheduleElement.observedAttributes).toContain('theme');
    expect(PallattuScheduleElement.observedAttributes).toContain('zoom');
    expect(PallattuScheduleElement.observedAttributes).toContain('options');
    expect(() => registerPallattuScheduleElement()).not.toThrow();
    expect(() => registerPallattuScheduleElement('pallattu-schedule')).not.toThrow();
  });
});
