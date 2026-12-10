# Pallattu Export Architecture: PDF, PPTX & Templates

This document defines the architecture for **Pallattu Export** (`@pallattu/export`), a standalone, zero-dependency isomorphic document generation and templating library. It pairs naturally with `@pallattu/ingest` (data in) by handling structured document output (PDF and PPTX out), reusable brand templates, and corporate `.pptx` template filling in browsers and Node.js (`>= 18`). Any web application, Node.js backend, or Java 17+ service (via the `pallattu-export-java` companion) can adopt it independently without `@pallattu/deck`, while Pallattu Deck consumers can connect through a thin optional adapter.

## 1. Product Scope & Standalone Boundaries

Pallattu Export solves two core workflows around one versioned contract (`ExportDocument` v1):

1. **Instant export in Browser & Node.js:** Zero-dependency TypeScript generation of `.pptx` presentations (`@pallattu/export/pptx`), direct ISO 32000 `.pdf` files, print-ready HTML views (`@pallattu/export/pdf`), and structured/corporate template rendering (`renderExportTemplate()`, `fillPptxTemplate()`).
2. **Cross-runtime backend integration (`@pallattu/export/schema.json` & `pallattu-export-java`):** Pure Node.js services import `@pallattu/export/pptx` and `@pallattu/export/pdf` directly, while Java 17+ / Spring Boot services use the matching zero-dependency [`pallattu-export-java`](https://github.com/jacob-git/pallattu-export-java) modules sharing the same `ExportDocument` v1 schema.

Scheduling, retries, and artifact delivery (email, object storage, webhooks) remain intentionally owned by the consuming application's existing backend scheduler and messaging stack (Spring `@Scheduled`, Kubernetes CronJobs, BullMQ, S3, SES, etc.) rather than duplicating job infrastructure inside `@pallattu/export`.

### Two-Layer Architecture & Subpath Packaging

Consumers install one zero-dependency package (`@pallattu/export`, `"dependencies": {}`) and adopt only the bundle footprint they need:

- **Layer 1: Isomorphic Browser & Node Subpaths (`@pallattu/export`):** Zero third-party dependencies, zero external binaries, and zero imports from sibling `@pallattu/*` packages:
  - `@pallattu/export/pptx`: Instant OpenXML `.pptx` writer (`exportPptx`, `downloadPptx`) and `.pptx` corporate template filling (`inspectPptxTemplate`, `fillPptxTemplate`).
  - `@pallattu/export/pdf`: Instant ISO 32000 `.pdf` writer and print-ready HTML composer only.
  - `@pallattu/export`: Full client/isomorphic SDK (`ExportDocument` schema/validation, `renderExportTemplate()`, PPTX + PDF writers, structural `@pallattu/deck` adapter, `PallattuExport` UI, and `<pallattu-export>` Web Component).
  - `@pallattu/export/schema.json`: Draft 2020-12 JSON Schema for validating payloads across TypeScript and backend services.
- **Layer 2: Optional Pallattu Deck Adapter & Backend Companion:** Maps a `@pallattu/deck` configuration and live widget outputs (chart PNGs or SVGs from `exportPngDataUrl()` / `exportSvg()`, table rows, KPI summaries, active filters) into an `ExportDocument`, or pairs with `pallattu-export-java` for JVM backends. `@pallattu/export` itself has no knowledge of `@pallattu/deck`.

```text
                [ ExportDocument (v1 JSON) ]  <--- Optional @pallattu/deck Adapter
                              |                    (or renderExportTemplate / caller)
         +--------------------+--------------------+
         |                                         |
 Browser / Node.js (@pallattu/export)     Java / JVM Companion (pallattu-export-java)
 - /pptx (ZIP, writer & fillPptxTemplate) - Zero third-party runtime dependencies
 - /pdf  (ISO 32000 + Print HTML)         - ExportDocumentJson + ExportTemplateRenderer
 - renderExportTemplate()                 - PptxExporter, PptxTemplateFiller & PdfExporter
 - <pallattu-export> Web Component        - In-process Spring Boot REST & @Scheduled jobs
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
   - **Font scope:** Built-in standard PDF fonts cover basic Latin text with minimal bundle size. Use `buildExportPrintHtml()` when full system/CSS fonts (CJK, Arabic, Cyrillic) or right-to-left layout are needed for browser Print-to-PDF.

2. **Print-ready HTML/CSS composer:**
   - Generates a self-contained HTML fragment or print view using `@page` rules, `print-color-adjust: exact`, vector SVGs, and page-break controls for zero-server `window.print()` workflows where full browser CSS and font rendering are desired.

### Optional Embeddable Export UI (`<pallattu-export>`)

- Zero-dependency accessible Web Component wrapping instant client downloads and optional host-wired backend async callbacks (`onServerExport`).
- Lets users pick format (`pptx`, `pdf`, or `printHtml`), layout options (aspect ratio or paper size, orientation), and mode (`instant` or `server`), exposes progress and cancellation via `AbortController`, restores focus cleanly, and announces completion or errors through a polite `aria-live` region.

---

## 4. Isomorphic Server Usage & Template Engine

`@pallattu/export/pptx`, `@pallattu/export/pdf`, and `@pallattu/export` work identically in Node.js (`>= 18`) and modern browsers with zero runtime dependencies or external binaries.

### Templates, Corporate `.pptx` Filling & Host Workers

| Capability Area | Key Exports | Behavior |
| :--- | :--- | :--- |
| **Validation & JSON** | `createExportDocument()`, `validateExportDocument()`, `serializeExportDocument()`, `parseExportDocument()` | Enforces `ExportDocument` v1 rules, field paths, and credential checks across browser & server |
| **Templates (E8, Browser & Node)** | `renderExportTemplate()`, `fillPptxTemplate()`, `inspectPptxTemplate()` | Structured `ExportDocument` templates (`{{placeholders}}`, `when`, `repeatFor`) and existing `.pptx` filling, slide cloning/removal, and appending branded slides |
| **Direct Binary Writers** | `exportPptx()`, `exportPdf()`, `exportPdfAsync()`, `buildExportPrintHtml()` | Generates native `.pptx` and `.pdf` bytes or print-ready HTML directly in memory |

### Host-Owned Scheduling & Delivery

Recurring schedules, retries, and artifact delivery (S3, presigned URLs, email, webhooks) are handled directly by the host application's existing job/cron worker (Node.js using `@pallattu/export` or Java using `pallattu-export-java`). The worker fetches fresh authorized data for the tenant at runtime, invokes `exportPptx()` or `exportPdfAsync()`, and delivers the returned `ExportArtifact` (`bytes`, `mimeType`, `fileName`).

### Structured Templates & Corporate `.pptx` Template Filling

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
- **PDF:** Direct PDFs include document metadata (`Title`, `Lang`), outline bookmarks for sections, logical reading order, and non-empty alternative text for embedded figures.

### Cross-Platform Verification Matrix

Before releasing SDK or backend generator changes, test representative outputs (text, multi-page tables, KPI rows, high-DPI charts, dark/light themes) across:

- **PDF viewers:** macOS Preview, Linux Evince/Okular, Chromium/Edge, Firefox, and Safari.
- **PPTX viewers:** Microsoft PowerPoint (Windows and macOS), Apple Keynote (macOS), LibreOffice Impress (Linux and macOS), and Google Slides.
