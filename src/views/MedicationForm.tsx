import { useEffect, useState } from 'react';
import { Archive, ArchiveRestore, Copy, ImagePlus, ScanLine, ScanText, Trash2, X } from 'lucide-react';
import { useApp } from '../ui/app-context';
import { Back, ErrorText, Field, More, Notice, Title } from '../ui/components';
import { navigate } from '../ui/router';
import { deleteMedication, duplicateMedication, newEntry, newMedication, plansUsing, saveMedication } from '../data/store';
import { STRENGTH_UNITS, type Medication, type StrengthUnit } from '../domain/types';
import { normalizeCode } from '../scan/product-code';
import { loadImage, shrinkPhoto, toCanvas } from '../scan/image';
import type { Suggestions } from '../scan/suggest';
import { Scanner } from './Scanner';
import { NotFound } from './NotFound';

const FORMS = ['Tablette', 'Filmtablette', 'Kapsel', 'Tropfen', 'Saft', 'Spray', 'Salbe', 'Pflaster', 'Spritze', 'Pulver', 'Zäpfchen'];
const PREFIX = 'medplaner:entwurf:';

function readDraft(key: string): Medication | null {
  try {
    const raw = localStorage.getItem(PREFIX + key);
    return raw ? (JSON.parse(raw) as Medication) : null;
  } catch {
    return null;
  }
}

export function MedicationForm({ id, query }: { id: string; query: URLSearchParams }) {
  const app = useApp();
  const isNew = id === 'neu';
  const stored = app.data.medications.find((m) => m.id === id);
  const planId = query.get('plan');
  const plan = app.data.plans.find((p) => p.id === planId);
  const back = plan ? `plan/${plan.id}/neu` : 'medikamente';

  const [initial] = useState(() => stored ?? newMedication({ name: query.get('name') ?? '', barcode: query.get('barcode') ?? '' }));
  // Entwurf nach Neuladen oder Wechsel wiederherstellen. Ein gescannter Code beginnt neu.
  const [restored] = useState(() => (query.get('barcode') ? null : readDraft(id)));
  const [med, setMed] = useState<Medication>(restored ?? initial);
  const [dirty, setDirty] = useState(restored !== null);
  const [scanning, setScanning] = useState(query.get('scan') === '1');
  const [nameError, setNameError] = useState<string | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [ocr, setOcr] = useState<{ busy: string | null; result: Suggestions | null; error: string | null }>({ busy: null, result: null, error: null });
  const [original, setOriginal] = useState<File | null>(null);

  useEffect(() => {
    if (!dirty) return;
    try {
      localStorage.setItem(PREFIX + id, JSON.stringify(med));
    } catch {
      /* zu groß oder gesperrt: dann ohne Entwurf */
    }
  }, [med, dirty, id]);

  if (!isNew && !stored) return <NotFound what="Dieses Medikament" to="medikamente" />;

  const change = (values: Partial<Medication>) => {
    setMed((m) => ({ ...m, ...values }));
    setDirty(true);
  };
  const clearDraft = () => {
    setDirty(false);
    localStorage.removeItem(PREFIX + id);
  };

  const sameCode = med.barcode ? app.data.medications.find((m) => m.id !== med.id && normalizeCode(m.barcode) === normalizeCode(med.barcode)) : undefined;

  const onCode = (code: string) => {
    setScanning(false);
    const known = app.data.medications.find((m) => normalizeCode(m.barcode) === code);
    if (isNew && known) {
      clearDraft();
      app.toast(`Bekannter Barcode: ${known.name}`);
      if (plan) {
        const entry = newEntry(known.id);
        app.updatePlan({ ...plan, entries: [...plan.entries, entry] });
        navigate(`plan/${plan.id}/eintrag/${entry.id}`, true);
      } else navigate(`medikament/${known.id}`, true);
      return;
    }
    change({ barcode: code });
    app.toast(known ? `Barcode gehört bereits zu ${known.name}.` : 'Unbekannter Barcode eingetragen. Name bitte selbst ergänzen.');
  };

  const addPhoto = async (file: File) => {
    setPhotoError(null);
    try {
      change({ photo: await shrinkPhoto(file) });
      setOriginal(file);
      setOcr({ busy: null, result: null, error: null });
    } catch (error) {
      setPhotoError(error instanceof Error ? error.message : 'Das Foto ließ sich nicht lesen.');
    }
  };

  const readText = async () => {
    setOcr({ busy: 'Texterkennung wird geladen …', result: null, error: null });
    try {
      const source = original ?? (await (await fetch(med.photo!)).blob());
      const img = await loadImage(source);
      const canvas = toCanvas(img, img.naturalWidth, img.naturalHeight, 1600);
      const { recognize } = await import('../scan/ocr');
      const result = await recognize(canvas, (p) => setOcr((o) => ({ ...o, busy: `Text wird erkannt … ${Math.round(p * 100)} %` })));
      setOcr({ busy: null, result, error: result.names.length || result.strengths.length ? null : 'Kein brauchbarer Text erkannt. Bitte von Hand eingeben.' });
    } catch {
      setOcr({ busy: null, result: null, error: 'Die Texterkennung ist fehlgeschlagen. Bitte von Hand eingeben.' });
    }
  };

  const save = async () => {
    const name = med.name.trim();
    if (!name) {
      setNameError('Bitte einen Namen eingeben.');
      document.getElementById('med-name')?.focus();
      return;
    }
    const ok = await app.guard(async () => {
      await saveMedication({ ...med, name, barcode: med.barcode.trim() });
      await app.reload();
    });
    if (!ok) return;
    clearDraft();
    if (isNew && plan) {
      const entry = newEntry(med.id);
      app.updatePlan({ ...plan, entries: [...plan.entries, entry] });
      navigate(`plan/${plan.id}/eintrag/${entry.id}`, true);
    } else {
      app.toast('Gespeichert.');
      navigate('medikamente');
    }
  };

  const duplicate = () =>
    app.guard(async () => {
      const copy = duplicateMedication(med);
      await saveMedication(copy);
      await app.reload();
      clearDraft();
      navigate(`medikament/${copy.id}`);
      app.toast('Dupliziert, ohne Barcode.');
    });

  const setArchived = (archived: boolean) =>
    app.guard(async () => {
      await saveMedication({ ...med, archived });
      await app.reload();
      clearDraft();
      navigate('medikamente');
      app.toast(archived ? 'Archiviert.' : 'Aus dem Archiv geholt.');
    });

  const remove = async () => {
    const used = plansUsing(app.data.plans, med.id);
    const who = (profileId: string) => app.data.profiles.find((p) => p.id === profileId)?.name ?? '';
    const answer = await app.ask({
      title: `${med.name} löschen?`,
      body: used.length ? (
        <>
          <p>Dieses Medikament steht in diesen Plänen und wird dort mit seinen Einträgen und Regeln entfernt:</p>
          <ul>
            {used.map((p) => (
              <li key={p.id}>
                {p.name} ({who(p.profileId)})
              </li>
            ))}
          </ul>
        </>
      ) : (
        'Es steht in keinem Plan.'
      ),
      confirm: 'Löschen',
      alternative: med.archived ? undefined : 'Stattdessen archivieren',
      danger: true,
    });
    if (answer === 'alternative') return void setArchived(true);
    if (answer !== 'confirm') return;
    await app.guard(async () => {
      await deleteMedication(med.id);
      await app.reload();
      clearDraft();
      navigate('medikamente');
    });
  };

  return (
    <form
      className="stack"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <Back to={back}>{plan ? 'Medikament wählen' : 'Medikamente'}</Back>
      <Title>{isNew ? 'Neues Medikament' : 'Medikament bearbeiten'}</Title>
      {restored && dirty && (
        <Notice>
          <div className="row between">
            <span>Nicht gespeicherte Eingaben wurden wiederhergestellt.</span>
            <button
              type="button"
              className="btn"
              onClick={() => {
                clearDraft();
                setMed(initial);
              }}
            >
              Verwerfen
            </button>
          </div>
        </Notice>
      )}

      <div className="field">
        <label htmlFor="med-name">Name (Pflicht)</label>
        <input
          id="med-name"
          type="text"
          autoComplete="off"
          aria-invalid={nameError ? true : undefined}
          value={med.name}
          onChange={(e) => {
            change({ name: e.target.value });
            setNameError(null);
          }}
        />
        {nameError && <ErrorText>{nameError}</ErrorText>}
      </div>
      <Field label="Wirkstoff">{(p) => <input {...p} type="text" autoComplete="off" value={med.substance} onChange={(e) => change({ substance: e.target.value })} />}</Field>
      <div className="grid2">
        <Field label="Stärke">
          {(p) => <input {...p} type="text" inputMode={med.unit === 'frei' ? 'text' : 'decimal'} autoComplete="off" value={med.strength} onChange={(e) => change({ strength: e.target.value })} />}
        </Field>
        <Field label="Einheit">
          {(p) => (
            <select {...p} value={med.unit} onChange={(e) => change({ unit: e.target.value as StrengthUnit })}>
              {STRENGTH_UNITS.map((u) => (
                <option key={u} value={u}>
                  {u === 'frei' ? 'frei (ohne Einheit)' : u}
                </option>
              ))}
            </select>
          )}
        </Field>
      </div>
      <Field label="Form">
        {(p) => (
          <>
            <input {...p} type="text" list="forms" value={med.form} onChange={(e) => change({ form: e.target.value })} />
            <datalist id="forms">
              {FORMS.map((f) => (
                <option key={f} value={f} />
              ))}
            </datalist>
          </>
        )}
      </Field>

      <div className="field">
        <span className="label">Foto</span>
        {med.photo && <img className="photo-preview" src={med.photo} alt={`Foto von ${med.name || 'Medikament'}`} />}
        <div className="row">
          <label className="btn">
            <ImagePlus size={18} aria-hidden /> {med.photo ? 'Anderes Foto' : 'Foto wählen'}
            <input
              className="sr-only"
              type="file"
              accept="image/*"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (file) void addPhoto(file);
              }}
            />
          </label>
          {med.photo && (
            <>
              <button type="button" className="btn" onClick={readText} disabled={ocr.busy !== null}>
                <ScanText size={18} aria-hidden /> Text erkennen
              </button>
              <button type="button" className="btn quiet" onClick={() => change({ photo: null })}>
                <X size={18} aria-hidden /> Foto entfernen
              </button>
            </>
          )}
        </div>
        {photoError && <ErrorText>{photoError}</ErrorText>}
        <div aria-live="polite">
          {ocr.busy && <p className="muted small">{ocr.busy}</p>}
          {ocr.error && <ErrorText>{ocr.error}</ErrorText>}
          {ocr.result && (ocr.result.names.length > 0 || ocr.result.strengths.length > 0) && (
            <Notice>
              <p>Vorschläge aus dem Foto. Bitte mit der Packung vergleichen, übernommen wird nur, was du antippst.</p>
              <div className="row">
                {ocr.result.names.map((name) => (
                  <button type="button" className="btn" key={name} onClick={() => change({ name })}>
                    Name: {name}
                  </button>
                ))}
                {ocr.result.strengths.map((s) => (
                  <button type="button" className="btn" key={s.strength + s.unit} onClick={() => change({ strength: s.strength, unit: s.unit })}>
                    Stärke: {s.strength} {s.unit}
                  </button>
                ))}
              </div>
            </Notice>
          )}
        </div>
      </div>

      <Field label="Barcode" error={sameCode ? `Dieser Code gehört bereits zu „${sameCode.name}“.` : null}>
        {(p) => (
          <div className="row">
            <input {...p} type="text" autoComplete="off" value={med.barcode} onChange={(e) => change({ barcode: e.target.value })} style={{ flex: 1, width: 'auto', minWidth: 0 }} />
            <button type="button" className="btn" onClick={() => setScanning(true)}>
              <ScanLine size={18} aria-hidden /> Scannen
            </button>
          </div>
        )}
      </Field>
      <Field label="Hinweis">{(p) => <textarea {...p} value={med.note} onChange={(e) => change({ note: e.target.value })} />}</Field>

      <button type="submit" className="btn primary block">
        {isNew && plan ? 'Speichern und in den Plan' : 'Speichern'}
      </button>
      {!isNew && (
        <More summary="Weitere Optionen">
          <div className="row">
            <button type="button" className="btn" onClick={duplicate}>
              <Copy size={18} aria-hidden /> Duplizieren
            </button>
            <button type="button" className="btn" onClick={() => setArchived(!med.archived)}>
              {med.archived ? <ArchiveRestore size={18} aria-hidden /> : <Archive size={18} aria-hidden />}
              {med.archived ? 'Aus Archiv holen' : 'Archivieren'}
            </button>
            <button type="button" className="btn danger" onClick={remove}>
              <Trash2 size={18} aria-hidden /> Löschen
            </button>
          </div>
        </More>
      )}
      {scanning && <Scanner onCode={onCode} onClose={() => setScanning(false)} />}
    </form>
  );
}
