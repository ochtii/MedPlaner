import { isValidDate, toDayNumber, weekday, WEEKDAYS_SHORT, formatDate } from './date';
import type { Entry, Rhythm } from './types';

export function isDue(rhythm: Rhythm, endDate: string | null, date: string): boolean {
  if (endDate && date > endDate) return false;
  switch (rhythm.type) {
    case 'daily':
      return true;
    case 'weekdays':
      return rhythm.days.includes(weekday(date));
    case 'interval': {
      const d = toDayNumber(date) - toDayNumber(rhythm.start);
      return d >= 0 && d % rhythm.every === 0;
    }
    case 'cycle': {
      const d = toDayNumber(date) - toDayNumber(rhythm.start);
      return d >= 0 && d % (rhythm.on + rhythm.off) < rhythm.on;
    }
  }
}

const isCount = (n: number, min: number) => Number.isInteger(n) && n >= min && n <= 365;

export function rhythmError(entry: Pick<Entry, 'rhythm' | 'endDate'>): string | null {
  const { rhythm, endDate } = entry;
  if (endDate && !isValidDate(endDate)) return 'Das Enddatum ist ungültig.';
  if (rhythm.type === 'weekdays' && rhythm.days.length === 0) return 'Bitte mindestens einen Wochentag wählen.';
  if (rhythm.type === 'interval' || rhythm.type === 'cycle') {
    if (!isValidDate(rhythm.start)) return 'Bitte ein Startdatum wählen.';
    if (endDate && endDate < rhythm.start) return 'Das Enddatum liegt vor dem Startdatum.';
  }
  if (rhythm.type === 'interval' && !isCount(rhythm.every, 2)) return 'Bitte bei „alle X Tage“ eine Zahl ab 2 eingeben.';
  if (rhythm.type === 'cycle' && (!isCount(rhythm.on, 1) || !isCount(rhythm.off, 1)))
    return 'Bitte Einnahmetage und Pausentage (jeweils ab 1) eingeben.';
  return null;
}

export function describeRhythm(rhythm: Rhythm, endDate: string | null): string {
  let text: string;
  switch (rhythm.type) {
    case 'daily':
      text = 'täglich';
      break;
    case 'weekdays':
      text = [...rhythm.days].sort().map((d) => WEEKDAYS_SHORT[d]).join(', ') || 'keine Tage';
      break;
    case 'interval':
      text = `alle ${rhythm.every} Tage ab ${formatDate(rhythm.start)}`;
      break;
    case 'cycle':
      text = `${rhythm.on} Tage nehmen, ${rhythm.off} Tage Pause, ab ${formatDate(rhythm.start)}`;
  }
  return endDate ? `${text}, bis ${formatDate(endDate)}` : text;
}
