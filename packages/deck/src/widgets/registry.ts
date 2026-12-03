import type { WidgetDefinition } from '../core/types.js';
import {
  chartWidgetDefinition,
  kpiWidgetDefinition,
  tableWidgetDefinition,
} from './builtins.js';

export const textWidgetDefinition: WidgetDefinition = {
  type: 'text',
  label: 'Text Note',
  defaultSize: { w: 4, h: 2 },
  mount({ container, widget }) {
    const body = document.createElement('div');
    body.className = 'pd-text-widget';
    const render = (nextWidget: typeof widget) => {
      const content =
        typeof nextWidget.options?.content === 'string'
          ? nextWidget.options.content
          : 'Empty note widget';
      body.textContent = content;
    };
    render(widget);
    container.appendChild(body);
    return {
      update(nextWidget) {
        render(nextWidget);
      },
      destroy() {
        body.remove();
      },
    };
  },
};

export const DEFAULT_WIDGETS: WidgetDefinition[] = [
  textWidgetDefinition,
  chartWidgetDefinition,
  kpiWidgetDefinition,
  tableWidgetDefinition,
];

export class WidgetRegistry {
  private definitions = new Map<string, WidgetDefinition>();

  constructor(initial: WidgetDefinition[] = DEFAULT_WIDGETS) {
    for (const def of initial) {
      this.register(def);
    }
  }

  register(definition: WidgetDefinition): void {
    if (!definition.type || definition.type.trim() === '') {
      throw new Error('Widget definition must include a non-empty "type".');
    }
    this.definitions.set(definition.type, definition);
  }

  unregister(type: string): boolean {
    return this.definitions.delete(type);
  }

  get(type: string): WidgetDefinition | undefined {
    return this.definitions.get(type);
  }

  has(type: string): boolean {
    return this.definitions.has(type);
  }

  list(): WidgetDefinition[] {
    return [...this.definitions.values()];
  }
}
