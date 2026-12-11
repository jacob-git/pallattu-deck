import { describe, expect, it } from 'vitest';
import {
  FORMS_SCHEMA_VERSION,
  FormConfigError,
  parseFormDraft,
  serializeFormDraft,
} from '../src/index.js';

describe('@pallattu/forms draft serialization', () => {
  it('round-trips form drafts safely and rejects prototype pollution', () => {
    const json = serializeFormDraft({
      schemaVersion: FORMS_SCHEMA_VERSION,
      formId: 'onboarding',
      stepIndex: 1,
      values: { company: 'Pallattu' },
      updatedAt: 1700000000000,
    });
    const parsed = parseFormDraft(json);
    expect(parsed.stepIndex).toBe(1);
    expect(parsed.values.company).toBe('Pallattu');

    expect(() =>
      parseFormDraft('{"schemaVersion":1,"__proto__":{"polluted":true},"values":{}}')
    ).toThrow(FormConfigError);
    expect(() => parseFormDraft('invalid')).toThrow(FormConfigError);
  });
});
