/**
 * Uhrzeiten als Minuten ab Mitternacht des Plantags (>= 1440 = Folgetag).
 * Zeitzone ist fest Europe/Vienna (EU-Sommerzeitregel), unabhängig vom Gerät.
 */
import { toDayNumber } from './date';

export function parseTime(value: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(value.trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  return h < 24 && min < 60 ? h * 60 + min : null;
}

export function formatTime(minutes: number): string {
  const m = ((Math.round(minutes) % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

/** "1 Std. 30 Min." */
export function formatDuration(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = Math.round(minutes % 60);
  if (!h) return `${m} Min.`;
  return m ? `${h} Std. ${m} Min.` : `${h} Std.`;
}

/** Minuten (UTC, seit 1970) des letzten Sonntags im Monat, 01:00 UTC. */
function lastSundayTransition(year: number, month: number): number {
  const lastDay = new Date(Date.UTC(year, month, 0));
  const day = lastDay.getUTCDate() - lastDay.getUTCDay();
  return Date.UTC(year, month - 1, day, 1) / 60_000;
}

const isSummer = (utcMinutes: number): boolean => {
  const year = new Date(utcMinutes * 60_000).getUTCFullYear();
  return utcMinutes >= lastSundayTransition(year, 3) && utcMinutes < lastSundayTransition(year, 10);
};

/**
 * Wiener Ortszeit -> echte Minuten seit 1970 (UTC).
 * Doppelte Stunde im Herbst: erstes Vorkommen. Fehlende Stunde im Frühling: eine Stunde später.
 */
export function toInstant(date: string, minutes: number): number {
  const local = toDayNumber(date) * 1440 + minutes;
  const asSummer = local - 120;
  if (isSummer(asSummer)) return asSummer;
  return local - 60;
}

/** Echte Minuten -> Wiener Ortszeit als {dayNumber, minutes}. */
export function fromInstant(instant: number): { day: number; minutes: number } {
  const local = instant + (isSummer(instant) ? 120 : 60);
  const day = Math.floor(local / 1440);
  return { day, minutes: local - day * 1440 };
}

/** Kommt diese Ortszeit wegen der Zeitumstellung nicht vor? */
export function isSkippedLocalTime(date: string, minutes: number): boolean {
  const back = fromInstant(toInstant(date, minutes));
  return back.day * 1440 + back.minutes !== toDayNumber(date) * 1440 + minutes;
}

/** Heutiges Datum in Wien. */
export function todayInVienna(now: Date = new Date()): string {
  const { day } = fromInstant(Math.floor(now.getTime() / 60_000));
  return new Date(day * 86_400_000).toISOString().slice(0, 10);
}
