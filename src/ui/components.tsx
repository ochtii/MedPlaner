import { useEffect, useId, useRef, type ReactNode } from 'react';
import { ChevronLeft, ChevronRight, CircleAlert, TriangleAlert, Info } from 'lucide-react';
import { href } from './router';

export function Back({ to, children }: { to: string; children: ReactNode }) {
  return (
    <a className="back" href={href(to)}>
      <ChevronLeft size={18} aria-hidden /> {children}
    </a>
  );
}

/** Seitenüberschrift, bekommt beim Seitenwechsel den Fokus (Screenreader). */
export function Title({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLHeadingElement>(null);
  useEffect(() => ref.current?.focus({ preventScroll: true }), []);
  return (
    <h1 ref={ref} tabIndex={-1}>
      {children}
    </h1>
  );
}

interface FieldProps {
  label: string;
  error?: string | null;
  hint?: ReactNode;
  children: (props: { id: string; 'aria-invalid'?: true; 'aria-describedby'?: string }) => ReactNode;
}

export function Field({ label, error, hint, children }: FieldProps) {
  const id = useId();
  const describedBy = error ? `${id}-e` : hint ? `${id}-h` : undefined;
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {children({ id, 'aria-invalid': error ? true : undefined, 'aria-describedby': describedBy })}
      {error ? (
        <ErrorText id={`${id}-e`}>{error}</ErrorText>
      ) : (
        hint && (
          <div className="hint" id={`${id}-h`}>
            {hint}
          </div>
        )
      )}
    </div>
  );
}

export function ErrorText({ children, id }: { children: ReactNode; id?: string }) {
  return (
    <div className="error" id={id} role="alert">
      <CircleAlert size={16} aria-hidden style={{ flex: 'none', marginTop: 2 }} />
      <span>{children}</span>
    </div>
  );
}

export function Notice({ warn, children }: { warn?: boolean; children: ReactNode }) {
  return (
    <div className={warn ? 'notice warn' : 'notice'} role={warn ? 'alert' : undefined}>
      {warn ? <TriangleAlert size={20} aria-label="Warnung" /> : <Info size={20} aria-hidden />}
      <div className="grow">{children}</div>
    </div>
  );
}

export function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: [T, string][];
  onChange: (v: T) => void;
}) {
  return (
    <div className="segmented" role="group" aria-label={label}>
      {options.map(([key, text]) => (
        <button type="button" key={key} aria-pressed={key === value} onClick={() => onChange(key)}>
          {text}
        </button>
      ))}
    </div>
  );
}

export function More({ summary, children, open }: { summary: ReactNode; children: ReactNode; open?: boolean }) {
  return (
    <details className="more" open={open}>
      <summary>
        <ChevronRight size={18} aria-hidden /> {summary}
      </summary>
      <div className="body stack">{children}</div>
    </details>
  );
}

export function Modal({ label, onClose, children }: { label: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    if (!dialog.open) dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={label}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
    >
      {children}
    </dialog>
  );
}
