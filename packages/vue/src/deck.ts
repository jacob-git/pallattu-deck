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
import {
  PallattuDeck,
  type DeckConfig,
  type DeckDensity,
  type DeckMode,
  type DeckOptions,
  type DeckTheme,
  type DeckThemeTokens,
  type FilterRule,
} from '@pallattu/deck';

/** Vue 3 component wrapping `@pallattu/deck` Studio. */
export const PallattuDeckView = defineComponent({
  name: 'PallattuDeckView',
  props: {
    options: {
      type: Object as PropType<DeckOptions>,
      required: false,
    },
    mode: {
      type: String as PropType<DeckMode>,
      required: false,
    },
    theme: {
      type: String as PropType<DeckTheme>,
      required: false,
    },
    themeTokens: {
      type: Object as PropType<DeckThemeTokens>,
      required: false,
    },
    density: {
      type: String as PropType<DeckDensity>,
      required: false,
    },
    showToolbar: {
      type: Boolean,
      default: undefined,
    },
    enableExplain: {
      type: Boolean,
      default: undefined,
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
  emits: {
    change: (_config: DeckConfig) => true,
    modeChange: (_mode: DeckMode) => true,
    filterChange: (_filters: FilterRule[]) => true,
  },
  setup(props, { emit, expose }) {
    const hostRef = ref<HTMLDivElement | null>(null);
    const instance = shallowRef<PallattuDeck | null>(null);

    onMounted(() => {
      if (typeof document === 'undefined' || !hostRef.value) return;
      const base = props.options ?? {};
      const deck = new PallattuDeck({
        ...base,
        ...(props.mode !== undefined ? { mode: props.mode } : {}),
        ...(props.theme !== undefined ? { theme: props.theme } : {}),
        ...(props.themeTokens !== undefined ? { themeTokens: props.themeTokens } : {}),
        ...(props.density !== undefined ? { density: props.density } : {}),
        ...(typeof props.showToolbar === 'boolean' ? { showToolbar: props.showToolbar } : {}),
        ...(typeof props.enableExplain === 'boolean' ? { enableExplain: props.enableExplain } : {}),
      });
      deck.on('change', ({ config }) => emit('change', config));
      deck.on('modeChange', ({ mode }) => emit('modeChange', mode));
      deck.on('filterChange', ({ filters }) => emit('filterChange', filters));
      deck.mount(hostRef.value);
      instance.value = deck;
    });

    watch(
      () => props.mode,
      (next) => {
        if (next && instance.value) instance.value.setMode(next);
      }
    );

    watch(
      () => props.theme,
      (next) => {
        if (next && instance.value) instance.value.setTheme(next);
      }
    );

    watch(
      () => props.themeTokens,
      (next) => {
        if (next !== undefined && instance.value) instance.value.setThemeTokens(next);
      },
      { deep: true }
    );

    watch(
      () => props.density,
      (next) => {
        if (next && instance.value) instance.value.setDensity(next);
      }
    );

    watch(
      () => props.showToolbar,
      (next) => {
        if (typeof next === 'boolean' && instance.value) {
          instance.value.setShowToolbar(next);
        }
      }
    );

    onBeforeUnmount(() => {
      instance.value?.destroy();
      instance.value = null;
    });

    expose({
      getInstance: (): PallattuDeck | null => instance.value,
    });

    return () =>
      h('div', {
        ref: hostRef,
        class: props.className,
        style: { width: '100%', ...(props.style ?? {}) },
      });
  },
});
