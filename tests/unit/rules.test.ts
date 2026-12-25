import { describe, expect, it } from 'vitest';
import { findContradictions } from '../../src/domain/rules';
import { entry, plan, rule, run, times } from './helpers';

describe('Abstandsregeln', () => {
  it('A 60 Minuten vor B: A bleibt, nur die betroffene Einnahme von B rückt', () => {
    const p = plan([entry('A', '1'), entry('B', '1-1-1')], { rules: [rule('before', 'A', 'B', 60)] });
    expect(times(p, 'A')).toEqual(['06:30']);
    expect(times(p, 'B')).toEqual(['07:30', '14:30', '22:30']);
    const moved = run(p).days[0]!.intakes.find((i) => i.medicationId === 'B')!;
    expect(moved.shift).toMatchObject({ fromTime: '06:30', byMinutes: 60 });
    expect(moved.shift!.reason).toContain('A mindestens 1 Std. vor B');
    // Die Verschiebung bringt 07:30 näher an 14:30, das wird gemeldet.
    expect(run(p).warnings.map((w) => w.text).join()).toContain('7 Std. statt 8 Std.');
  });

  it('A nach B: A rückt', () => {
    const p = plan([entry('A', '1'), entry('B', '1')], { rules: [rule('after', 'A', 'B', 30)] });
    expect(times(p, 'A')).toEqual(['07:00']);
    expect(times(p, 'B')).toEqual(['06:30']);
  });

  it('Mindestabstand: das zweitgenannte rückt nach hinten', () => {
    const p = plan([entry('A', '1'), entry('B', '1')], { rules: [rule('distance', 'B', 'A', 120)] });
    expect(times(p, 'A')).toEqual(['08:30']);
    expect(times(p, 'B')).toEqual(['06:30']);
  });

  it('Mindestabstand: ausreichend früheres B bleibt stehen', () => {
    const p = plan([entry('A', '1', { manualTimes: { '0': '10:00' } }), entry('B', '1')], {
      rules: [rule('distance', 'A', 'B', 120)],
    });
    expect(times(p, 'B')).toEqual(['06:30']);
  });

  it('Kette A vor B vor C', () => {
    const p = plan([entry('C', '1'), entry('B', '1'), entry('A', '1')], {
      rules: [rule('before', 'B', 'C', 30), rule('before', 'A', 'B', 60)],
    });
    expect(run(p).days[0]!.intakes.map((i) => [i.medicationId, i.time])).toEqual([
      ['A', '06:30'],
      ['B', '07:30'],
      ['C', '08:00'],
    ]);
  });

  it('gilt für jede Einnahme am Tag', () => {
    const p = plan([entry('A', '1-1-1'), entry('B', '1-1-1')], { rules: [rule('before', 'A', 'B', 60)] });
    expect(times(p, 'B')).toEqual(['07:30', '15:30', '23:30']);
  });

  it('manuelle Zeiten werden nie verschoben, stattdessen Hinweis', () => {
    const p = plan([entry('A', '1'), entry('B', '1', { manualTimes: { '0': '06:45' } })], {
      rules: [rule('before', 'A', 'B', 60)],
    });
    expect(times(p, 'B')).toEqual(['06:45']);
    const w = run(p).warnings[0]!;
    expect(w).toMatchObject({ planDate: '2026-06-01', medicationIds: ['A', 'B'] });
    expect(w.text).toContain('Nicht einhaltbar');
    expect(w.text).toContain('von Hand');
  });

  it('Kreis wird erkannt und nicht angewendet', () => {
    const rules = [rule('before', 'A', 'B', 60), rule('before', 'B', 'C', 60), rule('before', 'C', 'A', 60)];
    expect(findContradictions(rules).size).toBe(3);
    const p = plan([entry('A', '1'), entry('B', '1'), entry('C', '1')], { rules });
    expect(times(p)).toEqual(['06:30', '06:30', '06:30']);
    expect(run(p).warnings[0]!.text).toContain('Widersprüchliche Regeln');
    expect(run(p).warnings.length).toBeGreaterThan(1);
  });

  it('Widerspruch aus vor und nach', () => {
    expect(findContradictions([rule('before', 'A', 'B', 10), rule('after', 'A', 'B', 10)]).size).toBe(2);
  });

  it('Mindestabstand entgegen der Reihenfolge: das spätere rückt', () => {
    const p = plan([entry('A', '1'), entry('B', '1')], {
      rules: [rule('before', 'A', 'B', 30), rule('distance', 'B', 'A', 90)],
    });
    expect(times(p, 'A')).toEqual(['06:30']);
    expect(times(p, 'B')).toEqual(['08:00']);
  });

  it('Kreis aus Mindestabständen endet', () => {
    const p = plan([entry('A', '1'), entry('B', '1'), entry('C', '1')], {
      rules: [rule('distance', 'A', 'B', 600), rule('distance', 'B', 'C', 600), rule('distance', 'C', 'A', 600)],
    });
    const s = run(p);
    expect(s.days[0]!.intakes).toHaveLength(3);
    expect(s.warnings.some((w) => w.text.startsWith('Nicht einhaltbar'))).toBe(true);
  });

  it('nicht über die nächste Aufstehzeit hinaus', () => {
    const p = plan([entry('A', '1', { manualTimes: { '0': '23:00' } }), entry('B', '1', { manualTimes: {} })], {
      wake: { mode: 'same', time: '22:00', days: [] },
      rules: [rule('after', 'B', 'A', 1439)],
    });
    const s = run(p);
    expect(s.days[0]!.intakes.find((i) => i.medicationId === 'B')!.time).toBe('22:00');
    expect(s.warnings.length).toBeGreaterThan(0);
  });

  it('Mengen und Anzahl bleiben unverändert', () => {
    const p = plan([entry('A', '1-1-1'), entry('B', '½-0-2')], { rules: [rule('before', 'A', 'B', 90)] });
    const b = run(p, '2026-06-01', 7).days.flatMap((d) => d.intakes.filter((i) => i.medicationId === 'B'));
    expect(b).toHaveLength(14);
    expect(new Set(b.map((i) => i.amount))).toEqual(new Set([0.5, 2]));
  });
});
