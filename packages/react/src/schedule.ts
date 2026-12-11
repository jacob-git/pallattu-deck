import { createElement, forwardRef, useEffect, useRef, type CSSProperties } from 'react';
import { PallattuSchedule, type PallattuScheduleOptions } from '@pallattu/schedule';
import { useInstanceRef } from './ref-utils.js';

export interface PallattuScheduleViewProps extends PallattuScheduleOptions {
  className?: string;
  style?: CSSProperties;
}

export const PallattuScheduleView = forwardRef<PallattuSchedule | null, PallattuScheduleViewProps>(
  function PallattuScheduleView(props, ref) {
    const { className, style, ...options } = props;
    const hostRef = useRef<HTMLDivElement | null>(null);
    const instanceRef = useRef<PallattuSchedule | null>(null);

    useEffect(() => {
      const host = hostRef.current;
      if (!host) return;
      if (!instanceRef.current) {
        instanceRef.current = new PallattuSchedule(host, options);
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
