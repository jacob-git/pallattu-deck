import { createElement, forwardRef, useEffect, useRef, type CSSProperties } from 'react';
import { PallattuTable, type TableOptions } from '@pallattu/table';
import { useInstanceRef } from './ref-utils.js';

export interface PallattuTableViewProps extends TableOptions {
  className?: string;
  style?: CSSProperties;
}

export const PallattuTableView = forwardRef<PallattuTable | null, PallattuTableViewProps>(
  function PallattuTableView(props, ref) {
    const { className, style, ...options } = props;
    const hostRef = useRef<HTMLDivElement | null>(null);
    const instanceRef = useRef<PallattuTable | null>(null);

    useEffect(() => {
      const host = hostRef.current;
      if (!host) return;
      if (!instanceRef.current) {
        instanceRef.current = new PallattuTable(host, options);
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
      style: { width: '100%', height: '100%', ...style },
    });
  }
);
