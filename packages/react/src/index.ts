import {
  createElement,
  forwardRef,
  useEffect,
  useRef,
  type CSSProperties,
  type ForwardedRef,
} from 'react';
import { PallattuChart, type ChartOptions } from '@pallattu/charts';
import {
  PallattuDeck,
  type DeckConfig,
  type DeckMode,
  type DeckOptions,
  type FilterRule,
} from '@pallattu/deck';
import { PallattuTable, type TableOptions } from '@pallattu/table';

function assignRef<T>(ref: ForwardedRef<T | null>, value: T | null): void {
  if (typeof ref === 'function') {
    ref(value);
  } else if (ref && typeof ref === 'object') {
    ref.current = value;
  }
}

export interface PallattuTableViewProps extends TableOptions {
  className?: string;
  style?: CSSProperties;
}

export const PallattuTableView = forwardRef<PallattuTable | null, PallattuTableViewProps>(
  function PallattuTableView(props, ref) {
    const { className, style, ...options } = props;
    const hostRef = useRef<HTMLDivElement | null>(null);
    const instanceRef = useRef<PallattuTable | null>(null);
    const latestRef = useRef(ref);
    latestRef.current = ref;

    useEffect(() => {
      const host = hostRef.current;
      if (!host) return;
      if (!instanceRef.current) {
        const instance = new PallattuTable(host, options);
        instanceRef.current = instance;
        assignRef(latestRef.current, instance);
      } else {
        instanceRef.current.update(options);
        assignRef(latestRef.current, instanceRef.current);
      }
    });

    useEffect(() => {
      return () => {
        assignRef(latestRef.current, null);
        instanceRef.current?.destroy();
        instanceRef.current = null;
      };
    }, []);

    return createElement('div', {
      ref: hostRef,
      className,
      style: { width: '100%', height: '100%', ...style },
    });
  }
);

export interface PallattuChartViewProps extends ChartOptions {
  className?: string;
  style?: CSSProperties;
}

export const PallattuChartView = forwardRef<PallattuChart | null, PallattuChartViewProps>(
  function PallattuChartView(props, ref) {
    const { className, style, ...options } = props;
    const hostRef = useRef<HTMLDivElement | null>(null);
    const instanceRef = useRef<PallattuChart | null>(null);
    const latestRef = useRef(ref);
    latestRef.current = ref;

    useEffect(() => {
      const host = hostRef.current;
      if (!host) return;
      if (!instanceRef.current) {
        const instance = new PallattuChart(host, options);
        instanceRef.current = instance;
        assignRef(latestRef.current, instance);
      } else {
        instanceRef.current.update(options);
        assignRef(latestRef.current, instanceRef.current);
      }
    });

    useEffect(() => {
      return () => {
        assignRef(latestRef.current, null);
        instanceRef.current?.destroy();
        instanceRef.current = null;
      };
    }, []);

    return createElement('div', {
      ref: hostRef,
      className,
      style: { width: '100%', height: '100%', ...style },
    });
  }
);

export interface PallattuDeckViewProps extends DeckOptions {
  className?: string;
  style?: CSSProperties;
  onChange?: (config: DeckConfig) => void;
  onModeChange?: (mode: DeckMode) => void;
  onFilterChange?: (filters: FilterRule[]) => void;
}

export const PallattuDeckView = forwardRef<PallattuDeck | null, PallattuDeckViewProps>(
  function PallattuDeckView(props, ref) {
    const {
      className,
      style,
      onChange,
      onModeChange,
      onFilterChange,
      mode,
      theme,
      themeTokens,
      density,
      showToolbar,
      ...initialOptions
    } = props;

    const hostRef = useRef<HTMLDivElement | null>(null);
    const instanceRef = useRef<PallattuDeck | null>(null);
    const latestRef = useRef(ref);
    latestRef.current = ref;
    const callbacksRef = useRef({ onChange, onModeChange, onFilterChange });
    callbacksRef.current = { onChange, onModeChange, onFilterChange };

    useEffect(() => {
      const host = hostRef.current;
      if (!host) return;
      const deck = new PallattuDeck({
        ...initialOptions,
        mode,
        theme,
        themeTokens,
        density,
        showToolbar,
      });
      deck.on('change', ({ config }) => callbacksRef.current.onChange?.(config));
      deck.on('modeChange', ({ mode: m }) => callbacksRef.current.onModeChange?.(m));
      deck.on('filterChange', ({ filters }) => callbacksRef.current.onFilterChange?.(filters));
      deck.mount(host);
      instanceRef.current = deck;
      assignRef(latestRef.current, deck);

      return () => {
        assignRef(latestRef.current, null);
        deck.destroy();
        instanceRef.current = null;
      };
      // Mount once on initial options; live props sync in dedicated effects below.
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    useEffect(() => {
      if (instanceRef.current) assignRef(ref, instanceRef.current);
    }, [ref]);

    useEffect(() => {
      if (mode && instanceRef.current) instanceRef.current.setMode(mode);
    }, [mode]);

    useEffect(() => {
      if (theme && instanceRef.current) instanceRef.current.setTheme(theme);
    }, [theme]);

    useEffect(() => {
      if (themeTokens !== undefined && instanceRef.current) {
        instanceRef.current.setThemeTokens(themeTokens);
      }
    }, [themeTokens]);

    useEffect(() => {
      if (density && instanceRef.current) instanceRef.current.setDensity(density);
    }, [density]);

    useEffect(() => {
      if (typeof showToolbar === 'boolean' && instanceRef.current) {
        instanceRef.current.setShowToolbar(showToolbar);
      }
    }, [showToolbar]);

    return createElement('div', {
      ref: hostRef,
      className,
      style: { width: '100%', ...style },
    });
  }
);
