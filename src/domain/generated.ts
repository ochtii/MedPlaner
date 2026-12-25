/** Der erzeugte Plan als Momentaufnahme, damit Änderungen erkennbar sind. */
import { buildSchedule, entryError, wakeError, type Schedule } from './schedule';
import { findContradictions, ruleError } from './rules';
import type { Medication, Plan } from './types';

export interface MedicationInfo {
  name: string;
  strength: string;
  substance: string;
  form: string;
  photo: string | null;
}

export interface Generated {
  planId: string;
  createdAt: string;
  start: string;
  weeks: number;
  fingerprint: string;
  personName: string;
  planName: string;
  medications: Record<string, MedicationInfo>;
  schedule: Schedule;
}

export function strengthText(m: Pick<Medication, 'strength' | 'unit'>): string {
  const value = m.strength.trim();
  if (!value) return '';
  return m.unit === 'frei' ? value : `${value} ${m.unit}`;
}

export const medicationLabel = (m: Pick<Medication, 'name' | 'strength' | 'unit'> | undefined): string =>
  m ? m.name : 'Unbekanntes Medikament';

function hash(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(16);
}

const infoOf = (m: Medication | undefined): MedicationInfo => ({
  name: medicationLabel(m),
  strength: m ? strengthText(m) : '',
  substance: m?.substance ?? '',
  form: m?.form ?? '',
  photo: m?.photo ?? null,
});

/** Alles, was den angezeigten Plan beeinflusst. */
export function fingerprint(plan: Plan, medications: Map<string, Medication>): string {
  const { updatedAt: _u, createdAt: _c, ...content } = plan;
  const used = [...new Set(plan.entries.map((e) => e.medicationId))].sort();
  return hash(JSON.stringify([content, used.map((id) => infoOf(medications.get(id)))]));
}

/** Gründe, die das Generieren verhindern. */
export function planProblems(plan: Plan, medications: Map<string, Medication>): string[] {
  const problems: string[] = [];
  if (!plan.personName.trim()) problems.push('Der Name des Einnehmenden fehlt.');
  if (!plan.name.trim()) problems.push('Der Planname fehlt.');
  const wake = wakeError(plan.wake);
  if (wake) problems.push(wake);
  if (plan.entries.length === 0) problems.push('Der Plan hat noch keine Medikamente.');
  for (const entry of plan.entries) {
    const error = entryError(entry, plan.intervalMinutes);
    if (error) problems.push(`${medicationLabel(medications.get(entry.medicationId))}: ${error}`);
  }
  for (const rule of plan.rules) {
    const error = ruleError(rule);
    if (error) problems.push(`Abstandsregel: ${error}`);
  }
  return problems;
}

export const hasContradictions = (plan: Plan): boolean => findContradictions(plan.rules).size > 0;

export function generate(
  plan: Plan,
  medications: Map<string, Medication>,
  start: string,
  weeks: number,
  now: Date = new Date(),
): Generated {
  const used = [...new Set(plan.entries.map((e) => e.medicationId))];
  return {
    planId: plan.id,
    createdAt: now.toISOString(),
    start,
    weeks,
    fingerprint: fingerprint(plan, medications),
    personName: plan.personName.trim(),
    planName: plan.name.trim(),
    medications: Object.fromEntries(used.map((id) => [id, infoOf(medications.get(id))])),
    schedule: buildSchedule(plan, start, weeks * 7, (id) => medicationLabel(medications.get(id))),
  };
}
