import { useState } from 'react';
import { CalendarCheck, ChevronRight, Copy, Eye, Plus, Trash2 } from 'lucide-react';
import { useApp } from '../ui/app-context';
import { Back, ErrorText, Field, More, Notice, Segmented, Title } from '../ui/components';
import { href, navigate } from '../ui/router';
import { deletePlan, duplicatePlan, defaultStart, newId, saveGenerated } from '../data/store';
import { fingerprint, generate, planProblems } from '../domain/generated';
import { findContradictions, describeRule, ruleError } from '../domain/rules';
import { entryError, wakeError } from '../domain/schedule';
import { isValidDate, formatDate, addDays, WEEKDAYS_LONG } from '../domain/date';
import { parseTime } from '../domain/time';
import type { Plan, Rule, RuleType } from '../domain/types';
import { entrySummary, previewTimes } from './entry-summary';
import { TimeList } from './TimeList';
import { DurationInput } from './DurationInput';
import { NotFound } from './NotFound';

export function PlanEditor({ planId }: { planId: string }) {
  const app = useApp();
  const plan = app.data.plans.find((p) => p.id === planId);
  const existing = app.data.generated.find((g) => g.planId === planId);
  const [start, setStart] = useState(existing?.start ?? defaultStart());
  const [weeks, setWeeks] = useState(String(existing?.weeks ?? 1));
  const [problems, setProblems] = useState<string[]>([]);
  if (!plan) return <NotFound what="Diesen Plan" to="plaene" />;

  const change = (values: Partial<Plan>) => {
    setProblems([]);
    app.updatePlan({ ...plan, ...values });
  };
  const nameOf = (id: string) => app.meds.get(id)?.name ?? 'Unbekannt';
  const stale = existing && existing.fingerprint !== fingerprint(plan, app.meds);
  const usedMeds = [...new Set(plan.entries.map((e) => e.medicationId))];
  const cyclic = findContradictions(plan.rules);

  const run = async () => {
    const found = planProblems(plan, app.meds);
    if (!isValidDate(start)) found.push('Bitte ein Startdatum wählen.');
    setProblems(found);
    if (found.length) return;
    const ok = await app.guard(async () => {
      await saveGenerated(generate(plan, app.meds, start, Number(weeks)));
      await app.reload();
    });
    if (ok) navigate(`plan/${plan.id}/ansicht`);
  };

  const remove = async () => {
    const answer = await app.ask({
      title: 'Plan löschen?',
      body: `„${plan.name}“ wird mit allen Einträgen gelöscht. Medikamente bleiben erhalten.`,
      confirm: 'Plan löschen',
      danger: true,
    });
    if (answer !== 'confirm') return;
    await app.guard(async () => {
      await deletePlan(plan.id);
      await app.reload();
      navigate('plaene');
    });
  };

  const setRule = (id: string, values: Partial<Rule>) =>
    change({ rules: plan.rules.map((r) => (r.id === id ? { ...r, ...values } : r)) });

  return (
    <div className="stack">
      <Back to="plaene">Pläne</Back>
      <Title>{plan.name || 'Plan'}</Title>

      <div className="grid2">
        <Field label="Planname" error={plan.name.trim() ? null : 'Der Planname fehlt.'}>
          {(p) => <input {...p} type="text" value={plan.name} onChange={(e) => change({ name: e.target.value })} />}
        </Field>
        <Field label="Name des Einnehmenden" error={plan.personName.trim() ? null : 'Der Name fehlt.'}>
          {(p) => <input {...p} type="text" value={plan.personName} onChange={(e) => change({ personName: e.target.value })} />}
        </Field>
      </div>

      <div className="field">
        <span className="label">Aufstehzeit</span>
        <Segmented
          label="Aufstehzeit"
          value={plan.wake.mode}
          options={[
            ['same', 'Jeden Tag gleich'],
            ['perDay', 'Je Wochentag'],
          ]}
          onChange={(mode) =>
            change({ wake: { ...plan.wake, mode, days: mode === 'perDay' && plan.wake.mode === 'same' ? Array(7).fill(plan.wake.time) : plan.wake.days } })
          }
        />
      </div>
      {plan.wake.mode === 'same' ? (
        <Field label="Aufstehen um" error={wakeError(plan.wake)}>
          {(p) => <input {...p} type="time" value={plan.wake.time} onChange={(e) => change({ wake: { ...plan.wake, time: e.target.value } })} />}
        </Field>
      ) : (
        <div className="grid2">
          {WEEKDAYS_LONG.map((day, i) => (
            <Field key={day} label={day} error={parseTime(plan.wake.days[i] ?? '') === null ? 'Uhrzeit fehlt.' : null}>
              {(p) => (
                <input
                  {...p}
                  type="time"
                  value={plan.wake.days[i] ?? ''}
                  onChange={(e) => change({ wake: { ...plan.wake, days: plan.wake.days.map((d, j) => (j === i ? e.target.value : d)) } })}
                />
              )}
            </Field>
          ))}
        </div>
      )}

      <section className="section" aria-labelledby="entries">
        <h2 id="entries">Medikamente im Plan</h2>
        {plan.entries.length === 0 && <p className="empty">Füge das erste Medikament mit seinem Einnahmeschema hinzu.</p>}
        <ul className="list">
          {plan.entries.map((entry) => {
            const error = entryError(entry, plan.intervalMinutes);
            const med = app.meds.get(entry.medicationId);
            return (
              <li key={entry.id}>
                <a className="item" href={href(`plan/${plan.id}/eintrag/${entry.id}`)}>
                  <span className="grow">
                    <span className="title">{med?.name ?? 'Unbekannt'}</span>
                    <br />
                    <span className="muted small">{entrySummary(entry)}</span>
                    <TimeList groups={previewTimes(entry, plan)} />
                    {error && <ErrorText>{error}</ErrorText>}
                  </span>
                  <ChevronRight size={20} aria-hidden />
                </a>
              </li>
            );
          })}
        </ul>
        <div style={{ marginTop: 'var(--s3)' }}>
          <a className={plan.entries.length ? 'btn' : 'btn primary'} href={href(`plan/${plan.id}/neu`)}>
            <Plus size={18} aria-hidden /> Medikament hinzufügen
          </a>
        </div>
      </section>

      <div>
        {(usedMeds.length > 1 || plan.rules.length > 0) && (
          <More summary={`Abstände zwischen Medikamenten${plan.rules.length ? ` (${plan.rules.length})` : ''}`}>
            {plan.rules.map((rule, index) => (
              <fieldset key={rule.id} className="stack" style={{ borderBottom: '1px solid var(--line)', paddingBottom: 'var(--s3)' }}>
                <legend>Regel {index + 1}</legend>
                <div className="grid2">
                  {(['a', 'b'] as const).map((side) => (
                    <Field key={side} label={side === 'a' ? 'Medikament A' : 'Medikament B'}>
                      {(p) => (
                        <select {...p} value={rule[side]} onChange={(e) => setRule(rule.id, { [side]: e.target.value })}>
                          <option value="">Bitte wählen</option>
                          {[...new Set([...usedMeds, ...(rule[side] ? [rule[side]] : [])])].map((id) => (
                            <option key={id} value={id}>
                              {nameOf(id)}
                            </option>
                          ))}
                        </select>
                      )}
                    </Field>
                  ))}
                  <Field label="Art">
                    {(p) => (
                      <select {...p} value={rule.type} onChange={(e) => setRule(rule.id, { type: e.target.value as RuleType })}>
                        <option value="before">A mindestens … vor B</option>
                        <option value="after">A mindestens … nach B</option>
                        <option value="distance">Mindestabstand zwischen A und B</option>
                      </select>
                    )}
                  </Field>
                </div>
                <DurationInput label="Abstand" minutes={rule.minutes} onChange={(m) => setRule(rule.id, { minutes: m ?? 0 })} />
                {ruleError(rule) ? (
                  <ErrorText>{ruleError(rule)}</ErrorText>
                ) : cyclic.has(rule.id) ? (
                  <ErrorText>Diese Regel widerspricht anderen Regeln (Kreis) und wird nicht angewendet.</ErrorText>
                ) : (
                  <p className="hint">
                    {describeRule(rule, nameOf)}.{' '}
                    {rule.type === 'before' ? 'Falls nötig rückt B nach hinten.' : rule.type === 'after' ? 'Falls nötig rückt A nach hinten.' : 'Falls nötig rückt B nach hinten.'}
                  </p>
                )}
                <button type="button" className="btn quiet" onClick={() => change({ rules: plan.rules.filter((r) => r.id !== rule.id) })}>
                  <Trash2 size={18} aria-hidden /> Regel entfernen
                </button>
              </fieldset>
            ))}
            <p className="hint">
              Es wird nur die betroffene Einnahme nach hinten verschoben, nie eine von Hand gesetzte Uhrzeit. Bei
              Vor- und Nach-Regeln gilt eine falsche Reihenfolge bis 2 Stunden als dieselbe Einnahme.
            </p>
            <button
              type="button"
              className="btn"
              onClick={() => change({ rules: [...plan.rules, { id: newId(), type: 'before', a: usedMeds[0] ?? '', b: usedMeds[1] ?? '', minutes: 60 }] })}
            >
              <Plus size={18} aria-hidden /> Regel hinzufügen
            </button>
          </More>
        )}
        <More summary="Weitere Optionen">
          <DurationInput
            label="Abstand für alle Medikamente dieses Plans"
            minutes={plan.intervalMinutes}
            onChange={(intervalMinutes) => change({ intervalMinutes })}
            hint="Leer lassen: 24 Stunden geteilt durch die Stellen im Schema. Am einzelnen Medikament änderbar."
          />
          <div className="row">
            <button
              type="button"
              className="btn"
              onClick={() => {
                const copy = duplicatePlan(plan);
                app.updatePlan(copy);
                navigate(`plan/${copy.id}`);
                app.toast('Plan dupliziert.');
              }}
            >
              <Copy size={18} aria-hidden /> Plan duplizieren
            </button>
            <button type="button" className="btn danger" onClick={remove}>
              <Trash2 size={18} aria-hidden /> Plan löschen
            </button>
          </div>
        </More>
      </div>

      {plan.entries.length > 0 && (
        <section className="section stack" aria-labelledby="generate">
          <h2 id="generate">Plan generieren</h2>
          {existing && (
            <div className="row between">
              <span className={stale ? undefined : 'muted'}>
                {stale ? 'Der angezeigte Plan ist nicht mehr aktuell.' : `Zuletzt für ${formatDate(existing.start)} bis ${formatDate(addDays(existing.start, existing.weeks * 7 - 1))}.`}
              </span>
              <a className="btn" href={href(`plan/${plan.id}/ansicht`)}>
                <Eye size={18} aria-hidden /> Anzeigen
              </a>
            </div>
          )}
          <div className="grid2">
            <Field label="Startdatum">{(p) => <input {...p} type="date" value={start} onChange={(e) => setStart(e.target.value)} />}</Field>
            <Field label="Zeitraum">
              {(p) => (
                <select {...p} value={weeks} onChange={(e) => setWeeks(e.target.value)}>
                  <option value="1">1 Woche</option>
                  <option value="2">2 Wochen</option>
                  <option value="3">3 Wochen</option>
                  <option value="4">4 Wochen</option>
                </select>
              )}
            </Field>
          </div>
          {problems.length > 0 && (
            <Notice warn>
              Vor dem Generieren bitte beheben:
              <ul>
                {problems.map((p, i) => (
                  <li key={i}>{p}</li>
                ))}
              </ul>
            </Notice>
          )}
          <button type="button" className="btn primary block" onClick={run}>
            <CalendarCheck size={18} aria-hidden /> {existing ? 'Neu generieren' : 'Generieren'}
          </button>
        </section>
      )}
    </div>
  );
}
