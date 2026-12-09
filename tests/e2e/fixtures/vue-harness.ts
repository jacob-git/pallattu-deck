import { createApp, defineComponent, h, ref } from 'vue';
import type { PallattuChart } from '@pallattu/charts';
import { createDefaultConfig, type DeckMode, type PallattuDeck } from '@pallattu/deck';
import type { PallattuTable } from '@pallattu/table';
import { PallattuChartView, PallattuDeckView, PallattuTableView } from '@pallattu/vue';

declare global {
  interface Window {
    __vueHarness?: {
      getRefs: () => {
        table: PallattuTable | null;
        chart: PallattuChart | null;
        deck: PallattuDeck | null;
      };
      getMetrics: () => {
        modeChanges: string[];
        changeEvents: number;
      };
      setDeckMode: (mode: DeckMode) => void;
      setDeckTheme: (theme: string) => void;
      unmount: () => void;
    };
  }
}

const modeChanges: string[] = [];
let changeEvents = 0;

let exposedTable: { getInstance: () => PallattuTable | null } | null = null;
let exposedChart: { getInstance: () => PallattuChart | null } | null = null;
let exposedDeck: { getInstance: () => PallattuDeck | null } | null = null;
let setModeFn: (m: DeckMode) => void = () => {};
let setThemeFn: (t: string) => void = () => {};

const HarnessApp = defineComponent({
  setup() {
    const mode = ref<DeckMode>('view');
    const theme = ref<string>('light');
    setModeFn = (m) => {
      mode.value = m;
    };
    setThemeFn = (t) => {
      theme.value = t;
    };

    const config = createDefaultConfig({ id: 'vue-deck', title: 'Vue Studio' });

    return () =>
      h('div', { style: { width: '860px' } }, [
        h('div', { style: { height: '180px' } }, [
          h(PallattuTableView, {
            ref: (comp: unknown) => {
              exposedTable = comp as { getInstance: () => PallattuTable | null } | null;
            },
            options: {
              rows: [
                { id: '1', name: 'Alpha', amount: 10 },
                { id: '2', name: 'Beta', amount: 20 },
              ],
              rowKey: 'id',
            },
          }),
        ]),
        h('div', { style: { height: '180px', width: '420px' } }, [
          h(PallattuChartView, {
            ref: (comp: unknown) => {
              exposedChart = comp as { getInstance: () => PallattuChart | null } | null;
            },
            options: {
              type: 'bar',
              xField: 'q',
              yField: 'v',
              interactiveZoom: true,
              data: [
                { q: 'Q1', v: 10 },
                { q: 'Q2', v: 20 },
                { q: 'Q3', v: 30 },
                { q: 'Q4', v: 40 },
              ],
            },
          }),
        ]),
        h(PallattuDeckView, {
          ref: (comp: unknown) => {
            exposedDeck = comp as { getInstance: () => PallattuDeck | null } | null;
          },
          options: { config },
          mode: mode.value,
          theme: theme.value,
          onModeChange: (m: DeckMode) => modeChanges.push(m),
          onChange: () => {
            changeEvents += 1;
          },
        }),
      ]);
  },
});

const app = createApp(HarnessApp);
app.mount('#vue-root');

window.__vueHarness = {
  getRefs: () => ({
    table: exposedTable?.getInstance() ?? null,
    chart: exposedChart?.getInstance() ?? null,
    deck: exposedDeck?.getInstance() ?? null,
  }),
  getMetrics: () => ({ modeChanges: [...modeChanges], changeEvents }),
  setDeckMode: (m) => setModeFn(m),
  setDeckTheme: (t) => setThemeFn(t),
  unmount: () => app.unmount(),
};
