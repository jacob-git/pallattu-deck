# @pallattu/layout

Zero-dependency responsive grid layout math and Pointer Events drag-and-drop / resize controller.

## Example

```ts
import { GridInteractionController, type LayoutItem } from '@pallattu/layout';

const controller = new GridInteractionController({
  container: gridElement,
  metrics: { columns: 12, rowHeight: 72, gap: 12 },
  getItems: () => items,
  onCommit: (nextItems) => {
    items = nextItems;
  },
});
```
