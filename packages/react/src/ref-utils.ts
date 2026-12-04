import { useEffect, type ForwardedRef, type RefObject } from 'react';

// Run after the instance-creation effect, and detach the exact ref we attached.
export function useInstanceRef<T>(
  instanceRef: RefObject<T | null>,
  ref: ForwardedRef<T | null>
): void {
  useEffect(() => {
    const instance = instanceRef.current;
    if (!instance || !ref) return;
    if (typeof ref === 'function') {
      const cleanup: unknown = ref(instance);
      return () => {
        if (typeof cleanup === 'function') cleanup();
        else ref(null);
      };
    }
    ref.current = instance;
    return () => {
      ref.current = null;
    };
  }, [ref, instanceRef]);
}
