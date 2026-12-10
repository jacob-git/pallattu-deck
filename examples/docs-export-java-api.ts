import type { DocPage } from './docs-types.js';

export const EXPORT_JAVA_API_PAGES: DocPage[] = [
  {
    id: 'export-java-api',
    title: 'Java / JVM Companion (pallattu-export-java)',
    category: 'API Reference',
    parentTitle: 'Export API',
    summary:
      'Zero-dependency Java 17+ multi-module companion sharing the ExportDocument v1 schema for direct .pptx, .pdf, print HTML, corporate .pptx templates, JSON serialization, and scheduled Spring Boot jobs.',
    keywords: [
      'java',
      'jvm',
      'maven',
      'gradle',
      'spring boot',
      'scheduled',
      'pallattu-export-core',
      'pallattu-pptx',
      'pallattu-pdf',
      'ExportDocumentJson',
      'ExportTemplateRenderer',
      'PptxExporter',
      'PptxTemplateFiller',
      'PdfExporter',
      'javadoc',
    ],
    sections: [
      {
        id: 'java-install',
        heading: 'Maven & Gradle Setup (Zero Third-Party Runtime Dependencies)',
        paragraphs: [
          'The Java / JVM libraries live in https://github.com/jacob-git/pallattu-export-java (JDK 17+) and share the exact ExportDocument v1 contract used by @pallattu/export. Every published module keeps zero third-party runtime dependencies.',
          'Adopt only the module you need. Standard Maven artifacts work natively in both Maven and Gradle (Kotlin DSL and Groovy DSL) with no separate Gradle build required. Full aggregated Javadocs are published at https://jacob-git.github.io/pallattu-export-java/.',
        ],
        codeTabs: [
          {
            label: 'Maven (pom.xml)',
            language: 'xml',
            content: `<!-- Core + PPTX only (zero third-party runtime dependencies) -->
<dependency>
  <groupId>dev.pallattu</groupId>
  <artifactId>pallattu-pptx</artifactId>
  <version>0.1.0-SNAPSHOT</version>
</dependency>

<!-- Core + PDF only (zero third-party runtime dependencies) -->
<dependency>
  <groupId>dev.pallattu</groupId>
  <artifactId>pallattu-pdf</artifactId>
  <version>0.1.0-SNAPSHOT</version>
</dependency>`,
          },
          {
            label: 'Gradle (Kotlin DSL)',
            language: 'kotlin',
            content: `repositories {
  mavenCentral()
  // mavenLocal() // Uncomment when testing local ./mvnw install builds
}

dependencies {
  implementation("dev.pallattu:pallattu-pptx:0.1.0-SNAPSHOT")
  implementation("dev.pallattu:pallattu-pdf:0.1.0-SNAPSHOT")
}`,
          },
          {
            label: 'Gradle (Groovy DSL)',
            language: 'groovy',
            content: `repositories {
  mavenCentral()
  // mavenLocal() // Uncomment when testing local ./mvnw install builds
}

dependencies {
  implementation 'dev.pallattu:pallattu-pptx:0.1.0-SNAPSHOT'
  implementation 'dev.pallattu:pallattu-pdf:0.1.0-SNAPSHOT'
}`,
          },
        ],
        table: {
          headers: ['Module', 'Artifact (dev.pallattu)', 'Runtime Dependencies', 'Purpose'],
          rows: [
            [
              'pallattu-export-core',
              'dev.pallattu:pallattu-export-core',
              'Zero',
              'ExportDocument v1 Java records, validator, credential guard, ExportDocumentJson, and ExportTemplateRenderer',
            ],
            [
              'pallattu-pptx',
              'dev.pallattu:pallattu-pptx',
              'Zero (core only)',
              'Direct ECMA-376 OpenXML .pptx generation and existing corporate .pptx template filling',
            ],
            [
              'pallattu-pdf',
              'dev.pallattu:pallattu-pdf',
              'Zero (core only)',
              'Direct ISO 32000 .pdf generation and accessible @page print HTML composition',
            ],
          ],
        },
      },
      {
        id: 'java-quickstart',
        heading: 'Direct Generation, Templates & Spring Boot',
        paragraphs: [
          'Generate .pptx and .pdf artifacts directly in Java, deserialize ExportDocument v1 payloads from @pallattu/export without any JSON library dependency, fill existing corporate .pptx templates, or wire into Spring Boot endpoints and @Scheduled batch jobs.',
        ],
        codeTabs: [
          {
            label: 'PPTX & PDF',
            language: 'java',
            content: `import dev.pallattu.export.core.*;
import dev.pallattu.export.pdf.*;
import dev.pallattu.export.pptx.*;
import java.util.List;
import java.util.Map;

ExportDocument doc = ExportDocument.builder("Quarterly Revenue Summary")
    .subtitle("Q4 Operating Review")
    .page(new ExportPageSettings("letter", "landscape", "16:9", null, true, true, null, "Confidential"))
    .sections(List.of(
        ExportSection.of("Executive Highlights", List.of(
            new ExportBlock.KpiRowBlock(List.of(
                new ExportBlock.KpiItem("Net Revenue", "$4.2M", "+14%", "positive"))),
            new ExportBlock.TableBlock(
                "Regional Breakdown",
                List.of(
                    ExportBlock.TableColumn.of("region", "Region", "left", "text"),
                    ExportBlock.TableColumn.of("revenue", "Revenue", "right", "currency")),
                List.of(Map.of("region", "North America", "revenue", 2400000)),
                null)))))
    .build();

ExportArtifact pptx = PptxExporter.export(doc);
ExportArtifact pdf = PdfExporter.export(doc);
String printHtml = PdfExporter.buildPrintHtml(doc);`,
          },
          {
            label: 'JSON & Templates',
            language: 'java',
            content: `// Parse ExportDocument v1 JSON produced by @pallattu/export with zero JSON library dependencies
ExportDocument parsed = ExportDocumentJson.parseOrThrow(requestBodyJson);
ExportArtifact pdfFromJson = PdfExporter.export(parsed);

// Render a structured JSON template with {{placeholders}}, when, repeatFor, and rowsBinding
ExportDocument rendered = ExportTemplateRenderer.renderFromJson(templateJson, Map.of(
    "reportTitle", "Weekly Operating Digest",
    "rows", queryWeeklyMetrics()
));
ExportArtifact weeklyPptx = PptxExporter.export(rendered);`,
          },
          {
            label: 'Corporate .pptx Template',
            language: 'java',
            content: `byte[] templateBytes = Files.readAllBytes(Path.of("company-template.pptx"));
var info = PptxTemplateFiller.inspect(templateBytes);

ExportArtifact filled = PptxTemplateFiller.fill(templateBytes, new PptxTemplateFiller.FillOptions(
    Map.of("client", Map.of("name", "Northwind Traders")),
    null, null, null, null,
    List.of(new PptxTemplateFiller.AppendSlide(
        ExportSection.of("Next Steps", List.of(ExportBlock.TextBlock.bullets(List.of("Approve Q1 budget")))),
        null, null
    )),
    "empty", null, "Northwind Q4 Deck", "Analytics Team", "northwind-q4.pptx", null
));`,
          },
          {
            label: 'Spring Boot REST & @Scheduled',
            language: 'java',
            content: `@RestController
@RequestMapping("/api/exports")
public class ReportExportController {
  @PostMapping("/pdf")
  public ResponseEntity<byte[]> exportPdf(@RequestBody String exportDocumentJson) {
    ExportDocument doc = ExportDocumentJson.parseOrThrow(exportDocumentJson);
    ExportArtifact pdf = PdfExporter.export(doc);
    return ResponseEntity.ok()
        .contentType(MediaType.APPLICATION_PDF)
        .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\\"" + pdf.fileName() + "\\"")
        .body(pdf.bytes());
  }
}

@Scheduled(cron = "0 0 6 * * MON")
public void generateMondayExecutivePack() {
  ExportDocument doc = ExportTemplateRenderer.renderFromJson(loadTemplate(), loadWeeklyData());
  deliverReports(PdfExporter.export(doc), PptxExporter.export(doc));
}`,
          },
        ],
      },
      {
        id: 'java-api-table',
        heading: 'Core Public Java API',
        table: {
          headers: ['Symbol', 'Module', 'Purpose'],
          rows: [
            ['ExportDocument.builder(title)', 'pallattu-export-core', 'Constructs immutable ExportDocument v1 records across all 9 block types'],
            ['ExportDocumentValidator.validate / assertValid', 'pallattu-export-core', 'Validates schema constraints, duplicate column keys, and credential absence'],
            ['ExportDocumentJson.serialize / parse / parseOrThrow / parseTemplate', 'pallattu-export-core', 'Pure-JDK RFC 8259 JSON serialization, schema parsing, and template parsing'],
            ['ExportTemplateRenderer.render / renderFromJson', 'pallattu-export-core', 'Evaluates {{placeholders}}, when, repeatFor, and collection bindings into ExportDocument'],
            ['PptxExporter.export', 'pallattu-pptx', 'Writes native OOXML .pptx slides with KPIs, paginated <a:tbl> tables, media, and notes'],
            ['PptxTemplateFiller.inspect / fill', 'pallattu-pptx', 'Fills uploaded corporate .pptx templates (run tokens, tables, images, appended slides)'],
            ['PdfExporter.export / buildPrintHtml', 'pallattu-pdf', 'Generates ISO 32000 .pdf bytes with /Outlines & /SMask or accessible @page print HTML'],
          ],
        },
      },
    ],
  },
];
