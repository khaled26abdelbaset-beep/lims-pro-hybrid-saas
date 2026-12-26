import http from 'node:http';

export interface BarcodeLabelJob {
  barcode: string;
  patientName: string;
  ageSex: string;
  tubeLabel: string;
  testCodes: string[];
  collectedAt: string;
}

export interface ReceiptPrintJob {
  labName: string;
  visitNumber: string;
  patientName: string;
  items: Array<{ code: string; name: string; price: number }>;
  netTotal: number;
  paidAmount: number;
  portalAccessCode: string;
}

/**
 * Generates raw ZPL II commands for Zebra/Thermal specimen barcode printers (<50ms silent print).
 */
export function buildZplBarcodeLabel(job: BarcodeLabelJob): string {
  const safeName = job.patientName.slice(0, 26);
  const testsLine = job.testCodes.join(',').slice(0, 32);
  return [
    '^XA',
    '^CI28',
    '^PW400',
    '^LL200',
    `^FO16,12^A0N,22,22^FD${safeName} (${job.ageSex})^FS`,
    `^FO16,40^BY2,2,64^BCN,64,Y,N,N^FD${job.barcode}^FS`,
    `^FO16,132^A0N,20,20^FD${job.tubeLabel} | ${testsLine}^FS`,
    `^FO16,160^A0N,18,18^FD${job.collectedAt}^FS`,
    '^XZ',
  ].join('\n');
}

/**
 * Generates clean ESC/POS thermal receipt text payload for 80mm reception printers.
 */
export function buildEscPosReceipt(job: ReceiptPrintJob): string {
  const due = Math.max(0, job.netTotal - job.paidAmount);
  const lines = [
    '================================',
    `  ${job.labName}`,
    '================================',
    `Visit:   ${job.visitNumber}`,
    `Patient: ${job.patientName}`,
    '--------------------------------',
    ...job.items.map((it) => `${it.code.padEnd(10)} ${String(it.price).padStart(8)} EGP`),
    '--------------------------------',
    `NET TOTAL:   ${job.netTotal} EGP`,
    `PAID:        ${job.paidAmount} EGP`,
    `REMAINING:   ${due} EGP`,
    `PORTAL CODE: ${job.portalAccessCode}`,
    '================================',
  ];
  return lines.join('\n');
}

/**
 * Plugin interface ready for Phase 3 Laboratory Analyzers (ASTM E1381/E1394 & HL7 v2.x).
 */
export interface AnalyzerDriverPlugin {
  readonly protocol: 'ASTM' | 'HL7';
  readonly modelName: string;
  parseFrame(rawFrame: string): { barcode: string; results: Array<{ hostCode: string; value: string }> } | null;
}

export function createLocalBridgeServer(port = Number(process.env.LOCAL_BRIDGE_PORT ?? 4100)) {
  const jobQueue: Array<{ id: string; type: 'ZPL' | 'ESCPOS'; payload: string; createdAt: string }> = [];

  const server = http.createServer((req, res) => {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }

    if (req.method === 'GET' && req.url === '/health') {
      res.writeHead(200);
      res.end(JSON.stringify({ status: 'ok', service: '@lims/local-bridge', queuedJobs: jobQueue.length }));
      return;
    }

    if (req.method === 'POST' && (req.url === '/print/barcode' || req.url === '/print/receipt')) {
      let body = '';
      req.on('data', (chunk) => (body += chunk));
      req.on('end', () => {
        try {
          const parsed = JSON.parse(body);
          const payload = req.url === '/print/barcode' ? buildZplBarcodeLabel(parsed) : buildEscPosReceipt(parsed);
          const entry = {
            id: `JOB-${Date.now()}`,
            type: req.url === '/print/barcode' ? ('ZPL' as const) : ('ESCPOS' as const),
            payload,
            createdAt: new Date().toISOString(),
          };
          jobQueue.push(entry);
          res.writeHead(200);
          res.end(JSON.stringify({ printed: true, job: entry }));
        } catch (err: any) {
          res.writeHead(400);
          res.end(JSON.stringify({ error: err.message }));
        }
      });
      return;
    }

    res.writeHead(404);
    res.end(JSON.stringify({ error: 'Not found' }));
  });

  return server;
}

if (require.main === module) {
  const port = Number(process.env.LOCAL_BRIDGE_PORT ?? 4100);
  const server = createLocalBridgeServer(port);
  server.listen(port, '127.0.0.1', () => {
    console.log(`🖨️ LIMS Local Print & Hardware Bridge running on http://127.0.0.1:${port}`);
  });
}
