# Pallattu Export Architecture: PDF, PPTX, Templates & Conversion

This document defines the architecture for **Pallattu Export** (`@pallattu/export`), a standalone document generation, templating, and conversion library. It pairs naturally with `@pallattu/ingest` (data in) by handling structured document output (PDF and PPTX out), reusable brand and corporate `.pptx` templates, server Chromium rendering, and external PDF-to-PPTX conversion. Any web application, Node.js backend, or data pipeline can adopt it independently without `@pallattu/deck`, while Pallattu Deck consumers can connect through a thin optional adapter.

## 1. Product Scope & Standalone Boundaries

Pallattu Export solves three document workflows around one versioned contract (`ExportDocument` v1):

1. **Instant export in the browser (and Node.js):** Zero-dependency TypeScript generation of `.pptx` presentations, direct `.pdf` downloads, and print-ready HTML views from live application state or reusable templates (`renderExportTemplate()`, `fillPptxTemplate()`).
2. **Server-side rendering in host backends (Node.js):** Headless Chromium rendering for pixel-exact HTML/URL-to-PDF and server-side PPTX assembly with SVG rasterization, invoked inside your application's own API routes or existing cron/queue workers.
3. **External PDF-to-PPTX conversion (Node.js):** Headless library conversion of uploaded PDFs into either high-fidelity visual slides or best-effort editable slides.

Scheduling, retries, and artifact delivery (email, object storage, webhooks) remain intentionally owned by the consuming application's existing backend scheduler and messaging stack (Kubernetes CronJobs, EventBridge, BullMQ, S3, SES, etc.) rather than duplicating job infrastructure inside `@pallattu/export`.

### Three-Layer Architecture & Subpath Packaging

Consumers install one package (`@pallattu/export`, `"dependencies": {}`) and adopt only the layer and bundle footprint they need:

- **Layer 1: Isomorphic Browser & Node Subpaths (`@pallattu/export`):** Zero runtime dependencies and zero imports from sibling `@pallattu/*` packages:
  - `@pallattu/export/pptx`: Instant OpenXML `.pptx` writer (`exportPptx`, `downloadPptx`) and `.pptx` corporate template filling (`inspectPptxTemplate`, `fillPptxTemplate`).
  - `@pallattu/export/pdf`: Instant ISO 32000 `.pdf` writer and print-ready HTML composer only.
  - `@pallattu/export`: Full client/isomorphic SDK (`ExportDocument` schema/validation, `renderExportTemplate()`, PPTX + PDF writers, structural `@pallattu/deck` adapter, `PallattuExport` UI, and `<pallattu-export>` Web Component).
- **Layer 2: Node.js Server-Side Subpath (`@pallattu/export/node`):** Tree-shaken Node-only entry point inside the same package for headless Chromium HTML/URL-to-PDF rendering, SVG rasterization, SSRF URL protection, bounded async jobs, and external PDF-to-PPTX conversion. Browser bundles never import `@pallattu/export/node` or any `node:*` APIs, and the consuming application owns 100% of its HTTP routes, cron schedules, auth, delivery, and persistence.
- **Layer 3: Optional Pallattu Deck Adapter:** Maps a `@pallattu/deck` configuration and live widget outputs (chart PNGs or SVGs from `exportPngDataUrl()` / `exportSvg()`, table rows, KPI summaries, active filters) into an `ExportDocument`. `@pallattu/export` itself has no knowledge of `@pallattu/deck`.

```text
                [ ExportDocument (v1 JSON) ]  <--- Optional @pallattu/deck Adapter
                              |                    (or renderExportTemplate / caller)
        +---------------------+---------------------+
        |                                           |
 Browser / Isomorphic                    Host Backend (@pallattu/export/node)
 - @pallattu/export                      - Host owns routes, cron, auth & delivery
   * /pptx (ZIP, writer & fillPptxTemplate) - Headless Chromium Pool (Playwright)
   * /pdf  (ISO 32000 + Print HTML)        * renderHtmlToPdf / renderUrlToPdf
   * renderExportTemplate()                * renderDocumentToPdf / rasterizeSvgToPng
   * <pallattu-export> Web Component     - renderDocumentToPptx (with 2x SVG PNGs)
                                         - ExportJobRunner (bounded concurrency)

                External Uploaded PDFs (@pallattu/export/node)
                - convertPdfToPptx(pdfBytes, { mode: 'visual' | 'editable' })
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
   - **Font scope:** Built-in standard PDF fonts cover basic Latin text with minimal bundle size. Exports requiring full Unicode scripts (CJK, Arabic, Cyrillic) or right-to-left shaping either embed a host-supplied TrueType font subset or route through the `@pallattu/export/node` Chromium PDF renderer.

2. **Print-ready HTML/CSS composer:**
   - Generates a self-contained HTML fragment or print view using `@page` rules, `print-color-adjust: exact`, vector SVGs, and page-break controls for zero-server `window.print()` workflows where full browser CSS and font rendering are desired.

### Optional Embeddable Export UI (`<pallattu-export>`)

- Zero-dependency accessible Web Component wrapping instant client downloads and optional host-wired backend async callbacks (`onServerExport`).
- Lets users pick format (`pptx`, `pdf`, or `printHtml`), layout options (aspect ratio or paper size, orientation), and mode (`instant` or `server`), exposes progress and cancellation via `AbortController`, restores focus cleanly, and announces completion or errors through a polite `aria-live` region.

---

## 4. Node.js Library Subpath (`@pallattu/export/node`)

`@pallattu/export/node` provides headless Node.js primitives that host applications invoke directly from their own HTTP routes, GraphQL resolvers, background workers, or CLI jobs. The consuming application owns 100% of its HTTP routing, authentication, and durable storage.

### Programmatic API Surface

| Module Area | Key Exports | Behavior |
| :--- | :--- | :--- |
| **Chromium Pool & SSRF** | `createChromiumPool()`, `validateSafeUrl()`, `isPrivateOrReservedIp()` | Manages bounded Playwright Chromium concurrency, per-job isolated contexts, browser recycling, and SSRF protection |
| **Headless Rendering** | `renderHtmlToPdf()`, `renderUrlToPdf()`, `renderDocumentToPdf()`, `renderDocumentToPptx()`, `rasterizeSvgToPng()` | Renders HTML/URL/`ExportDocument` via Chromium `page.pdf()` or 2x SVG-to-PNG rasterization + `@pallattu/export/pptx` |
| **Async Job Runner** | `ExportJobRunner`, `InMemoryExportJobStore`, `ExportJobStore` | Bounded async job execution, `AbortController` cancellation, tenant-scoped `get`/`list`/`cancel`, pluggable persistence |
| **PDF-to-PPTX (E6)** | `convertPdfToPptx()`, `PdfConversionEngine` | Converts external PDFs via pluggable Poppler/PyMuPDF engine in `'visual'` or `'editable'` mode |
| **Templates (E8, Client & Node)** | `renderExportTemplate()`, `fillPptxTemplate()`, `inspectPptxTemplate()` | Structured `ExportDocument` templates and existing `.pptx` filling, slide cloning/removal, and appending branded slides |

### Capability 1: Headless Chromium Pool (HTML/URL-to-PDF & SVG Rasterization)

- Runs Playwright / headless Chromium inside an isolated worker pool with strict concurrency limits, per-job fresh browser contexts (no shared cookies, cache, or storage across tenants), memory/job-count recycling, and hard wall-clock timeouts.
- Waits on deterministic readiness signals before calling `page.pdf()`: network quiet (within allowlisted origins), `document.fonts.ready`, and an explicit application readiness hook (`window.__EXPORT_READY__ === true` when present).
- Also provides SVG-to-PNG rasterization for Node-side PPTX generation when an `ExportDocument` contains `svg` blocks without a pre-rendered PNG fallback.

### Capability 2: External PDF-to-PPTX Conversion

> **Architectural rule:** Never generate your own application exports as PDF and then convert that PDF to PPTX. Always generate PPTX directly from `ExportDocument` so titles, text, and tables remain native and editable. Reserve the PDF-to-PPTX pipeline strictly for external or user-uploaded PDFs.

`convertPdfToPptx(pdfBytes, options)` supports two explicit modes via a pluggable `PdfConversionEngine`:

- **`visual` mode (default, highest fidelity):**
  - Rasterizes each PDF page at configurable DPI (for example 150 or 200 DPI) using Poppler (`pdftoppm` / `pdftotext`) or PyMuPDF.
  - Places one crisp page image per slide using `@pallattu/export/pptx` and optionally copies extracted page text into slide speaker notes for searchability.
  - Preserves exact layouts, complex vector charts, scanned documents, and custom embedded fonts.
- **`editable` mode (best-effort reconstruction):**
  - Extracts text blocks with bounding coordinates, font sizes/weights, embedded raster images, and detected table grids (with optional OCR fallback for image-only pages).
  - Reconstructs native PPTX text boxes, images, and tables while clearly surfacing best-effort warnings when complex multi-column layouts or vector graphics cannot map cleanly to editable shapes.

### Capability 3: Host-Owned Scheduling & Delivery

Recurring schedules, retries, and artifact delivery (S3, presigned URLs, email, webhooks) are handled directly by the host application's existing job/cron worker rather than re-implemented inside `@pallattu/export`. The worker fetches fresh authorized data for the tenant at runtime, invokes `exportPptx()`, `exportPdfAsync()`, `renderDocumentToPdf()`, or `renderDocumentToPptx()`, and delivers the returned `ExportArtifact` (`bytes`, `mimeType`, `fileName`).

### Capability 4: Structured Templates & Corporate `.pptx` Template Filling

- **`renderExportTemplate(template, data)` (`@pallattu/export`):** Interpolates `{{placeholders}}`, evaluates `when` visibility conditions, repeats sections over arrays (`repeatFor`), and binds rows, KPIs, and chart images before producing a validated `ExportDocument` for `.pptx`, `.pdf`, or print HTML output.
- **`fillPptxTemplate(templateBytes, options)` (`@pallattu/export/pptx` & `@pallattu/export`):** Unzips an existing corporate `.pptx` (supporting both STORE and DEFLATE entries), merges split `<a:r>` XML runs so `{{tokens}}` replace reliably without losing formatting, expands `<a:tbl>` template rows, swaps `<p:pic>` images, clones/repeats or removes existing slides, and appends new branded slides linked to the template's `slideLayout` / `slideMaster`.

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
