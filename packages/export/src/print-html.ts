import { renderExportChartToSvg } from './chart-svg-fallback.js';
import { formatTableCellValue, resolveExportTheme, type ResolvedExportTheme } from './theme-format.js';
import type {
  ExportBlock,
  ExportDocument,
  ExportSlideOrSection,
  PdfExportOptions,
} from './types.js';
import { assertValidExportDocument } from './validate.js';

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function sanitizeSvgMarkup(markup: string): string {
  return markup
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, '')
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/javascript\s*:/gi, '');
}

function renderBlockHtml(block: ExportBlock, locale: string, repeatHeaders: boolean, theme: ResolvedExportTheme): string {
  switch (block.type) {
    case 'heading':
      return `<h${block.level} class="pe-heading pe-h${block.level}">${escapeHtml(block.text)}</h${block.level}>`;
    case 'text': {
      const variant = block.variant ?? 'paragraph';
      if (variant === 'bullets') {
        const items = (block.items ?? []).map((item) => `<li>${escapeHtml(item)}</li>`).join('');
        return `<ul class="pe-bullets">${items}</ul>`;
      }
      if (variant === 'callout') {
        const tone = block.tone ?? 'info';
        return `<aside class="pe-callout pe-tone-${escapeHtml(tone)}"><p>${escapeHtml(block.text ?? '')}</p></aside>`;
      }
      return `<p class="pe-paragraph">${escapeHtml(block.text ?? '')}</p>`;
    }
    case 'kpiRow': {
      const cards = block.items
        .map((item) => {
          const tone = item.tone ?? 'neutral';
          const delta = item.delta
            ? `<div class="pe-kpi-delta pe-tone-${escapeHtml(tone)}">${escapeHtml(item.delta)}</div>`
            : '';
          return `<div class="pe-kpi-card"><div class="pe-kpi-label">${escapeHtml(item.label)}</div><div class="pe-kpi-value">${escapeHtml(item.value)}</div>${delta}</div>`;
        })
        .join('');
      return `<div class="pe-kpi-row">${cards}</div>`;
    }
    case 'table': {
      const caption = block.caption ? `<caption>${escapeHtml(block.caption)}</caption>` : '';
      const headCells = block.columns
        .map((col) => {
          const widthStyle = col.widthRatio ? ` style="width:${(col.widthRatio * 100).toFixed(1)}%"` : '';
          return `<th scope="col" class="pe-align-${col.align ?? 'left'}"${widthStyle}>${escapeHtml(col.label)}</th>`;
        })
        .join('');
      const bodyRows = block.rows
        .map((row) => {
          const tds = block.columns
            .map(
              (col) =>
                `<td class="pe-align-${col.align ?? 'left'}">${escapeHtml(formatTableCellValue(row[col.key], col.format, locale))}</td>`
            )
            .join('');
          return `<tr>${tds}</tr>`;
        })
        .join('');
      const totals = block.totalsRow
        ? `<tfoot><tr>${block.columns
            .map(
              (col) =>
                `<td class="pe-align-${col.align ?? 'left'}">${escapeHtml(formatTableCellValue(block.totalsRow?.[col.key], col.format, locale))}</td>`
            )
            .join('')}</tr></tfoot>`
        : '';
      const theadClass = repeatHeaders ? ' class="pe-repeat-head"' : '';
      return `<div class="pe-table-wrap"><table class="pe-table">${caption}<thead${theadClass}><tr>${headCells}</tr></thead><tbody>${bodyRows}</tbody>${totals}</table></div>`;
    }
    case 'image': {
      const src = block.dataUrl ?? '';
      const fit = block.fit ?? 'contain';
      const cap = block.caption ? `<figcaption>${escapeHtml(block.caption)}</figcaption>` : '';
      if (!src) {
        return `<figure class="pe-figure pe-figure-placeholder"><p>${escapeHtml(block.alt)}</p>${cap}</figure>`;
      }
      return `<figure class="pe-figure"><img src="${escapeHtml(src)}" alt="${escapeHtml(block.alt)}" style="object-fit:${fit}" />${cap}</figure>`;
    }
    case 'svg': {
      const cap = block.caption ? `<figcaption>${escapeHtml(block.caption)}</figcaption>` : '';
      return `<figure class="pe-figure pe-svg-figure" role="img" aria-label="${escapeHtml(block.alt)}">${sanitizeSvgMarkup(block.markup)}${cap}</figure>`;
    }
    case 'chart': {
      const cap = block.caption ? `<figcaption>${escapeHtml(block.caption)}</figcaption>` : '';
      const svg = renderExportChartToSvg(block, theme);
      return `<figure class="pe-figure pe-svg-figure" role="img" aria-label="${escapeHtml(block.alt)}">${svg}${cap}</figure>`;
    }
    case 'pageBreak':
    case 'slideBreak':
      return '<div class="pe-page-break" aria-hidden="true"></div>';
    case 'speakerNotes':
      return '';
  }
}

function renderSectionHtml(section: ExportSlideOrSection, locale: string, repeatHeaders: boolean, theme: ResolvedExportTheme): string {
  const breakClass = section.pageBreakBefore ? ' pe-break-before' : '';
  const heading = section.title ? `<h2 class="pe-section-title">${escapeHtml(section.title)}</h2>` : '';
  const subtitle = section.subtitle ? `<p class="pe-section-subtitle">${escapeHtml(section.subtitle)}</p>` : '';
  const blocks = section.blocks.map((b) => renderBlockHtml(b, locale, repeatHeaders, theme)).join('\n');
  return `<section class="pe-section${breakClass}">${heading}${subtitle}${blocks}</section>`;
}

export function buildExportPrintHtml(doc: ExportDocument, options: PdfExportOptions = {}): string {
  const valid = assertValidExportDocument(doc);
  const theme = resolveExportTheme(valid.theme);
  const size = options.pdfSize ?? valid.page?.pdfSize ?? 'letter';
  const orientation = options.orientation ?? valid.page?.orientation ?? 'portrait';
  const margins = valid.page?.marginsPt ?? { top: 36, right: 36, bottom: 36, left: 36 };
  const repeatHeaders = options.repeatTableHeaders ?? valid.page?.repeatTableHeaders !== false;
  const locale = valid.locale ?? 'en-US';
  const metaParts = [valid.author, valid.createdAt ? valid.createdAt.slice(0, 10) : ''].filter(Boolean);

  const sectionsHtml = valid.sections.map((s) => renderSectionHtml(s, locale, repeatHeaders, theme)).join('\n');
  const headerBar = valid.page?.headerText ? `<div class="pe-running-header">${escapeHtml(valid.page.headerText)}</div>` : '';
  const footerBar = valid.page?.footerText ? `<footer class="pe-running-footer">${escapeHtml(valid.page.footerText)}</footer>` : '';

  return `<!doctype html>
<html lang="${escapeHtml(locale)}" data-theme="${theme.mode}">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(valid.title)}</title>
  <style>
    @page {
      size: ${size} ${orientation};
      margin: ${margins.top}pt ${margins.right}pt ${margins.bottom}pt ${margins.left}pt;
    }
    :root {
      --pe-bg: #${theme.background};
      --pe-surface: #${theme.surface};
      --pe-surface-alt: #${theme.surfaceAlt};
      --pe-text: #${theme.text};
      --pe-muted: #${theme.mutedText};
      --pe-border: #${theme.border};
      --pe-accent: #${theme.accent};
      --pe-positive: #${theme.positive};
      --pe-negative: #${theme.negative};
      --pe-warning: #${theme.warning};
      --pe-head-bg: #${theme.headerBg};
      --pe-head-text: #${theme.headerText};
    }
    * { box-sizing: border-box; print-color-adjust: exact; -webkit-print-color-adjust: exact; }
    body {
      margin: 0;
      padding: 24px 32px;
      background: var(--pe-bg);
      color: var(--pe-text);
      font-family: ${escapeHtml(valid.theme?.fontFamily ?? `${theme.fontFamily}, system-ui, sans-serif`)};
      line-height: 1.5;
    }
    .pe-running-header, .pe-running-footer { font-size: 11px; color: var(--pe-muted); }
    .pe-running-header { margin-bottom: 12px; }
    .pe-running-footer { margin-top: 24px; padding-top: 8px; border-top: 1px solid var(--pe-border); }
    .pe-doc-header { border-top: 4px solid var(--pe-accent); padding: 14px 0 12px; margin-bottom: 20px; border-bottom: 1px solid var(--pe-border); }
    .pe-doc-title { margin: 0; font-size: 24px; line-height: 1.25; }
    .pe-doc-subtitle { margin: 6px 0 0; font-size: 14px; color: var(--pe-muted); }
    .pe-doc-meta { margin: 8px 0 0; font-size: 12px; color: var(--pe-accent); font-weight: 600; }
    .pe-section { margin-bottom: 24px; }
    .pe-break-before, .pe-page-break { break-before: page; page-break-before: always; }
    .pe-section-title { margin: 0 0 4px; font-size: 18px; }
    .pe-section-subtitle { margin: 0 0 12px; font-size: 13px; color: var(--pe-muted); }
    .pe-heading { margin: 14px 0 6px; }
    .pe-h1 { font-size: 20px; } .pe-h2 { font-size: 16px; } .pe-h3 { font-size: 14px; }
    .pe-paragraph { margin: 0 0 10px; font-size: 13px; }
    .pe-bullets { margin: 0 0 12px; padding-left: 20px; font-size: 13px; }
    .pe-callout { margin: 0 0 12px; padding: 10px 14px; background: var(--pe-surface); border: 1px solid var(--pe-border); border-left: 4px solid var(--pe-accent); border-radius: 6px; break-inside: avoid; }
    .pe-callout p { margin: 0; font-size: 13px; }
    .pe-callout.pe-tone-positive { border-left-color: var(--pe-positive); }
    .pe-callout.pe-tone-negative { border-left-color: var(--pe-negative); }
    .pe-callout.pe-tone-warning { border-left-color: var(--pe-warning); }
    .pe-kpi-delta.pe-tone-positive { color: var(--pe-positive); }
    .pe-kpi-delta.pe-tone-negative { color: var(--pe-negative); }
    .pe-kpi-row { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 10px; margin-bottom: 14px; break-inside: avoid; }
    .pe-kpi-card { background: var(--pe-surface); border: 1px solid var(--pe-border); border-radius: 6px; padding: 10px 12px; }
    .pe-kpi-label { font-size: 11px; color: var(--pe-muted); }
    .pe-kpi-value { font-size: 20px; font-weight: 700; margin-top: 2px; }
    .pe-kpi-delta { font-size: 11px; font-weight: 600; margin-top: 2px; }
    .pe-table-wrap { margin-bottom: 14px; }
    .pe-table { width: 100%; border-collapse: collapse; font-size: 12px; }
    .pe-table caption { text-align: left; font-weight: 600; color: var(--pe-muted); margin-bottom: 6px; }
    .pe-repeat-head { display: table-header-group; }
    .pe-table th, .pe-table td { border: 1px solid var(--pe-border); padding: 6px 8px; }
    .pe-table th { background: var(--pe-head-bg); color: var(--pe-head-text); font-weight: 600; }
    .pe-table tbody tr:nth-child(even) { background: var(--pe-surface-alt); }
    .pe-table tfoot td { background: var(--pe-surface); font-weight: 700; border-top: 2px solid var(--pe-accent); }
    .pe-align-left { text-align: left; } .pe-align-center { text-align: center; } .pe-align-right { text-align: right; }
    .pe-figure { margin: 0 0 14px; text-align: center; break-inside: avoid; }
    .pe-figure img, .pe-svg-figure svg { max-width: 100%; height: auto; display: inline-block; }
    .pe-figure figcaption { margin-top: 6px; font-size: 11px; color: var(--pe-muted); font-style: italic; }
    @media print { body { padding: 0; } }
  </style>
</head>
<body>
  ${headerBar}
  <header class="pe-doc-header">
    <h1 class="pe-doc-title">${escapeHtml(valid.title)}</h1>
    ${valid.subtitle ? `<p class="pe-doc-subtitle">${escapeHtml(valid.subtitle)}</p>` : ''}
    ${metaParts.length > 0 ? `<p class="pe-doc-meta">${escapeHtml(metaParts.join(' | '))}</p>` : ''}
  </header>
  <main>${sectionsHtml}</main>
  ${footerBar}
</body>
</html>`;
}
