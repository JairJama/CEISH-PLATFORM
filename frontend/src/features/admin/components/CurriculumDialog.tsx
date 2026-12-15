import { useEffect, useRef } from 'react';
import { curriculumService } from '../../../services/curriculum';
import { btnClass, modalLayout } from '../../../shared/components/common/ui';
import { CurriculumStatusBadge } from '../../profile/CurriculumStatusBadge';
import { useLoadCurriculum } from '../../profile/useCurriculum';

function Details({ fields }: { fields: Record<string, string | number | null> }) {
  return (
    <dl className="grid gap-4 sm:grid-cols-2">
      {Object.entries(fields).map(([label, value]) => (
        <div key={label}>
          <dt className="text-xs text-slate-500">{label}</dt>
          <dd className="mt-1 wrap-anywhere text-sm">{value || 'Sin registrar'}</dd>
        </div>
      ))}
    </dl>
  );
}

export function CurriculumDialog({ id, onClose }: { id: string; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const { profile: cv, error, retry } = useLoadCurriculum(id, true);
  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => element.close();
  }, []);
  return (
    <dialog ref={dialog} onCancel={onClose} aria-labelledby="curriculum-title"
      className="m-auto max-h-[90dvh] w-[94%] max-w-2xl overflow-y-auto rounded-xl border border-black/10 bg-white text-slate-900 shadow-xl backdrop:bg-black/40">
      <div className={modalLayout.header + ' sticky top-0'}>
        <h2 id="curriculum-title" className={modalLayout.title}>Hoja de vida</h2>
        <button className={btnClass('ghost')} onClick={onClose} type="button">Cerrar</button>
      </div>
      <div className={modalLayout.body}>
        {error ? <><p role="alert">{error}</p><button type="button" className={btnClass()} onClick={retry}>Reintentar</button></> :
          !cv ? <p role="status">Cargando hoja de vida…</p> : (
            <>
              <div className="flex flex-wrap items-center gap-3">
                {cv.hasPhoto && <img className="size-16 rounded-full object-cover" src={curriculumService.photo(cv, id)} alt="Foto de perfil" />}
                <div className="min-w-0 flex-1 wrap-anywhere">
                  <p className="font-semibold">{cv.name}</p>
                  <p className="text-sm text-slate-600">{cv.email}</p>
                </div>
                <CurriculumStatusBadge status={cv.status} />
              </div>
              <p className="text-xs text-slate-600">
                {cv.shared && 'Compartida entre las cuentas de investigador y miembro del CEISH. '}
                {cv.updatedAt && 'Última actualización el ' + new Date(cv.updatedAt).toLocaleString('es-EC')}
              </p>
              <Details fields={{ Cédula: cv.cedula, Teléfono: cv.phone, Ciudad: cv.city, Dirección: cv.address, Institución: cv.affiliation }} />
              <h3 className="mt-2 font-semibold">Formación académica</h3>
              {cv.education.length === 0 && <p className="text-sm">Sin estudios registrados.</p>}
              {cv.education.map((study, i) => (
                <section key={i} className="border-t border-black/10 pt-4" aria-label={'Estudio ' + (i + 1)}>
                  <Details fields={{
                    Nivel: study.level, Estado: study.studyStatus === 'studying' ? 'En curso' : study.studyStatus ? 'Finalizados' : '',
                    [study.studyStatus === 'graduated' ? 'Título' : 'Carrera o programa']: study.degree,
                    Institución: study.institution, Ciudad: study.city, País: study.country,
                    ...(study.studyStatus === 'graduated' && { 'Año de graduación': study.graduationYear, 'Registro SENESCYT': study.senescyt }),
                  }} />
                </section>
              ))}
            </>
          )}
      </div>
    </dialog>
  );
}
