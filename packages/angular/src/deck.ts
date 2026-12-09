import {
  ChangeDetectionStrategy,
  Component,
  EventEmitter,
  Input,
  NgZone,
  Optional,
  Output,
  ViewChild,
  type AfterViewInit,
  type ElementRef,
  type OnChanges,
  type OnDestroy,
  type SimpleChanges,
} from '@angular/core';
import {
  PallattuDeck,
  type DatasetDefinition,
  type DeckConfig,
  type DeckDensity,
  type DeckMode,
  type DeckOptions,
  type DeckTheme,
  type DeckThemeTokens,
  type FilterRule,
} from '@pallattu/deck';

/** Standalone Angular component wrapping `@pallattu/deck` Studio. */
@Component({
  selector: 'pallattu-deck-view',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: '<div #host style="width:100%"></div>',
})
export class PallattuDeckComponent implements AfterViewInit, OnChanges, OnDestroy {
  @Input() options?: DeckOptions;
  @Input() config?: DeckConfig | string;
  @Input() datasets?: DatasetDefinition[];
  @Input() mode?: DeckMode;
  @Input() theme?: DeckTheme;
  @Input() themeTokens?: DeckThemeTokens;
  @Input() density?: DeckDensity;
  @Input() showToolbar?: boolean;
  @Input() enableExplain?: boolean;

  @Output() configChange = new EventEmitter<DeckConfig>();
  @Output() modeChange = new EventEmitter<DeckMode>();
  @Output() filterChange = new EventEmitter<FilterRule[]>();

  @ViewChild('host', { static: true }) hostRef?: ElementRef<HTMLDivElement>;

  private instance: PallattuDeck | null = null;

  constructor(@Optional() private readonly ngZone?: NgZone) {}

  ngAfterViewInit(): void {
    if (typeof document === 'undefined' || !this.hostRef?.nativeElement) return;
    const host = this.hostRef.nativeElement;
    const base = this.options ?? {};
    const emitInZone = <T>(fn: () => T): T =>
      this.ngZone ? this.ngZone.run(fn) : fn();
    const runOutside = <T>(fn: () => T): T =>
      this.ngZone ? this.ngZone.runOutsideAngular(fn) : fn();

    runOutside(() => {
      const deck = new PallattuDeck({
        ...base,
        ...(this.config !== undefined ? { config: this.config } : {}),
        ...(this.datasets !== undefined ? { datasets: this.datasets } : {}),
        ...(this.mode !== undefined ? { mode: this.mode } : {}),
        ...(this.theme !== undefined ? { theme: this.theme } : {}),
        ...(this.themeTokens !== undefined ? { themeTokens: this.themeTokens } : {}),
        ...(this.density !== undefined ? { density: this.density } : {}),
        ...(typeof this.showToolbar === 'boolean' ? { showToolbar: this.showToolbar } : {}),
        ...(typeof this.enableExplain === 'boolean' ? { enableExplain: this.enableExplain } : {}),
      });
      deck.on('change', ({ config }) => emitInZone(() => this.configChange.emit(config)));
      deck.on('modeChange', ({ mode }) => emitInZone(() => this.modeChange.emit(mode)));
      deck.on('filterChange', ({ filters }) => emitInZone(() => this.filterChange.emit(filters)));
      deck.mount(host);
      this.instance = deck;
    });
  }

  ngOnChanges(changes: SimpleChanges): void {
    const deck = this.instance;
    if (!deck) return;
    const runOutside = <T>(fn: () => T): T =>
      this.ngZone ? this.ngZone.runOutsideAngular(fn) : fn();

    runOutside(() => {
      if (changes['config'] && !changes['config'].firstChange && this.config !== undefined) {
        deck.loadConfig(this.config);
      }
      if (changes['datasets'] && !changes['datasets'].firstChange && this.datasets) {
        for (const ds of this.datasets) {
          deck.registerDataset(ds);
        }
      }
      if (changes['mode'] && !changes['mode'].firstChange && this.mode) {
        deck.setMode(this.mode);
      }
      if (changes['theme'] && !changes['theme'].firstChange && this.theme) {
        deck.setTheme(this.theme);
      }
      if (changes['themeTokens'] && !changes['themeTokens'].firstChange && this.themeTokens !== undefined) {
        deck.setThemeTokens(this.themeTokens);
      }
      if (changes['density'] && !changes['density'].firstChange && this.density) {
        deck.setDensity(this.density);
      }
      if (changes['showToolbar'] && !changes['showToolbar'].firstChange && typeof this.showToolbar === 'boolean') {
        deck.setShowToolbar(this.showToolbar);
      }
    });
  }

  ngOnDestroy(): void {
    this.instance?.destroy();
    this.instance = null;
  }

  getInstance(): PallattuDeck | null {
    return this.instance;
  }
}
