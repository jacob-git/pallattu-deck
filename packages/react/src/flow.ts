import { createElement, forwardRef, useEffect, useRef, type CSSProperties } from 'react';
import { PallattuFlow, type PallattuFlowOptions } from '@pallattu/flow';
import { useInstanceRef } from './ref-utils.js';

export interface PallattuFlowViewProps extends PallattuFlowOptions {
  className?: string;
  style?: CSSProperties;
}

export const PallattuFlowView = forwardRef<PallattuFlow | null, PallattuFlowViewProps>(
  function PallattuFlowView(props, ref) {
    const { className, style, ...options } = props;
    const hostRef = useRef<HTMLDivElement | null>(null);
    const instanceRef = useRef<PallattuFlow | null>(null);

    useEffect(() => {
      const host = hostRef.current;
      if (!host) return;
      if (!instanceRef.current) {
        instanceRef.current = new PallattuFlow(host, options);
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
