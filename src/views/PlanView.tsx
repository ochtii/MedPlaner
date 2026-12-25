import { useState } from 'react';
import { CalendarPlus, ChevronLeft, ChevronRight, FileDown, FileSpreadsheet, RefreshCw } from 'lucide-react';
import { useApp } from '../ui/app-context';
import { Back, Notice, Segmented, Title } from '../ui/components';
import { saveGenerated } from '../data/store';
import { fingerprint, generate, planProblems, type Generated } from '../domain/generated';
import type { Intake, Warning } from '../domain/schedule';
import { formatAmount } from '../domain/scheme';
import { addDays, formatDate, formatDayMonth, toDayNumber, weekday, WEEKDAYS_LONG, WEEKDAYS_SHORT } from '../domain/date';
import { todayInVienna } from '../domain/time';
import { hintsOf } from '../export/hints';
import { deliver, fileName } from '../export/download';
import { toCsv } from '../export/csv';
import { toIcs } from '../export/ics';
import type { Plan } from '../domain/types';
import { DISCLAIMER, shiftText } from '../export/texts';
import { NotFound } from './NotFound';

function Row({ intake, g, plan, photo, short }: { intake: Intake; g: Generated; plan: Plan; photo?: boolean; short?: boolean }) {
  const med = g.medications[intake.medicationId]!;
  const entry = plan.entries.find((e) => e.id === intake.entryId);
  const hints = entry ? hintsOf(entry) : [];
  return (
    <li className="intake">
      <div>
        <span className="time">{intake.time}</span>
        {intake.nextDay && (
          <span className="tag next-day">
            Folgetag <span>{formatDayMonth(intake.date)}</span>
          </span>
        )}
      </div>
      <div>
        <div className="name">{med.name}</div>
        {med.strength && <div className="small">{med.strength}</div>}
        {hints.length > 0 && <div className="small muted">{hints.join(', ')}</div>}
        {intake.manual && <span className="tag">manuelle Zeit</span>}
        {intake.shift && <div className="small muted">{short ? `verschoben von ${intake.shift.fromTime}` : shiftText(intake.shift)}</div>}
        {photo && med.photo && <img className="thumb" src={med.photo} alt={`Foto ${med.name}`} />}
      </div>
      <div className="amount">
        {formatAmount(intake.amount)}
        <span aria-hidden>×</span>
        <span className="sr-only"> mal</span>
      </div>
    </li>
  );
}

function WarningBox({ title, list, dated }: { title: string; list: Warning[]; dated: boolean }) {
  if (!list.length) return null;
  return (
    <Notice warn>
      <strong>{title}</strong>
      <ul>
        {list.map((w, i) => (
          <li key={i}>
            {w.planDate && dated ? `${WEEKDAYS_SHORT[weekday(w.planDate)]} ${formatDayMonth(w.planDate)}: ` : ''}
            {w.text}
          </li>
        ))}
      </ul>
    </Notice>
  );
}

export function PlanView({ planId }: { planId: string }) {
  const app = useApp();
  const plan = app.data.plans.find((p) => p.id === planId);
  const g = app.data.generated.find((x) => x.planId === planId);
  const [tab, setTab] = useState<'day' | 'week'>('day');
  const [day, setDay] = useState(() => {
    if (!g) return 0;
    const today = toDayNumber(todayInVienna()) - toDayNumber(g.start);
    return today >= 0 && today < g.weeks * 7 ? today : 0;
  });
  const [photos, setPhotos] = useState(false);
  const [busy, setBusy] = useState(false);

  if (!plan) return <NotFound what="Diesen Plan" to="plaene" />;
  if (!g)
    return (
      <div className="stack">
        <Back to={`plan/${plan.id}`}>{plan.name}</Back>
        <Title>Noch nicht generiert</Title>
        <p>Wähle beim Plan Startdatum und Zeitraum und tippe auf „Generieren“.</p>
      </div>
    );

  const stale = g.fingerprint !== fingerprint(plan, app.meds);
  const days = g.schedule.days;
  const index = Math.min(day, days.length - 1);
  const week = Math.floor(index / 7);
  const current = days[index]!;
  const period = `${formatDate(g.start)} bis ${formatDate(addDays(g.start, days.length - 1))}`;
  const base = fileName(g.planName, g.personName, g.start);
  const hasPhotos = Object.values(g.medications).some((m) => m.photo);

  const regenerate = async () => {
    const problems = planProblems(plan, app.meds);
    if (problems.length) {
      app.toast(problems[0]!);
      return;
    }
    await app.guard(async () => {
      await saveGenerated(generate(plan, app.meds, g.start, g.weeks));
      await app.reload();
    });
  };

  const exportAs = async (kind: 'pdf-day' | 'pdf-days' | 'pdf-week' | 'csv' | 'ics') => {
    if (stale) {
      const answer = await app.ask({
        title: 'Plan ist nicht mehr aktuell',
        body: 'Seit dem Generieren wurde etwas geändert. Exportiert würde der alte Stand.',
        confirm: 'Alten Stand exportieren',
      });
      if (answer !== 'confirm') return;
    }
    setBusy(true);
    try {
      if (kind === 'csv') await deliver(new Blob([toCsv(g, plan)], { type: 'text/csv;charset=utf-8' }), `${base}.csv`);
      else if (kind === 'ics') await deliver(new Blob([toIcs(g, plan)], { type: 'text/calendar;charset=utf-8' }), `${base}.ics`);
      else {
        const { createPdf } = await import('../export/pdf');
        const which = kind === 'pdf-week' ? { type: 'week' as const } : { type: 'day' as const, days: kind === 'pdf-day' ? [index] : days.map((_, i) => i), photos };
        const blob = await createPdf(g, plan, which);
        await deliver(blob, `${base}_${kind === 'pdf-week' ? 'Wochenplan' : kind === 'pdf-day' ? `Tagesplan_${current.date}` : 'Tagesplaene'}.pdf`);
      }
    } catch (error) {
      if (!(error instanceof Error && error.name === 'AbortError')) app.toast('Der Export ist fehlgeschlagen. Bitte erneut versuchen.');
    } finally {
      setBusy(false);
    }
  };

  const move = (step: number) => setDay(Math.max(0, Math.min(days.length - 1, index + step)));
  const weekDays = days.slice(week * 7, week * 7 + 7);
  const shownDates = new Set((tab === 'day' ? [current] : weekDays).map((d) => d.date));
  const warnings = g.schedule.warnings.filter((w) => !w.planDate || shownDates.has(w.planDate));
  const otherWarnings = g.schedule.warnings.length - warnings.length;

  return (
    <div className="stack">
      <Back to={`plan/${plan.id}`}>Plan bearbeiten</Back>
      <div className="plan-head">
        <Title>{g.planName}</Title>
        <p>
          <strong>{g.personName}</strong>
        </p>
        <p className="small muted">
          {period} · erstellt am {formatDate(todayInVienna(new Date(g.createdAt)))}
        </p>
      </div>

      {stale && (
        <Notice warn>
          <div className="row between">
            <strong>Dieser Plan ist nicht mehr aktuell. Seit dem Generieren wurde etwas geändert.</strong>
            <button type="button" className="btn primary" onClick={regenerate}>
              <RefreshCw size={18} aria-hidden /> Neu generieren
            </button>
          </div>
        </Notice>
      )}

      <Segmented
        label="Ansicht"
        value={tab}
        options={[
          ['day', 'Tagesplan'],
          ['week', 'Wochenplan'],
        ]}
        onChange={setTab}
      />

      <div className="day-nav">
        <button type="button" className="btn" onClick={() => move(tab === 'day' ? -1 : -7)} disabled={tab === 'day' ? index === 0 : week === 0} aria-label={tab === 'day' ? 'Vorheriger Tag' : 'Vorherige Woche'}>
          <ChevronLeft size={20} aria-hidden />
        </button>
        <h2 aria-live="polite">
          {tab === 'day'
            ? `${WEEKDAYS_LONG[weekday(current.date)]}, ${formatDate(current.date)}`
            : `${formatDayMonth(weekDays[0]!.date)} – ${formatDate(weekDays.at(-1)!.date)}`}
        </h2>
        <button type="button" className="btn" onClick={() => move(tab === 'day' ? 1 : 7)} disabled={tab === 'day' ? index === days.length - 1 : week === g.weeks - 1} aria-label={tab === 'day' ? 'Nächster Tag' : 'Nächste Woche'}>
          <ChevronRight size={20} aria-hidden />
        </button>
      </div>

      <WarningBox title="Bitte beachten" list={warnings.filter((w) => !w.spacing)} dated={tab === 'week'} />
      {warnings.some((w) => w.spacing) && (
        <p className="small">
          <a
            href="#abstand"
            onClick={(e) => {
              e.preventDefault();
              document.getElementById('abstand')?.scrollIntoView();
            }}
          >
            {warnings.filter((w) => w.spacing).length} Hinweise zu verkürzten Abständen unter dem Plan
          </a>
        </p>
      )}
      {otherWarnings > 0 && <p className="small muted">{otherWarnings} weitere Hinweise an anderen Tagen.</p>}

      {tab === 'day' ? (
        <>
          <p className="small muted">Aufstehen um {current.wake}</p>
          {current.intakes.length === 0 ? (
            <p className="empty">An diesem Tag ist keine Einnahme vorgesehen.</p>
          ) : (
            <ul className="intakes">
              {current.intakes.map((i) => (
                <Row key={i.key} intake={i} g={g} plan={plan} photo={photos} />
              ))}
            </ul>
          )}
          {hasPhotos && (
            <label className="check">
              <input type="checkbox" checked={photos} onChange={(e) => setPhotos(e.target.checked)} /> Fotos anzeigen (auch im PDF)
            </label>
          )}
        </>
      ) : (
        <div className="week">
          {weekDays.map((d) => (
            <section className="week-day" key={d.date} aria-label={`${WEEKDAYS_LONG[weekday(d.date)]} ${formatDate(d.date)}`}>
              <h3>
                {WEEKDAYS_SHORT[weekday(d.date)]} {formatDayMonth(d.date)}
              </h3>
              {d.intakes.length === 0 ? (
                <p className="small muted">keine Einnahme</p>
              ) : (
                <ul className="intakes">
                  {d.intakes.map((i) => (
                    <Row key={i.key} intake={i} g={g} plan={plan} short />
                  ))}
                </ul>
              )}
            </section>
          ))}
        </div>
      )}

      <div id="abstand">
        <WarningBox title="Verkürzte Abstände" list={warnings.filter((w) => w.spacing)} dated={tab === 'week'} />
      </div>

      {g.schedule.asNeeded.length > 0 && (
        <section className="section" aria-labelledby="asneeded">
          <h2 id="asneeded">Bei Bedarf</h2>
          <ul className="list">
            {g.schedule.asNeeded.map((e) => {
              const med = g.medications[e.medicationId]!;
              return (
                <li key={e.id} style={{ padding: 'var(--s3) 0' }}>
                  <strong>{med.name}</strong> {med.strength}
                  <div className="small">{[e.asNeededText, ...hintsOf(e)].filter(Boolean).join(' · ')}</div>
                  {e.endDate && <div className="small muted">bis {formatDate(e.endDate)}</div>}
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <p className="disclaimer">{DISCLAIMER}</p>

      <section className="section stack" aria-labelledby="export">
        <h2 id="export">Exportieren</h2>
        <button type="button" className="btn primary block" disabled={busy} onClick={() => exportAs(tab === 'day' ? 'pdf-days' : 'pdf-week')}>
          <FileDown size={18} aria-hidden /> {tab === 'day' ? 'PDF: alle Tagespläne' : 'PDF: Wochenplan'}
        </button>
        <div className="row">
          {tab === 'day' && (
            <button type="button" className="btn" disabled={busy} onClick={() => exportAs('pdf-day')}>
              <FileDown size={18} aria-hidden /> PDF: nur dieser Tag
            </button>
          )}
          <button type="button" className="btn" disabled={busy} onClick={() => exportAs('csv')}>
            <FileSpreadsheet size={18} aria-hidden /> CSV (Tabelle)
          </button>
          <button type="button" className="btn" disabled={busy} onClick={() => exportAs('ics')}>
            <CalendarPlus size={18} aria-hidden /> ICS (Kalender)
          </button>
        </div>
        <p className="hint">Kalender: Nach Änderungen am Plan muss die ICS-Datei neu importiert werden. Am besten einen eigenen Kalender verwenden, damit alte Termine leicht gelöscht werden können.</p>
      </section>
    </div>
  );
}
