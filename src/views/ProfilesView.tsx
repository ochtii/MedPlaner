import { useState } from 'react';
import { Trash2 } from 'lucide-react';
import { useApp } from '../ui/app-context';
import { Back, Field, Title } from '../ui/components';
import { deleteProfile, newProfile, saveProfile, setMeta } from '../data/store';
import type { Profile } from '../domain/types';

function ProfileRow({ profile }: { profile: Profile }) {
  const app = useApp();
  const [name, setName] = useState(profile.name);
  const plans = app.data.plans.filter((p) => p.profileId === profile.id);

  const rename = (value: string) => {
    setName(value);
    if (value.trim())
      void app.guard(async () => {
        await saveProfile({ ...profile, name: value.trim() });
        await app.reload();
      });
  };

  const remove = async () => {
    const answer = await app.ask({
      title: `Profil „${profile.name}“ löschen?`,
      body: plans.length ? (
        <>
          <p>Diese Pläne werden mitgelöscht. Medikamente bleiben erhalten.</p>
          <ul>
            {plans.map((p) => (
              <li key={p.id}>{p.name}</li>
            ))}
          </ul>
        </>
      ) : (
        'Das Profil hat keine Pläne.'
      ),
      confirm: 'Profil löschen',
      danger: true,
    });
    if (answer !== 'confirm') return;
    await app.guard(async () => {
      await deleteProfile(profile.id);
      await app.reload();
    });
  };

  return (
    <li>
      <div className="row end" style={{ padding: 'var(--s3) 0' }}>
        <div className="grow">
          <Field label={`Name · ${plans.length} ${plans.length === 1 ? 'Plan' : 'Pläne'}`} error={name.trim() ? null : 'Der Name fehlt.'}>
            {(p) => <input {...p} type="text" value={name} onChange={(e) => rename(e.target.value)} />}
          </Field>
        </div>
        {app.data.profiles.length > 1 && (
          <button type="button" className="btn danger" onClick={remove} aria-label={`Profil ${profile.name} löschen`}>
            <Trash2 size={18} aria-hidden />
          </button>
        )}
      </div>
    </li>
  );
}

export function ProfilesView() {
  const app = useApp();
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return setError('Bitte einen Namen eingeben.');
    await app.guard(async () => {
      const profile = newProfile(name.trim());
      await saveProfile(profile);
      await setMeta('activeProfileId', profile.id);
      await app.reload();
      setName('');
      app.toast(`Profil ${profile.name} angelegt und ausgewählt.`);
    });
  };

  return (
    <div className="stack">
      <Back to="plaene">Pläne</Back>
      <Title>Profile</Title>
      <p className="muted">Jedes Profil hat eigene Pläne. Die Medikamente sind für alle gemeinsam.</p>
      <ul className="list">
        {app.data.profiles.map((p) => (
          <ProfileRow key={p.id} profile={p} />
        ))}
      </ul>
      <form className="stack section" onSubmit={add} noValidate>
        <Field label="Neues Profil" error={error}>
          {(p) => (
            <input
              {...p}
              type="text"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                setError(null);
              }}
            />
          )}
        </Field>
        <button type="submit" className="btn primary">
          Profil anlegen
        </button>
      </form>
    </div>
  );
}
