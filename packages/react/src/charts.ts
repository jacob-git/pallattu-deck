import { createElement, forwardRef, useEffect, useRef, type CSSProperties } from 'react';
import { PallattuChart, type ChartOptions } from '@pallattu/charts';
import { useInstanceRef } from './ref-utils.js';

export interface PallattuChartViewProps extends ChartOptions {
  className?: string;
  style?: CSSProperties;
}

export const PallattuChartView = forwardRef<PallattuChart | null, PallattuChartViewProps>(
  function PallattuChartView(props, ref) {
    const { className, style, ...options } = props;
    const hostRef = useRef<HTMLDivElement | null>(null);
    const instanceRef = useRef<PallattuChart | null>(null);

    useEffect(() => {
      const host = hostRef.current;
      if (!host) return;
      if (!instanceRef.current) {
        instanceRef.current = new PallattuChart(host, options);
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
