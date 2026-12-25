import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Archive, CalendarDays, HardDriveDownload, Pill, Users } from 'lucide-react';
import { AppContext, type App as AppApi, type Confirm } from './ui/app-context';
import { href, useRoute, navigate } from './ui/router';
import { Modal, Notice } from './ui/components';
import { loadData, savePlan, setMeta, type Data } from './data/store';
import type { Plan } from './domain/types';
import { PlansView } from './views/PlansView';
import { PlanEditor } from './views/PlanEditor';
import { AddEntry } from './views/AddEntry';
import { EntryEditor } from './views/EntryEditor';
import { PlanView } from './views/PlanView';
import { MedicationsView } from './views/MedicationsView';
import { MedicationForm } from './views/MedicationForm';
import { BackupView } from './views/BackupView';
import { ProfilesView } from './views/ProfilesView';
import { useServiceWorker } from './ui/service-worker';

const message = (error: unknown): string =>
  error instanceof Error && error.name === 'QuotaExceededError'
    ? 'Der Speicher im Browser ist voll. Bitte zuerst sichern und dann z. B. Fotos entfernen.'
    : error instanceof Error
      ? error.message
      : 'Unbekannter Fehler.';

export function App() {
  const route = useRoute();
  const [data, setData] = useState<Data | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [dialog, setDialog] = useState<(Confirm & { done: (r: 'confirm' | 'alternative' | null) => void }) | null>(null);
  const [toast, setToast] = useState<{ text: string; undo?: () => void } | null>(null);
  const timer = useRef(0);
  const update = useServiceWorker();
  const latest = useRef(data);
  latest.current = data;

  const reload = useCallback(async () => setData(await loadData()), []);
  useEffect(() => {
    reload().catch((e) => setFailure(message(e)));
    // Bitte den Browser, die Daten nicht von selbst zu löschen.
    navigator.storage?.persist?.().catch(() => {});
  }, [reload]);

  const showToast = useCallback((text: string, undo?: () => void) => {
    window.clearTimeout(timer.current);
    setToast({ text, undo });
    timer.current = window.setTimeout(() => setToast(null), undo ? 10_000 : 6000);
  }, []);

  const api = useMemo<AppApi | null>(() => {
    if (!data) return null;
    const guard = async (action: () => Promise<unknown>) => {
      try {
        await action();
        return true;
      } catch (error) {
        showToast(`Nicht gespeichert: ${message(error)}`);
        return false;
      }
    };
    const updatePlan = (changed: Plan) => {
      const plan = { ...changed, updatedAt: new Date().toISOString() };
      setData((d) => d && { ...d, plans: d.plans.some((p) => p.id === plan.id) ? d.plans.map((p) => (p.id === plan.id ? plan : p)) : [...d.plans, plan] });
      void guard(() => savePlan(plan));
    };
    return {
      data,
      profile: data.profiles.find((p) => p.id === data.activeProfileId)!,
      meds: new Map(data.medications.map((m) => [m.id, m])),
      reload,
      guard,
      updatePlan,
      restoreEntry(planId, entry, index) {
        // Auf dem neuesten Stand aufsetzen, damit spätere Änderungen erhalten bleiben.
        const plan = latest.current?.plans.find((p) => p.id === planId);
        if (!plan || plan.entries.some((e) => e.id === entry.id)) return;
        const entries = [...plan.entries];
        entries.splice(index, 0, entry);
        updatePlan({ ...plan, entries });
      },
      async selectProfile(id) {
        await setMeta('activeProfileId', id);
        await reload();
      },
      ask: (options) => new Promise((done) => setDialog({ ...options, done })),
      toast: showToast,
    };
  }, [data, reload, showToast]);

  if (failure)
    return (
      <main>
        <Notice warn>
          Der Speicher des Browsers lässt sich nicht öffnen: {failure} Im privaten Modus kann MedPlaner nicht
          speichern.
        </Notice>
      </main>
    );
  if (!api) return <main className="muted">Wird geladen …</main>;

  const [area = 'plaene', id, sub, subId] = route.parts;
  const key = route.parts.join('/');
  const section = area === 'medikamente' || area === 'medikament' ? 'medikamente' : area === 'sicherung' ? 'sicherung' : 'plaene';

  let view: React.ReactNode;
  if (area === 'plan' && id) {
    if (sub === 'neu') view = <AddEntry key={key} planId={id} />;
    else if (sub === 'eintrag' && subId) view = <EntryEditor key={key} planId={id} entryId={subId} />;
    else if (sub === 'ansicht') view = <PlanView key={key} planId={id} />;
    else view = <PlanEditor key={key} planId={id} />;
  } else if (area === 'medikamente') view = <MedicationsView />;
  else if (area === 'medikament' && id) view = <MedicationForm key={key + route.query} id={id} query={route.query} />;
  else if (area === 'sicherung') view = <BackupView />;
  else if (area === 'profile') view = <ProfilesView />;
  else view = <PlansView />;

  const link = (to: string, label: string, Icon: typeof Pill) => (
    <a href={href(to)} aria-current={section === to ? 'page' : undefined}>
      <Icon size={22} aria-hidden />
      {label}
    </a>
  );

  return (
    <AppContext.Provider value={api}>
      <div className="app">
        <a
          className="skip"
          href="#inhalt"
          onClick={(e) => {
            e.preventDefault();
            document.getElementById('inhalt')?.focus();
          }}
        >
          Zum Inhalt
        </a>
        <header className="topbar">
          <span className="brand">MedPlaner</span>
          <div className="profile-switch">
            <label htmlFor="profile" className="sr-only">
              Profil
            </label>
            <select
              id="profile"
              value={api.profile.id}
              onChange={(e) => {
                void api.selectProfile(e.target.value).then(() => navigate('plaene'));
              }}
            >
              {api.data.profiles.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            <a className="btn quiet" href={href('profile')} aria-label="Profile verwalten">
              <Users size={20} aria-hidden />
            </a>
          </div>
        </header>
        <nav className="nav" aria-label="Hauptbereiche">
          {link('plaene', 'Pläne', CalendarDays)}
          {link('medikamente', 'Medikamente', Pill)}
          {link('sicherung', 'Sicherung', section === 'sicherung' ? Archive : HardDriveDownload)}
        </nav>
        <main id="inhalt" tabIndex={-1} className={sub === 'ansicht' ? 'wide' : undefined}>
          {update && (
            <div style={{ marginBottom: 'var(--s4)' }}>
              <Notice>
                <div className="row between">
                  <span>Eine neue Version ist bereit.</span>
                  <button type="button" className="btn" onClick={update}>
                    Neu laden
                  </button>
                </div>
              </Notice>
            </div>
          )}
          {view}
        </main>
      </div>

      {dialog && (
        <Modal
          label={dialog.title}
          onClose={() => {
            dialog.done(null);
            setDialog(null);
          }}
        >
          <div className="stack">
            <h2>{dialog.title}</h2>
            <div>{dialog.body}</div>
            <div className="row">
              {([
                ['confirm', dialog.confirm, dialog.danger ? 'btn danger' : 'btn primary'],
                ['alternative', dialog.alternative, 'btn'],
                [null, 'Abbrechen', 'btn quiet'],
              ] as const).map(
                ([result, text, cls]) =>
                  text && (
                    <button
                      type="button"
                      key={text}
                      className={cls}
                      onClick={() => {
                        dialog.done(result);
                        setDialog(null);
                      }}
                    >
                      {text}
                    </button>
                  ),
              )}
            </div>
          </div>
        </Modal>
      )}
      <div aria-live="polite">
        {toast && (
          <div className="toast">
            <span>{toast.text}</span>
            <button
              type="button"
              className="btn"
              onClick={() => {
                toast.undo?.();
                setToast(null);
              }}
            >
              {toast.undo ? 'Rückgängig' : 'Schließen'}
            </button>
          </div>
        )}
      </div>
    </AppContext.Provider>
  );
}
