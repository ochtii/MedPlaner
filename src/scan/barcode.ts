/** Barcodes lesen mit ZXing (WASM, liegt im Build). */
import { prepareZXingModule, readBarcodes } from 'zxing-wasm/reader';
import { productCode } from './product-code';

prepareZXingModule({
  overrides: {
    locateFile: (path: string, prefix: string) =>
      path.endsWith('.wasm') ? `${import.meta.env.BASE_URL}vendor/${path}` : prefix + path,
  },
});

export type DecodeResult = { found: false } | { found: true; code: string | null };

export async function decode(image: ImageData): Promise<DecodeResult> {
  const results = await readBarcodes(image, {
    formats: ['EAN13', 'Code39', 'Code128', 'DataMatrix'],
    tryHarder: true,
    textMode: 'Plain',
    maxNumberOfSymbols: 4,
  });
  const valid = results.filter((r) => r.isValid);
  if (!valid.length) return { found: false };
  for (const r of valid) {
    const code = productCode({ format: r.format, text: r.text, gs1: r.contentType === 'GS1' });
    if (code) return { found: true, code };
  }
  return { found: true, code: null };
}
