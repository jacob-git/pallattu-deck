import { describe, expect, it } from 'vitest';
import {
  PallattuExport,
  PallattuExportElement,
  defaultExportMessages,
  registerPallattuExportElement,
} from '@pallattu/export';

describe('<pallattu-export> SSR safety', () => {
  it('imports and invokes registration helpers safely in Node without DOM globals', () => {
    expect(typeof globalThis.HTMLElement).toBe('undefined');
    expect(typeof globalThis.customElements).toBe('undefined');

    expect(() => registerPallattuExportElement()).not.toThrow();
    expect(typeof PallattuExport).toBe('function');
    expect(typeof PallattuExportElement).toBe('function');
    expect(PallattuExportElement.observedAttributes).toContain('format');
    expect(defaultExportMessages.exportButton).toBe('Export');
  });
});
