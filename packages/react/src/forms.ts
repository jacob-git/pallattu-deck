import { createElement, forwardRef, useEffect, useRef, type CSSProperties } from 'react';
import { PallattuForm, type PallattuFormOptions } from '@pallattu/forms';
import { useInstanceRef } from './ref-utils.js';

export interface PallattuFormViewProps extends PallattuFormOptions {
  className?: string;
  style?: CSSProperties;
}

export const PallattuFormView = forwardRef<PallattuForm | null, PallattuFormViewProps>(
  function PallattuFormView(props, ref) {
    const { className, style, ...options } = props;
    const hostRef = useRef<HTMLDivElement | null>(null);
    const instanceRef = useRef<PallattuForm | null>(null);

    useEffect(() => {
      const host = hostRef.current;
      if (!host) return;
      if (!instanceRef.current) {
        instanceRef.current = new PallattuForm(host, options);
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
