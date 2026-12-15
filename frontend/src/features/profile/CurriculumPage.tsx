import { useEffect, useRef, useState, type InputHTMLAttributes, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ApiError } from '../../services/http';
import { curriculumService, type Curriculum, type Education } from '../../services/curriculum';
import { btnClass, modalLayout, pageLayout } from '../../shared/components/common/ui';
import { useAuthStore } from '../../store/authStore';
import { CurriculumStatusBadge } from './CurriculumStatusBadge';
import { useCurriculum } from './useCurriculum';

const emptyStudy: Education = {
  level: '', degree: '', institution: '', city: '', country: '', studyStatus: '', graduationYear: null, senescyt: '',
};
const levels = ['Bachillerato', 'Técnico o tecnológico', 'Grado', 'Especialización', 'Maestría', 'Doctorado', 'Otro'];
const grid = 'grid gap-4 sm:grid-cols-2';
const section = 'rounded-xl border border-black/10 bg-white p-4 sm:p-6';
const heading = 'text-[18px] font-semibold tracking-tight';

function Field({ label, children, ...props }: InputHTMLAttributes<HTMLInputElement> & { label: string; children?: ReactNode }) {
  return (
    <label className={modalLayout.field}>
      <span className={modalLayout.label}>{label}</span>
      {children ?? <input required={!props.readOnly} className={modalLayout.input + ' read-only:bg-slate-50 read-only:text-slate-600'} {...props} />}
    </label>
  );
}

function StudyFields({ entry, update }: { entry: Education; update: (change: Partial<Education>) => void }) {
  return (
    <div className={grid}>
      <Field label="Nivel de educación">
        <select required className={modalLayout.input} value={entry.level} onChange={e => update({ level: e.target.value })}>
          <option value="">Selecciona el nivel</option>
          {entry.level && !levels.includes(entry.level) && <option>{entry.level}</option>}
          {levels.map(level => <option key={level}>{level}</option>)}
        </select>
      </Field>
      <Field label="Estado de los estudios">
        <select required className={modalLayout.input} value={entry.studyStatus}
          onChange={e => update({ studyStatus: e.target.value as Education['studyStatus'], graduationYear: null, senescyt: '' })}>
          <option value="">Selecciona el estado</option>
          <option value="studying">En curso</option>
          <option value="graduated">Finalizados</option>
        </select>
      </Field>
      <Field label={entry.studyStatus === 'graduated' ? 'Título obtenido' : 'Carrera o programa'} maxLength={180}
        value={entry.degree} onChange={e => update({ degree: e.target.value })} />
      <Field label="Institución educativa" maxLength={180} value={entry.institution} onChange={e => update({ institution: e.target.value })} />
      <Field label="Ciudad de estudios" maxLength={100} value={entry.city} onChange={e => update({ city: e.target.value })} />
      <Field label="País" maxLength={100} value={entry.country} onChange={e => update({ country: e.target.value })} />
      {entry.studyStatus === 'graduated' && (
        <>
          <Field label="Año de graduación" type="number" min={1900} max={new Date().getFullYear()} value={entry.graduationYear ?? ''}
            onChange={e => update({ graduationYear: e.target.value ? Number(e.target.value) : null })} />
          <Field label="Registro SENESCYT" maxLength={80} value={entry.senescyt} onChange={e => update({ senescyt: e.target.value })} />
        </>
      )}
    </div>
  );
}

function withStudy(cv: Curriculum) {
  return cv.education.length ? cv : { ...cv, education: [emptyStudy] };
}

function Editor({ initial }: { initial: Curriculum }) {
  const { saved, retry } = useCurriculum();
  const student = useAuthStore(state => state.currentUser?.role === 'student');
  const [edits, setEdits] = useState<Curriculum | null>(null);
  const cv = edits ?? withStudy(initial);
  const [photo, setPhoto] = useState<File | null>(null);
  const [removePhoto, setRemovePhoto] = useState(false);
  const [conflict, setConflict] = useState(false);
  const stale = conflict || initial.revision !== cv.revision;
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const photoInput = useRef<HTMLInputElement>(null);
  const preview = useRef<HTMLImageElement>(null);
  useEffect(() => {
    if (!photo || !preview.current) return;
    const src = URL.createObjectURL(photo);
    preview.current.src = src;
    return () => URL.revokeObjectURL(src);
  }, [photo]);

  const update = (change: Partial<Curriculum>) => {
    setEdits({ ...cv, ...change });
    setMessage('');
    setError('');
  };
  const choosePhoto = (file: File | null) => {
    setMessage('');
    if (file && (!['image/png', 'image/jpeg'].includes(file.type) || file.size > 2 * 1024 * 1024)) {
      setError('Elige una foto JPG o PNG de hasta 2 MB.');
      return;
    }
    setError('');
    setEdits(cv);
    setPhoto(file);
    setRemovePhoto(!file);
  };
  const basicReady = /^\d{10}$/.test(cv.cedula) && /^\+?[\d ()-]+$/.test(cv.phone) &&
    /^\d{7,15}$/.test(cv.phone.replace(/\D/g, '')) && [cv.address, cv.city, cv.affiliation].every(v => v.trim());
  const educationReady = cv.education.every(study =>
    [study.level, study.degree, study.institution, study.city, study.country].every(v => v.trim()) &&
    (study.studyStatus === 'studying' || (study.studyStatus === 'graduated' && study.graduationYear &&
      study.graduationYear >= 1900 && study.graduationYear <= new Date().getFullYear() && study.senescyt.trim())));
  const save = async (draft: boolean) => {
    if (saving || stale) return;
    setMessage('');
    setError('');
    if (!draft && !basicReady) {
      setError('Revisa los datos básicos. La cédula debe tener 10 dígitos y el teléfono entre 7 y 15.');
      return;
    }
    if (!draft && !educationReady) {
      setError('Completa todos los campos de cada estudio o elimina los registros adicionales vacíos.');
      return;
    }
    setSaving(true);
    try {
      const result = await curriculumService.save(cv, draft, photo, removePhoto);
      saved(result);
      setEdits(null);
      setPhoto(null);
      setRemovePhoto(false);
      setMessage(draft ? 'Borrador guardado.' : 'Hoja de vida guardada.');
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 409) setConflict(true);
      else setError(cause instanceof Error ? cause.message : 'No se pudo guardar la hoja de vida.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form className={pageLayout.root} onSubmit={e => { e.preventDefault(); void save(false); }}>
      <header className={pageLayout.header}>
        <div>
          <span className={pageLayout.kicker}>Espacio CEISH</span>
          <h1 className={pageLayout.title}>Hoja de vida</h1>
          <p className={pageLayout.subtitle}>{cv.shared
            ? 'Tus cuentas de investigador y miembro del CEISH comparten esta hoja. Los cambios se verán en ambas.'
            : 'Mantén actualizados tus datos de contacto y tu formación académica.'}</p>
        </div>
        <div className="shrink-0 sm:text-right">
          <CurriculumStatusBadge status={cv.status} />
          <p className="mt-2 text-xs text-slate-500">{Number(!!basicReady) + Number(educationReady)} de 2 secciones completas</p>
        </div>
      </header>
      <fieldset disabled={saving} className={pageLayout.body}>
        <section className={section}>
          <h2 className={heading}>Datos básicos</h2>
          <div className="my-5 flex flex-wrap items-center gap-3">
            {photo ? <img ref={preview} alt="Vista previa" className="size-16 rounded-full object-cover" /> :
              cv.hasPhoto && !removePhoto ? <img src={curriculumService.photo(cv)} alt="Foto de perfil" className="size-16 rounded-full object-cover" /> :
                <span className="grid size-16 place-items-center rounded-full bg-slate-100 text-xl font-medium">{cv.name.charAt(0)}</span>}
            <div>
              <input hidden type="file" ref={photoInput} accept="image/png,image/jpeg" onChange={e => {
                const file = e.target.files?.[0];
                if (file) choosePhoto(file);
                e.target.value = '';
              }} />
              <button type="button" className={btnClass()} onClick={() => photoInput.current?.click()}>Elegir foto</button>
              {(photo || (cv.hasPhoto && !removePhoto)) && <button type="button" className={btnClass('ghost', 'ml-2')} onClick={() => choosePhoto(null)}>Quitar foto</button>}
              <p className="mt-1 text-xs text-slate-500">Opcional · JPG o PNG de hasta 2 MB</p>
            </div>
          </div>
          <div className={grid}>
            <Field label="Nombres y apellidos" readOnly value={cv.name} />
            <Field label="Correo electrónico" readOnly value={cv.email} />
            <Field label="Cédula" inputMode="numeric" maxLength={10} pattern="[0-9]{10}" title="10 dígitos"
              readOnly={cv.cedulaLocked} value={cv.cedula} onChange={e => update({ cedula: e.target.value })} />
            <Field label="Teléfono" type="tel" maxLength={24} value={cv.phone} onChange={e => update({ phone: e.target.value })} />
            <Field label="Ciudad de residencia" maxLength={100} value={cv.city} onChange={e => update({ city: e.target.value })} />
            <Field label="Dirección" maxLength={250} value={cv.address} onChange={e => update({ address: e.target.value })} />
            <div className="sm:col-span-2">
              <Field label="Institución a la que perteneces" maxLength={180} value={cv.affiliation} onChange={e => update({ affiliation: e.target.value })} />
            </div>
          </div>
        </section>
        <section className={section}>
          <h2 className={heading}>Formación académica</h2>
          <p className="mt-1 text-[13px] text-slate-600">Registra al menos un estudio. Si aún estás estudiando, selecciona «En curso».</p>
          {cv.education.map((entry, index) => (
            <fieldset key={index} className="mt-5 min-w-0 border-t border-black/10 pt-4" aria-label={'Estudio ' + (index + 1)}>
              <div className="mb-3 flex items-center justify-between">
                <h3 className="text-sm font-medium">Estudio {index + 1}</h3>
                {cv.education.length > 1 && (
                  <button type="button" className={btnClass('dangerOutline')} onClick={() => update({ education: cv.education.filter((_, i) => i !== index) })}>Eliminar estudio</button>
                )}
              </div>
              <StudyFields entry={entry} update={change => update({ education: cv.education.map((item, i) => i === index ? { ...item, ...change } : item) })} />
            </fieldset>
          ))}
          <button type="button" className={btnClass('outline', 'mt-5')} disabled={cv.education.length >= 30}
            onClick={() => update({ education: [...cv.education, emptyStudy] })}>+ Agregar estudio</button>
        </section>
        <div className="flex flex-col gap-3">
          {stale && (
            <div className={pageLayout.alertError} role="alert">
              La hoja o el vínculo cambió en otra sesión. Al recargar verás la última versión y perderás los cambios sin guardar.
              <button type="button" className={btnClass('outline', 'ml-2')} onClick={retry}>Recargar hoja</button>
            </div>
          )}
          {error && <p className={pageLayout.alertError} role="alert">{error}</p>}
          {message && <p role="status" className="text-sm text-emerald-800">{message}{' '}
            {student && cv.status === 'complete' && <Link className="font-medium underline" to="/investigador">Ir a mis investigaciones</Link>}
          </p>}
          <div className="flex flex-wrap items-center justify-end gap-3">
            {(student || cv.shared) && <p className="mr-auto text-xs text-slate-600">Guardar como borrador bloquea la creación de nuevas investigaciones.</p>}
            <button type="button" disabled={stale} className={btnClass()} onClick={() => void save(true)}>Guardar borrador</button>
            <button type="submit" disabled={stale} className={btnClass('primary')}>{saving ? 'Guardando…' : 'Guardar cambios'}</button>
          </div>
        </div>
      </fieldset>
    </form>
  );
}

export function CurriculumPage() {
  const { profile, error, retry } = useCurriculum();
  const id = useAuthStore(state => state.currentUser?.id);
  return (
    <div className="mx-auto w-full max-w-[1000px]">
      {profile ? <Editor key={id} initial={profile} /> :
        <div className={pageLayout.header}>{error ? <><p role="alert">{error}</p><button className={btnClass()} onClick={retry}>Reintentar</button></> : 'Cargando hoja de vida…'}</div>}
    </div>
  );
}
