import { useState, type FormEvent } from 'react';
import {
  workflowService,
  type Annex27Payload,
  type NoRiskCriterion,
  type StratificationTask,
} from '../../../../services/workflowService';
import { badgeClass, btnClass } from '../../../../shared/components/common/ui';
import { cn } from '../../../../utils/cn';

const NO_RISK_INDICATORS = [
  'No se realiza sobre seres humanos, sus datos o muestras biológicas.',
  'Utiliza únicamente datos abiertos o públicos.',
  'Analiza datos consolidados o bases anonimizadas obtenidas de registros existentes.',
  'Revisa políticas públicas o reglamentación.',
  'Utiliza fuentes secundarias de literatura científica.',
  'Evalúa anónimamente sabor, calidad de alimentos o aceptación del consumidor.',
  'Evalúa anónimamente programas públicos o prácticas educativas.',
  'Recopila información anónima sin datos identificativos, sensibles ni población vulnerable.',
] as const;

function createCriteria(saved?: NoRiskCriterion[]): NoRiskCriterion[] {
  return NO_RISK_INDICATORS.map((indicator, index) => ({
    indicator,
    answer: saved?.[index]?.answer ?? 'no',
    observations: saved?.[index]?.observations ?? '',
  }));
}

const fieldInputClass =
  'w-full h-[38px] px-3 border border-slate-300 rounded-lg text-slate-900 bg-white text-[13px] font-normal tracking-normal normal-case outline-none transition focus:border-[#ef3e3a] focus:ring-3 focus:ring-[#ef3e3a]/15 placeholder:text-slate-400';

export function ConflictForm({
  task,
  onSaved,
}: {
  task: StratificationTask;
  onSaved: () => Promise<void>;
}) {
  const [decision, setDecision] = useState<'yes' | 'no' | ''>('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    setSuccess(null);
    if (!decision) {
      setError('Selecciona si existe un conflicto de interés para continuar.');
      return;
    }
    setSaving(true);
    try {
      const result = await workflowService.declareConflict(task.id, {
        hasConflict: decision === 'yes',
      });
      setSuccess(result.message);
      await onSaved();
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <form
      className="flex flex-col gap-5 p-5 sm:p-6 border border-slate-200 rounded-xl bg-white shadow-xs"
      onSubmit={submit}
    >
      <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-slate-200">
        <div className="flex items-start gap-3">
          <span className="shrink-0 px-2.5 py-1 rounded-md text-white bg-[#ef3e3a] text-[10px] font-extrabold tracking-[0.06em] uppercase">
            Anexo 23
          </span>
          <div>
            <h3 className="text-slate-900 text-[16px] font-semibold leading-snug">
              Declaración de conflicto de interés y confidencialidad
            </h3>
            <p className="mt-1 text-slate-500 text-[12px] leading-relaxed">
              Paso obligatorio previo a la estratificación. Confirma si puedes evaluar esta investigación con imparcialidad.
            </p>
          </div>
        </div>
        <span className={badgeClass('warning')}>Paso 1 de 2</span>
      </div>

      <fieldset className="flex flex-col gap-2.5 p-0 m-0 border-0" disabled={saving}>
        <legend className="mb-1 text-slate-800 text-[13px] font-semibold">
          ¿Tienes algún conflicto de interés personal, académico o profesional con esta investigación?
        </legend>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label
            className={cn(
              'flex items-start gap-3 p-4 rounded-xl border-2 cursor-pointer transition-all',
              decision === 'no'
                ? 'border-emerald-500 bg-emerald-50/70 shadow-xs'
                : 'border-slate-200 bg-slate-50/50 hover:border-slate-300 hover:bg-white',
            )}
          >
            <input
              type="radio"
              name={`conflict-${task.id}`}
              value="no"
              checked={decision === 'no'}
              onChange={() => setDecision('no')}
              className="mt-0.5 accent-emerald-600"
            />
            <div className="flex flex-col gap-0.5">
              <span className="text-[13px] font-semibold text-slate-900">
                No tengo conflicto de interés
              </span>
              <span className="text-[11px] text-slate-500 leading-relaxed">
                Habilita inmediatamente el formulario del Anexo 27 para estratificar el proyecto.
              </span>
            </div>
          </label>

          <label
            className={cn(
              'flex items-start gap-3 p-4 rounded-xl border-2 cursor-pointer transition-all',
              decision === 'yes'
                ? 'border-[#ef3e3a] bg-red-50/70 shadow-xs'
                : 'border-slate-200 bg-slate-50/50 hover:border-slate-300 hover:bg-white',
            )}
          >
            <input
              type="radio"
              name={`conflict-${task.id}`}
              value="yes"
              checked={decision === 'yes'}
              onChange={() => setDecision('yes')}
              className="mt-0.5 accent-[#ef3e3a]"
            />
            <div className="flex flex-col gap-0.5">
              <span className="text-[13px] font-semibold text-slate-900">
                Sí tengo conflicto de interés
              </span>
              <span className="text-[11px] text-slate-500 leading-relaxed">
                Registra el motivo y notifica a administración para reasignar la investigación.
              </span>
            </div>
          </label>
        </div>
      </fieldset>

      <div className="flex items-start gap-2.5 px-3.5 py-3 rounded-lg bg-slate-50 border border-slate-200 text-slate-600 text-[12px] leading-relaxed">
        <svg className="shrink-0 mt-0.5 text-slate-500" width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
          <path d="M8 1.5l5 2.3v3.7c0 3.2-2.1 5.6-5 6.8-2.9-1.2-5-3.6-5-6.8V3.8l5-2.3z" stroke="currentColor" strokeWidth="1.4" />
          <path d="M6 8l1.4 1.4L10.3 6.5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        <span>
          Al firmar esta declaración confirmas tu compromiso de confidencialidad respecto a toda la documentación del protocolo.
        </span>
      </div>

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
        <span className="text-[11px] text-slate-500">Se generará automáticamente el documento Word del Anexo 23.</span>
        <button className={btnClass('primary', 'min-h-[38px] px-4')} type="submit" disabled={saving || !decision}>
          {saving ? 'Registrando declaración...' : 'Firmar y registrar Anexo 23'}
        </button>
      </div>
    </form>
  );
}

export function Annex27Form({
  task,
  onSaved,
}: {
  task: StratificationTask;
  onSaved: () => Promise<void>;
}) {
  const saved = task.annex_27_data;
  const [criteria, setCriteria] = useState(() => createCriteria(saved?.criteria));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const yesCount = criteria.filter((criterion) => criterion.answer === 'yes').length;
  const location = typeof task.questionnaire?.q18 === 'string' ? task.questionnaire.q18 : '';
  const institutionsAnswer = task.questionnaire?.q19;
  const responsibleInstitutions = Array.isArray(institutionsAnswer)
    ? institutionsAnswer.filter((item) => item.trim()).join(', ')
    : (institutionsAnswer ?? '');

  const updateCriterion = (index: number, patch: Partial<NoRiskCriterion>) => {
    setCriteria((current) =>
      current.map((criterion, criterionIndex) => {
        if (criterionIndex !== index) return criterion;
        const next = { ...criterion, ...patch };
        if (next.answer === 'yes') next.observations = '';
        return next;
      }),
    );
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    setSuccess(null);
    if (!criteria.some((criterion) => criterion.answer === 'yes')) {
      setError('Marca “Sí” en al menos un indicador que sustente la clasificación sin riesgo.');
      return;
    }
    const payload: Annex27Payload = { criteria };
    setSaving(true);
    try {
      const result = await workflowService.saveNoRiskDecision(task.id, payload);
      setSuccess(result.message);
      await onSaved();
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <form
      className="flex flex-col gap-5 p-5 sm:p-6 border border-slate-200 rounded-xl bg-white shadow-xs w-full"
      onSubmit={submit}
    >
      <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-slate-200">
        <div className="flex items-start gap-3">
          <span className="shrink-0 px-2.5 py-1 rounded-md text-white bg-[#ef3e3a] text-[10px] font-extrabold tracking-[0.06em] uppercase">
            Anexo 27
          </span>
          <div>
            <h3 className="text-slate-900 text-[16px] font-semibold leading-snug">
              Formato para estratificación de riesgos
            </h3>
            <p className="mt-1 text-slate-500 text-[12px] leading-relaxed">
              Completa los datos generales del protocolo y verifica los indicadores aplicables de investigación sin riesgo.
            </p>
          </div>
        </div>
        <span className={badgeClass(yesCount > 0 ? 'success' : 'neutral')}>
          {yesCount} de {criteria.length} indicadores en “Sí”
        </span>
      </div>

      <div className="flex flex-col gap-3">
        <h4 className="text-[12px] font-bold text-slate-800 uppercase tracking-[0.05em]">
          1. Datos del proyecto e investigador principal
        </h4>
        <p className="text-[11px] text-slate-500">
          Estos datos se tomaron del cuestionario que el investigador llenó al subir la investigación; no se vuelven a pedir aquí.
        </p>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-[13px]">
          <div className="flex flex-col gap-0.5">
            <span className="text-slate-500 text-[11px] font-bold uppercase tracking-[0.04em]">Tipo de investigación</span>
            <span className="text-slate-900">{task.research_type}</span>
          </div>
          <div className="flex flex-col gap-0.5">
            <span className="text-slate-500 text-[11px] font-bold uppercase tracking-[0.04em]">Lugar donde se efectuará</span>
            <span className="text-slate-900">{location || 'No especificado'}</span>
          </div>
          <div className="flex flex-col gap-0.5">
            <span className="text-slate-500 text-[11px] font-bold uppercase tracking-[0.04em]">Institución/es responsables</span>
            <span className="text-slate-900">{responsibleInstitutions || 'No especificado'}</span>
          </div>
          <div className="flex flex-col gap-0.5">
            <span className="text-slate-500 text-[11px] font-bold uppercase tracking-[0.04em]">Investigador principal</span>
            <span className="text-slate-900">
              {task.researcher_name} · Cédula: {task.researcher_cedula ?? 'No registrada'}
            </span>
          </div>
        </div>
      </div>

      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-[12px] font-bold text-slate-800 uppercase tracking-[0.05em]">
            2. Indicadores de investigación sin riesgo
          </h4>
          <span className="text-[11px] text-slate-500">
            Marca “Sí” en al menos un indicador que sustente la clasificación
          </span>
        </div>

        <div className="flex flex-col gap-2.5">
          {criteria.map((criterion, index) => {
            const isYes = criterion.answer === 'yes';
            return (
              <div
                key={criterion.indicator}
                className={cn(
                  'grid grid-cols-1 lg:grid-cols-[minmax(240px,1.5fr)_auto_minmax(200px,1fr)] items-center gap-3 p-3.5 rounded-xl border transition-colors',
                  isYes
                    ? 'border-emerald-200 bg-emerald-50/45'
                    : 'border-slate-200 bg-slate-50/50',
                )}
              >
                <div className="flex items-start gap-2.5">
                  <span
                    className={cn(
                      'inline-flex items-center justify-center w-6 h-6 rounded-full text-[11px] font-bold shrink-0 mt-0.5',
                      isYes ? 'bg-emerald-600 text-white' : 'bg-slate-200 text-slate-700',
                    )}
                  >
                    {index + 1}
                  </span>
                  <p className="text-slate-800 text-[12.5px] leading-snug">{criterion.indicator}</p>
                </div>

                <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 shrink-0 self-start lg:self-center">
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => updateCriterion(index, { answer: 'yes' })}
                    aria-pressed={isYes}
                    className={cn(
                      'px-3.5 py-1.5 rounded-md text-[12px] font-semibold transition-colors',
                      isYes
                        ? 'bg-emerald-600 text-white shadow-xs'
                        : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100',
                    )}
                  >
                    Sí
                  </button>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => updateCriterion(index, { answer: 'no' })}
                    aria-pressed={!isYes}
                    className={cn(
                      'px-3.5 py-1.5 rounded-md text-[12px] font-semibold transition-colors',
                      !isYes
                        ? 'bg-slate-700 text-white shadow-xs'
                        : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100',
                    )}
                  >
                    No
                  </button>
                </div>

                {!isYes && (
                  <input
                    className={fieldInputClass}
                    aria-label={`Observaciones del indicador ${index + 1}`}
                    placeholder="Observaciones (opcional)"
                    value={criterion.observations}
                    onChange={(event) => updateCriterion(index, { observations: event.target.value })}
                    disabled={saving}
                  />
                )}
              </div>
            );
          })}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border border-emerald-200 rounded-xl text-emerald-900 bg-emerald-50 text-[12.5px]">
        <span>
          Resultado que se registrará en esta etapa: <strong>Investigación sin riesgo</strong>
        </span>
        <span className="text-[11px] text-emerald-700 font-medium">
          Genera el Word del Anexo 27 y habilita la calificación
        </span>
      </div>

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

      <div className="flex justify-end pt-2 border-t border-slate-200">
        <button className={btnClass('primary', 'min-h-[38px] px-4')} type="submit" disabled={saving}>
          {saving ? 'Guardando estratificación...' : 'Completar Anexo 27 y definir riesgo'}
        </button>
      </div>
    </form>
  );
}

