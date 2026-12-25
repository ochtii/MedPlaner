/** JSON-Sicherung: erzeugen, prüfen, Vorschau und Import in einer Transaktion. */
import { db } from './db';
import { STRENGTH_UNITS, type Entry, type Medication, type Plan, type Profile, type Rhythm, type Rule } from '../domain/types';
import type { Data } from './store';

export const BACKUP_VERSION = 1;

export interface Backup {
  app: 'medplaner';
  version: number;
  exportedAt: string;
  scope: 'all' | 'profile';
  profiles: Profile[];
  medications: Medication[];
  plans: Plan[];
}

export function createBackup(data: Data, profileId: string | null, now: Date = new Date()): Backup {
  const profiles = profileId ? data.profiles.filter((p) => p.id === profileId) : data.profiles;
  const plans = profileId ? data.plans.filter((p) => p.profileId === profileId) : data.plans;
  const used = new Set(plans.flatMap((p) => p.entries.map((e) => e.medicationId)));
  for (const p of plans) for (const r of p.rules) used.add(r.a).add(r.b);
  return {
    app: 'medplaner',
    version: BACKUP_VERSION,
    exportedAt: now.toISOString(),
    scope: profileId ? 'profile' : 'all',
    profiles,
    medications: profileId ? data.medications.filter((m) => used.has(m.id)) : data.medications,
    plans,
  };
}

class Invalid extends Error {}

type Obj = Record<string, unknown>;

function fail(where: string): never {
  throw new Invalid(`Die Datei ist beschädigt oder wurde verändert: ${where}.`);
}
const obj = (v: unknown, where: string): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : fail(where));
const str = (v: unknown, where: string): string => (typeof v === 'string' ? v : fail(where));
const id = (v: unknown, where: string): string => str(v, where) || fail(where);
const bool = (v: unknown, where: string): boolean => (typeof v === 'boolean' ? v : fail(where));
const num = (v: unknown, where: string): number => (typeof v === 'number' && Number.isFinite(v) ? v : fail(where));
const list = <T>(v: unknown, where: string, item: (v: unknown, where: string) => T): T[] =>
  Array.isArray(v) ? v.map((x, i) => item(x, `${where} ${i + 1}`)) : fail(where);
const oneOf = <T extends string>(v: unknown, values: readonly T[], where: string): T =>
  values.includes(v as T) ? (v as T) : fail(where);

function medication(v: unknown, w: string): Medication {
  const o = obj(v, w);
  const photo = o.photo === null ? null : str(o.photo, `${w}, Foto`);
  // Nur eingebettete Bilder, keine Adressen im Netz.
  if (photo !== null && !/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(photo)) fail(`${w}, Foto`);
  return {
    id: id(o.id, w),
    name: str(o.name, `${w}, Name`).trim() || fail(`${w}, Name`),
    substance: str(o.substance, w),
    strength: str(o.strength, w),
    unit: oneOf(o.unit, STRENGTH_UNITS, `${w}, Einheit`),
    form: str(o.form, w),
    photo,
    barcode: str(o.barcode, w),
    note: str(o.note, w),
    archived: bool(o.archived, w),
    createdAt: str(o.createdAt, w),
    updatedAt: str(o.updatedAt, w),
  };
}

function rhythm(v: unknown, w: string): Rhythm {
  const o = obj(v, w);
  const type = oneOf(o.type, ['daily', 'weekdays', 'interval', 'cycle'] as const, `${w}, Rhythmus`);
  if (type === 'daily') return { type };
  if (type === 'weekdays') return { type, days: list(o.days, w, num) };
  if (type === 'interval') return { type, every: num(o.every, w), start: str(o.start, w) };
  return { type, on: num(o.on, w), off: num(o.off, w), start: str(o.start, w) };
}

function entry(v: unknown, w: string): Entry {
  const o = obj(v, w);
  const manual = obj(o.manualTimes, w);
  return {
    id: id(o.id, w),
    medicationId: id(o.medicationId, w),
    kind: oneOf(o.kind, ['scheme', 'asNeeded'] as const, w),
    scheme: str(o.scheme, w),
    rhythm: rhythm(o.rhythm, w),
    endDate: o.endDate === null ? null : str(o.endDate, w),
    asNeededText: str(o.asNeededText, w),
    fasting: bool(o.fasting, w),
    withFood: bool(o.withFood, w),
    hintText: str(o.hintText, w),
    intervalMinutes: o.intervalMinutes === null ? null : num(o.intervalMinutes, w),
    manualTimes: Object.fromEntries(Object.entries(manual).map(([k, t]) => [k, str(t, w)])),
  };
}

function rule(v: unknown, w: string): Rule {
  const o = obj(v, w);
  return {
    id: id(o.id, w),
    type: oneOf(o.type, ['before', 'after', 'distance'] as const, w),
    a: str(o.a, w),
    b: str(o.b, w),
    minutes: num(o.minutes, w),
  };
}

function plan(v: unknown, w: string): Plan {
  const o = obj(v, w);
  const wake = obj(o.wake, w);
  return {
    id: id(o.id, w),
    profileId: id(o.profileId, w),
    personName: str(o.personName, w),
    name: str(o.name, w),
    wake: { mode: oneOf(wake.mode, ['same', 'perDay'] as const, w), time: str(wake.time, w), days: list(wake.days, w, str) },
    intervalMinutes: o.intervalMinutes === null ? null : num(o.intervalMinutes, w),
    entries: list(o.entries, `${w}, Eintrag`, entry),
    rules: list(o.rules, `${w}, Regel`, rule),
    createdAt: str(o.createdAt, w),
    updatedAt: str(o.updatedAt, w),
  };
}

function profile(v: unknown, w: string): Profile {
  const o = obj(v, w);
  return { id: id(o.id, w), name: str(o.name, w), createdAt: str(o.createdAt, w), updatedAt: str(o.updatedAt, w) };
}

export type ParseResult = { ok: true; backup: Backup } | { ok: false; error: string };

export function parseBackup(text: string): ParseResult {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, error: 'Das ist keine gültige JSON-Datei.' };
  }
  try {
    const o = obj(raw, 'Inhalt');
    if (o.app !== 'medplaner') return { ok: false, error: 'Das ist keine MedPlaner-Sicherung.' };
    const version = num(o.version, 'Versionsnummer');
    if (version > BACKUP_VERSION)
      return { ok: false, error: 'Die Sicherung stammt aus einer neueren Version. Bitte zuerst die Seite neu laden.' };
    if (version < 1) fail('Versionsnummer');
    const backup: Backup = {
      app: 'medplaner',
      version,
      exportedAt: str(o.exportedAt, 'Datum'),
      scope: oneOf(o.scope, ['all', 'profile'] as const, 'Umfang'),
      profiles: list(o.profiles, 'Profil', profile),
      medications: list(o.medications, 'Medikament', medication),
      plans: list(o.plans, 'Plan', plan),
    };
    const profiles = new Set(backup.profiles.map((p) => p.id));
    if (backup.plans.some((p) => !profiles.has(p.profileId))) fail('Ein Plan gehört zu keinem Profil');
    for (const [name, items] of [
      ['Profile', backup.profiles],
      ['Medikamente', backup.medications],
      ['Pläne', backup.plans],
    ] as const)
      if (new Set(items.map((i) => i.id)).size !== items.length) fail(`${name} kommen doppelt vor`);
    return { ok: true, backup };
  } catch (error) {
    if (error instanceof Invalid) return { ok: false, error: error.message };
    throw error;
  }
}

export interface Counts {
  total: number;
  added: number;
  existing: number;
}

export function preview(backup: Backup, data: Data): Record<'profiles' | 'medications' | 'plans', Counts> {
  const count = (incoming: { id: string }[], current: { id: string }[]): Counts => {
    const ids = new Set(current.map((c) => c.id));
    const existing = incoming.filter((i) => ids.has(i.id)).length;
    return { total: incoming.length, existing, added: incoming.length - existing };
  };
  return {
    profiles: count(backup.profiles, data.profiles),
    medications: count(backup.medications, data.medications),
    plans: count(backup.plans, data.plans),
  };
}

/**
 * merge: Neues kommt dazu, bei gleichem Eintrag gewinnt der zuletzt geänderte.
 * replace: Sicherung aller Profile ersetzt alles; Sicherung eines Profils ersetzt nur dieses Profil.
 * Alles in einer Transaktion: bei einem Fehler bleibt der alte Stand.
 */
export async function importBackup(backup: Backup, mode: 'merge' | 'replace'): Promise<void> {
  const tx = (await db()).transaction(['profiles', 'medications', 'plans', 'generated'], 'readwrite');
  const profiles = tx.objectStore('profiles');
  const medications = tx.objectStore('medications');
  const plans = tx.objectStore('plans');
  const generated = tx.objectStore('generated');
  try {
    if (mode === 'replace' && backup.scope === 'all') {
      await Promise.all([profiles.clear(), medications.clear(), plans.clear(), generated.clear()]);
    } else if (mode === 'replace') {
      const replaced = new Set(backup.profiles.map((p) => p.id));
      for (const p of await plans.getAll()) {
        if (!replaced.has(p.profileId)) continue;
        await plans.delete(p.id);
        await generated.delete(p.id);
      }
    }
    const put = async <T extends { id: string; updatedAt: string }>(
      store: { get(id: string): Promise<T | undefined>; put(v: T): Promise<unknown> },
      items: T[],
    ) => {
      for (const item of items) {
        const old = mode === 'merge' ? await store.get(item.id) : undefined;
        if (!old || item.updatedAt > old.updatedAt) await store.put(item);
      }
    };
    await put(profiles, backup.profiles);
    await put(medications, backup.medications);
    await put(plans, backup.plans);
    await tx.done;
  } catch (error) {
    try {
      tx.abort();
    } catch {
      /* bereits abgebrochen */
    }
    await tx.done.catch(() => {});
    throw error;
  }
}
