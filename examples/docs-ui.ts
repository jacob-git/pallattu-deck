import type { DeckDensity, DeckThemeTokens } from '@pallattu/deck';
import { DOC_PAGES, type DocPage } from './docs-content.js';
import { mountThemeBuilder } from './theme-builder.js';

export interface SearchEntry {
  id: string;
  title: string;
  subtitle: string;
  kind: 'Doc' | 'API' | 'Demo';
  keywords: string;
  onSelect: () => void;
}

export interface DocsControllerOptions {
  container: HTMLElement;
  onNavigateDoc: (docId: string) => void;
  onApplyCustomTheme?: (tokens: DeckThemeTokens, density: DeckDensity) => void;
}

export class DocsController {
  private container: HTMLElement;
  private onNavigateDoc: (docId: string) => void;
  private onApplyCustomTheme?: (tokens: DeckThemeTokens, density: DeckDensity) => void;
  private activeDocId = DOC_PAGES[0]!.id;
  private cleanupThemeBuilder: (() => void) | null = null;

  constructor(options: DocsControllerOptions) {
    this.container = options.container;
    this.onNavigateDoc = options.onNavigateDoc;
    this.onApplyCustomTheme = options.onApplyCustomTheme;
  }

  getActiveDocId(): string {
    return this.activeDocId;
  }

  renderDoc(docId: string): DocPage {
    const idx = Math.max(
      0,
      DOC_PAGES.findIndex((p) => p.id === docId)
    );
    const page = DOC_PAGES[idx]!;
    this.activeDocId = page.id;

    if (this.cleanupThemeBuilder) {
      this.cleanupThemeBuilder();
      this.cleanupThemeBuilder = null;
    }

    this.container.innerHTML = '';

    const layout = document.createElement('div');
    layout.className = 'docs-layout';

    const article = document.createElement('article');
    article.className = 'docs-article';
    article.dataset.docId = page.id;

    const header = document.createElement('header');
    header.className = 'docs-header';
    const crumbTrail = page.parentTitle
      ? `<span>Docs</span><span>/</span><span>${escapeHtml(page.parentTitle)}</span><span>/</span><strong>${escapeHtml(page.title)}</strong>`
      : `<span>Docs</span><span>/</span><span>${escapeHtml(page.category)}</span><span>/</span><strong>${escapeHtml(page.title)}</strong>`;
    header.innerHTML = `
      <div class="docs-breadcrumb">
        ${crumbTrail}
      </div>
      <h2>${escapeHtml(page.title)}</h2>
      <p class="docs-summary">${escapeHtml(page.summary)}</p>
    `;
    article.appendChild(header);

    let pendingThemeBuilderHost: HTMLElement | null = null;

    for (const sec of page.sections) {
      const sectionEl = document.createElement('section');
      sectionEl.className = 'docs-section';
      sectionEl.id = `doc-sec-${sec.id}`;

      const h3 = document.createElement('h3');
      h3.textContent = sec.heading;
      sectionEl.appendChild(h3);

      for (const pText of sec.paragraphs ?? []) {
        const p = document.createElement('p');
        p.textContent = pText;
        sectionEl.appendChild(p);
      }

      if (sec.mountThemeBuilder) {
        const builderHost = document.createElement('div');
        builderHost.id = 'docs-theme-builder-host';
        sectionEl.appendChild(builderHost);
        pendingThemeBuilderHost = builderHost;
      }

      if (sec.codeTabs && sec.codeTabs.length > 0) {
        const tabs = sec.codeTabs;
        let activeTabIndex = 0;

        const codeWrap = document.createElement('div');
        codeWrap.className = 'docs-code-block';

        const bar = document.createElement('div');
        bar.className = 'docs-code-bar';

        const tabStrip = document.createElement('div');
        tabStrip.className = 'docs-code-tabs';
        tabStrip.setAttribute('role', 'tablist');

        const pre = document.createElement('pre');
        const code = document.createElement('code');
        code.textContent = tabs[0]!.content;
        pre.appendChild(code);

        const tabButtons: HTMLButtonElement[] = [];
        tabs.forEach((tab, tabIdx) => {
          const tabBtn = document.createElement('button');
          tabBtn.type = 'button';
          tabBtn.className = `docs-code-tab${tabIdx === 0 ? ' active' : ''}`;
          tabBtn.setAttribute('role', 'tab');
          tabBtn.setAttribute('aria-selected', String(tabIdx === 0));
          tabBtn.textContent = tab.label;
          tabBtn.addEventListener('click', () => {
            activeTabIndex = tabIdx;
            code.textContent = tab.content;
            tabButtons.forEach((b, bi) => {
              b.classList.toggle('active', bi === tabIdx);
              b.setAttribute('aria-selected', String(bi === tabIdx));
            });
          });
          tabButtons.push(tabBtn);
          tabStrip.appendChild(tabBtn);
        });

        const copyBtn = document.createElement('button');
        copyBtn.type = 'button';
        copyBtn.className = 'demo-btn';
        copyBtn.textContent = 'Copy';
        copyBtn.addEventListener('click', async () => {
          const snippet = tabs[activeTabIndex]?.content ?? '';
          try {
            await navigator.clipboard.writeText(snippet);
          } catch {
            // Clipboard may be unavailable in non-HTTPS contexts
          }
          copyBtn.textContent = 'Copied!';
          setTimeout(() => {
            copyBtn.textContent = 'Copy';
          }, 1400);
        });

        bar.append(tabStrip, copyBtn);
        codeWrap.append(bar, pre);
        sectionEl.appendChild(codeWrap);
      } else if (sec.code) {
        const codeWrap = document.createElement('div');
        codeWrap.className = 'docs-code-block';

        const bar = document.createElement('div');
        bar.className = 'docs-code-bar';
        const label = document.createElement('span');
        label.textContent = sec.code.label;
        const copyBtn = document.createElement('button');
        copyBtn.type = 'button';
        copyBtn.className = 'demo-btn';
        copyBtn.textContent = 'Copy';
        const snippet = sec.code.content;
        copyBtn.addEventListener('click', async () => {
          try {
            await navigator.clipboard.writeText(snippet);
          } catch {
            // Clipboard may be unavailable in non-HTTPS contexts
          }
          copyBtn.textContent = 'Copied!';
          setTimeout(() => {
            copyBtn.textContent = 'Copy';
          }, 1400);
        });
        bar.append(label, copyBtn);

        const pre = document.createElement('pre');
        const code = document.createElement('code');
        code.textContent = sec.code.content;
        pre.appendChild(code);

        codeWrap.append(bar, pre);
        sectionEl.appendChild(codeWrap);
      }

      if (sec.apiRows && sec.apiRows.length > 0) {
        const tableWrap = document.createElement('div');
        tableWrap.className = 'docs-table-wrap';
        const table = document.createElement('table');
        table.className = 'docs-table';
        table.innerHTML = `
          <thead>
            <tr>
              <th>Property / Method</th>
              <th>Type</th>
              <th>Description</th>
            </tr>
          </thead>
          <tbody>
            ${sec.apiRows
              .map(
                (r) => `<tr>
              <td><code>${escapeHtml(r.name)}</code></td>
              <td><code class="docs-type">${escapeHtml(r.type)}</code></td>
              <td>${escapeHtml(r.description)}</td>
            </tr>`
              )
              .join('')}
          </tbody>
        `;
        tableWrap.appendChild(table);
        sectionEl.appendChild(tableWrap);
      }

      if (sec.table) {
        const tableWrap = document.createElement('div');
        tableWrap.className = 'docs-table-wrap';
        const table = document.createElement('table');
        table.className = 'docs-table';
        table.innerHTML = `
          <thead>
            <tr>${sec.table.headers.map((h) => `<th>${escapeHtml(h)}</th>`).join('')}</tr>
          </thead>
          <tbody>
            ${sec.table.rows
              .map(
                (row) =>
                  `<tr>${row.map((cell, ci) => `<td>${ci === 0 ? `<code>${escapeHtml(cell)}</code>` : renderCellWithLinks(cell)}</td>`).join('')}</tr>`
              )
              .join('')}
          </tbody>
        `;
        tableWrap.appendChild(table);
        sectionEl.appendChild(tableWrap);
      }

      article.appendChild(sectionEl);
    }

    // Prev / Next footer
    const footer = document.createElement('nav');
    footer.className = 'docs-pager';
    footer.setAttribute('aria-label', 'Documentation pagination');

    const prevPage = idx > 0 ? DOC_PAGES[idx - 1] : null;
    const nextPage = idx < DOC_PAGES.length - 1 ? DOC_PAGES[idx + 1] : null;

    if (prevPage) {
      const prevBtn = document.createElement('button');
      prevBtn.type = 'button';
      prevBtn.className = 'demo-btn';
      prevBtn.textContent = `← ${prevPage.title}`;
      prevBtn.addEventListener('click', () => this.onNavigateDoc(prevPage.id));
      footer.appendChild(prevBtn);
    } else {
      footer.appendChild(document.createElement('span'));
    }

    if (nextPage) {
      const nextBtn = document.createElement('button');
      nextBtn.type = 'button';
      nextBtn.className = 'demo-btn primary';
      nextBtn.textContent = `${nextPage.title} →`;
      nextBtn.addEventListener('click', () => this.onNavigateDoc(nextPage.id));
      footer.appendChild(nextBtn);
    }

    article.appendChild(footer);

    const toc = document.createElement('aside');
    toc.className = 'docs-toc';
    toc.setAttribute('aria-label', 'On this page');
    const tocTitle = document.createElement('div');
    tocTitle.className = 'docs-toc-title';
    tocTitle.textContent = 'On This Page';
    toc.appendChild(tocTitle);
    for (const sec of page.sections) {
      const tocBtn = document.createElement('button');
      tocBtn.type = 'button';
      tocBtn.className = 'docs-toc-link';
      tocBtn.textContent = sec.heading;
      tocBtn.addEventListener('click', () => {
        document.getElementById(`doc-sec-${sec.id}`)?.scrollIntoView({
          behavior: 'smooth',
          block: 'start',
        });
      });
      toc.appendChild(tocBtn);
    }

    layout.append(article, toc);
    this.container.appendChild(layout);
    if (pendingThemeBuilderHost) {
      this.cleanupThemeBuilder = mountThemeBuilder(pendingThemeBuilderHost, {
        onApplyToSite: this.onApplyCustomTheme,
      });
    }
    return page;
  }
}

export function initQuickSearch(options: {
  dialog: HTMLDialogElement;
  input: HTMLInputElement;
  list: HTMLElement;
  triggerBtn: HTMLElement | null;
  entries: SearchEntry[];
}): void {
  const { dialog, input, list, triggerBtn, entries } = options;
  let filtered: SearchEntry[] = entries;
  let activeIndex = 0;

  function renderResults(): void {
    list.innerHTML = '';
    if (filtered.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'qs-empty';
      empty.textContent = 'No matching docs, APIs, or demos.';
      list.appendChild(empty);
      return;
    }

    filtered.slice(0, 12).forEach((entry, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `qs-item${idx === activeIndex ? ' active' : ''}`;
      btn.setAttribute('role', 'option');
      btn.setAttribute('aria-selected', String(idx === activeIndex));
      btn.innerHTML = `
        <span class="qs-badge qs-badge-${entry.kind.toLowerCase()}">${entry.kind}</span>
        <span class="qs-text">
          <span class="qs-title">${escapeHtml(entry.title)}</span>
          <span class="qs-sub">${escapeHtml(entry.subtitle)}</span>
        </span>
      `;
      btn.addEventListener('click', () => {
        dialog.close();
        entry.onSelect();
      });
      list.appendChild(btn);
    });
  }

  function updateFilter(): void {
    const q = input.value.trim().toLowerCase();
    if (!q) {
      filtered = entries;
    } else {
      filtered = entries
        .filter(
          (e) =>
            e.title.toLowerCase().includes(q) ||
            e.subtitle.toLowerCase().includes(q) ||
            e.keywords.toLowerCase().includes(q)
        )
        .sort((a, b) => {
          const aTitle = a.title.toLowerCase().includes(q) ? 1 : 0;
          const bTitle = b.title.toLowerCase().includes(q) ? 1 : 0;
          return bTitle - aTitle;
        });
    }
    activeIndex = 0;
    renderResults();
  }

  function openSearch(): void {
    if (!dialog.open) {
      dialog.showModal();
    }
    input.value = '';
    updateFilter();
    requestAnimationFrame(() => input.focus());
  }

  triggerBtn?.addEventListener('click', openSearch);

  document.addEventListener('keydown', (ev) => {
    if ((ev.metaKey || ev.ctrlKey) && ev.key.toLowerCase() === 'k') {
      ev.preventDefault();
      if (dialog.open) {
        dialog.close();
      } else {
        openSearch();
      }
    }
  });

  input.addEventListener('input', updateFilter);

  input.addEventListener('keydown', (ev) => {
    const visibleCount = Math.min(filtered.length, 12);
    if (visibleCount === 0) return;
    if (ev.key === 'ArrowDown') {
      ev.preventDefault();
      activeIndex = (activeIndex + 1) % visibleCount;
      renderResults();
    } else if (ev.key === 'ArrowUp') {
      ev.preventDefault();
      activeIndex = (activeIndex - 1 + visibleCount) % visibleCount;
      renderResults();
    } else if (ev.key === 'Enter') {
      ev.preventDefault();
      const chosen = filtered[activeIndex];
      if (chosen) {
        dialog.close();
        chosen.onSelect();
      }
    }
  });

  dialog.addEventListener('click', (ev) => {
    if (ev.target === dialog) {
      dialog.close();
    }
  });
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderCellWithLinks(text: string): string {
  const escaped = escapeHtml(text);
  return escaped.replace(
    /\[([^\]]+)\]\((#(?:docs|example)\/[a-zA-Z0-9_-]+)\)/g,
    '<a href="$2" style="color:var(--accent);text-decoration:underline;">$1</a>'
  );
}
