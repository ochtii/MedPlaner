import { formatDuration } from '../domain/time';
import type { Shift } from '../domain/rules';

export const DISCLAIMER = 'Berechnet aus deinen Angaben. Zeiten und Abstände mit Arzt oder Apotheke abklären.';

export const shiftText = (s: Shift): string =>
  `Verschoben von ${s.fromTime} um ${formatDuration(s.byMinutes)} (${s.reason}).`;
