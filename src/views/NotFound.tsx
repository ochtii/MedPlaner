import { Back, Title } from '../ui/components';

export function NotFound({ what, to }: { what: string; to: string }) {
  return (
    <div className="stack">
      <Back to={to}>Zurück</Back>
      <Title>Nicht gefunden</Title>
      <p>{what} gibt es auf diesem Gerät nicht (mehr).</p>
    </div>
  );
}
