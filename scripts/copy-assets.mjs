// Kopiert Erkennungsdaten und WASM aus node_modules nach public/vendor (nicht im Repo).
import { copyFileSync, mkdirSync, rmSync } from 'node:fs';

const out = 'public/vendor';
rmSync(out, { recursive: true, force: true });
mkdirSync(`${out}/tesseract`, { recursive: true });
const copy = (from, to) => copyFileSync(`node_modules/${from}`, `${out}/${to}`);

copy('zxing-wasm/dist/reader/zxing_reader.wasm', 'zxing_reader.wasm');
copy('tesseract.js/dist/worker.min.js', 'tesseract/worker.min.js');
copy('tesseract.js-core/tesseract-core-lstm.wasm.js', 'tesseract/tesseract-core-lstm.wasm.js');
copy('tesseract.js-core/tesseract-core-simd-lstm.wasm.js', 'tesseract/tesseract-core-simd-lstm.wasm.js');
copy('@tesseract.js-data/deu/4.0.0_best_int/deu.traineddata.gz', 'tesseract/deu.traineddata.gz');
