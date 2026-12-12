import { checkRefReplacement } from './ref-replacement.js';
import { runModularChartsVerification } from './modular-charts.js';
import { StrictMode, createElement, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { PallattuChart } from '@pallattu/charts';
import { createDefaultConfig, type DeckMode, type PallattuDeck } from '@pallattu/deck';
import type { PallattuTable } from '@pallattu/table';
import { PallattuChartView, PallattuDeckView, PallattuTableView } from '@pallattu/react';

declare global {
  interface Window {
    __reactHarness?: {
      checkRefReplacement: typeof checkRefReplacement;
      runModularChartsVerification: typeof runModularChartsVerification;
      getRefs: () => {
        table: PallattuTable | null;
        chart: PallattuChart | null;
        deck: PallattuDeck | null;
      };
      getMetrics: () => {
        callbackRefLog: string[];
        modeChanges: string[];
        changeEvents: number;
      };
      setDeckMode: (mode: DeckMode) => void;
      setDeckTheme: (theme: string) => void;
      unmount: () => void;
    };
  }
}

const callbackRefLog: string[] = [];
const modeChanges: string[] = [];
let changeEvents = 0;

let latestTable: PallattuTable | null = null;
let latestChart: PallattuChart | null = null;
let latestDeck: PallattuDeck | null = null;
let setModeFn: (m: DeckMode) => void = () => {};
let setThemeFn: (t: string) => void = () => {};

function HarnessApp() {
  const chartRef = useRef<PallattuChart | null>(null);
  const deckRef = useRef<PallattuDeck | null>(null);
  const [mode, setMode] = useState<DeckMode>('view');
  const [theme, setTheme] = useState<string>('light');
  setModeFn = setMode;
  setThemeFn = setTheme;

  latestChart = chartRef.current;
  latestDeck = deckRef.current;

  return createElement(
    'div',
    { style: { width: '860px' } },
    createElement(
      'div',
      { style: { height: '180px' } },
      createElement(PallattuTableView, {
        ref: (inst: PallattuTable | null) => {
          latestTable = inst;
          callbackRefLog.push(inst ? 'mounted' : 'null');
        },
        rows: [
          { id: '1', name: 'Alpha', amount: 10 },
          { id: '2', name: 'Beta', amount: 20 },
        ],
        rowKey: 'id',
      })
    ),
    createElement(
      'div',
      { style: { height: '180px', width: '420px' } },
      createElement(PallattuChartView, {
        ref: (inst: PallattuChart | null) => {
          chartRef.current = inst;
          latestChart = inst;
        },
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
      })
    ),
    createElement(PallattuDeckView, {
      ref: (inst: PallattuDeck | null) => {
        deckRef.current = inst;
        latestDeck = inst;
      },
      config: createDefaultConfig({ id: 'react-deck', title: 'React Studio' }),
      mode,
      theme,
      onModeChange: (m: DeckMode) => modeChanges.push(m),
      onChange: () => {
        changeEvents += 1;
      },
    })
  );
}

const rootEl = document.getElementById('react-root')!;
const root = createRoot(rootEl);
root.render(createElement(StrictMode, null, createElement(HarnessApp)));

window.__reactHarness = {
  checkRefReplacement,
  runModularChartsVerification,
  getRefs: () => ({ table: latestTable, chart: latestChart, deck: latestDeck }),
  getMetrics: () => ({ callbackRefLog: [...callbackRefLog], modeChanges: [...modeChanges], changeEvents }),
  setDeckMode: (m) => setModeFn(m),
  setDeckTheme: (t) => setThemeFn(t),
  unmount: () => root.unmount(),
};
