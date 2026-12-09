import 'zone.js';
import '@angular/compiler';
import { ElementRef, NgZone, SimpleChange } from '@angular/core';
import { createDefaultConfig } from '@pallattu/deck';
import {
  PallattuChartComponent,
  PallattuDeckComponent,
  PallattuTableComponent,
} from '@pallattu/angular';

declare global {
  interface Window {
    __angularHarness?: {
      run: () => Promise<Record<string, unknown>>;
    };
  }
}

window.__angularHarness = {
  async run() {
    let runOutsideCount = 0;
    let runInsideCount = 0;
    const realZone = new NgZone({ enableLongStackTrace: false });
    const trackedZone = {
      run<T>(fn: () => T): T {
        runInsideCount += 1;
        return realZone.run(fn);
      },
      runOutsideAngular<T>(fn: () => T): T {
        runOutsideCount += 1;
        return realZone.runOutsideAngular(fn);
      },
    } as unknown as NgZone;

    const tableComp = new PallattuTableComponent(trackedZone);
    tableComp.hostRef = new ElementRef(document.getElementById('angular-table-host') as HTMLDivElement);
    tableComp.options = {
      rows: [
        { id: '1', name: 'Alpha', amount: 10 },
        { id: '2', name: 'Beta', amount: 20 },
      ],
      rowKey: 'id',
    };
    tableComp.ngAfterViewInit();

    const chartComp = new PallattuChartComponent(trackedZone);
    chartComp.hostRef = new ElementRef(document.getElementById('angular-chart-host') as HTMLDivElement);
    chartComp.options = {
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
    };
    chartComp.ngAfterViewInit();

    const deckComp = new PallattuDeckComponent(trackedZone);
    deckComp.hostRef = new ElementRef(document.getElementById('angular-deck-host') as HTMLDivElement);
    deckComp.config = createDefaultConfig({ id: 'ng-deck', title: 'Angular Studio' });
    deckComp.mode = 'view';
    deckComp.theme = 'light';

    const modeChanges: string[] = [];
    deckComp.modeChange.subscribe((m) => modeChanges.push(m));
    deckComp.ngAfterViewInit();

    const tableInst = tableComp.getInstance();
    const chartInst = chartComp.getInstance();
    const deckInst = deckComp.getInstance();

    tableInst?.setRows([{ id: '9', name: 'Gamma', amount: 99 }]);
    const tableHasGamma = (document.body.textContent ?? '').includes('Gamma');

    chartInst?.zoomIn();
    const zoomedSpan =
      (chartInst?.getState().viewport.end ?? 1) - (chartInst?.getState().viewport.start ?? 0);
    chartInst?.resetZoom();
    const resetSpan =
      (chartInst?.getState().viewport.end ?? 1) - (chartInst?.getState().viewport.start ?? 0);

    const exportedTitle = deckInst?.exportConfig().title ?? '';

    deckComp.mode = 'edit';
    deckComp.theme = 'dark';
    deckComp.ngOnChanges({
      mode: new SimpleChange('view', 'edit', false),
      theme: new SimpleChange('light', 'dark', false),
    });
    await new Promise((r) => setTimeout(r, 40));

    const deckRoot = document.querySelector<HTMLElement>('.pd-root')!;
    const deckModeAfterProp = deckRoot.dataset.mode;
    const deckThemeAfterProp = deckRoot.dataset.theme;

    tableComp.ngOnDestroy();
    chartComp.ngOnDestroy();
    deckComp.ngOnDestroy();

    const domEmptyAfterDestroy =
      document.querySelectorAll('.pd-root, .pt-table-root, .pc-chart-root').length === 0;

    return {
      hasTable: Boolean(tableInst),
      hasChart: Boolean(chartInst),
      hasDeck: Boolean(deckInst),
      hasIvyMetadata: Boolean(
        'ɵcmp' in PallattuTableComponent &&
          'ɵcmp' in PallattuChartComponent &&
          'ɵcmp' in PallattuDeckComponent
      ),
      runOutsideCount,
      runInsideCount,
      tableHasGamma,
      zoomedSpan,
      resetSpan,
      exportedTitle,
      deckModeAfterProp,
      deckThemeAfterProp,
      modeChanges,
      refsNullAfterDestroy:
        tableComp.getInstance() === null &&
        chartComp.getInstance() === null &&
        deckComp.getInstance() === null,
      domEmptyAfterDestroy,
    };
  },
};
