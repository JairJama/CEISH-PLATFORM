import { useMemo, useState, type FormEvent } from 'react';
import {
  ANNEX_12_SECTIONS,
  type Annex12ChecklistItem,
} from '../../../../shared/annex12';
import {
  workflowService,
  type QualificationTask,
} from '../../../../services/workflowService';
import { badgeClass, btnClass } from '../../../../shared/components/common/ui';
import { cn } from '../../../../utils/cn';

type Decision = 'approved' | 'corrections-required' | 'cancelled';

function createDraftChecklist(): Annex12ChecklistItem[] {
  return ANNEX_12_SECTIONS.flatMap((section) =>
    section.criteria.map((criterion) => ({
      ...criterion,
      component: section.component,
      result: 'does-not-comply',
      observations: '',
    })),
  );
}

export function QualificationChecklistForm({
  task,
  onChanged,
}: {
  task: QualificationTask;
  onChanged: () => Promise<void>;
}) {
  const [decision, setDecision] = useState<Decision | null>(null);
  const [observations, setObservations] = useState('');
  const [checklist, setChecklist] = useState<Annex12ChecklistItem[]>(createDraftChecklist);
  const [activeSection, setActiveSection] = useState<string>('all');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const compliantCount = useMemo(
    () => checklist.filter((item) => item.result === 'complies').length,
    [checklist],
  );
  const totalCount = checklist.length;
  const progressPct = totalCount ? Math.round((compliantCount / totalCount) * 100) : 0;
  const hasRejected = compliantCount < totalCount;
  // Un criterio en "No cumple" necesita su observación: es lo que el
  // investigador debe corregir.
  const missingObservations = useMemo(
    () =>
      checklist.filter(
        (item) => item.result === 'does-not-comply' && !item.observations.trim(),
      ),
    [checklist],
  );
  const approvalAnnex = task.risk_level && task.risk_level !== 'no-risk' ? 13 : 11;

  const updateCriterion = (
    id: string,
    patch: Partial<Pick<Annex12ChecklistItem, 'result' | 'observations'>>,
  ) => {
    setChecklist((current) =>
      current.map((item) => (item.id === id ? { ...item, ...patch } : item)),
    );
  };

  const markSection = (component: string, result: 'complies' | 'does-not-comply') => {
    setChecklist((current) =>
      current.map((item) => (item.component === component ? { ...item, result } : item)),
    );
  };

  const visibleSections =
    activeSection === 'all'
      ? ANNEX_12_SECTIONS
      : ANNEX_12_SECTIONS.filter((section) => section.component === activeSection);

  const submitReview = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    setSuccess(null);

    if (!decision) {
      setError('Selecciona el resultado de la evaluación antes de emitir.');
      return;
    }
    if (decision === 'approved' && hasRejected) {
      setError('Para aprobar la investigación todos los criterios deben estar marcados como “Cumple”.');
      return;
    }
    if (decision !== 'approved' && (!hasRejected || !observations.trim())) {
      setError('Marca al menos un criterio en “No cumple” y describe las observaciones generales.');
      return;
    }
    if (missingObservations.length > 0) {
      setActiveSection('all');
      setError(
        `Falta la observación de ${missingObservations.length} criterio(s) marcados como “No cumple”.`,
      );
      return;
    }

    setSaving(true);
    try {
      const result = await workflowService.reviewQualification(
        task.id,
        decision,
        observations,
        checklist,
      );
      setSuccess(result.message);
      setDecision(null);
      setObservations('');
      setChecklist(createDraftChecklist());
      await onChanged();
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <form className="flex flex-col gap-5" onSubmit={submitReview}>
      {/* Resumen y barra de progreso del Anexo 12 */}
      <section className="p-5 bg-white border border-slate-200 rounded-xl shadow-xs flex flex-col gap-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <span className="shrink-0 px-2.5 py-1 rounded-md text-white bg-[#ef3e3a] text-[10px] font-extrabold tracking-[0.06em] uppercase">
              Anexo 12
            </span>
            <div>
              <h3 className="text-slate-900 text-[16px] font-semibold">
                Checklist de evaluación ética y metodológica
              </h3>
              <p className="mt-0.5 text-[12px] text-slate-500">
                Evalúa cada sección del protocolo. Puedes filtrar por sección o recorrer todo el formulario.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <span className={badgeClass(hasRejected ? 'warning' : 'success')}>
              {compliantCount} / {totalCount} cumplen ({progressPct}%)
            </span>
          </div>
        </div>

        {task.peer_name && (
          <div className="flex flex-wrap items-center gap-2 px-3.5 py-2.5 rounded-lg bg-indigo-50/70 border border-indigo-200 text-[12px] text-indigo-950">
            <span className="text-[10px] font-bold uppercase tracking-[0.05em] text-indigo-700">
              Evaluación con dos miembros
            </span>
            <span>
              Evalúas junto a <strong className="font-semibold">{task.peer_name}</strong>. Se emite un solo Anexo 12
              por ciclo: lo firma quien registre la decisión y el otro lo verá en el historial.
            </span>
          </div>
        )}

        {missingObservations.length > 0 && (
          <div className="px-3.5 py-2.5 rounded-lg bg-red-50 border border-red-200 text-[#b91c1c] text-[12px]">
            Falta la observación de <strong>{missingObservations.length}</strong> criterio(s) marcados como “No cumple”.
            Es obligatoria para poder emitir el Anexo 12.
          </div>
        )}

        <div className="w-full h-2 rounded-full bg-slate-100 overflow-hidden">
          <div
            className={cn(
              'h-full rounded-full transition-all duration-300',
              hasRejected ? 'bg-[#ef3e3a]' : 'bg-emerald-500',
            )}
            style={{ width: `${progressPct}%` }}
          />
        </div>

        {/* Selector rápido de secciones */}
        <div className="flex flex-wrap gap-1.5 pt-1" role="tablist" aria-label="Secciones del Anexo 12">
          <button
            type="button"
            role="tab"
            aria-selected={activeSection === 'all'}
            onClick={() => setActiveSection('all')}
            className={cn(
              'px-2.5 py-1.5 rounded-lg text-[11.5px] font-semibold border transition-colors',
              activeSection === 'all'
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100',
            )}
          >
            Todas las secciones
          </button>
          {ANNEX_12_SECTIONS.map((section) => {
            const items = checklist.filter((item) => item.component === section.component);
            const ok = items.filter((item) => item.result === 'complies').length;
            const complete = ok === items.length;
            const selected = activeSection === section.component;
            return (
              <button
                key={section.component}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => setActiveSection(section.component)}
                className={cn(
                  'inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11.5px] font-medium border transition-colors',
                  selected
                    ? 'bg-[#ef3e3a] text-white border-[#ef3e3a]'
                    : complete
                      ? 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50',
                )}
              >
                <span>{section.component}</span>
                <span
                  className={cn(
                    'text-[10px] font-bold px-1.5 py-0.2 rounded-full',
                    selected
                      ? 'bg-white/20 text-white'
                      : complete
                        ? 'bg-emerald-200/70 text-emerald-900'
                        : 'bg-slate-100 text-slate-600',
                  )}
                >
                  {ok}/{items.length}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Secciones del checklist */}
      <div className="flex flex-col gap-4">
        {visibleSections.map((section) => {
          const sectionItems = checklist.filter((item) => item.component === section.component);
          const sectionOk = sectionItems.filter((item) => item.result === 'complies').length;
          const allSectionOk = sectionOk === sectionItems.length;

          return (
            <section
              key={section.component}
              className="overflow-hidden border border-slate-200 rounded-xl bg-white shadow-xs"
            >
              <header className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 bg-slate-50 border-b border-slate-200">
                <div className="flex items-center gap-2.5">
                  <h4 className="text-[13px] font-bold text-slate-900 uppercase tracking-[0.04em]">
                    {section.component}
                  </h4>
                  <span className={badgeClass(allSectionOk ? 'success' : 'neutral')}>
                    {sectionOk} / {sectionItems.length} cumplen
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={saving || allSectionOk}
                    onClick={() => markSection(section.component, 'complies')}
                    className={btnClass('outline', 'min-h-[26px] px-2.5 py-1 text-[11px]')}
                  >
                    Marcar sección cumple
                  </button>
                  {sectionOk > 0 && (
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => markSection(section.component, 'does-not-comply')}
                      className={btnClass('ghost', 'min-h-[26px] px-2 py-1 text-[11px]')}
                    >
                      Reiniciar
                    </button>
                  )}
                </div>
              </header>

              <div className="divide-y divide-slate-200">
                {section.criteria.map((criterion, idx) => {
                  const item = checklist.find((current) => current.id === criterion.id)!;
                  const complies = item.result === 'complies';
                  const observationMissing = !complies && !item.observations.trim();

                  return (
                    <div
                      key={criterion.id}
                      className={cn(
                        'grid grid-cols-1 lg:grid-cols-[minmax(240px,1.35fr)_auto_minmax(220px,1fr)] items-center gap-3.5 px-4 py-3.5 transition-colors',
                        complies ? 'bg-white' : 'bg-red-50/20',
                      )}
                    >
                      <div className="flex items-start gap-2.5">
                        <span
                          className={cn(
                            'inline-flex items-center justify-center w-5 h-5 rounded-full text-[10px] font-bold shrink-0 mt-0.5',
                            complies
                              ? 'bg-emerald-100 text-emerald-700'
                              : 'bg-red-100 text-[#b91c1c]',
                          )}
                        >
                          {idx + 1}
                        </span>
                        <p className="text-slate-800 text-[12.5px] leading-relaxed">
                          {criterion.characteristic}
                        </p>
                      </div>

                      <div
                        className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5 shrink-0 self-start lg:self-center"
                        role="group"
                        aria-label={`Estado de ${criterion.characteristic}`}
                      >
                        <button
                          type="button"
                          disabled={saving}
                          aria-pressed={complies}
                          onClick={() => updateCriterion(criterion.id, { result: 'complies' })}
                          className={cn(
                            'px-3 py-1.5 rounded-md text-[11.5px] font-semibold transition-colors',
                            complies
                              ? 'bg-emerald-600 text-white shadow-xs'
                              : 'text-slate-600 hover:text-slate-900',
                          )}
                        >
                          Cumple
                        </button>
                        <button
                          type="button"
                          disabled={saving}
                          aria-pressed={!complies}
                          onClick={() => updateCriterion(criterion.id, { result: 'does-not-comply' })}
                          className={cn(
                            'px-3 py-1.5 rounded-md text-[11.5px] font-semibold transition-colors',
                            !complies
                              ? 'bg-[#ef3e3a] text-white shadow-xs'
                              : 'text-slate-600 hover:text-slate-900',
                          )}
                        >
                          No cumple
                        </button>
                      </div>

                      <div className="flex flex-col gap-1 w-full">
                        <input
                          className={cn(
                            'w-full h-9 px-3 border rounded-lg text-[12.5px] text-slate-900 outline-none transition placeholder:text-slate-400',
                            observationMissing
                              ? 'border-[#ef3e3a] bg-red-50/50 focus:ring-2 focus:ring-[#ef3e3a]/15'
                              : !complies
                                ? 'border-amber-300 bg-amber-50/40 focus:border-[#ef3e3a] focus:ring-2 focus:ring-[#ef3e3a]/15'
                                : 'border-slate-300 bg-white focus:border-[#ef3e3a] focus:ring-2 focus:ring-[#ef3e3a]/15',
                          )}
                          aria-label={
                            complies
                              ? `Observación opcional para ${criterion.characteristic}`
                              : `Observación obligatoria para ${criterion.characteristic}`
                          }
                          aria-required={!complies}
                          aria-invalid={observationMissing}
                          value={item.observations}
                          onChange={(event) =>
                            updateCriterion(criterion.id, { observations: event.target.value })
                          }
                          placeholder={
                            complies ? 'Observación (opcional)' : 'Observación obligatoria: ¿qué debe corregirse?'
                          }
                          disabled={saving}
                        />
                        {observationMissing && (
                          <span className="text-[10.5px] font-semibold text-[#b91c1c]">
                            Obligatoria al marcar “No cumple”
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>

      {/* Decisión final y emisión de anexos */}
      <section className="p-5 sm:p-6 bg-white border border-slate-200 rounded-xl shadow-xs flex flex-col gap-4">
        <div>
          <h4 className="text-[15px] font-semibold text-slate-900">
            Decisión de la evaluación (Ciclo {task.current_cycle})
          </h4>
          <p className="mt-0.5 text-[12px] text-slate-500">
            Selecciona el dictamen acorde al checklist para emitir automáticamente los documentos Word correspondientes.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3" role="radiogroup" aria-label="Decisión de evaluación">
          <label
            className={cn(
              'flex items-start gap-3 p-4 rounded-xl border-2 cursor-pointer transition-all',
              decision === 'corrections-required'
                ? 'border-amber-500 bg-amber-50/70 shadow-xs'
                : 'border-slate-200 bg-slate-50/50 hover:border-slate-300 hover:bg-white',
            )}
          >
            <input
              type="radio"
              name={`decision-${task.id}`}
              checked={decision === 'corrections-required'}
              onChange={() => setDecision('corrections-required')}
              disabled={saving}
              className="mt-0.5 accent-amber-600"
            />
            <div>
              <span className="text-[13px] font-semibold text-slate-900 block">
                Solicitar correcciones
              </span>
              <span className="text-[11.5px] text-slate-500 leading-relaxed">
                Emite Anexo 12 con observaciones y habilita un plazo de 30 días para el investigador.
              </span>
            </div>
          </label>

          <label
            className={cn(
              'flex items-start gap-3 p-4 rounded-xl border-2 cursor-pointer transition-all',
              decision === 'approved'
                ? 'border-emerald-500 bg-emerald-50/70 shadow-xs'
                : 'border-slate-200 bg-slate-50/50 hover:border-slate-300 hover:bg-white',
            )}
          >
            <input
              type="radio"
              name={`decision-${task.id}`}
              checked={decision === 'approved'}
              onChange={() => setDecision('approved')}
              disabled={saving}
              className="mt-0.5 accent-emerald-600"
            />
            <div>
              <span className="text-[13px] font-semibold text-slate-900 block">
                Aprobar investigación
              </span>
              <span className="text-[11.5px] text-slate-500 leading-relaxed">
                {approvalAnnex === 13
                  ? 'Emite Anexo 12 sin observaciones y el Anexo 13 de aprobación definitiva.'
                  : 'Emite Anexo 12 sin observaciones y el Anexo 11 (carta de exención) de aprobación.'}
              </span>
            </div>
          </label>

          {task.status === 'resubmitted' && (
            <label
              className={cn(
                'md:col-span-2 flex items-start gap-3 p-4 rounded-xl border-2 cursor-pointer transition-all',
                decision === 'cancelled'
                  ? 'border-[#ef3e3a] bg-red-50/70 shadow-xs'
                  : 'border-slate-200 bg-slate-50/50 hover:border-slate-300 hover:bg-white',
              )}
            >
              <input
                type="radio"
                name={`decision-${task.id}`}
                checked={decision === 'cancelled'}
                onChange={() => setDecision('cancelled')}
                disabled={saving}
                className="mt-0.5 accent-[#ef3e3a]"
              />
              <div>
                <span className="text-[13px] font-semibold text-slate-900 block">
                  Anular investigación
                </span>
                <span className="text-[11.5px] text-slate-500 leading-relaxed">
                  Emite el Anexo 12 con observaciones y, a la vez, el Anexo 13 que declara la investigación ANULADA.
                  Para una nueva revisión el investigador debe presentarla desde el inicio.
                </span>
              </div>
            </label>
          )}
        </div>

        {decision === 'approved' && hasRejected && (
          <div className="px-3.5 py-2.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-[12px]">
            Aún quedan <strong>{totalCount - compliantCount}</strong> criterio(s) en “No cumple”. Deben marcarse todos en “Cumple” antes de aprobar.
          </div>
        )}

        {decision && decision !== 'approved' && (
          <label className="flex flex-col gap-1.5 w-full text-[11px] font-bold text-slate-600 uppercase tracking-[0.05em]">
            <span>Observaciones generales para el investigador</span>
            <textarea
              className="w-full px-3.5 py-2.5 resize-y border border-slate-300 rounded-lg bg-white text-slate-900 text-[13px] font-normal leading-relaxed normal-case tracking-normal outline-none focus:border-[#ef3e3a] focus:ring-3 focus:ring-[#ef3e3a]/15"
              value={observations}
              onChange={(event) => setObservations(event.target.value)}
              rows={4}
              placeholder="Detalla las correcciones pendientes, criterios incumplidos y su fundamento..."
              disabled={saving}
            />
          </label>
        )}

        {error && (
          <div className="px-3.5 py-2.5 rounded-lg bg-red-50 border border-red-200 text-[#b91c1c] text-[12px]" role="alert">
            {error}
          </div>
        )}
        {success && (
          <div className="px-3.5 py-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-[12px]" role="status">
            {success}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-200">
          <span className="text-[11.5px] text-slate-500">
            Al confirmar se generarán los documentos Word del ciclo {task.current_cycle} con su fecha y hora de emisión.
          </span>
          <button
            className={btnClass('primary', 'min-h-[38px] px-5')}
            type="submit"
            disabled={saving || missingObservations.length > 0}
          >
            {saving ? 'Emitiendo anexos...' : 'Registrar evaluación y emitir anexos'}
          </button>
        </div>
      </section>
    </form>
  );
}
