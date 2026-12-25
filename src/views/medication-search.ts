import type { Medication } from '../domain/types';

export function matches(m: Medication, search: string): boolean {
  const q = search.trim().toLocaleLowerCase('de');
  return !q || [m.name, m.substance, m.barcode, m.form, m.note].some((v) => v.toLocaleLowerCase('de').includes(q));
}
