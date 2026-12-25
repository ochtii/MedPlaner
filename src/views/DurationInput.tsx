import { useState } from 'react';
import { Field } from '../ui/components';

/** Stunden und Minuten. Beide leer = null. */
export function DurationInput({
  label,
  minutes,
  onChange,
  hint,
}: {
  label: string;
  minutes: number | null;
  onChange: (minutes: number | null) => void;
  hint?: string;
}) {
  const split = (m: number | null) => (m === null ? ['', ''] : [String(Math.floor(m / 60)), String(Math.round(m % 60))]);
  const [text, setText] = useState(() => split(minutes));
  const value = (t: string[]) => (t[0] === '' && t[1] === '' ? null : Number(t[0]) * 60 + Number(t[1]));
  // Von außen geändert (z. B. zurückgesetzt): Felder nachziehen.
  if (value(text) !== minutes) setText(split(minutes));
  const update = (index: number, raw: string) => {
    const next = text.map((t, i) => (i === index ? raw.replace(/\D/g, '').slice(0, 2) : t));
    setText(next);
    onChange(value(next));
  };
  return (
    <fieldset className="stack" style={{ marginTop: 0 }}>
      <legend>{label}</legend>
      <div className="grid2" style={{ marginTop: 'var(--s1)' }}>
        {['Stunden', 'Minuten'].map((name, i) => (
          <Field key={name} label={name}>
            {(p) => <input {...p} type="text" inputMode="numeric" value={text[i]} onChange={(e) => update(i, e.target.value)} />}
          </Field>
        ))}
      </div>
      {hint && <p className="hint">{hint}</p>}
    </fieldset>
  );
}
