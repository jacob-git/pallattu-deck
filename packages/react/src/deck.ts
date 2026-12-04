import { createElement, forwardRef, useEffect, useRef, type CSSProperties } from 'react';
import {
  PallattuDeck,
  type DeckConfig,
  type DeckMode,
  type DeckOptions,
  type FilterRule,
} from '@pallattu/deck';
import { useInstanceRef } from './ref-utils.js';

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

      return () => {
        deck.destroy();
        instanceRef.current = null;
      };
      // Mount once on initial options; live props sync in dedicated effects below.
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    useInstanceRef(instanceRef, ref);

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
