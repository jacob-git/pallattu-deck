import {
  createElement,
  forwardRef,
  useEffect,
  useRef,
  type CSSProperties,
  type ForwardRefExoticComponent,
  type RefAttributes,
} from 'react';
import {
  PallattuChartCore,
  type ChartOptions,
  type ChartRenderInterceptor,
  type ChartRendererEntry,
  type ChartType,
} from '@pallattu/charts/core';
import { useInstanceRef } from '../ref-utils.js';

export interface PallattuChartCoreViewProps extends ChartOptions {
  className?: string;
  style?: CSSProperties;
  renderers?: readonly ChartRendererEntry[];
  interceptors?: readonly ChartRenderInterceptor[];
}

export type FixedFamilyChartViewProps = Omit<PallattuChartCoreViewProps, 'type' | 'renderers'>;

export type VariantFamilyChartViewProps<TType extends ChartType> = Omit<
  PallattuChartCoreViewProps,
  'type' | 'renderers'
> & {
  type?: TType;
};

/** Modular React wrapper around PallattuChartCore with zero root-bundle renderer imports. */
export const PallattuChartCoreView = forwardRef<
  PallattuChartCore | null,
  PallattuChartCoreViewProps
>(function PallattuChartCoreView(props, ref) {
  const { className, style, renderers, interceptors, ...options } = props;
  const hostRef = useRef<HTMLDivElement | null>(null);
  const instanceRef = useRef<PallattuChartCore | null>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    if (!instanceRef.current) {
      instanceRef.current = new PallattuChartCore(host, options, {
        ...(renderers ? { renderers } : {}),
        ...(interceptors ? { interceptors } : {}),
      });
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
});

PallattuChartCoreView.displayName = 'PallattuChartCoreView';

/** Shared factory binding a chart family renderer array to PallattuChartCoreView. */
export function createFamilyChartView<TType extends ChartType = ChartType>(
  defaultType: TType,
  renderers: readonly ChartRendererEntry[],
  displayName: string
): ForwardRefExoticComponent<
  VariantFamilyChartViewProps<TType> & RefAttributes<PallattuChartCore | null>
> {
  const View = forwardRef<PallattuChartCore | null, VariantFamilyChartViewProps<TType>>(
    function FamilyChartView(props, ref) {
      const { type, ...rest } = props;
      return createElement(PallattuChartCoreView, {
        ...rest,
        ref,
        type: type ?? defaultType,
        renderers,
      });
    }
  );
  View.displayName = displayName;
  return View;
}
