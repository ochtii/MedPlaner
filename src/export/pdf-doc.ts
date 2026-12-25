/** Aufbau der PDF-Dokumente (A4, schwarz-weiß lesbar). */
import type { Content, TableCell, TDocumentDefinitions } from 'pdfmake/interfaces';
import type { Generated } from '../domain/generated';
import type { Intake, PlanDay } from '../domain/schedule';
import type { Plan } from '../domain/types';
import { formatAmount } from '../domain/scheme';
import { addDays, formatDate, formatDayMonth, weekday, WEEKDAYS_LONG } from '../domain/date';
import { formatTime, todayInVienna } from '../domain/time';
import { hintsOf } from './hints';
import { DISCLAIMER, shiftText } from './texts';

export type PdfKind = { type: 'day'; days: number[]; photos: boolean } | { type: 'week' };

const GREY = '#444444';

const lines = {
  hLineWidth: (i: number) => (i === 1 ? 1.2 : 0.5),
  vLineWidth: () => 0,
  hLineColor: (i: number) => (i <= 1 ? '#000000' : '#999999'),
  paddingLeft: () => 3,
  paddingRight: () => 3,
  paddingTop: () => 4,
  paddingBottom: () => 4,
};

export function buildPdf(g: Generated, plan: Plan, kind: PdfKind): TDocumentDefinitions {
  const landscape = kind.type === 'week';
  const period = `${formatDate(g.start)} bis ${formatDate(addDays(g.start, g.schedule.days.length - 1))}`;
  const created = formatDate(todayInVienna(new Date(g.createdAt)));
  const hints = (i: { entryId: string }) => {
    const entry = plan.entries.find((e) => e.id === i.entryId);
    return entry ? hintsOf(entry).join(', ') : '';
  };
  const med = (i: { medicationId: string }) => g.medications[i.medicationId]!;

  const warnings = (dates: string[]): Content[] => {
    const list = g.schedule.warnings.filter((w) => !w.planDate || dates.includes(w.planDate));
    if (!list.length) return [];
    return [
      { text: 'Achtung – bitte beachten', bold: true, margin: [0, 8, 0, 2] },
      { ul: list.map((w) => (w.planDate ? `${formatDayMonth(w.planDate)}: ${w.text}` : w.text)), fontSize: 9 },
    ];
  };

  const asNeeded: Content[] = g.schedule.asNeeded.length
    ? [
        {
          unbreakable: true,
          stack: [
            { text: 'Bei Bedarf', style: 'section' },
            {
              ul: g.schedule.asNeeded.map((e) =>
                [[med(e).name, med(e).strength].filter(Boolean).join(' '), e.asNeededText, ...hintsOf(e), e.endDate ? `bis ${formatDate(e.endDate)}` : '']
                  .filter(Boolean)
                  .join(' · '),
              ),
            },
          ],
        },
      ]
    : [];

  const dayBlock = (day: PlanDay, photos: boolean): Content => {
    const head: TableCell[] = ['Uhrzeit', 'Menge', 'Medikament', 'Hinweis'].map((text) => ({ text, bold: true, fontSize: 8, color: GREY }));
    const rows: TableCell[][] = day.intakes.map((i) => {
      const photo = photos && /^data:image\/(jpeg|png)/.test(med(i).photo ?? '') ? med(i).photo! : null;
      return [
        {
          stack: [
            { text: i.time, bold: true, fontSize: 14 },
            ...(i.nextDay ? [{ text: `Folgetag ${formatDayMonth(i.date)}`, fontSize: 8, bold: true }] : []),
            ...(i.manual ? [{ text: 'manuell', fontSize: 8, color: GREY }] : []),
          ],
        },
        { text: `${formatAmount(i.amount)}×`, bold: true, fontSize: 12 },
        {
          stack: [
            { text: med(i).name, bold: true },
            { text: med(i).strength, fontSize: 9 },
            ...(photo ? [{ image: photo, fit: [70, 50] as [number, number], margin: [0, 3, 0, 0] as [number, number, number, number] }] : []),
          ],
        },
        {
          stack: [
            { text: hints(i), fontSize: 9 },
            ...(i.shift ? [{ text: shiftText(i.shift), fontSize: 8, color: GREY }] : []),
          ],
        },
      ];
    });
    const block: Content[] = [{ text: `${WEEKDAYS_LONG[weekday(day.date)]}, ${formatDate(day.date)}   (Aufstehen ${day.wake})`, style: 'section' }];
    if (!rows.length) block.push({ text: 'Keine Einnahme vorgesehen.', color: GREY });
    else
      block.push({
        table: { headerRows: 1, dontBreakRows: true, widths: [62, 38, '*', 180], body: [head, ...rows] },
        layout: lines,
      });
    // Ein Tag bleibt zusammen, außer er ist länger als eine Seite.
    return { unbreakable: rows.length <= 12, stack: block };
  };

  const weekBlock = (days: PlanDay[], first: boolean): Content => {
    const times = [...new Set(days.flatMap((d) => d.intakes.map((i) => i.minutes)))].sort((a, b) => a - b);
    const cell = (list: Intake[]): TableCell => ({
      stack: list.map((i) => ({
        margin: [0, 0, 0, 3],
        stack: [
          { text: [{ text: `${formatAmount(i.amount)}× `, bold: true }, med(i).name] },
          ...[med(i).strength, hints(i)].filter(Boolean).map((text) => ({ text, fontSize: 7, color: GREY })),
          ...(i.manual ? [{ text: 'manuell', fontSize: 7, color: GREY }] : []),
          ...(i.shift ? [{ text: `verschoben von ${i.shift.fromTime}`, fontSize: 7, color: GREY }] : []),
        ],
      })),
    });
    const head: TableCell[] = [
      { text: 'Uhrzeit', bold: true, fontSize: 8 },
      ...days.map((d) => ({ text: `${WEEKDAYS_LONG[weekday(d.date)]}\n${formatDayMonth(d.date)}`, bold: true, fontSize: 8 })),
    ];
    const body: TableCell[][] = times.map((t) => [
      {
        stack: [
          { text: formatTime(t), bold: true, fontSize: 12 },
          ...(t >= 1440 ? [{ text: 'Folgetag', fontSize: 7, bold: true }] : []),
        ],
      },
      ...days.map((d) => cell(d.intakes.filter((i) => i.minutes === t))),
    ]);
    const shifts = days.flatMap((d) =>
      d.intakes.filter((i) => i.shift).map((i) => `${med(i).name}: ${shiftText(i.shift!)}`),
    );
    const content: Content[] = [
      { text: `Woche ${formatDate(days[0]!.date)} bis ${formatDate(days.at(-1)!.date)}`, style: 'section' },
      body.length
        ? {
            table: { headerRows: 1, dontBreakRows: true, widths: [44, ...days.map(() => '*')], body: [head, ...body] },
            layout: { ...lines, vLineWidth: (i: number) => (i === 0 ? 0 : 0.5), vLineColor: () => '#bbbbbb' },
            fontSize: 8,
          }
        : { text: 'Keine Einnahme vorgesehen.', color: GREY },
      ...(shifts.length ? [{ ul: [...new Set(shifts)], fontSize: 8, margin: [0, 6, 0, 0] } as Content] : []),
      ...warnings(days.map((d) => d.date)),
    ];
    return first ? { stack: content } : { stack: content, pageBreak: 'before' };
  };

  let content: Content[];
  if (kind.type === 'week') {
    content = Array.from({ length: g.weeks }, (_, w) => weekBlock(g.schedule.days.slice(w * 7, w * 7 + 7), w === 0));
  } else {
    const days = kind.days.map((i) => g.schedule.days[i]!);
    content = [...warnings(days.map((d) => d.date)), ...days.map((d) => dayBlock(d, kind.photos))];
  }

  return {
    pageSize: 'A4',
    pageOrientation: landscape ? 'landscape' : 'portrait',
    pageMargins: [36, 78, 36, 44],
    info: { title: `${g.planName} – ${g.personName}`, creator: 'MedPlaner' },
    defaultStyle: { font: 'Plex', fontSize: 10, lineHeight: 1.15 },
    styles: { section: { fontSize: 12, bold: true, margin: [0, 10, 0, 4] } },
    header: () => ({
      margin: [36, 28, 36, 0],
      columns: [
        { stack: [{ text: g.planName, fontSize: 15, bold: true }, { text: g.personName, fontSize: 11 }] },
        {
          alignment: 'right',
          width: 'auto',
          stack: [
            { text: kind.type === 'week' ? 'Wochenplan' : 'Tagesplan', bold: true },
            { text: period, fontSize: 9 },
            { text: `erstellt am ${created}`, fontSize: 9, color: GREY },
          ],
        },
      ],
    }),
    footer: (page, pages) => ({
      margin: [36, 14, 36, 0],
      fontSize: 8,
      color: GREY,
      columns: [{ text: DISCLAIMER }, { text: `Seite ${page} von ${pages}`, alignment: 'right', width: 70 }],
    }),
    content: [...content, ...asNeeded],
  };
}
