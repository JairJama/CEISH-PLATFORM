import { Fragment, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  RISK_CATEGORY_LABELS,
  workflowService,
  type StratificationTask,
} from '../../services/workflowService';
import { storageService } from '../../services/storage';
import { DocumentModal } from '../../shared/components/DocumentModal';
import { badgeClass, btnClass, pageLayout, spinnerClass } from '../../shared/components/common/ui';
import { cn } from '../../utils/cn';
import { CaseNav, DocRow, ListChevron, SideCard, listGrid } from '../../shared/components/common/CaseView';
import { Annex27Form, ConflictForm } from './components/stratification/StratificationForms';

type FilterMode = 'all' | 'pending' | 'completed';

interface ViewingDocument {
  url: string;
  downloadUrl: string;
  name: string;
  subtitle?: string;
}

/** Etapas en las que la acción corresponde a este miembro CEISH. */
const ACTIONABLE_STAGES = new Set<StratificationTask['stage']>(['conflict', 'stratify']);

function taskStageMeta(task: StratificationTask): {
  label: string;
  variant: 'success' | 'warning' | 'danger' | 'info' | 'neutral';
} {
  switch (task.stage) {
    case 'cancelled':
      return { label: 'Cancelada', variant: 'danger' };
    case 'done': {
      const riskLabel = task.final_risk_level
        ? RISK_CATEGORY_LABELS[task.final_risk_level]
        : 'Riesgo definido';
      return { label: `${riskLabel} · Completada`, variant: 'success' };
    }
    case 'conflicted':
      return { label: 'Conflicto declarado', variant: 'danger' };
    case 'conflict':
      return { label: 'Paso 1 · Anexo 23', variant: 'warning' };
    case 'stratify':
      return { label: 'Paso 2 · Anexo 27', variant: 'warning' };
    default:
      return { label: 'En proceso', variant: 'neutral' };
  }
}

/** Columnas «Avance» y «Estado» de la lista. */
function listMeta(task: StratificationTask): {
  step: string;
  status: string;
  variant: 'success' | 'warning' | 'danger' | 'info' | 'neutral';
} {
  const meta = taskStageMeta(task);
  if (task.stage === 'done') {
    return { step: 'Completada', status: meta.label.replace(' · Completada', ''), variant: 'success' };
  }
  if (ACTIONABLE_STAGES.has(task.stage)) return { step: meta.label, status: 'Pendiente', variant: 'warning' };
  return { step: meta.label, status: meta.label, variant: meta.variant };
}

function stepState(
  task: StratificationTask,
  step: 1 | 2,
): 'done' | 'active' | 'blocked' | 'failed' {
  const conflictCleared = task.has_conflict === false;
  const stratified = task.annex_27_status === 'completed' || task.stage === 'done';

  if (step === 1) {
    if (task.stage === 'conflicted') return 'failed';
    if (conflictCleared) return 'done';
    return task.stage === 'conflict' ? 'active' : 'blocked';
  }
  if (task.stage === 'done' || stratified) return 'done';
  if (task.stage === 'stratify') return 'active';
  return 'blocked';
}

const STEP_BADGE = {
  done: 'bg-emerald-600 text-white',
  active: 'bg-[#ef3e3a] text-white',
  failed: 'bg-[#ef3e3a] text-white',
  blocked: 'bg-slate-200 text-slate-600',
} as const;

function StratificationWorkspace({
  task,
  onSaved,
  onStale,
  onOpenDocument,
}: {
  task: StratificationTask;
  onSaved: () => Promise<void>;
  onStale: (message: string) => void;
  onOpenDocument: (doc: ViewingDocument) => void;
}) {
  const [editingAnnex27, setEditingAnnex27] = useState(false);
  const [docError, setDocError] = useState<string | null>(null);

  const meta = taskStageMeta(task);

  const generatedAnnexes = [
    ...task.annex_23_history.map((item) => ({
      id: item.id,
      title: `Anexo 23 · ${item.member_name}${item.has_conflict ? ' (con conflicto)' : ' (sin conflicto)'}`,
      name: `Anexo-23-${task.research_code}.docx`,
    })),
    ...task.annex_27_history.map((item) => ({
      id: item.id,
      title: `Anexo 27 · Estratificación de riesgos`,
      name: `Anexo-27-${task.research_code}.docx`,
    })),
  ];

  const timeline = [
    ...task.annex_23_history.map((item) => ({
      id: `a23-${item.id}`,
      at: item.created_at,
      label: `Anexo 23 · ${item.member_name}`,
      detail: item.has_conflict
        ? 'Declaró conflicto de interés'
        : 'Declaró que no tiene conflicto de interés',
      tone: item.has_conflict ? ('danger' as const) : ('success' as const),
      annexId: item.id,
    })),
    ...task.annex_27_history.map((item) => ({
      id: `a27-${item.id}`,
      at: item.completed_at ?? item.created_at,
      label: `Anexo 27 · ${item.risk_category ? RISK_CATEGORY_LABELS[item.risk_category] : 'Estratificación'}`,
      detail: 'Estratificación registrada',
      tone: 'success' as const,
      annexId: item.id as string | null,
    })),
  ].sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime());

  const handleDownload = async (url: string, filename: string) => {
    setDocError(null);
    try {
      await storageService.downloadFromApi(url, filename);
    } catch (cause) {
      setDocError((cause as Error).message);
    }
  };

  const steps = [
    {
      step: 1 as const,
      title: 'Anexo 23 · Conflicto',
      detail: { done: 'Sin conflicto firmado', active: 'Pendiente de firma', failed: 'Conflicto declarado', blocked: 'Pendiente de firma' },
    },
    {
      step: 2 as const,
      title: 'Anexo 27 · Riesgo',
      detail: {
        done:
          (task.final_risk_level && RISK_CATEGORY_LABELS[task.final_risk_level]) ||
          (task.proposed_risk_level && RISK_CATEGORY_LABELS[task.proposed_risk_level]) ||
          'Riesgo definido',
        active: 'Listo para completar',
        failed: 'Estratificación anulada',
        blocked: 'Bloqueado hasta el Paso 1',
      },
    },
  ];

  const viewProtocolDoc = (doc: StratificationTask['documents'][number]) =>
    onOpenDocument({
      url: storageService.getResearchDocumentRawUrl(doc.id),
      downloadUrl: storageService.getResearchDocumentRawUrl(doc.id, true),
      name: doc.document_name,
      subtitle: `Documento del protocolo · ${task.research_code}`,
    });
  const viewAnnex = (annex: { id: string; title: string; name: string }) =>
    onOpenDocument({
      url: workflowService.getAnnexDocumentRawUrl(annex.id),
      downloadUrl: workflowService.getAnnexDocumentRawUrl(annex.id, true),
      name: annex.name,
      subtitle: annex.title,
    });

  return (
    <div className="flex flex-col gap-6 min-w-0">
      <header className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2 mb-2">
            <span className="px-2 py-0.5 rounded bg-slate-100 border border-slate-200 font-mono text-[12px] text-slate-700">
              {task.research_code}
            </span>
            <span className={badgeClass(meta.variant)}>{meta.label}</span>
          </div>
          <h2 className="text-[22px] sm:text-[26px] font-semibold tracking-[-0.02em] text-slate-900 leading-tight">
            {task.title}
          </h2>
          <p className="mt-1.5 text-[13px] text-slate-500">
            Investigador: <strong className="text-slate-800 font-medium">{task.researcher_name}</strong> · {task.researcher_email}
          </p>
        </div>
        <Link
          className={btnClass('outline', 'shrink-0 no-underline')}
          to={`/evaluador/estratificacion/${task.submission_id}/cuestionario`}
        >
          <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <path d="M3 3.5h10M3 8h10M3 12.5h6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          </svg>
          Observar cuestionario
        </Link>
      </header>

      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_320px] gap-6 items-start">
        <div className="flex flex-col gap-4 min-w-0">
          <ol className="flex items-center gap-3 m-0 p-0 list-none text-[13px]" aria-label="Progreso de estratificación">
            {steps.map((item, index) => {
              const state = stepState(task, item.step);
              return (
                <Fragment key={item.step}>
                  {index > 0 && (
                    <li
                      aria-hidden="true"
                      className={cn('h-0.5 flex-1 min-w-6 rounded', state === 'blocked' ? 'bg-slate-200' : 'bg-emerald-500')}
                    />
                  )}
                  <li className={cn('flex items-center gap-2.5 min-w-0', state === 'blocked' && 'text-slate-500')}>
                    <span
                      className={cn(
                        'inline-flex items-center justify-center w-[26px] h-[26px] rounded-full text-[12px] font-bold shrink-0',
                        STEP_BADGE[state],
                      )}
                    >
                      {state === 'done' ? '✓' : state === 'failed' ? '!' : item.step}
                    </span>
                    <span className="min-w-0">
                      <span className="block font-semibold truncate">{item.title}</span>
                      <span className="block text-[11.5px] text-slate-500 truncate">{item.detail[state]}</span>
                    </span>
                  </li>
                </Fragment>
              );
            })}
          </ol>

          {docError && (
            <div className={pageLayout.alertError} role="alert">
              {docError}
            </div>
          )}

            {task.stage === 'cancelled' ? (
              <div className="p-5 rounded-xl bg-red-50 border border-red-200 text-[#b91c1c] text-[13px]">
                <strong>Investigación cancelada</strong>
                <p className="mt-1">Esta investigación fue cancelada por administración y no admite más acciones.</p>
              </div>
            ) : task.stage === 'conflicted' ? (
              <div className="p-5 rounded-xl bg-red-50 border border-red-200 text-[#b91c1c] text-[13px]">
                <strong>Conflicto de interés registrado</strong>
                <p className="mt-1">Declaraste un conflicto de interés en el Anexo 23. La investigación está esperando reasignación por administración.</p>
              </div>
            ) : task.stage === 'conflict' ? (
              <ConflictForm task={task} onSaved={onSaved} onStale={onStale} />
            ) : task.stage === 'stratify' ? (
              <Annex27Form task={task} onSaved={onSaved} onStale={onStale} />
            ) : (
              <div className="flex flex-col gap-4">
                <section className="p-5 sm:p-6 rounded-xl bg-white border border-emerald-200 shadow-xs flex flex-col gap-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <span className={badgeClass('success')}>Estratificación completada</span>
                      <h3 className="mt-2 text-[17px] font-semibold text-slate-900">
                        Resultado: {task.final_risk_level ? RISK_CATEGORY_LABELS[task.final_risk_level] : 'Riesgo definido'}
                      </h3>
                      <p className="mt-1 text-[12px] text-slate-600">
                        El Anexo 27 fue registrado y el expediente pasó a la etapa de Calificación ética, contigo
                        como evaluador.
                      </p>
                    </div>
                    <button
                      type="button"
                      className={btnClass('outline')}
                      onClick={() => setEditingAnnex27((value) => !value)}
                    >
                      {editingAnnex27 ? 'Ocultar edición del Anexo 27' : 'Editar Anexo 27'}
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-3 border-t border-slate-200 text-[12px]">
                    <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                      <span className="text-[10px] font-bold tracking-[0.05em] text-slate-500">Tipo de estudio</span>
                      <p className="mt-1 font-semibold text-slate-900">
                        {task.annex_27_data?.researchType || 'No registrado'}
                      </p>
                    </div>
                    <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                      <span className="text-[10px] font-bold tracking-[0.05em] text-slate-500">Lugar</span>
                      <p className="mt-1 font-semibold text-slate-900">
                        {task.annex_27_data?.location || 'No especificado'}
                      </p>
                    </div>
                    <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                      <span className="text-[10px] font-bold tracking-[0.05em] text-slate-500">Documentos Word</span>
                      <p className="mt-1 font-semibold text-slate-900">
                        {generatedAnnexes.length} anexo(s) listos
                      </p>
                    </div>
                  </div>

                  {generatedAnnexes.length > 0 && (
                    <div className="flex flex-wrap gap-2 pt-1">
                      {generatedAnnexes.map((annex) => (
                        <button
                          key={annex.id}
                          type="button"
                          className={btnClass('outline', 'min-h-[32px]')}
                          onClick={() =>
                            onOpenDocument({
                              url: workflowService.getAnnexDocumentRawUrl(annex.id),
                              downloadUrl: workflowService.getAnnexDocumentRawUrl(annex.id, true),
                              name: annex.name,
                              subtitle: annex.title,
                            })
                          }
                        >
                          Visualizar {annex.name.split('-').slice(0, 2).join(' ')}
                        </button>
                      ))}
                    </div>
                  )}
                </section>

                {editingAnnex27 && <Annex27Form task={task} onSaved={onSaved} onStale={onStale} />}
              </div>
            )}
        </div>

        <aside className="flex flex-col gap-4 min-w-0" aria-label="Expediente">
          <SideCard title="Expediente">
            {task.documents.length === 0 && generatedAnnexes.length === 0 ? (
              <p className="text-[13px] text-slate-500">No hay archivos adjuntos.</p>
            ) : (
              <div className="flex flex-col gap-2">
                {task.documents.map((doc) => (
                  <DocRow
                    key={doc.id}
                    name={doc.document_name}
                    caption="Protocolo"
                    onView={() => viewProtocolDoc(doc)}
                    onDownload={() =>
                      void handleDownload(storageService.getResearchDocumentRawUrl(doc.id, true), doc.document_name)
                    }
                  />
                ))}
                {generatedAnnexes.map((annex) => (
                  <DocRow
                    key={annex.id}
                    name={annex.name}
                    caption={annex.title}
                    onView={() => viewAnnex(annex)}
                    onDownload={() =>
                      void handleDownload(workflowService.getAnnexDocumentRawUrl(annex.id, true), annex.name)
                    }
                  />
                ))}
              </div>
            )}
          </SideCard>

          <SideCard title="Historial">
            {timeline.length === 0 ? (
              <p className="text-[13px] text-slate-500">Aún no hay movimientos en este caso.</p>
            ) : (
              <ol className="flex flex-col list-none m-0 p-0">
                {timeline.map((item, index) => (
                  <li key={item.id} className="flex gap-3">
                    <div className="flex flex-col items-center shrink-0">
                      <span
                        className={cn(
                          'mt-1.5 w-2.5 h-2.5 rounded-full',
                          item.tone === 'success' ? 'bg-emerald-500' : item.tone === 'danger' ? 'bg-[#ef3e3a]' : 'bg-slate-300',
                        )}
                      />
                      {index < timeline.length - 1 && <span className="flex-1 w-px bg-slate-200" />}
                    </div>
                    <div className="min-w-0 pb-4">
                      <strong className="block text-[13px] text-slate-900">{item.label}</strong>
                      <span className="block text-[11.5px] text-slate-500">
                        {item.detail} · {new Date(item.at).toLocaleString('es-EC')}
                      </span>
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </SideCard>
        </aside>
      </div>
    </div>
  );
}

export function StratificationDashboard() {
  const [tasks, setTasks] = useState<StratificationTask[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<FilterMode>('all');
  const [search, setSearch] = useState('');
  const [searchParams, setSearchParams] = useSearchParams();
  const [viewingDoc, setViewingDoc] = useState<ViewingDocument | null>(null);
  // Aviso que sobrevive a la recarga cuando el otro miembro ya movió el caso.
  const [staleNotice, setStaleNotice] = useState<string | null>(null);

  const reload = async () => {
    const data = await workflowService.getStratificationTasks();
    setTasks(data);
  };

  useEffect(() => {
    void workflowService
      .getStratificationTasks()
      .then(setTasks)
      .catch((cause: Error) => setError(cause.message))
      .finally(() => setLoading(false));
  }, []);

  const counts = useMemo(
    () => ({
      all: tasks.length,
      pending: tasks.filter((t) => ACTIONABLE_STAGES.has(t.stage)).length,
      completed: tasks.filter((t) => t.stage === 'done').length,
    }),
    [tasks],
  );

  const filteredTasks = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tasks.filter((task) => {
      if (filter === 'pending' && !ACTIONABLE_STAGES.has(task.stage)) return false;
      if (filter === 'completed' && task.stage !== 'done') return false;
      if (!q) return true;
      return `${task.research_code} ${task.title} ${task.researcher_name} ${task.researcher_email}`
        .toLowerCase()
        .includes(q);
    });
  }, [filter, search, tasks]);

  // El caso abierto vive en la URL (?caso=id): el botón Atrás vuelve a la lista.
  const selectedId = searchParams.get('caso');
  const selectedTask = loading ? null : (tasks.find((t) => t.id === selectedId) ?? null);
  const openCase = (id: string) => setSearchParams({ caso: id });
  const closeCase = () => setSearchParams({});
  const navList = selectedTask && filteredTasks.some((t) => t.id === selectedTask.id) ? filteredTasks : tasks;
  const navIndex = selectedTask ? navList.findIndex((t) => t.id === selectedTask.id) : -1;
  const goTo = (offset: number) => {
    const target = navList[navIndex + offset];
    if (target) openCase(target.id);
  };

  return (
    <div className={pageLayout.root}>
      {!selectedTask && (
        <div className={pageLayout.header}>
          <div>
            <span className={pageLayout.kicker}>ESPACIO CEISH</span>
            <h1 className={pageLayout.title}>Anexos y estratificación</h1>
            <p className={pageLayout.subtitle}>
              {counts.pending} esperan tu acción · {counts.completed} clasificadas
            </p>
          </div>
        </div>
      )}

      <div className={cn(pageLayout.body, selectedTask && 'pt-5 lg:pt-8')}>
        {error && (
          <div className={pageLayout.alertError} role="alert">
            {error}
          </div>
        )}

        {staleNotice && (
          <div
            className="flex items-start justify-between gap-3 px-4 py-3 rounded-xl border border-amber-200 bg-amber-50 text-amber-950 text-[13px]"
            role="status"
          >
            <div>
              <strong className="block">El expediente ya había avanzado</strong>
              <p className="mt-0.5 leading-relaxed">{staleNotice}</p>
            </div>
            <button
              type="button"
              className={btnClass('ghost', 'min-h-[28px] px-2 py-1 text-[11.5px] shrink-0')}
              onClick={() => setStaleNotice(null)}
            >
              Entendido
            </button>
          </div>
        )}

        {loading ? (
          <div className={pageLayout.loading}>
            <div className={spinnerClass} />
            <span>Cargando investigaciones asignadas...</span>
          </div>
        ) : tasks.length === 0 ? (
          <div className={pageLayout.emptyState}>
            <p className={pageLayout.emptyTitle}>No tienes investigaciones asignadas</p>
            <p className={pageLayout.emptyDesc}>
              Las nuevas investigaciones asignadas por el sistema aparecerán aquí automáticamente.
            </p>
          </div>
        ) : selectedTask ? (
          <>
            <CaseNav
              position={navIndex + 1}
              total={navList.length}
              onBack={closeCase}
              onPrev={navIndex > 0 ? () => goTo(-1) : undefined}
              onNext={navIndex < navList.length - 1 ? () => goTo(1) : undefined}
            />
            <StratificationWorkspace
              key={selectedTask.id}
              task={selectedTask}
              onSaved={reload}
              onStale={setStaleNotice}
              onOpenDocument={setViewingDoc}
            />
          </>
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-1 p-1 rounded-[10px] bg-slate-100" role="group" aria-label="Filtrar investigaciones">
                {(
                  [
                    { key: 'all', label: 'Todas', count: counts.all },
                    { key: 'pending', label: 'Pendiente', count: counts.pending },
                    { key: 'completed', label: 'Completadas', count: counts.completed },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => setFilter(item.key)}
                    className={cn(
                      'px-3.5 py-1.5 rounded-lg text-[13px] font-semibold transition-colors',
                      filter === item.key
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900',
                    )}
                  >
                    {item.label} <span className="font-medium opacity-60">{item.count}</span>
                  </button>
                ))}
              </div>
              <input
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Buscar por código, título o investigador..."
                aria-label="Buscar investigaciones"
                className="w-full sm:w-[320px] h-10 px-3 border border-slate-300 rounded-[10px] bg-white text-[13px] text-slate-900 outline-none focus:border-[#ef3e3a] focus:ring-2 focus:ring-[#ef3e3a]/15 placeholder:text-slate-400"
              />
            </div>

            {filteredTasks.length === 0 ? (
              <div className={pageLayout.emptyState}>
                <p className={pageLayout.emptyTitle}>No hay coincidencias con el filtro</p>
                <p className={pageLayout.emptyDesc}>
                  Prueba limpiar el texto de búsqueda o cambiar a “Todas”.
                </p>
              </div>
            ) : (
              <section className="bg-white border border-slate-200 rounded-xl overflow-hidden" aria-label="Listado de investigaciones">
                <div className={cn('hidden lg:grid gap-5 px-6 py-3 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-[0.05em] text-slate-500', listGrid)}>
                  <span>Código</span>
                  <span>Investigación</span>
                  <span>Avance</span>
                  <span>Estado</span>
                  <span />
                </div>
                {filteredTasks.map((task) => {
                  const meta = listMeta(task);
                  return (
                    <button
                      key={task.id}
                      type="button"
                      onClick={() => openCase(task.id)}
                      className={cn(
                        'group grid w-full text-left items-center gap-x-5 gap-y-1 px-4 sm:px-6 py-4 border-t border-slate-100 first:border-t-0 hover:bg-slate-50 transition-colors grid-cols-[minmax(0,1fr)_auto]',
                        listGrid,
                      )}
                    >
                      <span className="hidden lg:block font-mono text-[12.5px] text-slate-500">{task.research_code}</span>
                      <span className="min-w-0">
                        <span className="block lg:hidden font-mono text-[11.5px] text-slate-500">{task.research_code}</span>
                        <span className="block text-[14.5px] font-semibold text-slate-900 leading-snug">{task.title}</span>
                        <span className="block text-[12.5px] text-slate-500 mt-0.5">{task.researcher_name}</span>
                      </span>
                      <span className="hidden lg:flex flex-col gap-1.5">
                        <span className="flex gap-1">
                          {([1, 2] as const).map((step) => {
                            const state = stepState(task, step);
                            return (
                              <span
                                key={step}
                                className={cn(
                                  'h-1 flex-1 rounded-full',
                                  state === 'done'
                                    ? 'bg-emerald-500'
                                    : state === 'active'
                                      ? 'bg-amber-400'
                                      : state === 'failed'
                                        ? 'bg-[#ef3e3a]'
                                        : 'bg-slate-200',
                                )}
                              />
                            );
                          })}
                        </span>
                        <span className="text-[11.5px] text-slate-500">{meta.step}</span>
                      </span>
                      <span>
                        <span className={badgeClass(meta.variant)}>{meta.status}</span>
                      </span>
                      <ListChevron />
                    </button>
                  );
                })}
              </section>
            )}
          </>
        )}
      </div>

      {viewingDoc && (
        <DocumentModal
          url={viewingDoc.url}
          downloadUrl={viewingDoc.downloadUrl}
          name={viewingDoc.name}
          subtitle={viewingDoc.subtitle}
          onClose={() => setViewingDoc(null)}
        />
      )}
    </div>
  );
}
