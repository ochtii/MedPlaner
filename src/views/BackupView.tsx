import { useState } from 'react';
import { Download, FileUp } from 'lucide-react';
import { useApp } from '../ui/app-context';
import { ErrorText, Field, Notice, Title } from '../ui/components';
import { createBackup, importBackup, parseBackup, preview, type Backup } from '../data/backup';
import { setMeta } from '../data/store';
import { deliver, fileName } from '../export/download';
import { todayInVienna } from '../domain/time';
import { formatDate, toDayNumber } from '../domain/date';

export const BACKUP_MAX_AGE_DAYS = 30;

const isSafari = () => /^((?!chrome|chromium|android|crios|fxios|edg).)*safari/i.test(navigator.userAgent) || /iphone|ipad|ipod/i.test(navigator.userAgent);
const isStandalone = () => window.matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;

export function BackupView() {
  const app = useApp();
  const { data } = app;
  const [scope, setScope] = useState('');
  const [incoming, setIncoming] = useState<{ backup: Backup; file: string } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const last = data.lastBackupAt ? todayInVienna(new Date(data.lastBackupAt)) : null;
  const age = last ? toDayNumber(todayInVienna()) - toDayNumber(last) : null;
  const hasData = data.medications.length > 0 || data.plans.length > 0;

  const exportFile = async () => {
    const backup = createBackup(data, scope || null);
    const profile = data.profiles.find((p) => p.id === scope)?.name ?? 'alles';
    try {
      await deliver(new Blob([JSON.stringify(backup)], { type: 'application/json' }), `${fileName('medplaner', profile, todayInVienna())}.json`);
    } catch {
      return; // Teilen abgebrochen: nicht als gesichert merken.
    }
    await app.guard(async () => {
      await setMeta('lastBackupAt', new Date().toISOString());
      await app.reload();
    });
  };

  const read = async (file: File) => {
    setIncoming(null);
    setError(null);
    const result = parseBackup(await file.text());
    if (result.ok) setIncoming({ backup: result.backup, file: file.name });
    else setError(result.error);
  };

  const apply = async (mode: 'merge' | 'replace') => {
    if (!incoming) return;
    const { backup } = incoming;
    if (mode === 'replace') {
      const names = backup.profiles.map((p) => `„${p.name}“`).join(', ');
      const answer = await app.ask({
        title: 'Wirklich ersetzen?',
        body:
          backup.scope === 'all'
            ? 'Alle Profile, Pläne und Medikamente auf diesem Gerät werden gelöscht und durch die Datei ersetzt.'
            : `Alle Pläne des Profils ${names} werden durch die Datei ersetzt. Medikamente mit gleicher Kennung werden überschrieben. Andere Profile bleiben.`,
        confirm: 'Ersetzen',
        danger: true,
      });
      if (answer !== 'confirm') return;
    }
    try {
      await importBackup(backup, mode);
      await app.reload();
      setIncoming(null);
      app.toast('Import abgeschlossen.');
    } catch {
      setError('Der Import ist fehlgeschlagen. Der bisherige Stand ist unverändert.');
    }
  };

  const counts = incoming && preview(incoming.backup, data);

  return (
    <div className="stack">
      <Title>Sicherung</Title>
      <p>
        {last ? (
          <>
            Letzte Sicherung: <strong>{formatDate(last)}</strong>
          </>
        ) : (
          'Noch nie gesichert.'
        )}
      </p>
      {hasData && (age === null || age > BACKUP_MAX_AGE_DAYS) && (
        <Notice>{age === null ? 'Erstelle eine erste Sicherung, damit nichts verloren geht.' : `Die letzte Sicherung ist ${age} Tage alt.`}</Notice>
      )}
      {isSafari() && !isStandalone() && (
        <Notice>
          Safari kann gespeicherte Daten von selbst löschen, etwa wenn die Seite länger nicht benutzt wird. Lege MedPlaner
          auf den Home-Bildschirm (Teilen-Symbol, dann „Zum Home-Bildschirm“) und sichere regelmäßig. Die App auf dem
          Home-Bildschirm hat einen eigenen Speicher: Daten aus Safari mit Sicherung und Import übertragen.
        </Notice>
      )}
      <p className="muted small">Alle Daten liegen nur in diesem Browser. Die Sicherungsdatei enthält Gesundheitsdaten, bewahre sie sorgfältig auf.</p>

      <Field label="Was sichern?">
        {(p) => (
          <select {...p} value={scope} onChange={(e) => setScope(e.target.value)}>
            <option value="">Alles (alle Profile)</option>
            {data.profiles.map((pr) => (
              <option key={pr.id} value={pr.id}>
                Nur Profil {pr.name}
              </option>
            ))}
          </select>
        )}
      </Field>
      <button type="button" className="btn primary block" onClick={exportFile}>
        <Download size={18} aria-hidden /> Sicherung speichern
      </button>

      <section className="section stack" aria-labelledby="import">
        <h2 id="import">Wiederherstellen</h2>
        <label className="btn">
          <FileUp size={18} aria-hidden /> Sicherungsdatei wählen
          <input
            className="sr-only"
            type="file"
            accept="application/json,.json"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (file) void read(file);
            }}
          />
        </label>
        {error && <ErrorText>{error}</ErrorText>}
        {incoming && counts && (
          <div className="stack">
            <h3>Vorschau: {incoming.file}</h3>
            <p className="muted small">
              Gesichert am {formatDate(todayInVienna(new Date(incoming.backup.exportedAt)))} ·{' '}
              {incoming.backup.scope === 'all' ? 'alle Profile' : `Profil ${incoming.backup.profiles.map((p) => p.name).join(', ')}`}
            </p>
            <ul className="list">
              {(
                [
                  ['Profile', counts.profiles],
                  ['Medikamente', counts.medications],
                  ['Pläne', counts.plans],
                ] as const
              ).map(([label, c]) => (
                <li key={label} className="row between" style={{ padding: 'var(--s2) 0' }}>
                  <span>{label}</span>
                  <span>
                    {c.total} (neu {c.added}, schon vorhanden {c.existing})
                  </span>
                </li>
              ))}
            </ul>
            <p className="hint">Zusammenführen: Neues kommt dazu, bei Vorhandenem gilt der zuletzt geänderte Stand.</p>
            <div className="row">
              <button type="button" className="btn primary" onClick={() => apply('merge')}>
                Zusammenführen
              </button>
              <button type="button" className="btn danger" onClick={() => apply('replace')}>
                Ersetzen
              </button>
              <button type="button" className="btn quiet" onClick={() => setIncoming(null)}>
                Abbrechen
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
