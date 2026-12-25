/** Texterkennung mit Tesseract im Browser; Worker, Kern und Sprachdaten liegen im Build. */
import { createWorker, OEM } from 'tesseract.js';
import { suggest, type Line, type Suggestions } from './suggest';

/** Kleines WASM-Modul mit SIMD-Befehl. */
const SIMD = new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11]);

export async function recognize(image: HTMLCanvasElement, onProgress: (share: number) => void): Promise<Suggestions> {
  const base = new URL(`${import.meta.env.BASE_URL}vendor/tesseract/`, location.href).href;
  const core = WebAssembly.validate(SIMD) ? 'tesseract-core-simd-lstm.wasm.js' : 'tesseract-core-lstm.wasm.js';
  const worker = await createWorker('deu', OEM.LSTM_ONLY, {
    workerPath: `${base}worker.min.js`,
    corePath: base + core,
    langPath: base.replace(/\/$/, ''),
    workerBlobURL: false,
    logger: (m) => {
      if (m.status === 'recognizing text') onProgress(m.progress);
    },
  });
  try {
    const { data } = await worker.recognize(image, {}, { blocks: true });
    const lines: Line[] = (data.blocks ?? []).flatMap((b) =>
      b.paragraphs.flatMap((p) => p.lines.map((l) => ({ text: l.text.trim(), height: l.bbox.y1 - l.bbox.y0 }))),
    );
    return suggest(lines);
  } finally {
    await worker.terminate();
  }
}
