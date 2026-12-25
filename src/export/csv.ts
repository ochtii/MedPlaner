import type { Generated } from '../domain/generated';
import { formatDate, WEEKDAYS_LONG, weekday } from '../domain/date';
import { formatAmount } from '../domain/scheme';
import { hintsOf } from './hints';
import type { Plan } from '../domain/types';

function cell(value: string): string {
  // Kein Formel-Einschleusen in Excel und LibreOffice.
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[";\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

/** Semikolon, UTF-8 mit BOM und CRLF: so öffnen es Excel (deutsch) und LibreOffice richtig. */
export function toCsv(g: Generated, plan: Plan): string {
  const head = ['Datum', 'Wochentag', 'Uhrzeit', 'Plantag', 'Medikament', 'Stärke', 'Menge', 'Hinweis', 'Einnehmende Person', 'Plan'];
  const rows = g.schedule.days.flatMap((day) =>
    day.intakes.map((i) => {
      const med = g.medications[i.medicationId]!;
      const entry = plan.entries.find((e) => e.id === i.entryId);
      return [
        formatDate(i.date),
        WEEKDAYS_LONG[weekday(i.date)]!,
        i.time,
        formatDate(i.planDate),
        med.name,
        med.strength,
        formatAmount(i.amount).replace(/[¼½¾]/, (s) => ({ '¼': ',25', '½': ',5', '¾': ',75' })[s]!).replace(/^,/, '0,'),
        entry ? hintsOf(entry).join(', ') : '',
        g.personName,
        g.planName,
      ];
    }),
  );
  for (const entry of g.schedule.asNeeded) {
    const med = g.medications[entry.medicationId]!;
    rows.push(['', '', 'bei Bedarf', '', med.name, med.strength, '', [entry.asNeededText, ...hintsOf(entry)].filter(Boolean).join(', '), g.personName, g.planName]);
  }
  return '﻿' + [head, ...rows].map((r) => r.map(cell).join(';')).join('\r\n') + '\r\n';
}
