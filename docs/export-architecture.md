# Pallattu Export Architecture: PDF, PPTX, Conversion & Scheduling

This document defines the architecture for **Pallattu Export** (`@pallattu/export` and `@pallattu/export-server`), a standalone document generation, conversion, and scheduling product. It pairs naturally with `@pallattu/ingest` (data in) by handling structured document output (PDF and PPTX out), external PDF-to-PPTX conversion, and scheduled delivery. Any web application, backend API, or data pipeline can adopt it independently without `@pallattu/deck`, while Pallattu Deck consumers can connect through a thin optional adapter.

## 1. Product Scope & Standalone Boundaries

Pallattu Export solves three workflows around one versioned document contract (`ExportDocument` v1):

1. **Instant export in the browser (and Node.js):** Zero-dependency TypeScript generation of `.pptx` presentations, direct `.pdf` downloads, and print-ready HTML views from live application state.
2. **External PDF-to-PPTX conversion:** Backend conversion of uploaded PDFs into either high-fidelity visual slides or best-effort editable slides.
3. **Scheduled and async export generation:** Backend cron execution, headless Chromium rendering for pixel-exact HTML/URL-to-PDF, server-side PPTX assembly, and delivery to object storage, email, or webhooks.

### Three-Layer Architecture & Subpath Packaging

Consumers adopt only the layer and bundle footprint they need:

- **Layer 1: Isomorphic TypeScript SDK (`@pallattu/export`):** Keeps `"dependencies": {}` and zero imports from sibling `@pallattu/*` packages. Runs in modern browsers (offline-capable instant downloads) and in Node.js (shared server-side generation), with tree-shakeable subpaths:
  - `@pallattu/export/pptx`: Instant OpenXML `.pptx` writer only.
  - `@pallattu/export/pdf`: Instant ISO 32000 `.pdf` writer and print-ready HTML composer only.
  - `@pallattu/export`: Full SDK (`ExportDocument` schema/validation, PPTX + PDF writers, and optional `<pallattu-export>` Web Component).
- **Layer 2: Optional Backend Service (`@pallattu/export-server`):** Deployable HTTP API and isolated worker pools for headless Chromium HTML/URL-to-PDF rendering, external PDF-to-PPTX conversion, and cron-scheduled export runs. Keeping this in a separate server package ensures frontend `@pallattu/export` installs stay zero-dependency.
- **Layer 3: Optional Pallattu Deck Adapter:** Maps a `@pallattu/deck` configuration and live widget outputs (chart PNGs or SVGs from `exportPngDataUrl()` / `exportSvg()`, table rows, KPI summaries, active filters) into an `ExportDocument`. `@pallattu/export` itself has no knowledge of `@pallattu/deck`.

```text
                [ ExportDocument (v1 JSON) ]  <--- Optional @pallattu/deck Adapter
                              |                    (or any React/Vue/API caller)
        +---------------------+---------------------+
        |                                           |
 Instant (Browser / Node)                Scheduled / Async (@pallattu/export-server)
 - @pallattu/export SDK                  - HTTP API + Scheduler + Job Queue
   * /pptx (ZIP + PresentationML)        - Worker 1: Headless Chromium (Playwright)
   * /pdf  (ISO 32000 + Print HTML)        * HTML / URL -> PDF
   * <pallattu-export> Web Component       * SVG -> PNG rasterization for PPTX
                                         - Worker 2: Shared @pallattu/export/pptx
                                         - Delivery: S3-compatible / Email / Webhook

                External Uploaded PDFs (@pallattu/export-server Conversion Worker)
                - POST /v1/conversions/pdf-to-pptx
                - Worker 3: Visual (page PNGs + notes) or Editable (shapes + tables)
```

---

## 2. Generic Document & Slide Schema (`ExportDocument` v1)

`ExportDocument` is a versioned, declarative JSON contract (`version: 1`). Every writer (client PPTX, client PDF, server PDF, and server PPTX) validates input deterministically and reports errors with explicit field paths (for example `sections[1].blocks[2].rows`).

### TypeScript Contract Sketch

```ts
export interface ExportDocument {
  version: 1;
  id?: string;
  title: string;
  subtitle?: string;
  author?: string;
  createdAt?: string; // ISO-8601 timestamp
  locale?: string;    // BCP-47 tag, e.g. 'en-US'
  theme?: ExportTheme;
  page?: ExportPageSettings;
  sections: ExportSlideOrSection[];
  speakerNotes?: string;
}

export interface ExportTheme {
  mode?: 'light' | 'dark';
  fontFamily?: string;
  accentColor?: string;
  backgroundColor?: string;
  textColor?: string;
  mutedTextColor?: string;
  borderColor?: string;
}

export interface ExportPageSettings {
  pdfSize?: 'letter' | 'a4';
  orientation?: 'portrait' | 'landscape';
  slideAspect?: '16:9' | '4:3';
  marginsPt?: { top: number; right: number; bottom: number; left: number };
  repeatTableHeaders?: boolean;
  showPageNumbers?: boolean;
  headerText?: string;
  footerText?: string;
}

export interface ExportSlideOrSection {
  id?: string;
  title?: string;
  subtitle?: string;
  pageBreakBefore?: boolean;
  speakerNotes?: string;
  blocks: ExportBlock[];
}

export type ExportBlock =
  | { type: 'heading'; level: 1 | 2 | 3; text: string }
  | {
      type: 'text';
      variant?: 'paragraph' | 'bullets' | 'callout';
      text?: string;
      items?: string[];
      tone?: 'neutral' | 'info' | 'warning' | 'positive' | 'negative';
    }
  | {
      type: 'kpiRow';
      items: Array<{
        label: string;
        value: string;
        delta?: string;
        tone?: 'neutral' | 'positive' | 'negative';
      }>;
    }
  | {
      type: 'table';
      caption?: string;
      columns: Array<{
        key: string;
        label: string;
        align?: 'left' | 'center' | 'right';
        widthRatio?: number;
        format?: 'text' | 'number' | 'currency' | 'percent' | 'date';
      }>;
      rows: Array<Record<string, string | number | boolean | null>>;
      totalsRow?: Record<string, string | number | boolean | null>;
    }
  | {
      type: 'image';
      dataUrl?: string;
      bytes?: Uint8Array;
      mimeType?: 'image/png' | 'image/jpeg';
      widthPx?: number;
      heightPx?: number;
      fit?: 'contain' | 'cover' | 'scaleDown';
      alt: string;
      caption?: string;
    }
  | {
      type: 'svg';
      markup: string;
      pngFallbackDataUrl?: string;
      widthPx?: number;
      heightPx?: number;
      alt: string;
      caption?: string;
    }
  | { type: 'pageBreak' }
  | { type: 'slideBreak' }
  | { type: 'speakerNotes'; text: string };
```

### Serialization & Security Boundaries

- **Serializable definitions vs. runtime media:** Scheduled export templates persist JSON definitions (`title`, `theme`, `page`, query references, layout structure) without binary `Uint8Array` buffers or ephemeral `blob:` URLs. At execution time, data queries and rendered chart images are resolved into concrete `ExportDocument` blocks.
- **No credentials in specs:** API keys, bearer tokens, database connection strings, and cookies must never appear inside `ExportDocument` or schedule payloads. Host applications or backend workers inject scoped credentials at fetch time.

---

## 3. Instant Client & Shared Node Generation (`@pallattu/export`)

### PPTX Writer (`@pallattu/export/pptx`)

`@pallattu/export/pptx` builds `.pptx` files (OpenXML / ECMA-376) directly in TypeScript with zero external dependencies, following the same pure-TypeScript CRC-32, ZIP container, and XML assembly approach proven in `packages/table/src/xlsx.ts`.

- **Native editable elements:**
  - Slide titles, headings, paragraphs, bullets, and callouts emit native DrawingML/PresentationML shapes (`<p:sp>`).
  - KPI rows emit grouped metric cards with distinct label, value, and delta text runs.
  - Tables emit native PowerPoint tables (`<a:tbl>`) with column width hints, cell alignment, header-row styling, optional totals row styling, and automatic pagination onto continuation slides when rows exceed slide height.
  - High-DPI PNG/JPEG images (such as chart snapshots from `packages/charts/src/export-svg.ts`) are embedded under `ppt/media/` with `<p:cNvPr descr="...">` alt text.
  - Slide notes are written to `ppt/notesSlides/` so presenter notes stay intact.
- **Cross-platform font safety:** Windows-specific fonts such as Calibri or Segoe UI are often missing on macOS and Linux. Default templates use widely available cross-platform fallback stacks and generous text box and cell padding so Apple Keynote, LibreOffice Impress, Google Slides, and Microsoft PowerPoint do not clip labels when font metrics differ slightly.
- **Isomorphic execution:** Because the writer relies only on `Uint8Array`, `TextEncoder`, and `Blob` (or `Uint8Array` in Node), the exact same PPTX generator runs both in browser downloads and in backend Node workers.

### PDF Generation (`@pallattu/export/pdf`)

`@pallattu/export/pdf` supports two client modes:

1. **Direct client-side PDF writer (ISO 32000):**
   - Produces a downloadable `.pdf` `Blob` synchronously/in-memory without opening a print dialog.
   - Supports cover/title headers, word-wrapped text blocks, KPI rows, multi-page tables with repeated header rows, embedded PNG/JPEG images, page numbers, and document outline bookmarks.
   - **Font scope:** Built-in standard PDF fonts cover basic Latin text with minimal bundle size. Exports requiring full Unicode scripts (CJK, Arabic, Cyrillic) or right-to-left shaping either embed a host-supplied TrueType font subset or route through the `@pallattu/export-server` Chromium PDF worker.

2. **Print-ready HTML/CSS composer:**
   - Generates a self-contained HTML fragment or print view using `@page` rules, `print-color-adjust: exact`, vector SVGs, and page-break controls for zero-server `window.print()` workflows where full browser CSS and font rendering are desired.

### Optional Embeddable Export UI (`<pallattu-export>`)

- Zero-dependency accessible Web Component wrapping instant client downloads and optional `@pallattu/export-server` async export endpoints.
- Lets users pick format (`pptx` or `pdf`), layout options (aspect ratio or paper size, orientation), and mode (`instant` or `server`), exposes progress and cancellation via `AbortController`, restores focus when menus or dialogs close, and announces completion or errors through a polite `aria-live` region.

---

## 4. Backend Export, Conversion & Scheduling Service (`@pallattu/export-server`)

`@pallattu/export-server` is an independent HTTP API and worker deployment. It handles jobs that require headless browser rendering, external PDF parsing, large data volumes, or unattended scheduling.

### HTTP API Contract

| Endpoint | Purpose | Behavior |
| :--- | :--- | :--- |
| `POST /v1/exports` | Generate PDF or PPTX from `ExportDocument` JSON or `{ source: 'url' \| 'html' }` | Sync binary stream for small fast jobs, or `202 Accepted` with `{ jobId }` for async jobs |
| `POST /v1/conversions/pdf-to-pptx` | Convert an uploaded external PDF to PPTX | Multipart file or presigned object URL + `{ mode: 'visual' \| 'editable', dpi, includeNotes }` |
| `GET /v1/jobs/:id` | Poll async export or conversion job | Returns `{ status, progress, error, artifactUrl, expiresAt }` |
| `DELETE /v1/jobs/:id` | Cancel a queued/running job or purge output | Signals worker cancellation and removes temporary artifacts |
| `POST /v1/schedules` | Create a scheduled export definition | Stores cron expression, IANA timezone, target format, document spec/URL, and delivery config |
| `GET /v1/schedules` | List schedules for the authenticated tenant | Paginated tenant-filtered results |
| `PATCH /v1/schedules/:id` | Update cron, filters, pause/resume, or delivery | Validates cron/timezone and preserves audit history |
| `DELETE /v1/schedules/:id` | Delete a schedule | Removes future triggers while retaining recent run audit metadata |
| `POST /v1/schedules/:id/run` | Trigger an immediate ad-hoc run | Enqueues a run with an idempotency key |
| `GET /v1/schedules/:id/runs` | Inspect past scheduled runs | Returns timestamps, status, duration, error summary, and artifact links |

### Worker 1: Headless Chromium Pool (HTML/URL-to-PDF & SVG Rasterization)

- Runs Playwright / headless Chromium inside an isolated worker pool with strict concurrency limits, per-job fresh browser contexts (no shared cookies, cache, or storage across tenants), memory thresholds for browser recycling, and hard wall-clock timeouts.
- Waits on deterministic readiness signals before calling `page.pdf()`: network quiet (within allowlisted origins), `document.fonts.ready`, and an explicit application readiness hook (`window.__EXPORT_READY__ === true` when present).
- Also provides SVG-to-PNG rasterization for server-side PPTX jobs when an `ExportDocument` contains `svg` blocks without a pre-rendered PNG fallback.

### Worker 2: External PDF-to-PPTX Conversion

> **Architectural rule:** Never generate your own application exports as PDF and then convert that PDF to PPTX. Always generate PPTX directly from `ExportDocument` so titles, text, and tables remain native and editable. Reserve the PDF-to-PPTX pipeline strictly for external or user-uploaded PDFs.

The conversion worker supports two explicit modes:

- **`visual` mode (default, highest fidelity):**
  - Rasterizes each PDF page at configurable DPI (for example 150 or 200 DPI) using Poppler, PDFium, or PyMuPDF.
  - Places one crisp page image per slide using `@pallattu/export/pptx` (or `python-pptx`) and optionally copies extracted page text into slide speaker notes for searchability.
  - Preserves exact layouts, complex vector charts, scanned documents, and custom embedded fonts.
- **`editable` mode (best-effort reconstruction):**
  - Extracts text blocks with bounding coordinates, font sizes/weights, embedded raster images, and detected table grids (with optional OCR fallback for image-only pages).
  - Reconstructs native PPTX text boxes, images, and tables while clearly surfacing best-effort warnings when complex multi-column layouts or vector graphics cannot map cleanly to editable shapes.

### Worker 3: Scheduler & Delivery

- **Timing & idempotency:** Evaluates cron schedules in the configured IANA timezone (correctly handling daylight saving transitions) and assigns each trigger a deterministic idempotency key (`scheduleId + scheduledWindowUtc`) so worker retries never double-send exports.
- **Tenant-scoped data execution:** Scheduled jobs must never execute with unrestricted global admin privileges. The scheduler exchanges a host-issued scoped credential or calls a host webhook carrying the owner's or recipient's tenant/role claims so row-level security applies identically to interactive viewing.
- **Retries & delivery:** Failed runs retry with exponential backoff before moving to a dead-letter queue with structured diagnostics. Completed artifacts write to S3-compatible object storage with configurable TTL expiration and deliver via signed download links, email attachments (subject to size caps), or signed webhook payloads.

---

## 5. Security, Operational Limits, Accessibility & Cross-Platform Verification

### Security & Resource Caps

- **SSRF protection:** URL-to-PDF rendering validates protocols (`https:` only in production by default), enforces host allowlists, blocks loopback, link-local, cloud metadata (`169.254.169.254`), and private RFC-1918 IP ranges (including DNS rebinding checks after resolution), and disables `file://` access.
- **Upload & decompression limits:** Enforce maximum upload byte size, page count caps, maximum rendered image dimensions, and ZIP/stream decompression ratio bounds to guard against decompression bombs and memory exhaustion.
- **Tenant isolation:** Every job, artifact key, and schedule record is scoped by tenant ID; presigned download URLs expire quickly and verify authorization on access.

### Output Accessibility

- **PPTX:** Every slide carries a meaningful title (for screen-reader slide navigation), objects are emitted in logical reading order, `<a:tbl>` sets `firstRow="1"` for header rows, and every embedded image carries descriptive alt text (`descr`).
- **PDF:** Direct PDFs and Chromium-tagged PDFs include document metadata (`Title`, `Lang`), outline bookmarks for sections, logical reading order, and non-empty alternative text for embedded figures.

### Cross-Platform Verification Matrix

Before releasing SDK or backend generator changes, test representative outputs (text, multi-page tables, KPI rows, high-DPI charts, dark/light themes) across:

- **PDF viewers:** macOS Preview, Linux Evince/Okular, Chromium/Edge, Firefox, and Safari.
- **PPTX viewers:** Microsoft PowerPoint (Windows and macOS), Apple Keynote (macOS), LibreOffice Impress (Linux and macOS), and Google Slides.
