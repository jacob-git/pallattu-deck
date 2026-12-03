# @pallattu/charts

Zero-dependency interactive native SVG charting library supporting bar, stacked bar, horizontal bar, line, area, pie, donut, scatter, and KPI cards with declarative `Intl` formatting and click-to-select callbacks.

## Example

```ts
import { PallattuChart } from '@pallattu/charts';

const chart = new PallattuChart(container, {
  type: 'bar',
  xField: 'region',
  yField: 'revenue',
  valueFormat: 'currency',
  data: [
    { region: 'North', revenue: 235800 },
    { region: 'West', revenue: 191300 },
  ],
});
```
