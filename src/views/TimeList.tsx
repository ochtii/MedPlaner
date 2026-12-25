import { formatAmount } from '../domain/scheme';
import { formatTime } from '../domain/time';
import type { TimeGroup } from './entry-summary';

export function TimeList({ groups }: { groups: TimeGroup[] }) {
  return (
    <>
      {groups.map((g) => (
        <div key={g.label}>
          {g.label && <div className="small muted">{g.label}</div>}
          <ul className="times">
            {g.times.map((t) => (
              <li key={t.slot} className={t.amount === 0 ? 'zero' : undefined}>
                <span className="time">{formatTime(t.minutes)}</span>
                <span className="small">{t.amount === 0 ? 'keine' : `${formatAmount(t.amount)}×`}</span>
                {t.minutes >= 1440 && <span className="tag">Folgetag</span>}
                {t.manual && <span className="tag">manuell</span>}
              </li>
            ))}
          </ul>
        </div>
      ))}
    </>
  );
}
