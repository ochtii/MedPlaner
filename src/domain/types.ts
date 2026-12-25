export type StrengthUnit = 'mg' | 'µg' | 'g' | 'ml' | 'IE' | 'Tropfen' | 'frei';
export const STRENGTH_UNITS: StrengthUnit[] = ['mg', 'µg', 'g', 'ml', 'IE', 'Tropfen', 'frei'];

export interface Medication {
  id: string;
  name: string;
  substance: string;
  strength: string;
  unit: StrengthUnit;
  form: string;
  /** verkleinertes JPEG als Data-URL */
  photo: string | null;
  barcode: string;
  note: string;
  archived: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Profile {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
}

export interface WakeSettings {
  mode: 'same' | 'perDay';
  /** "HH:MM" */
  time: string;
  /** Montag bis Sonntag */
  days: string[];
}

export type Rhythm =
  | { type: 'daily' }
  | { type: 'weekdays'; days: number[] } // 0 = Montag
  | { type: 'interval'; every: number; start: string }
  | { type: 'cycle'; on: number; off: number; start: string };

export interface Entry {
  id: string;
  medicationId: string;
  kind: 'scheme' | 'asNeeded';
  scheme: string;
  rhythm: Rhythm;
  endDate: string | null;
  asNeededText: string;
  fasting: boolean;
  withFood: boolean;
  hintText: string;
  /** Abstand in Minuten, null = aus dem Schema */
  intervalMinutes: number | null;
  /** Stelle im Schema -> "HH:MM" */
  manualTimes: Record<string, string>;
}

export type RuleType = 'before' | 'after' | 'distance';

export interface Rule {
  id: string;
  type: RuleType;
  a: string; // medicationId
  b: string; // medicationId
  minutes: number;
}

export interface Plan {
  id: string;
  profileId: string;
  personName: string;
  name: string;
  wake: WakeSettings;
  /** Abstand für alle Einträge, null = aus dem Schema */
  intervalMinutes: number | null;
  entries: Entry[];
  rules: Rule[];
  createdAt: string;
  updatedAt: string;
}
