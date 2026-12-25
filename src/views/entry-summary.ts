/** Kurzbeschreibung eines Eintrags und seiner Uhrzeiten für die Bearbeitung. */
import { parseScheme } from '../domain/scheme';
import { describeRhythm } from '../domain/rhythm';
import { entryError, slotTimes, wakeError, type SlotTime } from '../domain/schedule';
import { parseTime } from '../domain/time';
import { WEEKDAYS_SHORT } from '../domain/date';
import type { Entry, Plan } from '../domain/types';

export interface TimeGroup {
  /** z. B. "Mo, Di" oder leer, wenn alle Tage gleich sind */
  label: string;
  times: SlotTime[];
}

/** Uhrzeiten je unterschiedlicher Aufstehzeit, ohne Abstandsregeln. */
export function previewTimes(entry: Entry, plan: Plan): TimeGroup[] {
  const scheme = parseScheme(entry.scheme);
  if (entry.kind !== 'scheme' || !scheme.ok || entryError(entry, plan.intervalMinutes) || wakeError(plan.wake)) return [];
  const wakes = plan.wake.mode === 'perDay' ? plan.wake.days : [plan.wake.time];
  const groups = new Map<string, number[]>();
  wakes.forEach((w, day) => groups.set(w, [...(groups.get(w) ?? []), day]));
  return [...groups].map(([wake, days]) => ({
    label: groups.size > 1 ? days.map((d) => WEEKDAYS_SHORT[d]).join(', ') : '',
    times: slotTimes(entry, plan.intervalMinutes, scheme.amounts, parseTime(wake)!),
  }));
}

export const entrySummary = (entry: Entry): string =>
  entry.kind === 'asNeeded'
    ? `Bei Bedarf${entry.asNeededText ? `: ${entry.asNeededText}` : ''}`
    : `${entry.scheme || 'Schema fehlt'} · ${describeRhythm(entry.rhythm, entry.endDate)}`;
