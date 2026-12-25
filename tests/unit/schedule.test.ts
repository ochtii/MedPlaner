import { describe, expect, it } from 'vitest';
import { parseScheme, formatAmount } from '../../src/domain/scheme';
import { isDue, rhythmError } from '../../src/domain/rhythm';
import { entryError } from '../../src/domain/schedule';
import { toInstant, todayInVienna } from '../../src/domain/time';
import { addDays, weekday } from '../../src/domain/date';
import { entry, plan, run, times } from './helpers';

describe('Schema', () => {
  it.each([
    ['1-1', ['06:30', '18:30']],
    ['1-0-1', ['06:30', '22:30']],
    ['1-1-1', ['06:30', '14:30', '22:30']],
    ['1-1-2-1', ['06:30', '12:30', '18:30', '00:30']],
    ['1', ['06:30']],
  ])('%s bei Aufstehzeit 06:30', (scheme, expected) => {
    expect(times(plan([entry('A', scheme)]))).toEqual(expected);
  });

  it('1-1-2-1: 2 Stück um 18:30, 00:30 am Folgetag', () => {
    const day = run(plan([entry('A', '1-1-2-1')])).days[0]!;
    expect(day.intakes[2]!.amount).toBe(2);
    expect(day.intakes[3]).toMatchObject({ time: '00:30', nextDay: true, date: '2026-06-02', planDate: '2026-06-01' });
    expect(day.intakes[0]!.nextDay).toBe(false);
  });

  it('halbe Mengen', () => {
    expect(parseScheme('0,5-½-1½-1/2-0.5')).toEqual({ ok: true, amounts: [0.5, 0.5, 1.5, 0.5, 0.5] });
    expect(formatAmount(0.5)).toBe('½');
    expect(formatAmount(1.5)).toBe('1½');
    expect(formatAmount(1.2)).toBe('1,2');
  });

  it.each(['', '1-', '-1', 'a-b', '1--1', '0-0-0', '1-x', '200', '1/0', '1-1-1-1-1-1-1-1-1-1-1-1-1', '-1-1'])(
    'ungültig: "%s"',
    (s) => expect(parseScheme(s).ok).toBe(false),
  );

  it('akzeptiert Gedankenstriche und Leerzeichen', () => {
    expect(parseScheme(' 1 – 0 – 1 ')).toEqual({ ok: true, amounts: [1, 0, 1] });
  });

  it('meldet Abstände, die nicht in 24 Stunden passen', () => {
    expect(entryError(entry('A', '1-1-1', { intervalMinutes: 800 }), null)).toContain('24 Stunden');
    expect(entryError(entry('A', '1-1-1'), null)).toBeNull();
  });
});

describe('Manuelle Zeiten und Abstand', () => {
  it('Abstand pro Plan und pro Eintrag', () => {
    expect(times(plan([entry('A', '1-1-1')], { intervalMinutes: 360 }))).toEqual(['06:30', '12:30', '18:30']);
    expect(times(plan([entry('A', '1-1-1', { intervalMinutes: 240 })], { intervalMinutes: 360 }))).toEqual([
      '06:30',
      '10:30',
      '14:30',
    ]);
  });

  it('einzelne Uhrzeit, gekennzeichnet und zurücksetzbar', () => {
    const e = entry('A', '1-1', { manualTimes: { '1': '20:00' } });
    const intakes = run(plan([e])).days[0]!.intakes;
    expect(intakes.map((i) => [i.time, i.manual])).toEqual([
      ['06:30', false],
      ['20:00', true],
    ]);
    expect(times(plan([{ ...e, manualTimes: {} }]))).toEqual(['06:30', '18:30']);
  });

  it('manuelle Zeit nach Mitternacht gehört zum Plantag', () => {
    const last = run(plan([entry('A', '1-1-2-1', { manualTimes: { '3': '01:00' } })])).days[0]!.intakes[3]!;
    expect(last).toMatchObject({ minutes: 1500, date: '2026-06-02', nextDay: true });
    const early = run(plan([entry('A', '1-1', { manualTimes: { '0': '06:00' } })])).days[0]!.intakes[0]!;
    expect(early).toMatchObject({ minutes: 360, nextDay: false });
  });
});

describe('Rhythmen', () => {
  it('täglich mit Enddatum', () => {
    expect(isDue({ type: 'daily' }, '2026-06-02', '2026-06-02')).toBe(true);
    expect(isDue({ type: 'daily' }, '2026-06-02', '2026-06-03')).toBe(false);
  });
  it('Wochentage', () => {
    expect(weekday('2026-12-25')).toBe(4); // Freitag
    const days = run(plan([entry('A', '1', { rhythm: { type: 'weekdays', days: [0, 4] } })]), '2026-06-01', 7).days;
    expect(days.map((d) => d.intakes.length)).toEqual([1, 0, 0, 0, 1, 0, 0]);
  });
  it('alle X Tage ab Startdatum', () => {
    const r = { type: 'interval', every: 3, start: '2026-06-02' } as const;
    const due = Array.from({ length: 8 }, (_, i) => isDue(r, null, addDays('2026-06-01', i)));
    expect(due).toEqual([false, true, false, false, true, false, false, true]);
  });
  it('Zyklus 21/7', () => {
    const r = { type: 'cycle', on: 21, off: 7, start: '2026-06-01' } as const;
    expect(isDue(r, null, '2026-05-31')).toBe(false);
    expect(isDue(r, null, '2026-06-21')).toBe(true);
    expect(isDue(r, null, '2026-06-22')).toBe(false);
    expect(isDue(r, null, '2026-06-28')).toBe(false);
    expect(isDue(r, null, '2026-06-29')).toBe(true);
  });
  it('Monats- und Jahreswechsel', () => {
    const r = { type: 'interval', every: 2, start: '2026-12-30' } as const;
    expect(isDue(r, null, '2027-01-01')).toBe(true);
    expect(isDue(r, null, '2026-12-31')).toBe(false);
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
    const days = run(plan([entry('A', '1-1-2-1')]), '2026-12-31', 2).days;
    expect(days[0]!.intakes[3]!.date).toBe('2027-01-01');
    expect(days[1]!.date).toBe('2027-01-01');
  });
  it('Fehlermeldungen', () => {
    expect(rhythmError({ rhythm: { type: 'weekdays', days: [] }, endDate: null })).toBeTruthy();
    expect(rhythmError({ rhythm: { type: 'interval', every: 1, start: '2026-01-01' }, endDate: null })).toBeTruthy();
    expect(rhythmError({ rhythm: { type: 'cycle', on: 21, off: 7, start: '' }, endDate: null })).toBeTruthy();
    expect(rhythmError({ rhythm: { type: 'interval', every: 2, start: '2026-02-30' }, endDate: null })).toBeTruthy();
  });
});

describe('Aufstehzeit je Wochentag', () => {
  const wake = { mode: 'perDay' as const, time: '06:30', days: ['08:00', '05:00', '06:30', '06:30', '06:30', '09:00', '09:00'] };
  it('verwendet die Zeit des Tages', () => {
    const days = run(plan([entry('A', '1-1')], { wake }), '2026-06-01', 2).days;
    expect(days[0]!.intakes.map((i) => i.time)).toEqual(['08:00', '20:00']);
    expect(days[1]!.intakes.map((i) => i.time)).toEqual(['05:00', '17:00']);
  });
  it('warnt, wenn Einnahmen enger zusammenrücken als der Abstand', () => {
    const s = run(plan([entry('A', '1-0-1')], { wake }), '2026-06-01', 2);
    // So 01:00 (Mo) -> Mo 08:00 sind 7, Mo 00:00 (Di) -> Di 05:00 sind 5 statt 8 Stunden
    expect(s.warnings.map((w) => w.planDate)).toEqual(['2026-06-01', '2026-06-02']);
    expect(s.warnings[0]!.text).toContain('7 Std. statt 8 Std.');
    expect(s.warnings[1]!.text).toContain('5 Std. statt 8 Std.');
  });
});

describe('Zeitumstellung Europe/Vienna', () => {
  it('rechnet Sommer- und Winterzeit unabhängig vom Gerät', () => {
    const utc = (i: number) => new Date(i * 60_000).toISOString().slice(0, 16);
    expect(utc(toInstant('2026-06-01', 390))).toBe('2026-06-01T04:30');
    expect(utc(toInstant('2026-01-01', 390))).toBe('2026-01-01T05:30');
    expect(utc(toInstant('2026-03-29', 390))).toBe('2026-03-29T04:30');
    expect(utc(toInstant('2026-10-25', 390))).toBe('2026-10-25T05:30');
    expect(todayInVienna(new Date('2026-12-31T23:30:00Z'))).toBe('2027-01-01');
  });
  it('Uhrzeiten bleiben nach der Umstellung gleich', () => {
    const days = run(plan([entry('A', '1-0-1')]), '2026-03-28', 3).days;
    for (const d of days) expect(d.intakes.map((i) => i.time)).toEqual(['06:30', '22:30']);
  });
  it('Frühling: warnt, dass nur 7 statt 8 Stunden liegen', () => {
    const s = run(plan([entry('A', '1-0-1')]), '2026-03-28', 3);
    expect(s.warnings.map((w) => w.text).join()).toContain('7 Std. statt 8 Std.');
  });
  it('fehlende Stunde wird nach hinten gelegt und gemeldet', () => {
    const p = plan([entry('A', '1')], { wake: { mode: 'same', time: '02:30', days: [] } });
    const s = run(p, '2026-03-29', 1);
    expect(s.days[0]!.intakes[0]!.time).toBe('03:30');
    expect(s.warnings[0]!.text).toContain('Zeitumstellung');
  });
});
