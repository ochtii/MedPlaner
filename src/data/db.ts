import { openDB, deleteDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { Medication, Plan, Profile } from '../domain/types';
import type { Generated } from '../domain/generated';

export const DB_NAME = 'medplaner';
export const DB_VERSION = 1;

interface Schema extends DBSchema {
  medications: { key: string; value: Medication };
  profiles: { key: string; value: Profile };
  plans: { key: string; value: Plan };
  generated: { key: string; value: Generated };
  meta: { key: string; value: unknown };
}

let handle: Promise<IDBPDatabase<Schema>> | null = null;

export function db(): Promise<IDBPDatabase<Schema>> {
  handle ??= openDB<Schema>(DB_NAME, DB_VERSION, {
    upgrade(d, oldVersion) {
      // Neue Versionen ergänzen hier eine Stufe, ohne Daten zu verwerfen.
      if (oldVersion < 1) {
        d.createObjectStore('medications', { keyPath: 'id' });
        d.createObjectStore('profiles', { keyPath: 'id' });
        d.createObjectStore('plans', { keyPath: 'id' });
        d.createObjectStore('generated', { keyPath: 'planId' });
        d.createObjectStore('meta');
      }
    },
  });
  return handle;
}

/** Nur für Tests. */
export async function resetDb(): Promise<void> {
  if (handle) (await handle).close();
  handle = null;
  await deleteDB(DB_NAME);
}
