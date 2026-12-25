/** Kalenderdatei mit stabilen IDs und Zeitzone Europe/Vienna. */
import type { Generated } from '../domain/generated';
import type { Plan } from '../domain/types';
import { formatAmount } from '../domain/scheme';
import { hintsOf } from './hints';

const VTIMEZONE = [
  'BEGIN:VTIMEZONE',
  'TZID:Europe/Vienna',
  'BEGIN:DAYLIGHT',
  'DTSTART:19700329T020000',
  'RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU',
  'TZOFFSETFROM:+0100',
  'TZOFFSETTO:+0200',
  'TZNAME:CEST',
  'END:DAYLIGHT',
  'BEGIN:STANDARD',
  'DTSTART:19701025T030000',
  'RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU',
  'TZOFFSETFROM:+0200',
  'TZOFFSETTO:+0100',
  'TZNAME:CET',
  'END:STANDARD',
  'END:VTIMEZONE',
];

const escape = (v: string) => v.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');

/** Zeilen auf 75 Oktette umbrechen (RFC 5545), ohne Zeichen zu zerteilen. */
function fold(line: string): string {
  const encoder = new TextEncoder();
  let result = '';
  let length = 0;
  for (const char of line) {
    const size = encoder.encode(char).length;
    if (length + size > 74) {
      result += '\r\n ';
      length = 1;
    }
    result += char;
    length += size;
  }
  return result;
}

const stamp = (iso: string) => iso.replace(/[-:]/g, '').replace(/\.\d+/, '');

export function toIcs(g: Generated, plan: Plan): string {
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//MedPlaner//DE', 'CALSCALE:GREGORIAN', ...VTIMEZONE];
  const sequence = Math.floor(Date.parse(g.createdAt) / 60_000) - 29_000_000;
  for (const day of g.schedule.days) {
    for (const i of day.intakes) {
      const med = g.medications[i.medicationId]!;
      const entry = plan.entries.find((e) => e.id === i.entryId);
      const what = [`${formatAmount(i.amount)} × ${med.name}`, med.strength].filter(Boolean).join(' ');
      const description = [`${g.planName} für ${g.personName}`, ...(entry ? hintsOf(entry) : [])].join('\n');
      lines.push(
        'BEGIN:VEVENT',
        `UID:${g.planId}-${i.entryId}-${i.planDate}-${i.slot}@medplaner`,
        `DTSTAMP:${stamp(g.createdAt)}`,
        `SEQUENCE:${Math.max(0, sequence)}`,
        `DTSTART;TZID=Europe/Vienna:${i.date.replace(/-/g, '')}T${i.time.replace(':', '')}00`,
        'DURATION:PT5M',
        `SUMMARY:${escape(what)}`,
        `DESCRIPTION:${escape(description)}`,
        'TRANSP:TRANSPARENT',
        'END:VEVENT',
      );
    }
  }
  lines.push('END:VCALENDAR');
  return lines.map(fold).join('\r\n') + '\r\n';
}
