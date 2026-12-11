import {
  ChangeDetectionStrategy,
  Component,
  Input,
  NgZone,
  Optional,
  ViewChild,
  type AfterViewInit,
  type ElementRef,
  type OnChanges,
  type OnDestroy,
} from '@angular/core';
import { PallattuQuery, type PallattuQueryOptions } from '@pallattu/query';

/** Standalone Angular component wrapping `@pallattu/query`. */
@Component({
  selector: 'pallattu-query-view',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: '<div #host style="width:100%"></div>',
})
export class PallattuQueryComponent implements AfterViewInit, OnChanges, OnDestroy {
  @Input() options?: PallattuQueryOptions;
  @ViewChild('host', { static: true }) hostRef?: ElementRef<HTMLDivElement>;

  private instance: PallattuQuery | null = null;

  constructor(@Optional() private readonly ngZone?: NgZone) {}

  ngAfterViewInit(): void {
    this.mountOrUpdate();
  }

  ngOnChanges(): void {
    if (!this.hostRef?.nativeElement) return;
    if (this.instance && this.options) {
      const next = this.options;
      this.runOutside(() => this.instance?.update(next));
    } else if (!this.instance && this.options) {
      this.mountOrUpdate();
    }
  }

  ngOnDestroy(): void {
    this.instance?.destroy();
    this.instance = null;
  }

  getInstance(): PallattuQuery | null {
    return this.instance;
  }

  private runOutside<T>(fn: () => T): T {
    return this.ngZone ? this.ngZone.runOutsideAngular(fn) : fn();
  }

  private mountOrUpdate(): void {
    if (typeof document === 'undefined' || !this.hostRef?.nativeElement || !this.options) {
      return;
    }
    const host = this.hostRef.nativeElement;
    const opts = this.options;
    this.runOutside(() => {
      if (!this.instance) {
        this.instance = new PallattuQuery(host, opts);
      } else {
        this.instance.update(opts);
      }
    });
  }
}
