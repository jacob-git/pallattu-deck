import { createElement, forwardRef, useEffect, useRef, type CSSProperties } from 'react';
import { PallattuQuery, type PallattuQueryOptions } from '@pallattu/query';
import { useInstanceRef } from './ref-utils.js';

export interface PallattuQueryViewProps extends PallattuQueryOptions {
  className?: string;
  style?: CSSProperties;
}

export const PallattuQueryView = forwardRef<PallattuQuery | null, PallattuQueryViewProps>(
  function PallattuQueryView(props, ref) {
    const { className, style, ...options } = props;
    const hostRef = useRef<HTMLDivElement | null>(null);
    const instanceRef = useRef<PallattuQuery | null>(null);

    useEffect(() => {
      const host = hostRef.current;
      if (!host) return;
      if (!instanceRef.current) {
        instanceRef.current = new PallattuQuery(host, options);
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
