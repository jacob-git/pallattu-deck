import type {
  DeckConfig,
  DeckLayoutViewport,
  DeckMode,
} from '../core/types.js';

export interface CompositionBarCallbacks {
  mode: DeckMode;
  viewport: DeckLayoutViewport;
  printPreview: boolean;
  pageCount: number;
  onViewportChange: (viewport: DeckLayoutViewport) => void;
  onTogglePrintPreview: () => void;
  onPrint: () => void;
  onAddSection: () => void;
}

export function shouldShowCompositionBar(
  config: DeckConfig,
  viewport: DeckLayoutViewport,
  printPreview: boolean
): boolean {
  return Boolean(
    (config.sections && config.sections.length > 0) ||
      (config.narrowLayout && config.narrowLayout.length > 0) ||
      config.pagination ||
      viewport !== 'auto' ||
      printPreview
  );
}

export function renderCompositionBar(
  container: HTMLElement,
  config: DeckConfig,
  callbacks: CompositionBarCallbacks
): void {
  container.innerHTML = '';

  if (!shouldShowCompositionBar(config, callbacks.viewport, callbacks.printPreview)) {
    container.style.display = 'none';
    return;
  }

  container.style.display = 'flex';

  const label = document.createElement('span');
  label.className = 'pd-composition-label';
  label.textContent = 'Layout';
  container.appendChild(label);

  const viewportGroup = document.createElement('div');
  viewportGroup.className = 'pd-composition-group';
  viewportGroup.setAttribute('role', 'group');
  viewportGroup.setAttribute('aria-label', 'Viewport preview');

  const viewportBtns: Array<{ key: DeckLayoutViewport; text: string }> = [
    { key: 'auto', text: 'Auto' },
    { key: 'desktop', text: 'Desktop' },
    { key: 'narrow', text: 'Narrow (390px)' },
  ];

  for (const item of viewportBtns) {
    const active = callbacks.viewport === item.key;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = active
      ? 'pd-btn-mini pd-composition-btn pd-composition-btn-active'
      : 'pd-btn-mini pd-composition-btn';
    btn.setAttribute('data-pd-viewport-btn', item.key);
    btn.setAttribute('aria-pressed', String(active));
    btn.textContent = item.text;
    btn.addEventListener('click', () => callbacks.onViewportChange(item.key));
    viewportGroup.appendChild(btn);
  }
  container.appendChild(viewportGroup);

  const previewBtn = document.createElement('button');
  previewBtn.type = 'button';
  previewBtn.className = callbacks.printPreview
    ? 'pd-btn-mini pd-composition-btn pd-composition-btn-active'
    : 'pd-btn-mini pd-composition-btn';
  previewBtn.setAttribute('data-pd-print-preview-toggle', 'true');
  previewBtn.setAttribute('aria-pressed', String(callbacks.printPreview));
  previewBtn.textContent = 'Page Break Preview';
  previewBtn.addEventListener('click', () => callbacks.onTogglePrintPreview());
  container.appendChild(previewBtn);

  if (callbacks.printPreview) {
    const pageSize = config.pagination?.pageSize === 'a4' ? 'A4' : 'Letter';
    const orientation =
      config.pagination?.orientation === 'landscape' ? 'Landscape' : 'Portrait';
    const countLabel = callbacks.pageCount === 1 ? '1 page' : `${callbacks.pageCount} pages`;

    const summary = document.createElement('span');
    summary.className = 'pd-print-summary';
    summary.setAttribute('data-pd-print-summary', 'true');
    summary.textContent = `${countLabel} · ${pageSize} ${orientation}`;
    container.appendChild(summary);

    const printBtn = document.createElement('button');
    printBtn.type = 'button';
    printBtn.className = 'pd-btn-mini pd-print-trigger-btn';
    printBtn.setAttribute('data-pd-print-btn', 'true');
    printBtn.textContent = 'Print';
    printBtn.addEventListener('click', () => callbacks.onPrint());
    container.appendChild(printBtn);
  }

  if (callbacks.mode === 'edit') {
    const addSecBtn = document.createElement('button');
    addSecBtn.type = 'button';
    addSecBtn.className = 'pd-btn-mini pd-add-section-btn';
    addSecBtn.setAttribute('data-pd-add-section', 'true');
    addSecBtn.textContent = '+ Section';
    addSecBtn.addEventListener('click', () => callbacks.onAddSection());
    container.appendChild(addSecBtn);
  }
}
