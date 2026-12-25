import { createContext, useContext } from 'react';
import type { Data } from '../data/store';
import type { Entry, Medication, Plan, Profile } from '../domain/types';

export interface Confirm {
  title: string;
  body: React.ReactNode;
  confirm: string;
  danger?: boolean;
  /** weitere Möglichkeit, z. B. archivieren statt löschen */
  alternative?: string;
}

export interface App {
  data: Data;
  profile: Profile;
  meds: Map<string, Medication>;
  reload(): Promise<void>;
  /** sofort sichtbar und sofort gespeichert */
  updatePlan(plan: Plan): void;
  /** einen entfernten Eintrag wieder einsetzen */
  restoreEntry(planId: string, entry: Entry, index: number): void;
  selectProfile(id: string): Promise<void>;
  ask(options: Confirm): Promise<'confirm' | 'alternative' | null>;
  toast(text: string, undo?: () => void): void;
  /** führt eine Aktion aus und zeigt Fehler verständlich an */
  guard(action: () => Promise<unknown>): Promise<boolean>;
}

export const AppContext = createContext<App | null>(null);

export function useApp(): App {
  const app = useContext(AppContext);
  if (!app) throw new Error('AppContext fehlt');
  return app;
}
