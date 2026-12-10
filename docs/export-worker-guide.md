# Scheduled & Batch Exports for Spring Boot, Python & Go Backends

When a Java (Spring Boot), Python, Go, or .NET backend needs to generate `.pdf` or `.pptx` files from a `@Scheduled` job, batch worker, or Kafka/RabbitMQ consumer with no browser open, run a small stateless Node.js sidecar powered by `@pallattu/export/node` behind a private internal endpoint.

Your backend keeps full ownership of schedules, retries, database queries, authentication, object storage (S3/GCS), and email delivery (`JavaMailSender`, SES, SendGrid). The sidecar owns document rendering (`exportPptx`, `fillPptxTemplate`, `renderDocumentToPdf`, `renderDocumentToPptx`, `convertPdfToPptx`).

## 1. JSON Schema Contract (`@pallattu/export/schema.json`)

`@pallattu/export` ships a formal Draft 2020-12 JSON Schema at:

```text
packages/export/schemas/export-document.v1.schema.json
```

In Node or build tooling, reference `@pallattu/export/schema.json` to generate strongly typed Java POJOs (`jsonschema2pojo`), Python Pydantic models (`datamodel-code-generator`), or Go structs, or validate payloads before posting to the worker.

---

## 2. Stateless Export Sidecar (`worker.mjs`)

Install `@pallattu/export` (plus `playwright` / Chromium for HTML/SVG rendering, and optional Poppler for external PDF-to-PPTX conversion) in a minimal service directory:

```js
// worker.mjs (Node.js >= 18)
import { createServer } from 'node:http';
import { timingSafeEqual } from 'node:crypto';
import { exportPptx, fillPptxTemplate } from '@pallattu/export/pptx';
import { exportPdfAsync } from '@pallattu/export/pdf';
import {
  convertPdfToPptx,
  createChromiumPool,
  createPopplerConversionEngine,
  renderDocumentToPdf,
  renderDocumentToPptx,
} from '@pallattu/export/node';

const PORT = Number(process.env.PORT ?? 8787);
const WORKER_TOKEN = process.env.EXPORT_WORKER_TOKEN ?? '';
const MAX_BODY_BYTES = 25 * 1024 * 1024;
const pool = createChromiumPool({ maxConcurrency: 2, recycleAfterJobs: 50 });

function authorized(req) {
  if (!WORKER_TOKEN) return true;
  const provided = String(req.headers['x-internal-token'] ?? '');
  const a = Buffer.from(provided);
  const b = Buffer.from(WORKER_TOKEN);
  return a.length === b.length && timingSafeEqual(a, b);
}

async function readBytes(req) {
  const chunks = [];
  let total = 0;
  for await (const chunk of req) {
    total += chunk.length;
    if (total > MAX_BODY_BYTES) throw Object.assign(new Error('Payload too large'), { status: 413 });
    chunks.push(chunk);
  }
  return new Uint8Array(Buffer.concat(chunks));
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', 'http://localhost');
  if (req.method === 'GET' && url.pathname === '/healthz') {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end('{"ok":true}');
    return;
  }
  if (!authorized(req)) {
    res.writeHead(401, { 'content-type': 'application/json' });
    res.end('{"error":"Unauthorized"}');
    return;
  }

  try {
    if (req.method === 'POST' && url.pathname === '/render') {
      const { format = 'pdf', engine = 'fast', document } = JSON.parse(new TextDecoder().decode(await readBytes(req)));
      let artifact;
      if (format === 'pptx') {
        artifact = engine === 'chromium' ? await renderDocumentToPptx(pool, document) : exportPptx(document);
      } else {
        artifact = engine === 'chromium' ? await renderDocumentToPdf(pool, document) : await exportPdfAsync(document);
      }
      res.writeHead(200, {
        'content-type': artifact.mimeType,
        'content-disposition': `attachment; filename="${artifact.fileName}"`,
        'x-export-pages': String(artifact.pageCount),
      });
      res.end(artifact.bytes);
      return;
    }

    if (req.method === 'POST' && url.pathname === '/convert-pdf-to-pptx') {
      const mode = url.searchParams.get('mode') === 'editable' ? 'editable' : 'visual';
      const pdfBytes = await readBytes(req);
      const result = await convertPdfToPptx(pdfBytes, { mode, engine: createPopplerConversionEngine() });
      res.writeHead(200, {
        'content-type': result.artifact.mimeType,
        'x-export-pages': String(result.artifact.pageCount),
      });
      res.end(result.artifact.bytes);
      return;
    }

    if (req.method === 'POST' && url.pathname === '/fill-pptx-template') {
      const { templateBase64, options } = JSON.parse(new TextDecoder().decode(await readBytes(req)));
      const artifact = await fillPptxTemplate(new Uint8Array(Buffer.from(templateBase64, 'base64')), options);
      res.writeHead(200, { 'content-type': artifact.mimeType, 'x-export-pages': String(artifact.pageCount) });
      res.end(artifact.bytes);
      return;
    }

    res.writeHead(404).end();
  } catch (err) {
    const status = err?.status ?? (err?.code === 'INVALID_PDF' ? 400 : 500);
    res.writeHead(status, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ code: err?.code ?? 'EXPORT_ERROR', message: err?.message ?? 'Failed' }));
  }
});

server.listen(PORT, '0.0.0.0');
process.on('SIGTERM', async () => {
  server.close();
  await pool.close();
  process.exit(0);
});
```

---

## 3. Container Packaging (`Dockerfile` & Compose)

```dockerfile
# Based on Microsoft's official Playwright image so Chromium fonts and system libraries are preinstalled
FROM mcr.microsoft.com/playwright:v1.52.0-noble

# Optional: include poppler-utils only if you run /convert-pdf-to-pptx
RUN apt-get update && apt-get install -y --no-install-recommends poppler-utils && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY package.json package-lock.json worker.mjs ./
RUN npm ci --omit=dev

EXPOSE 8787
CMD ["node", "worker.mjs"]
```

```yaml
# docker-compose.yml (keep export-worker on internal network only)
services:
  app:
    build: ./spring-boot-app
    environment:
      EXPORT_WORKER_URL: http://export-worker:8787
      EXPORT_WORKER_TOKEN: ${EXPORT_WORKER_TOKEN}
    depends_on:
      - export-worker

  export-worker:
    build: ./export-worker
    environment:
      EXPORT_WORKER_TOKEN: ${EXPORT_WORKER_TOKEN}
    read_only: true
    tmpfs:
      - /tmp
```

---

## 4. Spring Boot `@Scheduled` & Batch Example (Java 17+)

Spring Boot owns the cron schedule, database query, tenant authorization, and email/S3 delivery, calling `export-worker` over the private internal network with `RestClient`:

```java
@Service
public class WeeklyReportScheduler {

  private final RestClient workerClient;
  private final CustomerMetricsRepository metricsRepo;
  private final MailDeliveryService mailService;

  public WeeklyReportScheduler(
      @Value("${export.worker.url}") String workerUrl,
      @Value("${export.worker.token}") String workerToken,
      CustomerMetricsRepository metricsRepo,
      MailDeliveryService mailService) {
    this.workerClient = RestClient.builder()
        .baseUrl(workerUrl)
        .defaultHeader("X-Internal-Token", workerToken)
        .build();
    this.metricsRepo = metricsRepo;
    this.mailService = mailService;
  }

  // Runs every Monday at 08:00 UTC using Spring's built-in scheduler or ShedLock/Quartz
  @Scheduled(cron = "0 0 8 * * MON", zone = "UTC")
  public void sendWeeklyExecutivePacks() {
    for (TenantSchedule schedule : metricsRepo.findActiveWeeklySchedules()) {
      // 1. Fetch fresh data under tenant-scoped repository permissions
      var rows = metricsRepo.findRegionalRevenue(schedule.tenantId());

      // 2. Build ExportDocument v1 payload (matches @pallattu/export/schema.json)
      Map<String, Object> doc = Map.of(
          "version", 1,
          "title", schedule.tenantName() + " Weekly Executive Pack",
          "page", Map.of("pdfSize", "letter", "slideAspect", "16:9", "showPageNumbers", true),
          "sections", List.of(Map.of(
              "title", "Regional Performance",
              "blocks", List.of(
                  Map.of(
                      "type", "table",
                      "columns", List.of(
                          Map.of("key", "region", "label", "Region"),
                          Map.of("key", "revenue", "label", "Revenue", "align", "right", "format", "currency")),
                      "rows", rows)))));

      // 3. Generate binary PDF or PPTX in the stateless worker
      byte[] pdfBytes = workerClient.post()
          .uri("/render")
          .contentType(MediaType.APPLICATION_JSON)
          .body(Map.of("format", schedule.format(), "engine", "chromium", "document", doc))
          .retrieve()
          .body(byte[].class);

      // 4. Deliver via Spring Boot's existing JavaMailSender / SES / S3 client
      mailService.sendAttachment(schedule.recipientEmail(), "weekly-report.pdf", pdfBytes);
    }
  }
}
```

---

## 5. Python & Go Quick Snippets

```python
# Python worker (Celery / APScheduler / Cron) with httpx
import os, httpx

res = httpx.post(
    f"{os.environ['EXPORT_WORKER_URL']}/render",
    headers={"X-Internal-Token": os.environ["EXPORT_WORKER_TOKEN"]},
    json={"format": "pptx", "engine": "fast", "document": export_doc},
    timeout=30.0,
)
res.raise_for_status()
pptx_bytes = res.content
```

```go
// Go scheduled job with net/http
payload, _ := json.Marshal(map[string]any{"format": "pdf", "engine": "chromium", "document": exportDoc})
req, _ := http.NewRequest("POST", workerURL+"/render", bytes.NewReader(payload))
req.Header.Set("Content-Type", "application/json")
req.Header.Set("X-Internal-Token", workerToken)
resp, err := httpClient.Do(req)
```

---

## 6. Production Security Checklist

1. **Private networking only:** Never expose `export-worker` directly to the public internet. Keep it on a private VPC/Kubernetes service and verify `X-Internal-Token` (or mTLS).
2. **Keep credentials out of `ExportDocument`:** Never include API tokens, cookies, or database strings inside exported document JSON. Fetch tenant data in your backend service before calling `/render`.
3. **Cap worker memory & concurrency:** Keep `maxConcurrency` sized to available container RAM (typically 2 to 4 Chromium contexts per 2 GB RAM) and leave `recycleAfterJobs` enabled.
