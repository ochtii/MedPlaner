import { buildSchedule } from '../../src/domain/schedule';
import type { Entry, Plan, Rule } from '../../src/domain/types';

let n = 0;
export const entry = (medicationId: string, scheme: string, extra: Partial<Entry> = {}): Entry => ({
  id: `e${++n}`,
  medicationId,
  kind: 'scheme',
  scheme,
  rhythm: { type: 'daily' },
  endDate: null,
  asNeededText: '',
  fasting: false,
  withFood: false,
  hintText: '',
  intervalMinutes: null,
  manualTimes: {},
  ...extra,
});

export const plan = (entries: Entry[], extra: Partial<Plan> = {}): Plan => ({
  id: 'p1',
  profileId: 'u1',
  personName: 'Test Person',
  name: 'Testplan',
  wake: { mode: 'same', time: '06:30', days: Array(7).fill('06:30') },
  intervalMinutes: null,
  entries,
  rules: [],
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
  ...extra,
});

export const rule = (type: Rule['type'], a: string, b: string, minutes: number): Rule => ({
  id: `r${++n}`,
  type,
  a,
  b,
  minutes,
});

export const run = (p: Plan, start = '2026-06-01', days = 1) => buildSchedule(p, start, days, (id) => id);

export const times = (p: Plan, medicationId?: string, start = '2026-06-01', day = 0): string[] =>
  run(p, start, day + 1)
    .days[day]!.intakes.filter((i) => !medicationId || i.medicationId === medicationId)
    .map((i) => i.time);
