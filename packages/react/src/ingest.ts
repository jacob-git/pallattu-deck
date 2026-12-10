import { createElement, forwardRef, useEffect, useRef, type CSSProperties } from 'react';
import { PallattuIngest, type PallattuIngestOptions } from '@pallattu/ingest';
import { useInstanceRef } from './ref-utils.js';

export interface PallattuIngestViewProps extends PallattuIngestOptions {
  className?: string;
  style?: CSSProperties;
}

export const PallattuIngestView = forwardRef<PallattuIngest | null, PallattuIngestViewProps>(
  function PallattuIngestView(props, ref) {
    const { className, style, ...options } = props;
    const hostRef = useRef<HTMLDivElement | null>(null);
    const instanceRef = useRef<PallattuIngest | null>(null);

    useEffect(() => {
      const host = hostRef.current;
      if (!host) return;
      if (!instanceRef.current) {
        instanceRef.current = new PallattuIngest(host, options);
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
