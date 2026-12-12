import { useState } from 'react';
import { submissionsService } from '../../../services/submissions';
import type { StudentSubmission } from '../../../shared/types/platform.types';
import { btnClass } from '../../../shared/components/common/ui';

interface Props {
  submission: StudentSubmission;
  canAdd: boolean;
  onAdded: (updated: StudentSubmission) => void;
}

/** Investigadores vinculados a la investigación; el líder puede sumar más con su cédula. */
export function CollaboratorsSection({ submission, canAdd, onAdded }: Props) {
  const [cedula, setCedula] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const handleAdd = async () => {
    const value = cedula.trim();
    if (!/^\d{10}$/.test(value)) {
      setError('Ingresa una cédula de 10 dígitos.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      onAdded(await submissionsService.addCollaborator(submission.id, value));
      setCedula('');
    } catch (cause) {
      setError((cause as Error).message || 'No se pudo agregar al investigador.');
    } finally {
      setSaving(false);
    }
  };

  if (submission.collaborators.length === 0 && !canAdd) return null;

  return (
    <section className="flex flex-col gap-2 border-t border-slate-200 pt-3.5" aria-label="Investigadores">
      <span className="text-[12px] font-semibold text-slate-500">Otros investigadores</span>
      {submission.collaborators.length === 0 ? (
        <p className="text-[12px] text-slate-500">Aún no hay otros investigadores vinculados.</p>
      ) : (
        <ul className="m-0 flex list-none flex-col gap-1 p-0">
          {submission.collaborators.map((collaborator) => (
            <li key={collaborator.cedula} className="text-[13px] text-slate-700">
              {collaborator.name ?? 'Sin nombre'} <span className="text-slate-500">· {collaborator.cedula}</span>
            </li>
          ))}
        </ul>
      )}
      {canAdd && (
        <div className="flex flex-col gap-1.5">
          <div className="flex gap-2">
            <input
              className="min-w-0 flex-1 rounded-md border border-slate-300 px-2.5 py-1.5 text-[13px]"
              inputMode="numeric"
              maxLength={10}
              placeholder="Cédula del investigador (10 dígitos)"
              aria-label="Cédula del investigador a agregar"
              value={cedula}
              onChange={(event) => setCedula(event.target.value.replace(/\D/g, ''))}
              disabled={saving}
            />
            <button className={btnClass('outline')} type="button" onClick={() => void handleAdd()} disabled={saving}>
              {saving ? 'Agregando…' : 'Agregar'}
            </button>
          </div>
          <p className="text-[11px] text-slate-500">La persona debe tener una cuenta registrada en el sistema.</p>
          {error && <p className="text-[12px] text-[#b91c1c]" role="alert">{error}</p>}
        </div>
      )}
    </section>
  );
}
