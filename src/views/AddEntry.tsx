import { useState } from 'react';
import { Plus, ScanLine } from 'lucide-react';
import { useApp } from '../ui/app-context';
import { Back, Field, Title } from '../ui/components';
import { href, navigate } from '../ui/router';
import { newEntry } from '../data/store';
import { strengthText } from '../domain/generated';
import { matches } from './medication-search';
import { NotFound } from './NotFound';

export function AddEntry({ planId }: { planId: string }) {
  const app = useApp();
  const plan = app.data.plans.find((p) => p.id === planId);
  const [search, setSearch] = useState('');
  if (!plan) return <NotFound what="Diesen Plan" to="plaene" />;

  const meds = app.data.medications
    .filter((m) => !m.archived && matches(m, search))
    .sort((a, b) => a.name.localeCompare(b.name, 'de'));

  const choose = (medicationId: string) => {
    const entry = newEntry(medicationId);
    app.updatePlan({ ...plan, entries: [...plan.entries, entry] });
    navigate(`plan/${plan.id}/eintrag/${entry.id}`, true);
  };

  return (
    <div className="stack">
      <Back to={`plan/${plan.id}`}>{plan.name}</Back>
      <Title>Medikament wählen</Title>
      <div className="row">
        <a className="btn primary" href={href(`medikament/neu?plan=${plan.id}${search ? `&name=${encodeURIComponent(search)}` : ''}`)}>
          <Plus size={18} aria-hidden /> Neu anlegen
        </a>
        <a className="btn" href={href(`medikament/neu?plan=${plan.id}&scan=1`)}>
          <ScanLine size={18} aria-hidden /> Barcode scannen
        </a>
      </div>
      {app.data.medications.length > 0 && (
        <Field label="Suchen">{(p) => <input {...p} type="search" value={search} onChange={(e) => setSearch(e.target.value)} />}</Field>
      )}
      {meds.length === 0 ? (
        <p className="empty">{search ? 'Nichts gefunden. Lege das Medikament neu an.' : 'Noch keine Medikamente. Lege das erste neu an.'}</p>
      ) : (
        <ul className="list">
          {meds.map((m) => (
            <li key={m.id}>
              <button type="button" className="item" onClick={() => choose(m.id)}>
                {m.photo && <img className="thumb" src={m.photo} alt="" />}
                <span className="grow">
                  <span className="title">{m.name}</span>
                  <br />
                  <span className="muted small">{[strengthText(m), m.form, m.substance].filter(Boolean).join(' · ')}</span>
                </span>
                <Plus size={20} aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
