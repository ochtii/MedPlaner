import type { Entry } from '../domain/types';

export function hintsOf(entry: Pick<Entry, 'fasting' | 'withFood' | 'hintText'>): string[] {
  return [entry.fasting ? 'nüchtern' : '', entry.withFood ? 'zum Essen' : '', entry.hintText.trim()].filter(Boolean);
}
