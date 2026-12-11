import { describe, expect, it } from 'vitest';
import {
  FORMS_SCHEMA_VERSION,
  addArrayItem,
  createInitialValues,
  getDirtyFields,
  isFormDirty,
  moveArrayItem,
  removeArrayItem,
  type FormSchema,
} from '../src/index.js';

describe('@pallattu/forms state & array helpers', () => {
  const itemFields = [{ name: 'email', label: 'Email', type: 'email' as const }];
  const schema: FormSchema = {
    schemaVersion: FORMS_SCHEMA_VERSION,
    fields: [
      { name: 'title', label: 'Title', type: 'text', defaultValue: 'Untitled' },
      { name: 'contacts', label: 'Contacts', type: 'array', items: itemFields },
    ],
  };

  it('tracks dirty fields and supports array add/move/remove', () => {
    const init = createInitialValues(schema);
    expect(init.title).toBe('Untitled');
    expect(isFormDirty(init, init)).toBe(false);

    let next = addArrayItem(init, 'contacts', itemFields);
    next = addArrayItem(next, 'contacts', itemFields);
    (next.contacts as Array<Record<string, unknown>>)[0]!.email = 'first@example.com';
    (next.contacts as Array<Record<string, unknown>>)[1]!.email = 'second@example.com';

    expect(isFormDirty(init, next)).toBe(true);
    expect(getDirtyFields(init, next)).toEqual(['contacts']);

    next = moveArrayItem(next, 'contacts', 1, -1);
    expect((next.contacts as Array<Record<string, unknown>>)[0]!.email).toBe('second@example.com');

    next = removeArrayItem(next, 'contacts', 0);
    expect((next.contacts as Array<Record<string, unknown>>)).toHaveLength(1);
  });
});
