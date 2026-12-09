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
import { PallattuTable, type TableOptions } from '@pallattu/table';

/** Vue 3 component wrapping standalone `@pallattu/table`. */
export const PallattuTableView = defineComponent({
  name: 'PallattuTableView',
  props: {
    options: {
      type: Object as PropType<TableOptions>,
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
    const instance = shallowRef<PallattuTable | null>(null);

    onMounted(() => {
      if (typeof document === 'undefined' || !hostRef.value) return;
      instance.value = new PallattuTable(hostRef.value, props.options);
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
      getInstance: (): PallattuTable | null => instance.value,
    });

    return () =>
      h('div', {
        ref: hostRef,
        class: props.className,
        style: { width: '100%', height: '100%', ...(props.style ?? {}) },
      });
  },
});
