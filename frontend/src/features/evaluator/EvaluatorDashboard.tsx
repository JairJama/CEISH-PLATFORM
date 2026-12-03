import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  RISK_CATEGORY_LABELS,
  workflowService,
  type QualificationTask,
  type StratificationTask,
} from '../../services/workflowService';
import { badgeClass, btnClass, pageLayout, spinnerClass } from '../../shared/components/common/ui';
import { cn } from '../../utils/cn';

type Process = 'stratification' | 'evaluation' | 'completed';
type Filter = 'all' | Process;
type BadgeVariant = 'success' | 'warning' | 'danger' | 'info' | 'neutral';

interface AssignedResearch {
  id: string;
  submissionId: string;
  researcherName: string;
  researcherEmail: string;
  researchCode: string;
  title: string;
  process: Process;
  processLabel: string;
  statusLabel: string;
  statusVariant: BadgeVariant;
  updatedAt: string;
  href: string;
}

const FILTER_LABELS: Record<Filter, string> = {
  all: 'Todas',
  stratification: 'Estratificación',
  evaluation: 'Calificación',
  completed: 'Finalizadas',
};

const STRATIFICATION_STATUS: Record<StratificationTask['stage'], { label: string; variant: BadgeVariant }> = {
  conflict: { label: 'Declaración de conflicto pendiente', variant: 'warning' },
  conflicted: { label: 'Conflicto declarado · reasignación', variant: 'danger' },
  'waiting-peer-conflict': { label: 'Esperando declaración del otro miembro', variant: 'info' },
  stratify: { label: 'Clasificación de riesgo pendiente', variant: 'warning' },
  'waiting-stratification': { label: 'Esperando la clasificación del otro miembro', variant: 'info' },
  agreement: { label: 'Consenso de estratificación pendiente', variant: 'warning' },
  'waiting-agreement': { label: 'Esperando consenso del segundo miembro', variant: 'info' },
  done: { label: 'Estratificación completada', variant: 'success' },
  cancelled: { label: 'Investigación cancelada', variant: 'danger' },
  withdrawn: { label: 'Asignación retirada', variant: 'neutral' },
};

const QUALIFICATION_STATUS: Record<QualificationTask['status'], { label: string; variant: BadgeVariant }> = {
  'pending-review': { label: 'Pendiente de evaluación', variant: 'warning' },
  'corrections-required': { label: 'Esperando correcciones del investigador', variant: 'info' },
  resubmitted: { label: 'Correcciones recibidas · nueva revisión', variant: 'warning' },
  approved: { label: 'Investigación aprobada', variant: 'success' },
  cancelled: { label: 'Investigación anulada', variant: 'danger' },
  expired: { label: 'Plazo de correcciones vencido', variant: 'danger' },
};

const CLOSED_STRATIFICATION_STAGES = new Set<StratificationTask['stage']>([
  'done', 'cancelled', 'conflicted', 'withdrawn',
]);

const CLOSED_QUALIFICATION_STATUSES = new Set<QualificationTask['status']>([
  'approved', 'cancelled', 'expired',
]);

function toAssignedResearch(
  stratificationTasks: StratificationTask[],
  qualificationTasks: QualificationTask[],
): AssignedResearch[] {
  const bySubmission = new Map<string, AssignedResearch>();

  stratificationTasks.forEach((task) => {
    const status = STRATIFICATION_STATUS[task.stage];
    const risk = task.final_risk_level ? ` · ${RISK_CATEGORY_LABELS[task.final_risk_level]}` : '';
    bySubmission.set(task.submission_id, {
      id: `stratification-${task.id}`,
      submissionId: task.submission_id,
      researcherName: task.researcher_name,
      researcherEmail: task.researcher_email,
      researchCode: task.research_code,
      title: task.title,
      process: CLOSED_STRATIFICATION_STAGES.has(task.stage) ? 'completed' : 'stratification',
      processLabel: 'Estratificación',
      statusLabel: `${status.label}${task.stage === 'done' ? risk : ''}`,
      statusVariant: status.variant,
      updatedAt: task.decided_at ?? task.assigned_at,
      href: '/evaluador/estratificacion',
    });
  });

  qualificationTasks.forEach((task) => {
    const status = QUALIFICATION_STATUS[task.status];
    bySubmission.set(task.submission_id, {
      id: `qualification-${task.submission_id}`,
      submissionId: task.submission_id,
      researcherName: task.researcher_name,
      researcherEmail: task.researcher_email,
      researchCode: task.research_code,
      title: task.title,
      process: CLOSED_QUALIFICATION_STATUSES.has(task.status) ? 'completed' : 'evaluation',
      processLabel: 'Calificación',
      statusLabel: status.label,
      statusVariant: status.variant,
      updatedAt: task.updated_at,
      href: '/evaluador/calificacion',
    });
  });

  return [...bySubmission.values()].sort(
    (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime(),
  );
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('es-EC', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export function EvaluatorDashboard() {
  const [rows, setRows] = useState<AssignedResearch[]>([]);
  const [filter, setFilter] = useState<Filter>('all');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let current = true;
    setLoading(true);
    setError(null);
    void Promise.all([
      workflowService.getStratificationTasks(),
      workflowService.getQualificationTasks(),
    ])
      .then(([stratification, qualification]) => {
        if (current) setRows(toAssignedResearch(stratification, qualification));
      })
      .catch((cause: unknown) => {
        if (current) setError(cause instanceof Error ? cause.message : 'No se pudieron cargar tus investigaciones.');
      })
      .finally(() => {
        if (current) setLoading(false);
      });
    return () => { current = false; };
  }, [attempt]);

  const counts = useMemo(() => ({
    all: rows.length,
    stratification: rows.filter((row) => row.process === 'stratification').length,
    evaluation: rows.filter((row) => row.process === 'evaluation').length,
    completed: rows.filter((row) => row.process === 'completed').length,
  }), [rows]);

  const filtered = useMemo(() => {
    const query = search.trim().toLocaleLowerCase('es-EC');
    return rows.filter((row) => {
      const matchesFilter = filter === 'all' || row.process === filter;
      const matchesSearch = !query ||
        `${row.researcherName} ${row.researcherEmail} ${row.researchCode} ${row.title}`
          .toLocaleLowerCase('es-EC')
          .includes(query);
      return matchesFilter && matchesSearch;
    });
  }, [filter, rows, search]);

  return (
    <div className={pageLayout.root}>
      <header className={pageLayout.header}>
        <div>
          <span className={pageLayout.kicker}>ESPACIO CEISH</span>
          <h1 className={pageLayout.title}>Mis investigaciones asignadas</h1>
          <p className={pageLayout.subtitle}>Consulta quién investiga cada expediente y en qué proceso se encuentra.</p>
        </div>
      </header>

      <div className={pageLayout.body}>
        {error && (
          <div className={pageLayout.alertError} role="alert">
            <p>{error}</p>
            <button type="button" className={btnClass('outline', 'mt-2')} onClick={() => setAttempt((value) => value + 1)}>
              Reintentar
            </button>
          </div>
        )}

        {!error && loading ? (
          <div className={pageLayout.loading} role="status">
            <div className={spinnerClass} aria-hidden="true" />
            Cargando investigaciones asignadas…
          </div>
        ) : !error && (
          <>
            <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4" aria-label="Resumen de investigaciones asignadas">
              {(Object.keys(FILTER_LABELS) as Filter[]).map((key) => (
                <div key={key} className="rounded-xl border border-slate-200 bg-white px-4 py-3">
                  <dt className="text-xs font-medium text-slate-500">{FILTER_LABELS[key]}</dt>
                  <dd className="mt-1 text-xl font-semibold tabular-nums text-slate-900">{counts[key]}</dd>
                </div>
              ))}
            </dl>

            <section aria-label="Listado de investigaciones asignadas">
              <div className="mb-3 flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white p-3">
                <label className="sr-only" htmlFor="assigned-research-search">Buscar por investigador o expediente</label>
                <input
                  id="assigned-research-search"
                  type="search"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Buscar investigador, código o título…"
                  className="h-9 w-full rounded-lg border border-slate-300 bg-slate-50 px-3 text-[13px] text-slate-900 outline-none focus:border-[#ef3e3a] focus:bg-white focus:ring-2 focus:ring-[#ef3e3a]/15 sm:mr-auto sm:w-[300px]"
                />
                <div className="flex flex-wrap gap-1" role="group" aria-label="Filtrar por proceso">
                  {(Object.keys(FILTER_LABELS) as Filter[]).map((key) => (
                    <button
                      key={key}
                      type="button"
                      aria-pressed={filter === key}
                      onClick={() => setFilter(key)}
                      className={cn(
                        'rounded-lg px-3 py-1.5 text-[12px] font-semibold transition-colors',
                        filter === key
                          ? 'bg-[#ef3e3a] text-white'
                          : 'bg-slate-100 text-slate-600 hover:bg-slate-200 hover:text-slate-900',
                      )}
                    >
                      {FILTER_LABELS[key]} <span className="tabular-nums">{counts[key]}</span>
                    </button>
                  ))}
                </div>
              </div>

              {rows.length === 0 ? (
                <div className={pageLayout.emptyState}>
                  <p className={pageLayout.emptyTitle}>Aún no tienes investigaciones asignadas</p>
                  <p className={pageLayout.emptyDesc}>Cuando te asignen un expediente, aquí verás el investigador y el proceso actual.</p>
                </div>
              ) : filtered.length === 0 ? (
                <div className={pageLayout.emptyState}>
                  <p className={pageLayout.emptyTitle}>No hay coincidencias</p>
                  <p className={pageLayout.emptyDesc}>Prueba otro nombre, código o proceso.</p>
                </div>
              ) : (
                <div className="flex flex-col gap-2.5">
                  {filtered.map((row) => (
                    <article key={row.id} className="grid min-w-0 grid-cols-1 items-center gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5 lg:grid-cols-[minmax(180px,0.9fr)_minmax(240px,1.4fr)_minmax(210px,1fr)_auto]">
                      <div className="min-w-0">
                        <p className="text-[10px] font-bold uppercase tracking-[0.08em] text-slate-500">Investigador</p>
                        <p className="mt-1 break-words text-sm font-semibold text-slate-900">{row.researcherName}</p>
                        <p className="mt-0.5 break-all text-xs text-slate-500">{row.researcherEmail}</p>
                      </div>

                      <div className="min-w-0 border-t border-slate-100 pt-3 lg:border-l lg:border-t-0 lg:pl-4 lg:pt-0">
                        <p className="font-mono text-[11px] font-bold tracking-wide text-slate-600">{row.researchCode}</p>
                        <h2 className="mt-1 break-words text-sm font-semibold leading-snug text-slate-900">{row.title}</h2>
                      </div>

                      <div className="flex min-w-0 flex-wrap items-center gap-2 border-t border-slate-100 pt-3 lg:border-l lg:border-t-0 lg:pl-4 lg:pt-0">
                        <div className="min-w-0 flex-1">
                          <p className="text-[10px] font-bold uppercase tracking-[0.08em] text-slate-500">Proceso actual</p>
                          <p className="mt-1 text-xs font-medium text-slate-700">{row.processLabel}</p>
                          <p className="mt-0.5 text-[11px] text-slate-500">Actualizado {formatDate(row.updatedAt)}</p>
                        </div>
                        <span className={badgeClass(row.statusVariant)}>{row.statusLabel}</span>
                      </div>

                      <Link className={btnClass('outline', 'w-full sm:w-auto')} to={row.href}>
                        Abrir bandeja
                      </Link>
                    </article>
                  ))}
                </div>
              )}
            </section>
          </>
        )}
      </div>
    </div>
  );
}
