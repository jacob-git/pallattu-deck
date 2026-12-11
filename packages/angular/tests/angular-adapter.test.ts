import '@angular/compiler';
import { describe, expect, it } from 'vitest';
import {
  PallattuChartComponent,
  PallattuDeckComponent,
  PallattuIngestComponent,
  PallattuScheduleComponent,
  PallattuTableComponent,
} from '../dist/index.js';

describe('@pallattu/angular compiled adapters & SSR safety', () => {
  it('exposes Angular Ivy partial compilation metadata on all 5 standalone components', () => {
    for (const cmp of [
      PallattuTableComponent,
      PallattuChartComponent,
      PallattuIngestComponent,
      PallattuScheduleComponent,
      PallattuDeckComponent,
    ]) {
      const def = cmp as unknown as {
        ɵcmp?: { standalone?: boolean; selectors?: string[][] };
        ɵfac?: unknown;
      };
      expect(typeof def.ɵfac).toBe('function');
      expect(def.ɵcmp).toBeDefined();
      expect(def.ɵcmp?.standalone).toBe(true);
    }
  });

  it('safely handles SSR lifecycle without document without throwing', () => {
    const table = new PallattuTableComponent();
    table.options = { rows: [{ id: '1', name: 'Alpha' }] };
    expect(() => {
      table.ngAfterViewInit();
      table.ngOnChanges();
      table.ngOnDestroy();
    }).not.toThrow();
    expect(table.getInstance()).toBeNull();

    const chart = new PallattuChartComponent();
    chart.options = { type: 'bar', xField: 'x', yField: 'y', data: [{ x: 'A', y: 1 }] };
    expect(() => {
      chart.ngAfterViewInit();
      chart.ngOnChanges();
      chart.ngOnDestroy();
    }).not.toThrow();
    expect(chart.getInstance()).toBeNull();

    const deck = new PallattuDeckComponent();
    deck.mode = 'view';
    expect(() => {
      deck.ngAfterViewInit();
      deck.ngOnDestroy();
    }).not.toThrow();
    expect(deck.getInstance()).toBeNull();

    const ingest = new PallattuIngestComponent();
    ingest.options = { schema: { fields: [{ key: 'orderId', type: 'string', required: true }] } };
    expect(() => {
      ingest.ngAfterViewInit();
      ingest.ngOnChanges();
      ingest.ngOnDestroy();
    }).not.toThrow();
    expect(ingest.getInstance()).toBeNull();

    const schedule = new PallattuScheduleComponent();
    schedule.options = { resources: [{ id: 'r1', label: 'Team' }], tasks: [] };
    expect(() => {
      schedule.ngAfterViewInit();
      schedule.ngOnChanges();
      schedule.ngOnDestroy();
    }).not.toThrow();
    expect(schedule.getInstance()).toBeNull();
  });
});
