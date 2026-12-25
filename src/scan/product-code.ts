/** Aus einem gelesenen Code nur die Produktnummer gewinnen, nie Serien- oder Chargennummern. */
const GS = '\x1d';

/** AI -> feste Länge; 0 = variabel bis zum Trennzeichen. */
const AIS: [string, number][] = [
  ['00', 18], ['01', 14], ['02', 14], ['11', 6], ['13', 6], ['15', 6], ['17', 6], ['20', 2],
  ['10', 0], ['21', 0], ['22', 0], ['30', 0], ['37', 0], ['240', 0], ['710', 0], ['711', 0], ['714', 0],
];

/** GTIN-14 mit führender 0 entspricht der EAN-13 auf der Packung. */
export const normalizeCode = (code: string): string => {
  const c = code.trim();
  return /^0\d{13}$/.test(c) ? c.slice(1) : c;
};

function gtinFromGs1(text: string): string | null {
  const hri = /\(01\)(\d{14})/.exec(text);
  if (hri) return hri[1]!;
  let rest = text;
  while (rest) {
    if (rest.startsWith(GS)) {
      rest = rest.slice(1);
      continue;
    }
    const ai = AIS.find(([a]) => rest.startsWith(a));
    if (!ai) return null;
    rest = rest.slice(ai[0].length);
    if (ai[0] === '01') return /^\d{14}/.exec(rest)?.[0] ?? null;
    if (ai[1]) rest = rest.slice(ai[1]);
    else {
      const end = rest.indexOf(GS);
      rest = end < 0 ? '' : rest.slice(end + 1);
    }
  }
  return null;
}

export interface Scan {
  format: string;
  text: string;
  gs1: boolean;
}

/** null = keine eindeutige Produktnummer, dann wird nichts gespeichert. */
export function productCode({ format, text, gs1 }: Scan): string | null {
  const raw = text.replace(/^\](d2|C1|e0|Q3)/, '').replace(/^\x1d+/, '');
  if (!raw) return null;
  // PPN (Macro 06, Datenkennzeichen 9N)
  const ppn = /(?:\x1e|\[\)>).*?06\x1d(?:[^\x1d\x1e]*\x1d)*?9N([A-Z0-9]+)/s.exec(raw);
  if (ppn) return ppn[1]!;
  const isMatrix = /data\s*matrix/i.test(format);
  if (gs1 || /^\(01\)/.test(raw) || (isMatrix && /^01\d{14}/.test(raw))) {
    const gtin = gtinFromGs1(raw);
    return gtin ? normalizeCode(gtin) : null;
  }
  // DataMatrix ohne bekannte Struktur kann eine Seriennummer enthalten: nur reine Produktnummern.
  if (isMatrix) return /^\d{8,14}$/.test(raw) ? normalizeCode(raw) : null;
  const clean = raw.replace(/[\x00-\x1f]/g, '').trim();
  return clean && clean.length <= 48 ? normalizeCode(clean) : null;
}
