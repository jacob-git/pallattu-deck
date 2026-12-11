# @pallattu/diff

Zero-dependency TypeScript structured diff and approval engine supporting Myers line text diffs, nested JSON/object diffs, keyed tabular dataset diffs, and selective patch application.

## Install

```bash
npm install @pallattu/diff
```

Runs cleanly in modern browsers, Node, Bun, and edge runtimes with `"dependencies": {}` and zero sibling `@pallattu/*` imports.

## Quick Start

```ts
import {
  applyJsonDiffDecisions,
  applyTableDiffDecisions,
  applyTextDiffDecisions,
  diffJson,
  diffTable,
  diffText,
} from '@pallattu/diff';

// 1. Myers text diff & selective hunk approval
const textDiff = diffText('alpha\nbeta\ngamma', 'alpha\nbeta2\ngamma\ndelta');
const mergedText = applyTextDiffDecisions(textDiff, { [textDiff.hunks[0]!.id]: 'accepted' });

// 2. Nested JSON diff & selective path approval
const jsonDiff = diffJson({ user: { name: 'Ada', role: 'viewer' } }, { user: { name: 'Ada', role: 'admin' } });
const mergedJson = applyJsonDiffDecisions({ user: { name: 'Ada', role: 'viewer' } }, jsonDiff, {
  [jsonDiff.entries[0]!.id]: 'accepted',
});

// 3. Keyed tabular dataset diff
const tableDiff = diffTable(
  [{ id: 1, sku: 'A-1', price: 25 }],
  [{ id: 1, sku: 'A-1', price: 30 }, { id: 2, sku: 'B-2', price: 15 }],
  { keyField: 'id' }
);
const mergedRows = applyTableDiffDecisions(
  [{ id: 1, sku: 'A-1', price: 25 }],
  tableDiff,
  { [tableDiff.rows[0]!.id]: 'accepted' }
);
```

## Key Exports (`DF1`)

- **Text Diff (`text-diff.ts`)**: `diffText`, `applyTextDiffDecisions`.
- **JSON Diff (`json-diff.ts`)**: `diffJson`, `applyJsonDiffDecisions`.
- **Tabular Diff (`table-diff.ts`)**: `diffTable`, `applyTableDiffDecisions`.
- **Serialization (`serialize.ts`)**: `DIFF_SCHEMA_VERSION`, `DiffConfigError`, `cloneDiffValue`, `serializeDiffResult`, `parseDiffResult`.

## Host Integration Boundary

`@pallattu/diff` computes structural deltas and merges approved changes client-side or server-side without making network calls. The host application owns persistence, authentication, and authorization.
