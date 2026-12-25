/** Berechnet den Plan aus den Angaben. Ändert nie Mengen und lässt nie Einnahmen weg. */
import { addDays, weekday, toDayNumber, fromDayNumber, WEEKDAYS_SHORT } from './date';
import { isDue, rhythmError } from './rhythm';
import { parseScheme, formatAmount } from './scheme';
import { formatDuration, formatTime, isSkippedLocalTime, parseTime, toInstant, fromInstant } from './time';
import type { Entry, Plan, WakeSettings } from './types';
import { applyRules, type RuleWarning, type Shift } from './rules';

export function wakeMinutes(wake: WakeSettings, date: string): number {
  const value = wake.mode === 'perDay' ? wake.days[weekday(date)] : wake.time;
  return parseTime(value ?? '') ?? 0;
}

export function wakeError(wake: WakeSettings): string | null {
  const values = wake.mode === 'perDay' ? wake.days : [wake.time];
  if (wake.mode === 'perDay' && wake.days.length !== 7) return 'Bitte für jeden Wochentag eine Aufstehzeit angeben.';
  return values.every((v) => parseTime(v) !== null) ? null : 'Bitte eine gültige Aufstehzeit eingeben.';
}

/** Abstand zwischen zwei Stellen des Schemas in Minuten. */
export function slotInterval(entry: Entry, planInterval: number | null, slots: number): number {
  return entry.intervalMinutes ?? planInterval ?? 1440 / slots;
}

export interface SlotTime {
  slot: number;
  amount: number;
  /** Minuten ab Mitternacht des Plantags */
  minutes: number;
  manual: boolean;
}

/** Zeiten aller Stellen (auch 0) an einem Plantag, vor den Abstandsregeln. */
export function slotTimes(entry: Entry, planInterval: number | null, amounts: number[], wake: number): SlotTime[] {
  const interval = slotInterval(entry, planInterval, amounts.length);
  return amounts.map((amount, slot) => {
    const computed = Math.round(wake + slot * interval);
    const manual = parseTime(entry.manualTimes[slot] ?? '');
    if (manual === null) return { slot, amount, minutes: computed, manual: false };
    // Gleicher Tag oder Folgetag: was näher an der berechneten Zeit liegt.
    const minutes = Math.abs(manual + 1440 - computed) < Math.abs(manual - computed) ? manual + 1440 : manual;
    return { slot, amount, minutes, manual: true };
  });
}

export function entryError(entry: Entry, planInterval: number | null): string | null {
  if (entry.kind === 'asNeeded') return null;
  const scheme = parseScheme(entry.scheme);
  if (!scheme.ok) return scheme.error;
  const interval = slotInterval(entry, planInterval, scheme.amounts.length);
  if (!(interval >= 1)) return 'Der Abstand muss größer als 0 sein.';
  if (interval * (scheme.amounts.length - 1) >= 1440)
    return `Mit ${formatDuration(interval)} Abstand passen ${scheme.amounts.length} Stellen nicht in 24 Stunden.`;
  return rhythmError(entry);
}

export interface Intake {
  /** stabil über Neuberechnungen: entryId:planDate:slot */
  key: string;
  entryId: string;
  medicationId: string;
  slot: number;
  amount: number;
  planDate: string;
  /** Minuten ab Mitternacht des Plantags */
  minutes: number;
  /** echtes Kalenderdatum */
  date: string;
  time: string;
  nextDay: boolean;
  manual: boolean;
  shift: Shift | null;
}

export interface Warning {
  planDate: string;
  medicationIds: string[];
  text: string;
  /** Hinweis zum Abstand desselben Medikaments, keine verletzte Regel */
  spacing?: boolean;
}

export interface PlanDay {
  date: string;
  wake: string;
  intakes: Intake[];
}

export interface Schedule {
  start: string;
  days: PlanDay[];
  asNeeded: Entry[];
  warnings: Warning[];
}

export interface Occurrence {
  entry: Entry;
  slot: number;
  amount: number;
  planDay: number;
  instant: number;
  /** spätester Zeitpunkt, bis zu dem verschoben werden darf */
  limit: number;
  manual: boolean;
  shift: Shift | null;
}

export type NameOf = (medicationId: string) => string;

export function buildSchedule(plan: Plan, start: string, dayCount: number, nameOf: NameOf): Schedule {
  const problem = wakeError(plan.wake);
  if (problem) throw new Error(problem);
  const active = plan.entries.filter((e) => e.kind === 'scheme' && !entryError(e, plan.intervalMinutes));

  // Ein Tag davor und danach, damit Regeln über Mitternacht und am Rand stimmen.
  const occurrences: Occurrence[] = [];
  for (let offset = -1; offset <= dayCount; offset++) {
    const date = addDays(start, offset);
    const wake = wakeMinutes(plan.wake, date);
    const nextWake = toInstant(addDays(date, 1), wakeMinutes(plan.wake, addDays(date, 1)));
    for (const entry of active) {
      if (!isDue(entry.rhythm, entry.endDate, date)) continue;
      const scheme = parseScheme(entry.scheme);
      if (!scheme.ok) continue;
      for (const t of slotTimes(entry, plan.intervalMinutes, scheme.amounts, wake)) {
        if (t.amount === 0) continue;
        const instant = toInstant(date, t.minutes);
        occurrences.push({
          entry,
          slot: t.slot,
          amount: t.amount,
          planDay: offset,
          instant,
          limit: Math.max(nextWake - 1, instant),
          manual: t.manual,
          shift: null,
        });
      }
    }
  }

  const inRange = (o: Occurrence) => o.planDay >= 0 && o.planDay < dayCount;
  const ruleWarnings: RuleWarning[] = applyRules(occurrences, plan.rules, nameOf);
  const warnings: Warning[] = ruleWarnings
    .filter((w) => w.planDay === null || (w.planDay >= 0 && w.planDay < dayCount))
    .map((w) => ({
      planDate: w.planDay === null ? '' : addDays(start, w.planDay),
      medicationIds: w.medicationIds,
      text: w.text,
    }));
  warnings.push(...spacingWarnings(plan, start, occurrences.filter((o) => o.planDay <= dayCount), dayCount, nameOf));

  const startDay = toDayNumber(start);
  const days: PlanDay[] = [];
  for (let offset = 0; offset < dayCount; offset++) {
    const date = addDays(start, offset);
    const intakes = occurrences
      .filter((o) => inRange(o) && o.planDay === offset)
      .map((o): Intake => {
        const local = fromInstant(o.instant);
        const minutes = (local.day - startDay - offset) * 1440 + local.minutes;
        return {
          key: `${o.entry.id}:${date}:${o.slot}`,
          entryId: o.entry.id,
          medicationId: o.entry.medicationId,
          slot: o.slot,
          amount: o.amount,
          planDate: date,
          minutes,
          date: addDays(start, local.day - startDay),
          time: formatTime(local.minutes),
          nextDay: minutes >= 1440,
          manual: o.manual,
          shift: o.shift,
        };
      })
      .sort((a, b) => a.minutes - b.minutes || nameOf(a.medicationId).localeCompare(nameOf(b.medicationId), 'de'));
    for (const i of intakes) {
      const entry = active.find((e) => e.id === i.entryId)!;
      if (!i.manual && !i.shift) {
        const scheme = parseScheme(entry.scheme);
        if (!scheme.ok) continue;
        const planned = slotTimes(entry, plan.intervalMinutes, scheme.amounts, wakeMinutes(plan.wake, date))[i.slot]!;
        if (isSkippedLocalTime(date, planned.minutes))
          warnings.push({
            planDate: date,
            medicationIds: [i.medicationId],
            text: `${nameOf(i.medicationId)}: ${formatTime(planned.minutes)} gibt es wegen der Zeitumstellung nicht, angezeigt wird ${i.time}.`,
          });
      }
    }
    days.push({ date, wake: formatTime(wakeMinutes(plan.wake, date)), intakes });
  }

  return {
    start,
    days,
    asNeeded: plan.entries.filter((e) => e.kind === 'asNeeded' && (!e.endDate || e.endDate >= start)),
    warnings,
  };
}

/** Zwei Einnahmen desselben Eintrags enger als sein Abstand (Aufstehzeit, Zeitumstellung, Verschiebung). */
function spacingWarnings(
  plan: Plan,
  start: string,
  occurrences: Occurrence[],
  dayCount: number,
  nameOf: NameOf,
): Warning[] {
  const result: Warning[] = [];
  const byEntry = new Map<string, Occurrence[]>();
  for (const o of occurrences) {
    const list = byEntry.get(o.entry.id);
    if (list) list.push(o);
    else byEntry.set(o.entry.id, [o]);
  }
  for (const list of byEntry.values()) {
    list.sort((a, b) => a.instant - b.instant);
    for (let i = 1; i < list.length; i++) {
      const prev = list[i - 1]!;
      const next = list[i]!;
      if (next.planDay < 0 || next.planDay >= dayCount) continue;
      const scheme = parseScheme(next.entry.scheme);
      if (!scheme.ok) continue;
      const interval = slotInterval(next.entry, plan.intervalMinutes, scheme.amounts.length);
      const gap = next.instant - prev.instant;
      if (gap >= Math.floor(interval)) continue;
      const prevDate = addDays(start, prev.planDay);
      const nextDate = addDays(start, next.planDay);
      const causes: string[] = [];
      if (wakeMinutes(plan.wake, prevDate) !== wakeMinutes(plan.wake, nextDate)) causes.push('verschiedene Aufstehzeiten');
      if (prev.shift || next.shift) causes.push('eine Abstandsregel');
      const wall = (o: Occurrence) => {
        const l = fromInstant(o.instant);
        return l.day * 1440 + l.minutes;
      };
      if (wall(next) - wall(prev) !== gap) causes.push('die Zeitumstellung');
      if (!causes.length) continue;
      const at = (o: Occurrence) => {
        const l = fromInstant(o.instant);
        return `${WEEKDAYS_SHORT[weekday(fromDayNumber(l.day))]} ${formatTime(l.minutes)}`;
      };
      const amounts =
        next.amount === prev.amount ? '' : ` Mengen: ${formatAmount(prev.amount)} und ${formatAmount(next.amount)}.`;
      result.push({
        spacing: true,
        planDate: nextDate,
        medicationIds: [next.entry.medicationId],
        text: `${nameOf(next.entry.medicationId)}: zwischen ${at(prev)} und ${at(next)} liegen nur ${formatDuration(gap)} statt ${formatDuration(interval)} (${causes.join(', ')}).${amounts}`,
      });
    }
  }
  return result;
}
