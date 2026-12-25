/** Kalenderdaten als "YYYY-MM-DD", gerechnet in UTC, damit die Zeitzone keine Rolle spielt. */
const DAY = 86_400_000;

export function toDayNumber(date: string): number {
  const [y, m, d] = date.split('-').map(Number);
  return Math.round(Date.UTC(y!, m! - 1, d!) / DAY);
}

export function fromDayNumber(n: number): string {
  return new Date(n * DAY).toISOString().slice(0, 10);
}

export const addDays = (date: string, n: number): string => fromDayNumber(toDayNumber(date) + n);

export function isValidDate(date: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(date) && fromDayNumber(toDayNumber(date)) === date;
}

/** 0 = Montag … 6 = Sonntag */
export const weekday = (date: string): number => (((toDayNumber(date) + 3) % 7) + 7) % 7;

export const WEEKDAYS_SHORT = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];
export const WEEKDAYS_LONG = ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag'];

/** "25.12.2026" */
export function formatDate(date: string): string {
  const [y, m, d] = date.split('-');
  return `${d}.${m}.${y}`;
}

/** "25.12." */
export const formatDayMonth = (date: string): string => formatDate(date).slice(0, 6);
