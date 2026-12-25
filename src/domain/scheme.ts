/** Einnahmeschema wie "1-0-1" oder "½-0-1,5". */
export const MAX_SLOTS = 12;

export type SchemeResult = { ok: true; amounts: number[] } | { ok: false; error: string };

const FRACTIONS: Record<string, number> = { '¼': 0.25, '½': 0.5, '¾': 0.75 };

function parseAmount(part: string): number | null {
  let m = /^(\d+)?\s*([¼½¾])$/.exec(part);
  if (m) return Number(m[1] ?? 0) + FRACTIONS[m[2]!]!;
  m = /^(\d+)\/(\d+)$/.exec(part);
  if (m) return Number(m[2]) > 0 ? Number(m[1]) / Number(m[2]) : null;
  if (/^\d+([.,]\d{1,2})?$/.test(part)) return Number(part.replace(',', '.'));
  return null;
}

export function parseScheme(input: string): SchemeResult {
  const text = input.trim().replace(/[–—−]/g, '-');
  if (!text) return { ok: false, error: 'Bitte ein Schema eingeben, z. B. 1-0-1.' };
  const parts = text.split('-').map((p) => p.trim());
  if (parts.some((p) => p === ''))
    return { ok: false, error: 'Zwischen den Strichen fehlt eine Zahl. Beispiel: 1-0-1.' };
  if (parts.length > MAX_SLOTS) return { ok: false, error: `Höchstens ${MAX_SLOTS} Stellen sind möglich.` };
  const amounts: number[] = [];
  for (const part of parts) {
    const value = parseAmount(part);
    if (value === null) return { ok: false, error: `„${part}“ ist keine Menge. Erlaubt sind z. B. 0, 1, 2, 0,5 oder ½.` };
    if (value > 100) return { ok: false, error: `„${part}“ ist größer als 100. Bitte prüfen.` };
    amounts.push(value);
  }
  if (amounts.every((a) => a === 0)) return { ok: false, error: 'Mindestens eine Stelle muss größer als 0 sein.' };
  return { ok: true, amounts };
}

export function formatAmount(value: number): string {
  const whole = Math.floor(value);
  const rest = Math.round((value - whole) * 100) / 100;
  const symbol = rest === 0.25 ? '¼' : rest === 0.5 ? '½' : rest === 0.75 ? '¾' : null;
  if (symbol) return whole ? `${whole}${symbol}` : symbol;
  return String(Math.round(value * 100) / 100).replace('.', ',');
}
