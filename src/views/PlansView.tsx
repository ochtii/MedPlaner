import { ChevronRight, Plus } from 'lucide-react';
import { useApp } from '../ui/app-context';
import { Title } from '../ui/components';
import { href, navigate } from '../ui/router';
import { newPlan } from '../data/store';

export function PlansView() {
  const { data, profile, updatePlan } = useApp();
  const plans = data.plans.filter((p) => p.profileId === profile.id).sort((a, b) => a.name.localeCompare(b.name, 'de'));

  const create = () => {
    const plan = newPlan(profile, plans.length ? `Plan ${plans.length + 1}` : 'Mein Plan');
    updatePlan(plan);
    navigate(`plan/${plan.id}`);
  };

  return (
    <div className="stack">
      <div className="row between">
        <Title>Pläne</Title>
        <button type="button" className="btn primary" onClick={create}>
          <Plus size={18} aria-hidden /> Neuer Plan
        </button>
      </div>
      {plans.length === 0 ? (
        <p className="empty">Lege mit „Neuer Plan“ deinen ersten Plan an und trage dann die Medikamente ein.</p>
      ) : (
        <ul className="list">
          {plans.map((p) => {
            const generated = data.generated.some((g) => g.planId === p.id);
            return (
              <li key={p.id}>
                <a className="item" href={href(`plan/${p.id}`)}>
                  <span className="grow">
                    <span className="title">{p.name || 'Ohne Namen'}</span>
                    <br />
                    <span className="muted small">
                      {p.personName} · {p.entries.length} {p.entries.length === 1 ? 'Eintrag' : 'Einträge'}
                      {generated ? ' · generiert' : ''}
                    </span>
                  </span>
                  <ChevronRight size={20} aria-hidden />
                </a>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
