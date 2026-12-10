import {
  defineComponent,
  h,
  onBeforeUnmount,
  onMounted,
  ref,
  shallowRef,
  watch,
  type CSSProperties,
  type PropType,
} from 'vue';
import { PallattuIngest, type PallattuIngestOptions } from '@pallattu/ingest';

/** Vue 3 component wrapping standalone `@pallattu/ingest`. */
export const PallattuIngestView = defineComponent({
  name: 'PallattuIngestView',
  props: {
    options: {
      type: Object as PropType<PallattuIngestOptions>,
      required: true,
    },
    className: {
      type: String,
      required: false,
    },
    style: {
      type: Object as PropType<CSSProperties>,
      required: false,
    },
  },
  setup(props, { expose }) {
    const hostRef = ref<HTMLDivElement | null>(null);
    const instance = shallowRef<PallattuIngest | null>(null);

    onMounted(() => {
      if (typeof document === 'undefined' || !hostRef.value) return;
      instance.value = new PallattuIngest(hostRef.value, props.options);
    });

    watch(
      () => props.options,
      (next) => {
        instance.value?.update(next);
      },
      { deep: true }
    );

    onBeforeUnmount(() => {
      instance.value?.destroy();
      instance.value = null;
    });

    expose({
      getInstance: (): PallattuIngest | null => instance.value,
    });

    return () =>
      h('div', {
        ref: hostRef,
        class: props.className,
        style: { width: '100%', ...(props.style ?? {}) },
      });
  },
});
