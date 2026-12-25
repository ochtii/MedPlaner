import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { resetDb, db } from '../../src/data/db';
import { createBackup, importBackup, parseBackup, preview } from '../../src/data/backup';
import { deleteMedication, loadData, newMedication, newProfile, saveMedication, savePlan, saveProfile, duplicatePlan } from '../../src/data/store';
import { fingerprint, generate, planProblems } from '../../src/domain/generated';
import { toCsv } from '../../src/export/csv';
import { toIcs } from '../../src/export/ics';
import { entry, plan, rule } from './helpers';

const PHOTO = 'data:image/jpeg;base64,/9j/4AAQSkZJRg==';

async function seed() {
  const profile = { ...newProfile('Erika Mustermann'), id: 'u1' };
  const other = { ...newProfile('Max Muster'), id: 'u2' };
  await saveProfile(profile);
  await saveProfile(other);
  await saveMedication(newMedication({ id: 'm1', name: 'Übungsmittel Ä', strength: '2,5', photo: PHOTO, barcode: '9001234567896' }));
  await saveMedication(newMedication({ id: 'm2', name: 'Testtropfen', unit: 'Tropfen', strength: '10' }));
  await saveMedication(newMedication({ id: 'm3', name: 'Unbenutzt', archived: true }));
  await savePlan(
    plan(
      [
        entry('m1', '1-0-½', { hintText: 'Größe; "süß"', fasting: true, manualTimes: { '2': '21:00' } }),
        entry('m2', '1-1-2-1', { rhythm: { type: 'cycle', on: 21, off: 7, start: '2026-12-01' }, endDate: '2027-03-01' }),
        entry('m2', '', { kind: 'asNeeded', asNeededText: '=höchstens 3' }),
      ],
      { rules: [rule('before', 'm1', 'm2', 60)], personName: 'Erika Mustermann', name: 'Übungsplan' },
    ),
  );
  await savePlan(plan([entry('m1', '1', { rhythm: { type: 'weekdays', days: [1] } })], { id: 'p2', profileId: 'u2', intervalMinutes: 300 }));
}

const content = async () => {
  const d = await loadData();
  const sort = <T extends { id: string }>(a: T[]) => [...a].sort((x, y) => x.id.localeCompare(y.id));
  return { profiles: sort(d.profiles), medications: sort(d.medications), plans: sort(d.plans) };
};

beforeEach(async () => {
  await resetDb();
});

describe('Sicherung', () => {
  it('hin und zurück ohne Datenverlust (mit Fotos)', async () => {
    await seed();
    const before = await content();
    const file = JSON.stringify(createBackup(await loadData(), null));
    await resetDb();
    const parsed = parseBackup(file);
    if (!parsed.ok) throw new Error(parsed.error);
    await importBackup(parsed.backup, 'replace');
    expect(await content()).toEqual(before);
  });

  it('einzelnes Profil: nur dessen Pläne und Medikamente; Ersetzen lässt andere Profile', async () => {
    await seed();
    const backup = createBackup(await loadData(), 'u2');
    expect(backup.plans.map((p) => p.id)).toEqual(['p2']);
    expect(backup.medications.map((m) => m.id)).toEqual(['m1']);
    await importBackup(backup, 'replace');
    expect((await content()).plans).toHaveLength(2);
    expect((await content()).medications).toHaveLength(3);
  });

  it('Zusammenführen: der neuere Stand gewinnt', async () => {
    await seed();
    const backup = createBackup(await loadData(), null);
    await saveMedication({ ...(await content()).medications[0]!, name: 'Neu benannt' });
    await importBackup(backup, 'merge');
    expect((await content()).medications[0]!.name).toBe('Neu benannt');
    expect(preview(backup, await loadData()).medications).toEqual({ total: 3, existing: 3, added: 0 });
  });

  it.each([
    'kein json',
    '{"app":"andere"}',
    '{"app":"medplaner","version":99}',
    '{"app":"medplaner","version":1,"exportedAt":"x","scope":"all","profiles":[],"medications":[{}],"plans":[]}',
  ])('lehnt ungültige Dateien ab: %s', (text) => expect(parseBackup(text).ok).toBe(false));

  it('lehnt Foto-Adressen aus dem Netz ab', async () => {
    await seed();
    const backup = createBackup(await loadData(), null);
    backup.medications[0]!.photo = 'https://example.org/x.jpg';
    expect(parseBackup(JSON.stringify(backup)).ok).toBe(false);
  });

  it('bei einem Fehler beim Schreiben bleibt der alte Stand', async () => {
    await seed();
    const before = await content();
    const backup = createBackup(await loadData(), null);
    // Funktionen lassen sich nicht speichern: der Import scheitert mitten in der Transaktion.
    (backup.plans[1] as unknown as Record<string, unknown>).kaputt = () => 1;
    await expect(importBackup(backup, 'replace')).rejects.toThrow();
    expect(await content()).toEqual(before);
  });
});

describe('Medikament löschen', () => {
  it('entfernt Einträge und Regeln aus den Plänen', async () => {
    await seed();
    await deleteMedication('m1');
    const plans = await (await db()).getAll('plans');
    expect(plans.flatMap((p) => p.entries).some((e) => e.medicationId === 'm1')).toBe(false);
    expect(plans.flatMap((p) => p.rules)).toEqual([]);
  });
});

describe('Erzeugen und Exportieren', () => {
  async function make() {
    await seed();
    const data = await loadData();
    const p = data.plans.find((x) => x.id === 'p1')!;
    const meds = new Map(data.medications.map((m) => [m.id, m]));
    return { p, meds, g: generate(p, meds, '2026-12-31', 1, new Date('2026-12-25T10:00:00Z')) };
  }

  it('erkennt Änderungen', async () => {
    const { p, meds, g } = await make();
    expect(planProblems(p, meds)).toEqual([]);
    expect(fingerprint(p, meds)).toBe(g.fingerprint);
    expect(fingerprint({ ...p, name: 'anders' }, meds)).not.toBe(g.fingerprint);
    meds.set('m1', { ...meds.get('m1')!, strength: '5' });
    expect(fingerprint(p, meds)).not.toBe(g.fingerprint);
    expect(duplicatePlan(p).entries[0]!.id).not.toBe(p.entries[0]!.id);
  });

  it('CSV: BOM, Umlaute, echtes Datum, keine Formeln', async () => {
    const { p, g } = await make();
    const csv = toCsv(g, p);
    expect(csv.startsWith('﻿Datum;Wochentag;Uhrzeit')).toBe(true);
    expect(csv).toContain('Übungsmittel Ä');
    expect(csv).toContain('01.01.2027;Freitag;00:30;31.12.2026;Testtropfen');
    expect(csv).toContain('"nüchtern, Größe; ""süß"""');
    expect(csv).toContain("'=höchstens 3");
    expect(csv).toContain(';0,5;');
  });

  it('ICS: stabile IDs, echtes Datum, Zeilenlänge', async () => {
    const { p, meds, g } = await make();
    const ics = toIcs(g, p);
    const uids = (text: string) => text.replace(/\r\n /g, '').match(/UID:.*/g)!;
    expect(uids(toIcs(generate(p, meds, '2026-12-31', 1), p))).toEqual(uids(ics));
    expect(new Set(uids(ics)).size).toBe(uids(ics).length);
    expect(ics).toContain('DTSTART;TZID=Europe/Vienna:20270101T003000');
    for (const line of ics.split('\r\n')) expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
  });
});
