import { createElement, forwardRef, useEffect, useRef, type CSSProperties } from 'react';
import { PallattuDiff, type PallattuDiffOptions } from '@pallattu/diff';
import { useInstanceRef } from './ref-utils.js';

export interface PallattuDiffViewProps extends PallattuDiffOptions {
  className?: string;
  style?: CSSProperties;
}

export const PallattuDiffView = forwardRef<PallattuDiff | null, PallattuDiffViewProps>(
  function PallattuDiffView(props, ref) {
    const { className, style, ...options } = props;
    const hostRef = useRef<HTMLDivElement | null>(null);
    const instanceRef = useRef<PallattuDiff | null>(null);

    useEffect(() => {
      const host = hostRef.current;
      if (!host) return;
      if (!instanceRef.current) {
        instanceRef.current = new PallattuDiff(host, options);
      } else {
        instanceRef.current.update(options);
      }
    });

    useEffect(() => {
      return () => {
        instanceRef.current?.destroy();
        instanceRef.current = null;
      };
    }, []);

    useInstanceRef(instanceRef, ref);

    return createElement('div', {
      ref: hostRef,
      className,
      style: { width: '100%', ...style },
    });
  }
);
