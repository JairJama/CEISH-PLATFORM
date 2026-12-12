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
    <section className="flex flex-col gap-2.5 border-t border-black/10 pt-6" aria-label="Investigadores">
      <span className="text-[13px] font-medium text-slate-500">Otros investigadores</span>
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
        <div className="flex max-w-[420px] flex-col gap-1.5">
          <div className="flex gap-2">
            <input
              className="min-w-0 flex-1 h-9 rounded-lg border border-black/18 bg-white px-3 text-[13px] outline-none placeholder:text-slate-400 focus:border-black focus:ring-2 focus:ring-black/10 disabled:opacity-60"
              inputMode="numeric"
              maxLength={10}
              placeholder="Cédula del investigador (10 dígitos)"
              aria-label="Cédula del investigador a agregar"
              value={cedula}
              onChange={(event) => setCedula(event.target.value.replace(/\D/g, ''))}
              disabled={saving}
            />
            <button className={btnClass('outline', 'shrink-0')} type="button" onClick={() => void handleAdd()} disabled={saving}>
              {saving ? 'Agregando…' : 'Agregar'}
            </button>
          </div>
          <p className="text-[12px] text-slate-500">La persona debe tener una cuenta registrada en el sistema.</p>
          {error && <p className="text-[12px] text-[#b91c1c]" role="alert">{error}</p>}
        </div>
      )}
    </section>
  );
}
