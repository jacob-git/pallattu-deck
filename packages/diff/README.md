# @pallattu/diff

Zero-dependency TypeScript structured diff and approval viewer (`PallattuDiff`) and pure diff engine supporting Myers line text diffs, nested JSON/object diffs, keyed tabular dataset diffs, side-by-side and unified modes, keyboard navigation, undo/redo, and selective patch application.

## Install

```bash
npm install @pallattu/diff
```

Runs cleanly in modern browsers, Node, Bun, and edge runtimes with `"dependencies": {}` and zero sibling `@pallattu/*` imports.

## Interactive Approval Viewer Quick Start (`PallattuDiff`)

```ts
import { PallattuDiff, applyTableDiffDecisions, diffTable } from '@pallattu/diff';

const beforeRows = [
  { id: 1, sku: 'A-1', price: 25 },
  { id: 2, sku: 'B-2', price: 40 },
];
const afterRows = [
  { id: 1, sku: 'A-1', price: 30 },
  { id: 3, sku: 'C-3', price: 15 },
];

const diff = diffTable(beforeRows, afterRows, { keyField: 'id' });

const viewer = new PallattuDiff(document.getElementById('diff-host')!, {
  diff,
  layout: 'side-by-side',
  showApprovals: true,
  onDecisionChange: (ev) => {
    const mergedRows = applyTableDiffDecisions(beforeRows, diff, ev.decisions);
    console.log('Accepted:', ev.acceptedCount, 'Merged rows:', mergedRows.length);
  },
});
```

## Headless Engine Quick Start

```ts
import {
  applyJsonDiffDecisions,
  applyTextDiffDecisions,
  diffJson,
  diffText,
} from '@pallattu/diff';

const textDiff = diffText('alpha\nbeta\ngamma', 'alpha\nbeta2\ngamma\ndelta');
const mergedText = applyTextDiffDecisions(textDiff, { [textDiff.hunks[0]!.id]: 'accepted' });

const jsonDiff = diffJson({ role: 'viewer' }, { role: 'admin' });
const mergedJson = applyJsonDiffDecisions({ role: 'viewer' }, jsonDiff, {
  [jsonDiff.entries[0]!.id]: 'accepted',
});
```

## `<pallattu-diff>` Web Component & Framework Adapters

```html
<pallattu-diff layout="side-by-side" show-approvals="true"></pallattu-diff>
<script type="module">
  import { diffTable, registerPallattuDiffElement } from '@pallattu/diff';
  registerPallattuDiffElement();
  const el = document.querySelector('pallattu-diff');
  el.diff = diffTable([{ id: 1, price: 25 }], [{ id: 1, price: 30 }], { keyField: 'id' });
</script>
```

Optional thin adapters are also available from `@pallattu/react/diff`, `@pallattu/vue/diff`, `@pallattu/angular/diff`, and `@pallattu/svelte/diff`.

## Key Exports

- **Interactive Viewer & Web Component (`diff.ts`, `web-component.ts`, `render-viewer.ts`, `history.ts`, `ui-styles.ts`)**: `PallattuDiff`, `PallattuDiffElement`, `registerPallattuDiffElement`, `DiffHistoryStack`, `ensureDiffStyles`, `defaultDiffMessages`, `getDiffChangeIds`, `getVisibleDiffChangeIds`.
- **Text Diff (`text-diff.ts`)**: `diffText`, `applyTextDiffDecisions`.
- **JSON Diff (`json-diff.ts`)**: `diffJson`, `applyJsonDiffDecisions`, `isDeepEqual`.
- **Tabular Diff (`table-diff.ts`)**: `diffTable`, `applyTableDiffDecisions`.
- **Serialization (`serialize.ts`)**: `DIFF_SCHEMA_VERSION`, `DiffConfigError`, `cloneDiffValue`, `serializeDiffResult`, `parseDiffResult`.

## Host Integration Boundary

`@pallattu/diff` computes deltas, renders UI, and merges approved changes purely client-side or in Node runtimes. The host application owns persistence, authentication, and authorization.
