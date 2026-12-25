/** Vorschläge für Name und Stärke aus erkanntem Text. Nur Vorschläge, nie automatisch übernehmen. */
import type { StrengthUnit } from '../domain/types';

export interface Line {
  text: string;
  /** Schrifthöhe in Pixeln, falls bekannt */
  height: number;
}

export interface Suggestions {
  names: string[];
  strengths: { strength: string; unit: StrengthUnit }[];
}

const STRENGTH = /(\d+(?:[.,]\d+)?(?:\s*\/\s*\d+(?:[.,]\d+)?)?)\s*(mg|µg|μg|mcg|ug|g|ml|I\.?\s?E\.?)(?![a-zäöü])/gi;
const NOISE = /^(filmtabletten|tabletten|hartkapseln|weichkapseln|kapseln|lösung|tropfen|stück|wirkstoff|zum einnehmen|ch\.?-?b|verwendbar|pzn|arzneimittel.*)$/i;

function unit(raw: string): StrengthUnit {
  const u = raw.toLowerCase().replace(/[.\s]/g, '');
  if (u === 'ie') return 'IE';
  if (u === 'mcg' || u === 'ug' || u === 'µg' || u === 'μg') return 'µg';
  return u as StrengthUnit;
}

export function suggest(lines: Line[]): Suggestions {
  const strengths: Suggestions['strengths'] = [];
  for (const line of lines) {
    for (const m of line.text.matchAll(STRENGTH)) {
      const found = { strength: m[1]!.replace(/\s/g, ''), unit: unit(m[2]!) };
      if (!strengths.some((s) => s.strength === found.strength && s.unit === found.unit)) strengths.push(found);
    }
  }
  const names = [...lines]
    .sort((a, b) => b.height - a.height)
    .map((l) =>
      l.text
        .replace(STRENGTH, ' ')
        .replace(/[^\p{L}\p{N} +\-®]/gu, ' ')
        .replace(/®/g, '')
        .replace(/\s+/g, ' ')
        .trim(),
    )
    .filter((t) => (t.match(/\p{L}/gu)?.length ?? 0) >= 3 && !NOISE.test(t) && t.length <= 60);
  return { names: [...new Set(names)].slice(0, 5), strengths: strengths.slice(0, 4) };
}
