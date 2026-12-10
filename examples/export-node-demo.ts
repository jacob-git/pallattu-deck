import { createExportDocument, type ExportDocument } from '@pallattu/export';
import { exportPdf } from '@pallattu/export/pdf';

interface NodeCapabilitiesResponse {
  available: boolean;
  chromium: boolean;
  poppler: boolean;
  pymupdf: boolean;
}

function triggerBlobDownload(bytes: Uint8Array, mimeType: string, fileName: string): void {
  const safeCopy = new Uint8Array(bytes.byteLength);
  safeCopy.set(bytes);
  const blob = new Blob([safeCopy], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function parseContentDispositionFileName(header: string | null, fallback: string): string {
  if (!header) return fallback;
  const m = header.match(/filename="?([^"]+)"?/i);
  return m?.[1]?.trim() || fallback;
}

function createSampleSvgReportDocument(): ExportDocument {
  const svgMarkup = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 560 180" width="560" height="180">
  <rect x="0" y="0" width="560" height="180" rx="8" fill="#f8fafc" stroke="#cbd5e1"/>
  <text x="20" y="28" font-family="sans-serif" font-size="14" font-weight="bold" fill="#0f172a">Quarterly Revenue ($M)</text>
  <rect x="44" y="96" width="84" height="58" rx="4" fill="#60a5fa"/>
  <rect x="172" y="74" width="84" height="80" rx="4" fill="#60a5fa"/>
  <rect x="300" y="56" width="84" height="98" rx="4" fill="#60a5fa"/>
  <rect x="428" y="38" width="84" height="116" rx="4" fill="#2563eb"/>
  <text x="76" y="170" font-family="sans-serif" font-size="11" fill="#475569">Q1</text>
  <text x="204" y="170" font-family="sans-serif" font-size="11" fill="#475569">Q2</text>
  <text x="332" y="170" font-family="sans-serif" font-size="11" fill="#475569">Q3</text>
  <text x="460" y="170" font-family="sans-serif" font-size="11" fill="#0f172a" font-weight="bold">Q4</text>
</svg>`;

  return createExportDocument({
    title: 'Node Server Render Showcase',
    subtitle: 'Chromium PDF + SVG-to-PNG Rasterized PPTX',
    author: 'Pallattu Export Node Lab',
    page: { pdfSize: 'letter', slideAspect: '16:9', showPageNumbers: true, footerText: '@pallattu/export/node' },
    sections: [
      {
        title: 'Vector Chart & Summary',
        blocks: [
          {
            type: 'kpiRow',
            items: [
              { label: 'ARR', value: '$14.8M', delta: '+18%', tone: 'positive' },
              { label: 'Gross Margin', value: '72.1%', delta: '+2.1 pts', tone: 'positive' },
            ],
          },
          {
            type: 'svg',
            markup: svgMarkup,
            widthPx: 560,
            heightPx: 180,
            alt: 'Quarterly revenue vector bar chart',
            caption: 'Rasterized at 2x PNG DPI in Chromium during renderDocumentToPptx()',
          },
        ],
      },
    ],
  });
}

function makeBadge(label: string, tone: 'ok' | 'muted' | 'warn'): HTMLSpanElement {
  const span = document.createElement('span');
  span.className = 'badge';
  span.textContent = label;
  if (tone === 'ok') {
    span.style.borderColor = '#16a34a';
    span.style.color = 'var(--pd-text)';
  } else if (tone === 'warn') {
    span.style.borderColor = '#d97706';
    span.style.color = 'var(--pd-text)';
  } else {
    span.style.color = 'var(--pd-text-muted)';
  }
  return span;
}

export function initExportNodeLab(sampleDoc: ExportDocument): void {
  const mount = document.getElementById('export-node-mount');
  if (!mount) return;

  const isDevServer = Boolean((import.meta as { env?: { DEV?: boolean } }).env?.DEV);

  const root = document.createElement('div');
  root.style.cssText = 'display:flex;flex-direction:column;gap:14px;';

  const capsBar = document.createElement('div');
  capsBar.id = 'export-node-capabilities';
  capsBar.style.cssText = 'display:flex;flex-wrap:wrap;gap:8px;align-items:center;';

  const statusEl = document.createElement('div');
  statusEl.id = 'export-node-status';
  statusEl.setAttribute('role', 'status');
  statusEl.setAttribute('aria-live', 'polite');
  statusEl.style.cssText =
    'padding:8px 12px;border-radius:8px;background:var(--pd-surface-subtle);border:1px solid var(--pd-border);font-size:13px;color:var(--pd-text);';

  const setStatus = (msg: string): void => {
    statusEl.textContent = msg;
  };

  if (!isDevServer) {
    capsBar.append(
      makeBadge('Static Docs Build (Browser Only)', 'muted'),
      makeBadge('Node Dev Middleware Inactive', 'muted')
    );
    setStatus(
      'Node.js rendering and PDF-to-PPTX conversion run inside your Node backend or local dev server (npm run dev). Clone the repository and run npm run dev to test Chromium PDF rendering and external PDF-to-PPTX conversion interactively.'
    );
    root.append(capsBar, statusEl);
    mount.replaceChildren(root);
    return;
  }

  capsBar.append(makeBadge('Node Dev Server: Probing...', 'muted'));
  setStatus('Checking local Chromium, Poppler, and PyMuPDF availability...');

  // Section 1: Chromium rendering actions
  const renderPanel = document.createElement('div');
  renderPanel.style.cssText =
    'display:flex;flex-direction:column;gap:8px;padding:12px;border:1px solid var(--pd-border);border-radius:8px;';
  const renderHeading = document.createElement('strong');
  renderHeading.style.cssText = 'font-size:13px;color:var(--pd-text);';
  renderHeading.textContent = '1. Headless Chromium Rendering & SVG Rasterization';

  const renderBtnRow = document.createElement('div');
  renderBtnRow.style.cssText = 'display:flex;flex-wrap:wrap;gap:8px;';

  const btnChromiumPdf = document.createElement('button');
  btnChromiumPdf.type = 'button';
  btnChromiumPdf.id = 'btn-node-chromium-pdf';
  btnChromiumPdf.className = 'btn btn-sm';
  btnChromiumPdf.textContent = 'Render Document to PDF (Chromium)';

  const btnChromiumPptx = document.createElement('button');
  btnChromiumPptx.type = 'button';
  btnChromiumPptx.id = 'btn-node-chromium-pptx';
  btnChromiumPptx.className = 'btn btn-sm';
  btnChromiumPptx.textContent = 'Render SVG Chart to PPTX (2x PNG)';

  renderBtnRow.append(btnChromiumPdf, btnChromiumPptx);
  renderPanel.append(renderHeading, renderBtnRow);

  // Section 2: PDF-to-PPTX conversion
  const convertPanel = document.createElement('div');
  convertPanel.style.cssText =
    'display:flex;flex-direction:column;gap:10px;padding:12px;border:1px solid var(--pd-border);border-radius:8px;';
  const convertHeading = document.createElement('strong');
  convertHeading.style.cssText = 'font-size:13px;color:var(--pd-text);';
  convertHeading.textContent = '2. External PDF-to-PPTX Conversion (visual & editable)';

  const controlsRow = document.createElement('div');
  controlsRow.style.cssText = 'display:flex;flex-wrap:wrap;gap:12px;align-items:end;';

  const fileWrap = document.createElement('div');
  fileWrap.style.cssText = 'display:flex;flex-direction:column;gap:4px;';
  const fileLabel = document.createElement('label');
  fileLabel.htmlFor = 'export-pdf-file-input';
  fileLabel.style.cssText = 'font-size:12px;color:var(--pd-text-muted);';
  fileLabel.textContent = 'Upload PDF file (optional, max 25 MB)';
  const fileInput = document.createElement('input');
  fileInput.id = 'export-pdf-file-input';
  fileInput.type = 'file';
  fileInput.accept = '.pdf,application/pdf';
  fileInput.style.cssText = 'font-size:12px;color:var(--pd-text);';
  fileWrap.append(fileLabel, fileInput);

  const modeWrap = document.createElement('div');
  modeWrap.style.cssText = 'display:flex;flex-direction:column;gap:4px;';
  const modeLabel = document.createElement('label');
  modeLabel.htmlFor = 'export-pdf-mode';
  modeLabel.style.cssText = 'font-size:12px;color:var(--pd-text-muted);';
  modeLabel.textContent = 'Mode';
  const modeSelect = document.createElement('select');
  modeSelect.id = 'export-pdf-mode';
  modeSelect.style.cssText =
    'padding:5px 8px;border-radius:6px;border:1px solid var(--pd-border);background:var(--pd-surface);color:var(--pd-text);font-size:12px;';
  modeSelect.innerHTML =
    '<option value="visual">Visual (exact layout images)</option><option value="editable">Editable (native shapes & tables)</option>';
  modeWrap.append(modeLabel, modeSelect);

  const dpiWrap = document.createElement('div');
  dpiWrap.style.cssText = 'display:flex;flex-direction:column;gap:4px;';
  const dpiLabel = document.createElement('label');
  dpiLabel.htmlFor = 'export-pdf-dpi';
  dpiLabel.style.cssText = 'font-size:12px;color:var(--pd-text-muted);';
  dpiLabel.textContent = 'DPI';
  const dpiSelect = document.createElement('select');
  dpiSelect.id = 'export-pdf-dpi';
  dpiSelect.style.cssText =
    'padding:5px 8px;border-radius:6px;border:1px solid var(--pd-border);background:var(--pd-surface);color:var(--pd-text);font-size:12px;';
  dpiSelect.innerHTML = '<option value="96">96 DPI</option><option value="150" selected>150 DPI</option><option value="200">200 DPI</option>';
  dpiWrap.append(dpiLabel, dpiSelect);

  controlsRow.append(fileWrap, modeWrap, dpiWrap);

  const convertBtnRow = document.createElement('div');
  convertBtnRow.style.cssText = 'display:flex;flex-wrap:wrap;gap:8px;';

  const btnConvertSample = document.createElement('button');
  btnConvertSample.type = 'button';
  btnConvertSample.id = 'btn-node-convert-sample';
  btnConvertSample.className = 'btn btn-sm';
  btnConvertSample.textContent = 'Convert Sample PDF to PPTX';

  const btnConvertUpload = document.createElement('button');
  btnConvertUpload.type = 'button';
  btnConvertUpload.id = 'btn-node-convert-upload';
  btnConvertUpload.className = 'btn btn-sm';
  btnConvertUpload.textContent = 'Convert Uploaded PDF to PPTX';
  btnConvertUpload.disabled = true;

  fileInput.addEventListener('change', () => {
    btnConvertUpload.disabled = !(fileInput.files && fileInput.files.length > 0);
  });

  convertBtnRow.append(btnConvertSample, btnConvertUpload);
  convertPanel.append(convertHeading, controlsRow, convertBtnRow);

  root.append(capsBar, renderPanel, convertPanel, statusEl);
  mount.replaceChildren(root);

  const runChromiumRender = async (format: 'pdf' | 'pptx'): Promise<void> => {
    btnChromiumPdf.disabled = true;
    btnChromiumPptx.disabled = true;
    setStatus(`Rendering via headless Chromium (${format.toUpperCase()})...`);
    try {
      const response = await fetch('/__dev-export/render', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-export-soft-errors': '1',
        },
        body: JSON.stringify({
          format,
          document: createSampleSvgReportDocument(),
        }),
      });
      const contentType = response.headers.get('content-type') ?? '';
      if (contentType.includes('application/json')) {
        const err = (await response.json()) as { code?: string; message?: string };
        setStatus(`Chromium render error [${err.code ?? 'ERROR'}]: ${err.message ?? 'Failed to render.'}`);
        return;
      }
      const bytes = new Uint8Array(await response.arrayBuffer());
      const fileName = parseContentDispositionFileName(
        response.headers.get('content-disposition'),
        `node-render.${format}`
      );
      const pages = response.headers.get('x-export-pages') ?? '?';
      triggerBlobDownload(bytes, contentType || 'application/octet-stream', fileName);
      setStatus(`Downloaded ${fileName} via @pallattu/export/node (${pages} page(s)/slide(s), ${bytes.byteLength} bytes).`);
    } catch (err) {
      setStatus(`Chromium render failed: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      btnChromiumPdf.disabled = false;
      btnChromiumPptx.disabled = false;
    }
  };

  const runPdfConversion = async (pdfBytes: Uint8Array, baseName: string): Promise<void> => {
    btnConvertSample.disabled = true;
    btnConvertUpload.disabled = true;
    const mode = modeSelect.value === 'editable' ? 'editable' : 'visual';
    const dpi = dpiSelect.value || '150';
    setStatus(`Converting PDF (${pdfBytes.byteLength} bytes) in ${mode} mode at ${dpi} DPI...`);
    try {
      const url = `/__dev-export/convert-pdf-to-pptx?mode=${encodeURIComponent(mode)}&dpi=${encodeURIComponent(dpi)}&fileName=${encodeURIComponent(baseName)}`;
      const bodyCopy = new Uint8Array(pdfBytes.byteLength);
      bodyCopy.set(pdfBytes);
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'content-type': 'application/pdf',
          'x-export-soft-errors': '1',
        },
        body: bodyCopy,
      });
      const contentType = response.headers.get('content-type') ?? '';
      if (contentType.includes('application/json')) {
        const err = (await response.json()) as { code?: string; message?: string };
        setStatus(`Conversion unavailable or failed [${err.code ?? 'ERROR'}]: ${err.message ?? 'Conversion error.'}`);
        return;
      }
      const outBytes = new Uint8Array(await response.arrayBuffer());
      const outName = parseContentDispositionFileName(
        response.headers.get('content-disposition'),
        `${baseName}.pptx`
      );
      const slides = response.headers.get('x-export-pages') ?? '?';
      const engineName = response.headers.get('x-export-engine') ?? 'engine';
      const warningsHeader = response.headers.get('x-export-warnings');
      let warningsText = '';
      if (warningsHeader) {
        try {
          const parsed = JSON.parse(decodeURIComponent(warningsHeader)) as string[];
          if (parsed.length > 0) warningsText = ` Warnings: ${parsed.join(' ')}`;
        } catch {
          // Ignore malformed warning header.
        }
      }
      triggerBlobDownload(
        outBytes,
        contentType || 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
        outName
      );
      setStatus(`Downloaded ${outName} (${slides} slide(s), ${outBytes.byteLength} bytes via ${engineName}).${warningsText}`);
    } catch (err) {
      setStatus(`Conversion failed: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      btnConvertSample.disabled = false;
      btnConvertUpload.disabled = !(fileInput.files && fileInput.files.length > 0);
    }
  };

  btnChromiumPdf.addEventListener('click', () => {
    void runChromiumRender('pdf');
  });
  btnChromiumPptx.addEventListener('click', () => {
    void runChromiumRender('pptx');
  });
  btnConvertSample.addEventListener('click', () => {
    const samplePdf = exportPdf(sampleDoc);
    void runPdfConversion(samplePdf.bytes, 'sample-report-converted');
  });
  btnConvertUpload.addEventListener('click', async () => {
    const file = fileInput.files?.[0];
    if (!file) return;
    const raw = new Uint8Array(await file.arrayBuffer());
    const baseName = file.name.replace(/\.pdf$/i, '') || 'uploaded-pdf';
    void runPdfConversion(raw, baseName);
  });

  void fetch('/__dev-export/capabilities')
    .then(async (res) => {
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return (await res.json()) as NodeCapabilitiesResponse;
    })
    .then((caps) => {
      capsBar.replaceChildren(
        makeBadge('Node Dev Server: Ready', 'ok'),
        makeBadge(`Chromium: ${caps.chromium ? 'Ready' : 'Missing'}`, caps.chromium ? 'ok' : 'warn'),
        makeBadge(`Poppler: ${caps.poppler ? 'Ready' : 'Not installed'}`, caps.poppler ? 'ok' : 'muted'),
        makeBadge(`PyMuPDF: ${caps.pymupdf ? 'Ready' : 'Not installed'}`, caps.pymupdf ? 'ok' : 'muted')
      );
      if (caps.poppler || caps.pymupdf) {
        setStatus('Node Dev Server ready. Test Chromium rendering or convert any PDF to PPTX above.');
      } else {
        setStatus(
          'Chromium rendering is ready. To run PDF-to-PPTX locally, install Poppler (brew install poppler) or PyMuPDF (pip install pymupdf).'
        );
      }
    })
    .catch(() => {
      capsBar.replaceChildren(makeBadge('Node Dev Server: Unavailable', 'muted'));
      setStatus('Local dev middleware unavailable.');
    });
}
