// Erfundene Testbilder: Barcodes und eine Packung mit Text (Ergebnis ist eingecheckt).
import { chromium } from '@playwright/test';
import { prepareZXingModule, writeBarcode } from 'zxing-wasm/writer';
import { readFileSync, writeFileSync } from 'node:fs';

prepareZXingModule({ overrides: { wasmBinary: readFileSync('node_modules/zxing-wasm/dist/writer/zxing_writer.wasm') } });
const out = 'tests/fixtures';
const codes = [
  ['ean13', '9001234567896', { format: 'EAN13' }],
  ['code39', 'TEST-123', { format: 'Code39' }],
  ['code128', 'MED4711', { format: 'Code128' }],
  ['datamatrix', '(01)09001234567896(17)301231(10)CH1(21)SERIE999', { format: 'DataMatrix', options: 'gs1' }],
];
for (const [name, text, options] of codes) {
  const result = await writeBarcode(text, { ...options, scale: 4, addQuietZones: true });
  if (result.error) throw new Error(`${name}: ${result.error}`);
  writeFileSync(`${out}/${name}.png`, Buffer.from(await result.image.arrayBuffer()));
}

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 900, height: 560 } });
await page.setContent(`<body style="margin:0;padding:60px;font-family:Arial,sans-serif;background:#fff;color:#000">
  <div style="font-size:96px;font-weight:bold">Testamol</div>
  <div style="font-size:64px;margin-top:30px">500 mg</div>
  <div style="font-size:36px;margin-top:40px">30 Filmtabletten</div>
  <div style="font-size:24px;margin-top:30px">Erfundenes Testpräparat</div></body>`);
await page.screenshot({ path: `${out}/packung.png` });
await browser.close();
