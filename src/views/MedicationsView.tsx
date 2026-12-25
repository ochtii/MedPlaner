import { useState } from 'react';
import { ChevronRight, Plus, ScanLine } from 'lucide-react';
import { useApp } from '../ui/app-context';
import { Field, Title } from '../ui/components';
import { href } from '../ui/router';
import { strengthText } from '../domain/generated';
import { matches } from './medication-search';
import type { Medication } from '../domain/types';

const SORTS = {
  name: ['Name', (a: Medication, b: Medication) => a.name.localeCompare(b.name, 'de')],
  substance: ['Wirkstoff', (a: Medication, b: Medication) => (a.substance || '￿').localeCompare(b.substance || '￿', 'de') || a.name.localeCompare(b.name, 'de')],
  changed: ['Zuletzt geändert', (a: Medication, b: Medication) => b.updatedAt.localeCompare(a.updatedAt)],
} as const;

export function MedicationsView() {
  const { data } = useApp();
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<keyof typeof SORTS>('name');
  const [archived, setArchived] = useState(false);
  const archivedCount = data.medications.filter((m) => m.archived).length;
  const list = data.medications.filter((m) => m.archived === archived && matches(m, search)).sort(SORTS[sort][1]);

  return (
    <div className="stack">
      <div className="row between">
        <Title>Medikamente</Title>
        <a className="btn primary" href={href('medikament/neu')}>
          <Plus size={18} aria-hidden /> Neu
        </a>
      </div>
      <p className="muted small">Eine Datenbank für alle Profile.</p>
      <a className="btn" href={href('medikament/neu?scan=1')}>
        <ScanLine size={18} aria-hidden /> Barcode scannen
      </a>
      {data.medications.length > 0 && (
        <div className="grid2">
          <Field label="Suchen">{(p) => <input {...p} type="search" value={search} onChange={(e) => setSearch(e.target.value)} />}</Field>
          <Field label="Sortieren nach">
            {(p) => (
              <select {...p} value={sort} onChange={(e) => setSort(e.target.value as keyof typeof SORTS)}>
                {Object.entries(SORTS).map(([key, [label]]) => (
                  <option key={key} value={key}>
                    {label}
                  </option>
                ))}
              </select>
            )}
          </Field>
        </div>
      )}
      {(archivedCount > 0 || archived) && (
        <label className="check">
          <input type="checkbox" checked={archived} onChange={(e) => setArchived(e.target.checked)} /> Archivierte anzeigen ({archivedCount})
        </label>
      )}
      {list.length === 0 ? (
        <p className="empty">
          {search ? 'Nichts gefunden.' : archived ? 'Keine archivierten Medikamente.' : 'Lege mit „Neu“ dein erstes Medikament an, nur der Name ist Pflicht.'}
        </p>
      ) : (
        <ul className="list">
          {list.map((m) => (
            <li key={m.id}>
              <a className="item" href={href(`medikament/${m.id}`)}>
                {m.photo && <img className="thumb" src={m.photo} alt="" />}
                <span className="grow">
                  <span className="title">{m.name}</span>
                  <br />
                  <span className="muted small">{[strengthText(m), m.form, m.substance].filter(Boolean).join(' · ')}</span>
                </span>
                <ChevronRight size={20} aria-hidden />
              </a>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
