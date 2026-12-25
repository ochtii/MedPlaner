import { describe, expect, it } from 'vitest';
import { productCode, normalizeCode } from '../../src/scan/product-code';
import { suggest } from '../../src/scan/suggest';

const GS = '\x1d';

describe('Produktnummer aus Barcodes', () => {
  it('EAN-13, Code 39, Code 128', () => {
    expect(productCode({ format: 'EAN13', text: '9001234567896', gs1: false })).toBe('9001234567896');
    expect(productCode({ format: 'Code39', text: 'TEST-123', gs1: false })).toBe('TEST-123');
    expect(productCode({ format: 'Code128', text: '12345678', gs1: false })).toBe('12345678');
  });
  it('DataMatrix: nur GTIN, keine Seriennummer', () => {
    const text = `010900123456789617270131` + `10CH123${GS}21SERIE999`;
    expect(productCode({ format: 'DataMatrix', text, gs1: true })).toBe('9001234567896');
    expect(productCode({ format: 'DataMatrix', text: `21SERIE999${GS}0109001234567896`, gs1: true })).toBe('9001234567896');
    expect(productCode({ format: 'DataMatrix', text: '(01)09001234567896(21)ABC', gs1: true })).toBe('9001234567896');
  });
  it('PPN', () => {
    const text = `[)>\x1e06${GS}9N111234567842${GS}1TCH1${GS}SSERIE\x1e\x04`;
    expect(productCode({ format: 'DataMatrix', text, gs1: false })).toBe('111234567842');
  });
  it('unbekannter DataMatrix-Inhalt wird nicht gespeichert', () => {
    expect(productCode({ format: 'DataMatrix', text: 'SERIE-4711-XYZ', gs1: false })).toBeNull();
    expect(productCode({ format: 'DataMatrix', text: '21SERIE', gs1: true })).toBeNull();
  });
  it('GTIN-14 und EAN-13 passen zusammen', () => {
    expect(normalizeCode('09001234567896')).toBe('9001234567896');
  });
});

describe('Vorschläge aus Texterkennung', () => {
  it('findet Name und Stärke, größte Schrift zuerst', () => {
    const result = suggest([
      { text: '30 Filmtabletten', height: 20 },
      { text: 'Testamol® 500 mg', height: 60 },
      { text: 'Filmtabletten', height: 30 },
      { text: 'Wirkstoff: Beispielin 1000 I.E.', height: 18 },
    ]);
    expect(result.names[0]).toBe('Testamol');
    expect(result.strengths).toEqual([
      { strength: '500', unit: 'mg' },
      { strength: '1000', unit: 'IE' },
    ]);
  });
});
