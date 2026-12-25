import { useRef } from 'react';
import { RotateCcw, Trash2 } from 'lucide-react';
import { useApp } from '../ui/app-context';
import { Back, ErrorText, Field, More, Segmented, Title } from '../ui/components';
import { href, navigate } from '../ui/router';
import { entryError, slotInterval } from '../domain/schedule';
import { parseScheme } from '../domain/scheme';
import { rhythmError } from '../domain/rhythm';
import { formatDuration, formatTime } from '../domain/time';
import { WEEKDAYS_LONG, WEEKDAYS_SHORT } from '../domain/date';
import { defaultStart } from '../data/store';
import { strengthText } from '../domain/generated';
import type { Entry, Rhythm } from '../domain/types';
import { previewTimes } from './entry-summary';
import { TimeList } from './TimeList';
import { DurationInput } from './DurationInput';
import { NotFound } from './NotFound';

const SCHEMES = ['1-0-0', '1-0-1', '1-1-1', '0-0-1', '1-1-1-1'];
const number = (raw: string) => Number(raw.replace(/\D/g, '').slice(0, 3));

export function EntryEditor({ planId, entryId }: { planId: string; entryId: string }) {
  const app = useApp();
  const schemeInput = useRef<HTMLInputElement>(null);
  const plan = app.data.plans.find((p) => p.id === planId);
  const entry = plan?.entries.find((e) => e.id === entryId);
  if (!plan || !entry) return <NotFound what="Diesen Eintrag" to={plan ? `plan/${plan.id}` : 'plaene'} />;
  const med = app.meds.get(entry.medicationId);

  const change = (values: Partial<Entry>) =>
    app.updatePlan({ ...plan, entries: plan.entries.map((e) => (e.id === entry.id ? { ...e, ...values } : e)) });

  const scheme = parseScheme(entry.scheme);
  const error = entryError(entry, plan.intervalMinutes);
  const schemeProblem = !scheme.ok ? scheme.error : null;
  const groups = previewTimes(entry, plan);
  const rhythm = entry.rhythm;
  const rhythmProblem = rhythmError(entry);

  const setRhythm = (type: Rhythm['type']) => {
    const start = defaultStart();
    change({
      rhythm:
        type === 'daily'
          ? { type }
          : type === 'weekdays'
            ? { type, days: [] }
            : type === 'interval'
              ? { type, every: 2, start }
              : { type, on: 21, off: 7, start },
    });
  };

  const insert = (text: string) => {
    change({ scheme: entry.scheme + text });
    schemeInput.current?.focus();
  };

  const remove = () => {
    const index = plan.entries.indexOf(entry);
    app.updatePlan({ ...plan, entries: plan.entries.filter((e) => e.id !== entry.id) });
    app.toast(`${med?.name ?? 'Eintrag'} aus dem Plan entfernt.`, () => app.restoreEntry(plan.id, entry, index));
    navigate(`plan/${plan.id}`, true);
  };

  const resetManual = (slot?: number) => {
    const manualTimes = { ...entry.manualTimes };
    if (slot === undefined) change({ manualTimes: {} });
    else {
      delete manualTimes[slot];
      change({ manualTimes });
    }
  };

  return (
    <div className="stack">
      <Back to={`plan/${plan.id}`}>{plan.name}</Back>
      <Title>{med?.name ?? 'Unbekannt'}</Title>
      <p className="muted small">
        {[med && strengthText(med), med?.form].filter(Boolean).join(' · ')}{' '}
        {med && <a href={href(`medikament/${med.id}`)}>Medikament bearbeiten</a>}
      </p>

      <Segmented
        label="Art der Einnahme"
        value={entry.kind}
        options={[
          ['scheme', 'Nach Schema'],
          ['asNeeded', 'Bei Bedarf'],
        ]}
        onChange={(kind) => change({ kind })}
      />

      {entry.kind === 'scheme' ? (
        <>
          <Field
            label="Einnahmeschema"
            error={entry.scheme ? schemeProblem : null}
            hint="Wie vom Arzt oder Apotheker vorgegeben, z. B. 1-0-1 oder ½-0-½."
          >
            {(p) => (
              <input
                {...p}
                ref={schemeInput}
                type="text"
                autoComplete="off"
                autoCapitalize="off"
                placeholder="1-0-1"
                value={entry.scheme}
                onChange={(e) => change({ scheme: e.target.value })}
                style={{ fontSize: 'var(--fs-xl)' }}
              />
            )}
          </Field>
          <div className="row" role="group" aria-label="Schema einsetzen">
            {entry.scheme === '' ? (
              SCHEMES.map((s) => (
                <button type="button" className="btn" key={s} onClick={() => change({ scheme: s })}>
                  {s}
                </button>
              ))
            ) : (
              <>
                <button type="button" className="btn" aria-label="Strich einfügen" onClick={() => insert('-')}>
                  –
                </button>
                <button type="button" className="btn" aria-label="Halbe einfügen" onClick={() => insert('½')}>
                  ½
                </button>
                <button type="button" className="btn quiet" onClick={() => change({ scheme: '' })}>
                  Leeren
                </button>
              </>
            )}
          </div>

          <div aria-live="polite">
            {groups.length > 0 && (
              <>
                <h2 className="small muted">Uhrzeiten</h2>
                <TimeList groups={groups} />
              </>
            )}
            {error && !schemeProblem && !rhythmProblem && <ErrorText>{error}</ErrorText>}
          </div>

          <Field label="Rhythmus" error={rhythmProblem}>
            {(p) => (
              <select {...p} value={rhythm.type} onChange={(e) => setRhythm(e.target.value as Rhythm['type'])}>
                <option value="daily">Täglich</option>
                <option value="weekdays">Bestimmte Wochentage</option>
                <option value="interval">Alle X Tage</option>
                <option value="cycle">Zyklus mit Pause</option>
              </select>
            )}
          </Field>
          {rhythm.type === 'weekdays' && (
            <div className="segmented" role="group" aria-label="Wochentage">
              {WEEKDAYS_SHORT.map((d, i) => (
                <button
                  type="button"
                  key={d}
                  aria-label={WEEKDAYS_LONG[i]}
                  aria-pressed={rhythm.days.includes(i)}
                  onClick={() =>
                    change({
                      rhythm: { type: 'weekdays', days: rhythm.days.includes(i) ? rhythm.days.filter((x) => x !== i) : [...rhythm.days, i].sort() },
                    })
                  }
                >
                  {d}
                </button>
              ))}
            </div>
          )}
          {(rhythm.type === 'interval' || rhythm.type === 'cycle') && (
            <div className="grid2">
              {rhythm.type === 'interval' ? (
                <Field label="Alle wie viele Tage">
                  {(p) => <input {...p} type="text" inputMode="numeric" value={rhythm.every || ''} onChange={(e) => change({ rhythm: { ...rhythm, every: number(e.target.value) } })} />}
                </Field>
              ) : (
                <>
                  <Field label="Einnahmetage">
                    {(p) => <input {...p} type="text" inputMode="numeric" value={rhythm.on || ''} onChange={(e) => change({ rhythm: { ...rhythm, on: number(e.target.value) } })} />}
                  </Field>
                  <Field label="Pausentage">
                    {(p) => <input {...p} type="text" inputMode="numeric" value={rhythm.off || ''} onChange={(e) => change({ rhythm: { ...rhythm, off: number(e.target.value) } })} />}
                  </Field>
                </>
              )}
              <Field label="Startdatum">
                {(p) => <input {...p} type="date" value={rhythm.start} onChange={(e) => change({ rhythm: { ...rhythm, start: e.target.value } })} />}
              </Field>
            </div>
          )}
        </>
      ) : (
        <Field label="Wann und wie viel" hint="Erscheint im eigenen Bereich „Bei Bedarf“, ohne Uhrzeiten.">
          {(p) => <textarea {...p} value={entry.asNeededText} onChange={(e) => change({ asNeededText: e.target.value })} />}
        </Field>
      )}

      <Field label="Enddatum (optional)">
        {(p) => (
          <div className="row">
            <input {...p} className="grow" type="date" value={entry.endDate ?? ''} onChange={(e) => change({ endDate: e.target.value || null })} style={{ flex: 1, width: 'auto' }} />
            {entry.endDate && (
              <button type="button" className="btn quiet" onClick={() => change({ endDate: null })}>
                Ohne Ende
              </button>
            )}
          </div>
        )}
      </Field>

      <fieldset>
        <legend>Hinweise (optional)</legend>
        <label className="check">
          <input type="checkbox" checked={entry.fasting} onChange={(e) => change({ fasting: e.target.checked })} /> nüchtern
        </label>
        <label className="check">
          <input type="checkbox" checked={entry.withFood} onChange={(e) => change({ withFood: e.target.checked })} /> zum Essen
        </label>
        <Field label="Eigener Hinweis">
          {(p) => <input {...p} type="text" value={entry.hintText} onChange={(e) => change({ hintText: e.target.value })} />}
        </Field>
      </fieldset>

      {entry.kind === 'scheme' && (
        <div>
          <More
            summary={`Uhrzeiten anpassen${entry.intervalMinutes !== null || Object.keys(entry.manualTimes).length ? ' (angepasst)' : ''}`}
          >
            <DurationInput
              label="Abstand zwischen den Stellen"
              minutes={entry.intervalMinutes}
              onChange={(intervalMinutes) => change({ intervalMinutes })}
              hint={scheme.ok ? `Leer lassen: ${formatDuration(slotInterval({ ...entry, intervalMinutes: null }, plan.intervalMinutes, scheme.amounts.length))}.` : undefined}
            />
            {entry.intervalMinutes !== null && (
              <button type="button" className="btn quiet" onClick={() => change({ intervalMinutes: null })}>
                <RotateCcw size={18} aria-hidden /> Abstand zurücksetzen
              </button>
            )}
            {scheme.ok &&
              scheme.amounts.map((amount, slot) => {
                if (amount === 0) return null;
                const computed = groups[0]?.times[slot];
                const manual = entry.manualTimes[slot];
                return (
                  <div key={slot} className="row end">
                    <div className="grow">
                      <Field label={`Uhrzeit ${slot + 1}${manual ? ' (manuell)' : ''}`}>
                        {(p) => (
                          <input
                            {...p}
                            type="time"
                            value={manual ?? (computed ? formatTime(computed.minutes) : '')}
                            onChange={(e) => (e.target.value ? change({ manualTimes: { ...entry.manualTimes, [slot]: e.target.value } }) : resetManual(slot))}
                          />
                        )}
                      </Field>
                    </div>
                    {manual && (
                      <button type="button" className="btn" onClick={() => resetManual(slot)} aria-label={`Uhrzeit ${slot + 1} zurücksetzen`}>
                        <RotateCcw size={18} aria-hidden />
                      </button>
                    )}
                  </div>
                );
              })}
            <p className="hint">Von Hand gesetzte Uhrzeiten gelten für alle Tage und werden nie automatisch verschoben.</p>
          </More>
        </div>
      )}

      <div className="row between section">
        <a className="btn primary" href={href(`plan/${plan.id}`)}>
          Fertig
        </a>
        <button type="button" className="btn danger" onClick={remove}>
          <Trash2 size={18} aria-hidden /> Aus Plan entfernen
        </button>
      </div>
    </div>
  );
}
