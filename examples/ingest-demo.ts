import {
  PallattuIngest,
  autoMapColumns,
  exportFailedRowsCsv,
  parseDelimitedText,
  registerPallattuIngestElement,
  validateIngestRows,
  type IngestSchema,
  type PallattuIngestElement,
} from '@pallattu/ingest';

let initialized = false;

const ORDERS_SCHEMA: IngestSchema = {
  fields: [
    { key: 'orderId', label: 'Order ID', type: 'string', required: true, unique: true, aliases: ['Order #', 'ID'] },
    { key: 'customer', label: 'Customer', type: 'string', required: true, aliases: ['Client', 'Account'] },
    {
      key: 'region',
      label: 'Region',
      type: 'enum',
      required: true,
      enumValues: ['North', 'South', 'East', 'West'],
      caseInsensitiveEnum: true,
    },
    { key: 'amount', label: 'Amount', type: 'number', required: true, min: 0, aliases: ['Total ($)', 'Price'] },
    { key: 'orderDate', label: 'Order Date', type: 'date', required: true, aliases: ['Date'] },
    { key: 'expedited', label: 'Expedited', type: 'boolean', aliases: ['Rush'] },
  ],
};

const SAMPLE_DIRTY_CSV = [
  'Order #,Client,Region,Total ($),Date,Rush',
  'ORD-1001,Acme Logistics,North,"$1,250.50",2026-01-12,yes',
  'ORD-1002,Northwind Retail,east,-25,2026-01-14,no',
  'ORD-1003,Contoso Labs,South,840.00,2026-02-30,true',
  'ORD-1002,Fabrikam Supply,West,420.00,2026-01-19,false',
  'ORD-1004,Tailspin Toys,North,195.00,2026-01-22,1',
].join('\n');

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc ^= bytes[i]!;
    for (let j = 0; j < 8; j++) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function createStoredZip(files: Array<{ name: string; content: string }>): Uint8Array {
  const enc = new TextEncoder();
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  for (const file of files) {
    const nameBytes = enc.encode(file.name);
    const data = enc.encode(file.content);
    const crc = crc32(data);

    const local = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(8, 0, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, data.length, true);
    lv.setUint32(22, data.length, true);
    lv.setUint16(26, nameBytes.length, true);
    local.set(nameBytes, 30);
    localParts.push(local, data);

    const central = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(central.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(10, 0, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, data.length, true);
    cv.setUint32(24, data.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint32(42, offset, true);
    central.set(nameBytes, 46);
    centralParts.push(central);

    offset += local.length + data.length;
  }

  const centralSize = centralParts.reduce((s, p) => s + p.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);

  const out = new Uint8Array(offset + centralSize + eocd.length);
  let pos = 0;
  for (const part of localParts) {
    out.set(part, pos);
    pos += part.length;
  }
  for (const part of centralParts) {
    out.set(part, pos);
    pos += part.length;
  }
  out.set(eocd, pos);
  return out;
}

function buildSampleMultiSheetXlsx(): Uint8Array {
  const workbookXml = `<?xml version="1.0" encoding="UTF-8"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
    <sheet name="Summary" sheetId="1" r:id="rId1"/>
    <sheet name="Orders" sheetId="2" r:id="rId2"/>
  </sheets>
</workbook>`;
  const relsXml = `<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/>
</Relationships>`;
  const sheet1Xml = `<?xml version="1.0" encoding="UTF-8"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>
  <row r="1"><c r="A1" t="inlineStr"><is><t>Quarter</t></is></c><c r="B1" t="inlineStr"><is><t>Notes</t></is></c></row>
  <row r="2"><c r="A2" t="inlineStr"><is><t>Q1 2026</t></is></c><c r="B2" t="inlineStr"><is><t>Select the Orders sheet above</t></is></c></row>
</sheetData></worksheet>`;
  const sheet2Xml = `<?xml version="1.0" encoding="UTF-8"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>
  <row r="1">
    <c r="A1" t="inlineStr"><is><t>Order #</t></is></c>
    <c r="B1" t="inlineStr"><is><t>Client</t></is></c>
    <c r="C1" t="inlineStr"><is><t>Region</t></is></c>
    <c r="D1" t="inlineStr"><is><t>Total ($)</t></is></c>
    <c r="E1" t="inlineStr"><is><t>Date</t></is></c>
    <c r="F1" t="inlineStr"><is><t>Rush</t></is></c>
  </row>
  <row r="2">
    <c r="A2" t="inlineStr"><is><t>ORD-2001</t></is></c>
    <c r="B2" t="inlineStr"><is><t>Alpine Freight</t></is></c>
    <c r="C2" t="inlineStr"><is><t>West</t></is></c>
    <c r="D2"><v>680.5</v></c>
    <c r="E2" t="inlineStr"><is><t>2026-02-04</t></is></c>
    <c r="F2" t="b"><v>1</v></c>
  </row>
</sheetData></worksheet>`;

  return createStoredZip([
    { name: 'xl/workbook.xml', content: workbookXml },
    { name: 'xl/_rels/workbook.xml.rels', content: relsXml },
    { name: 'xl/worksheets/sheet1.xml', content: sheet1Xml },
    { name: 'xl/worksheets/sheet2.xml', content: sheet2Xml },
  ]);
}

function initWizardCard(): void {
  const host = document.getElementById('standalone-ingest-wizard');
  if (!host) return;

  host.innerHTML = `
    <div class="transport-sim" style="gap:12px;">
      <div class="transport-sim-toolbar">
        <button id="btn-ingest-sample-csv" class="demo-btn demo-btn-primary" type="button">Load Sample Dirty CSV</button>
        <button id="btn-ingest-sample-xlsx" class="demo-btn" type="button">Load Multi-Sheet XLSX</button>
        <label style="display:inline-flex;align-items:center;gap:6px;font-size:12px;">
          <input id="chk-ingest-sim-reject" type="checkbox" checked />
          Simulate server rejection on first commit
        </label>
      </div>
      <div id="ingest-wizard-status" class="transport-sim-summary" role="status" aria-live="polite">
        Upload or paste a spreadsheet, or load a sample CSV / multi-sheet XLSX above.
      </div>
      <div id="ingest-wizard-mount"></div>
    </div>
  `;

  const statusEl = document.getElementById('ingest-wizard-status')!;
  const simCheck = document.getElementById('chk-ingest-sim-reject') as HTMLInputElement;
  let rejectedOnce = false;

  const wizard = new PallattuIngest(document.getElementById('ingest-wizard-mount')!, {
    schema: ORDERS_SCHEMA,
    batchSize: 2,
    onStepChange: (step) => {
      statusEl.textContent = `Wizard step: ${step}`;
    },
    onParse: (table) => {
      rejectedOnce = false;
      statusEl.textContent = `Parsed ${table.rows.length} rows (${table.format.toUpperCase()}${table.sheetName ? `, sheet "${table.sheetName}"` : ''}).`;
    },
    onCommit: async ({ rows, rowIndexes }) => {
      if (simCheck.checked && !rejectedOnce) {
        const idx = rows.findIndex((r) => String(r.orderId) === 'ORD-1003');
        if (idx >= 0) {
          rejectedOnce = true;
          const targetRow = rowIndexes[idx]!;
          const accepted = rowIndexes.filter((n) => n !== targetRow);
          return {
            acceptedRowIndexes: accepted,
            rejectedRows: { [targetRow]: 'Credit hold on account (clear and retry)' },
          };
        }
      }
      return { acceptedRowIndexes: rowIndexes };
    },
    onComplete: (result) => {
      const rejected = Object.keys(result.rejectedRows).length;
      statusEl.textContent = `Commit finished: ${result.acceptedRowIndexes.length} accepted, ${rejected} rejected.`;
    },
  });

  document.getElementById('btn-ingest-sample-csv')?.addEventListener('click', () => {
    void wizard.loadText(SAMPLE_DIRTY_CSV, { fileName: 'dirty-orders.csv' });
  });

  document.getElementById('btn-ingest-sample-xlsx')?.addEventListener('click', () => {
    void wizard.loadSource(buildSampleMultiSheetXlsx(), { fileName: 'q1-orders.xlsx' });
  });
}

function initHeadlessCard(): void {
  const host = document.getElementById('standalone-ingest-headless');
  if (!host) return;

  host.innerHTML = `
    <div class="transport-sim">
      <div class="transport-sim-toolbar">
        <button id="btn-ingest-headless-run" class="demo-btn demo-btn-primary" type="button">Run Headless Parse + Validate + Error CSV</button>
      </div>
      <div id="ingest-headless-summary" class="transport-sim-summary" role="status" aria-live="polite">
        Run parseDelimitedText -> autoMapColumns -> validateIngestRows -> exportFailedRowsCsv.
      </div>
      <pre id="ingest-headless-log" class="transport-sim-log" aria-label="Headless ingest output"></pre>
    </div>
  `;

  const summaryEl = document.getElementById('ingest-headless-summary')!;
  const logEl = document.getElementById('ingest-headless-log')!;

  document.getElementById('btn-ingest-headless-run')?.addEventListener('click', async () => {
    const csvWithFormula = [
      SAMPLE_DIRTY_CSV,
      'ORD-1005,=cmd|"/c calc"!A0,North,bad-amount,2026-01-25,no',
    ].join('\n');
    const table = parseDelimitedText(csvWithFormula);
    const mapping = autoMapColumns(table.headers, ORDERS_SCHEMA);
    const validation = await validateIngestRows(table, mapping, ORDERS_SCHEMA);
    const failedCsv = exportFailedRowsCsv(validation);

    summaryEl.textContent = `Valid: ${validation.validCount} | Invalid: ${validation.invalidCount} | Failed CSV generated with formula escaping.`;
    logEl.textContent = [
      'Mappings:',
      ...mapping.entries.map((e) => `  ${e.sourceHeader} -> ${e.targetKey ?? '(ignored)'} [${e.confidence}]`),
      '',
      'Failed Rows CSV (_row_number, _import_errors, escapeFormulas: true):',
      failedCsv,
    ].join('\n');
  });
}

function initWebComponentCard(): void {
  const host = document.getElementById('standalone-ingest-wc');
  if (!host) return;

  registerPallattuIngestElement();
  host.innerHTML = `
    <div class="transport-sim" style="gap:10px;">
      <div class="transport-sim-toolbar">
        <button id="btn-ingest-wc-load" class="demo-btn demo-btn-primary" type="button">Load CSV into Element</button>
        <button id="btn-ingest-wc-theme" class="demo-btn" type="button">Toggle Element Dark Theme</button>
        <button id="btn-ingest-wc-dir" class="demo-btn" type="button">Toggle RTL</button>
      </div>
      <div id="ingest-wc-log" class="transport-sim-summary" role="status" aria-live="polite">
        Listening for pi-step-change, pi-parse, pi-validation-change, and pi-complete events.
      </div>
      <pallattu-ingest id="demo-ingest-wc" theme="light" dir="ltr" batch-size="50">
        <script type="application/json">${JSON.stringify({ schema: ORDERS_SCHEMA })}</script>
      </pallattu-ingest>
    </div>
  `;

  const el = document.getElementById('demo-ingest-wc') as PallattuIngestElement | null;
  const logEl = document.getElementById('ingest-wc-log')!;
  if (!el) return;

  for (const evName of ['pi-step-change', 'pi-parse', 'pi-complete']) {
    el.addEventListener(evName, (ev) => {
      const detail = (ev as CustomEvent).detail;
      logEl.textContent = `Event "${evName}": ${JSON.stringify(detail).slice(0, 120)}`;
    });
  }

  document.getElementById('btn-ingest-wc-load')?.addEventListener('click', () => {
    void el.ingest?.loadText(SAMPLE_DIRTY_CSV, { fileName: 'wc-orders.csv' });
  });
  document.getElementById('btn-ingest-wc-theme')?.addEventListener('click', () => {
    const next = el.getAttribute('theme') === 'dark' ? 'light' : 'dark';
    el.setAttribute('theme', next);
  });
  document.getElementById('btn-ingest-wc-dir')?.addEventListener('click', () => {
    const next = el.getAttribute('dir') === 'rtl' ? 'ltr' : 'rtl';
    el.setAttribute('dir', next);
  });
}

export function initStandaloneIngest(): void {
  if (initialized) return;
  initialized = true;
  initWizardCard();
  initHeadlessCard();
  initWebComponentCard();
}
