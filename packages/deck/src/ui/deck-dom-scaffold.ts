export interface DeckDomScaffold {
  rootEl: HTMLElement;
  toolbarEl: HTMLElement | null;
  bookmarkBarEl: HTMLElement;
  pageTabsEl: HTMLElement;
  compositionBarEl: HTMLElement;
  drillBarEl: HTMLElement;
  paramBarEl: HTMLElement;
  filterBarEl: HTMLElement;
  formulaBarEl: HTMLElement;
  workspaceEl: HTMLElement;
  gridEl: HTMLElement;
  inspectorEl: HTMLElement;
  liveRegionEl: HTMLElement;
  explainBackdropEl: HTMLElement;
  explainDrawerEl: HTMLElement;
}

/** Creates the Studio root DOM hierarchy, ARIA landmarks, and drawer overlays. */
export function createDeckDomScaffold(
  showToolbar: boolean,
  onCloseExplain: () => void
): DeckDomScaffold {
  const rootEl = document.createElement('div');
  rootEl.className = 'pd-root';

  let toolbarEl: HTMLElement | null = null;
  if (showToolbar) {
    toolbarEl = document.createElement('header');
    toolbarEl.className = 'pd-toolbar';
    rootEl.appendChild(toolbarEl);
  }

  const bookmarkBarEl = document.createElement('div');
  bookmarkBarEl.className = 'pd-bookmark-bar';
  bookmarkBarEl.setAttribute('role', 'region');
  bookmarkBarEl.setAttribute('aria-label', 'Saved views and bookmarks');
  bookmarkBarEl.setAttribute('data-pd-bookmark-bar', 'true');
  bookmarkBarEl.style.display = 'none';
  rootEl.appendChild(bookmarkBarEl);

  const pageTabsEl = document.createElement('nav');
  pageTabsEl.className = 'pd-page-tabs';
  pageTabsEl.setAttribute('role', 'tablist');
  pageTabsEl.setAttribute('aria-label', 'Report pages');
  pageTabsEl.setAttribute('data-pd-page-tabs', 'true');
  pageTabsEl.style.display = 'none';
  rootEl.appendChild(pageTabsEl);

  const compositionBarEl = document.createElement('div');
  compositionBarEl.className = 'pd-composition-bar';
  compositionBarEl.setAttribute('role', 'region');
  compositionBarEl.setAttribute('aria-label', 'Page composition and layout');
  compositionBarEl.setAttribute('data-pd-composition-bar', 'true');
  compositionBarEl.style.display = 'none';
  rootEl.appendChild(compositionBarEl);

  const drillBarEl = document.createElement('div');
  drillBarEl.className = 'pd-drill-bar';
  drillBarEl.setAttribute('role', 'navigation');
  drillBarEl.setAttribute('aria-label', 'Drill path navigation');
  drillBarEl.setAttribute('data-pd-drill-bar', 'true');
  drillBarEl.style.display = 'none';
  rootEl.appendChild(drillBarEl);

  const paramBarEl = document.createElement('div');
  paramBarEl.className = 'pd-param-bar';
  paramBarEl.setAttribute('role', 'region');
  paramBarEl.setAttribute('aria-label', 'Dashboard parameters');
  paramBarEl.setAttribute('data-pd-param-bar', 'true');
  paramBarEl.style.display = 'none';
  rootEl.appendChild(paramBarEl);

  const filterBarEl = document.createElement('div');
  filterBarEl.className = 'pd-filter-bar';
  rootEl.appendChild(filterBarEl);

  const formulaBarEl = document.createElement('div');
  formulaBarEl.className = 'pd-formula-bar';
  formulaBarEl.setAttribute('role', 'region');
  formulaBarEl.setAttribute('aria-label', 'Formula bar');
  formulaBarEl.setAttribute('data-pd-formula-bar', 'true');
  formulaBarEl.style.display = 'none';
  rootEl.appendChild(formulaBarEl);

  const workspaceEl = document.createElement('div');
  workspaceEl.className = 'pd-workspace';

  const gridEl = document.createElement('div');
  gridEl.className = 'pd-grid';

  const inspectorEl = document.createElement('aside');
  inspectorEl.className = 'pd-inspector';

  const liveRegionEl = document.createElement('div');
  liveRegionEl.className = 'pd-sr-only';
  liveRegionEl.setAttribute('role', 'status');
  liveRegionEl.setAttribute('aria-live', 'polite');
  liveRegionEl.setAttribute('aria-atomic', 'true');

  workspaceEl.append(gridEl, inspectorEl);

  const explainBackdropEl = document.createElement('div');
  explainBackdropEl.className = 'pd-explain-backdrop';
  explainBackdropEl.hidden = true;
  explainBackdropEl.style.display = 'none';
  explainBackdropEl.addEventListener('click', (ev) => {
    if (ev.target === explainBackdropEl) {
      onCloseExplain();
    }
  });
  const explainDrawerEl = document.createElement('div');
  explainDrawerEl.className = 'pd-explain-drawer';
  explainDrawerEl.setAttribute('role', 'dialog');
  explainDrawerEl.setAttribute('aria-modal', 'true');
  explainDrawerEl.setAttribute('aria-label', 'Explain this number');
  explainDrawerEl.setAttribute('data-pd-explain-drawer', 'true');
  explainBackdropEl.appendChild(explainDrawerEl);

  rootEl.append(workspaceEl, explainBackdropEl, liveRegionEl);

  return {
    rootEl,
    toolbarEl,
    bookmarkBarEl,
    pageTabsEl,
    compositionBarEl,
    drillBarEl,
    paramBarEl,
    filterBarEl,
    formulaBarEl,
    workspaceEl,
    gridEl,
    inspectorEl,
    liveRegionEl,
    explainBackdropEl,
    explainDrawerEl,
  };
}
