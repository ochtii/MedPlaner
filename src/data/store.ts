/** Lesen und Schreiben. Die Oberfläche hält eine Kopie im Speicher und lädt nach Änderungen neu. */
import { db } from './db';
import type { Entry, Medication, Plan, Profile } from '../domain/types';
import type { Generated } from '../domain/generated';
import { addDays } from '../domain/date';
import { todayInVienna } from '../domain/time';

export const newId = (): string =>
  globalThis.crypto?.randomUUID?.() ??
  `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

const now = () => new Date().toISOString();

export function newMedication(values: Partial<Medication> = {}): Medication {
  return {
    id: newId(),
    name: '',
    substance: '',
    strength: '',
    unit: 'mg',
    form: '',
    photo: null,
    barcode: '',
    note: '',
    archived: false,
    createdAt: now(),
    updatedAt: now(),
    ...values,
  };
}

export const newProfile = (name: string): Profile => ({ id: newId(), name, createdAt: now(), updatedAt: now() });

export function newPlan(profile: Profile, name: string): Plan {
  return {
    id: newId(),
    profileId: profile.id,
    personName: profile.name,
    name,
    wake: { mode: 'same', time: '07:00', days: Array(7).fill('07:00') },
    intervalMinutes: null,
    entries: [],
    rules: [],
    createdAt: now(),
    updatedAt: now(),
  };
}

export function newEntry(medicationId: string): Entry {
  return {
    id: newId(),
    medicationId,
    kind: 'scheme',
    scheme: '',
    rhythm: { type: 'daily' },
    endDate: null,
    asNeededText: '',
    fasting: false,
    withFood: false,
    hintText: '',
    intervalMinutes: null,
    manualTimes: {},
  };
}

export const defaultStart = (): string => todayInVienna();
export const tomorrow = (): string => addDays(todayInVienna(), 1);

export interface Data {
  medications: Medication[];
  profiles: Profile[];
  plans: Plan[];
  generated: Generated[];
  activeProfileId: string;
  lastBackupAt: string | null;
}

export async function loadData(): Promise<Data> {
  const d = await db();
  let profiles = await d.getAll('profiles');
  if (profiles.length === 0) {
    const first = newProfile('Ich');
    await d.put('profiles', first);
    profiles = [first];
  }
  profiles.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const stored = (await d.get('meta', 'activeProfileId')) as string | undefined;
  return {
    medications: await d.getAll('medications'),
    profiles,
    plans: await d.getAll('plans'),
    generated: await d.getAll('generated'),
    activeProfileId: profiles.some((p) => p.id === stored) ? stored! : profiles[0]!.id,
    lastBackupAt: ((await d.get('meta', 'lastBackupAt')) as string | undefined) ?? null,
  };
}

export async function saveMedication(m: Medication): Promise<void> {
  await (await db()).put('medications', { ...m, updatedAt: now() });
}

export async function savePlan(p: Plan): Promise<void> {
  await (await db()).put('plans', { ...p, updatedAt: now() });
}

export async function saveProfile(p: Profile): Promise<void> {
  await (await db()).put('profiles', { ...p, updatedAt: now() });
}

export async function saveGenerated(g: Generated): Promise<void> {
  await (await db()).put('generated', g);
}

export async function setMeta(key: 'activeProfileId' | 'lastBackupAt', value: string): Promise<void> {
  await (await db()).put('meta', value, key);
}

export async function deletePlan(id: string): Promise<void> {
  const tx = (await db()).transaction(['plans', 'generated'], 'readwrite');
  await Promise.all([tx.objectStore('plans').delete(id), tx.objectStore('generated').delete(id), tx.done]);
}

export const plansUsing = (plans: Plan[], medicationId: string): Plan[] =>
  plans.filter((p) => p.entries.some((e) => e.medicationId === medicationId));

/** Löscht das Medikament samt seiner Einträge und Regeln in allen Plänen. */
export async function deleteMedication(id: string): Promise<void> {
  const tx = (await db()).transaction(['medications', 'plans'], 'readwrite');
  const plans = tx.objectStore('plans');
  for (const plan of await plans.getAll()) {
    const entries = plan.entries.filter((e) => e.medicationId !== id);
    const rules = plan.rules.filter((r) => r.a !== id && r.b !== id);
    if (entries.length !== plan.entries.length || rules.length !== plan.rules.length)
      await plans.put({ ...plan, entries, rules, updatedAt: now() });
  }
  await tx.objectStore('medications').delete(id);
  await tx.done;
}

export async function deleteProfile(id: string): Promise<void> {
  const tx = (await db()).transaction(['profiles', 'plans', 'generated'], 'readwrite');
  for (const plan of await tx.objectStore('plans').getAll()) {
    if (plan.profileId !== id) continue;
    await tx.objectStore('plans').delete(plan.id);
    await tx.objectStore('generated').delete(plan.id);
  }
  await tx.objectStore('profiles').delete(id);
  await tx.done;
}

export function duplicatePlan(plan: Plan): Plan {
  return {
    ...structuredClone(plan),
    id: newId(),
    name: `${plan.name} (Kopie)`,
    entries: plan.entries.map((e) => ({ ...structuredClone(e), id: newId() })),
    createdAt: now(),
    updatedAt: now(),
  };
}

export const duplicateMedication = (m: Medication): Medication =>
  newMedication({ ...m, id: newId(), name: `${m.name} (Kopie)`, barcode: '', archived: false, createdAt: now() });
