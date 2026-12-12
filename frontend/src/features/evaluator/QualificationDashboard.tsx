import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  workflowService,
  type QualificationAnnex,
  type QualificationTask,
} from '../../services/workflowService';
import { storageService } from '../../services/storage';
import { DocumentModal } from '../../shared/components/DocumentModal';
import { badgeClass, btnClass, pageLayout, spinnerClass } from '../../shared/components/common/ui';
import { cn } from '../../utils/cn';
import { CaseNav, DocRow, ListChevron, SideCard, listGrid } from '../../shared/components/common/CaseView';
import { QualificationChecklistForm } from './components/qualification/QualificationChecklistForm';

type FilterMode = 'all' | 'reviewable' | 'waiting' | 'closed';

interface ViewingDocument {
  url: string;
  downloadUrl: string;
  name: string;
  subtitle?: string;
}

const STATUS_LABEL = {
  'pending-review': 'Pendiente de revisión',
  'corrections-required': 'Esperando correcciones',
  resubmitted: 'Correcciones recibidas',
  approved: 'Aprobada',
  cancelled: 'Anulada por el evaluador',
  expired: 'Anulada por vencimiento',
} as const;

function statusVariant(
  status: QualificationTask['status'],
): 'success' | 'warning' | 'danger' | 'info' | 'neutral' {
  if (status === 'approved') return 'success';
  if (status === 'cancelled' || status === 'expired') return 'danger';
  if (status === 'resubmitted') return 'info';
  if (status === 'corrections-required' || status === 'pending-review') return 'warning';
  return 'neutral';
}

function annexDecisionLabel(decision: string | null): string {
  if (decision === 'approved') return 'Sin observaciones · Aprobada';
  if (decision === 'cancelled') return 'Con observaciones · Investigación anulada';
  if (decision === 'expired') return 'Plazo vencido · Investigación anulada';
  if (decision === 'corrections-required') return 'Con observaciones · Correcciones';
  return 'Documento emitido';
}

function annexTitle(annex: QualificationAnnex): string {
  if (annex.annexNumber === 11) return 'Anexo 11 · Carta de exención (aprobación)';
  if (annex.annexNumber === 13) {
    if (annex.decision === 'approved') return 'Anexo 13 · Resolución de aprobación definitiva';
    if (annex.decision === 'expired') return 'Anexo 13 · Resolución de anulación por vencimiento';
    return 'Anexo 13 · Resolución de anulación';
  }
  return `Anexo 12 · Checklist de evaluación${annex.revisionNumber ? ` (Revisión ${annex.revisionNumber})` : ''}`;
}

const RISK_LABEL: Record<string, string> = {
  'no-risk': 'Investigación sin riesgo',
  'minimal-risk': 'Riesgo mínimo',
  'greater-than-minimal': 'Riesgo mayor al mínimo',
};

interface TimelineEntry {
  id: string;
  at: string;
  label: string;
  detail: string;
  tone: 'success' | 'warning' | 'danger' | 'neutral';
  annex?: QualificationAnnex;
}

/** Cronología del caso: emisiones del Anexo 12, resoluciones y correcciones. */
function buildTimeline(task: QualificationTask): TimelineEntry[] {
  const entries: TimelineEntry[] = [];

  for (const annex of task.annexes) {
    entries.push({
      id: `annex-${annex.id}`,
      at: annex.createdAt,
      label: annexTitle(annex),
      detail: [annexDecisionLabel(annex.decision), annex.issuedBy ? `Emitido por ${annex.issuedBy}` : null]
        .filter(Boolean)
        .join(' · '),
      tone:
        annex.decision === 'approved'
          ? 'success'
          : annex.decision === 'cancelled' || annex.decision === 'expired'
            ? 'danger'
            : 'warning',
      annex,
    });
  }

  for (const cycle of task.cycles) {
    if (cycle.correction_due_at) {
      entries.push({
        id: `due-${cycle.id}`,
        at: cycle.correction_due_at,
        label: `Ciclo ${cycle.cycle_number} · Plazo de correcciones`,
        detail: 'Fecha máxima para que el investigador entregue sus correcciones (30 días)',
        tone: 'neutral',
      });
    }
    if (cycle.correction_submitted_at) {
      entries.push({
        id: `correction-${cycle.id}`,
        at: cycle.correction_submitted_at,
        label: `Ciclo ${cycle.cycle_number} · Correcciones recibidas`,
        detail: cycle.correction_document_name ?? 'Informe de correcciones del investigador',
        tone: 'success',
      });
    }
  }

  return entries.sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime());
}

function QualificationWorkspace({
  task,
  onChanged,
  onOpenDocument,
}: {
  task: QualificationTask;
  onChanged: () => Promise<void>;
  onOpenDocument: (doc: ViewingDocument) => void;
}) {
  const [docError, setDocError] = useState<string | null>(null);

  const reviewable = task.status === 'pending-review' || task.status === 'resubmitted';
  const closed = ['approved', 'cancelled', 'expired'].includes(task.status);
  const timeline = useMemo(() => buildTimeline(task), [task]);

  const handleDownload = async (url: string, filename: string) => {
    setDocError(null);
    try {
      await storageService.downloadFromApi(url, filename);
    } catch (cause) {
      setDocError((cause as Error).message);
    }
  };

  const openAnnexModal = (annex: QualificationAnnex) => {
    const filename = annex.documentName || `Anexo-${annex.annexNumber}.docx`;
    onOpenDocument({
      url: workflowService.getAnnexDocumentRawUrl(annex.id),
      downloadUrl: workflowService.getAnnexDocumentRawUrl(annex.id, true),
      name: filename,
      subtitle: annexTitle(annex),
    });
  };

  const downloadAnnex = (annex: QualificationAnnex) => {
    const filename = annex.documentName || `Anexo-${annex.annexNumber}.docx`;
    void handleDownload(workflowService.getAnnexDocumentRawUrl(annex.id, true), filename);
  };

  return (
    <div className="flex flex-col gap-6 min-w-0">
      <header className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2 mb-2">
            <span className="px-2 py-0.5 rounded bg-slate-100 border border-slate-200 font-mono text-[12px] text-slate-700">
              {task.research_code}
            </span>
            <span className="px-2.5 py-0.5 rounded-full border border-slate-300 text-[12px] font-semibold text-slate-600">
              Ciclo {task.current_cycle}
            </span>
            {task.risk_level && (
              <span className={badgeClass(task.risk_level === 'no-risk' ? 'neutral' : 'warning')}>
                {RISK_LABEL[task.risk_level]}
              </span>
            )}
            <span className={badgeClass(statusVariant(task.status))}>{STATUS_LABEL[task.status]}</span>
          </div>
          <h2 className="text-[22px] sm:text-[26px] font-semibold tracking-[-0.02em] text-slate-900 leading-tight">
            {task.title || task.document_name}
          </h2>
          <p className="mt-1.5 text-[13px] text-slate-500">
            Investigador: <strong className="text-slate-800 font-medium">{task.researcher_name}</strong> · {task.researcher_email}
            {' · '}Evaluador: <strong className="text-slate-800 font-medium">{task.qualifier_name}</strong>
          </p>
        </div>
        <Link
          className={btnClass('outline', 'shrink-0 no-underline')}
          to={`/evaluador/calificacion/${task.submission_id}/cuestionario`}
        >
          <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <path d="M3 3.5h10M3 8h10M3 12.5h6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          </svg>
          Observar cuestionario
        </Link>
      </header>

      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_320px] gap-6 items-start">
        <div className="flex flex-col gap-4 min-w-0">
          {docError && (
            <div className={pageLayout.alertError} role="alert">
              {docError}
            </div>
          )}

          {task.status === 'corrections-required' && (
            <section className="p-5 rounded-xl bg-amber-50 border border-amber-200 text-amber-950 flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <strong className="text-[14px]">Observaciones enviadas al investigador</strong>
                {task.correction_due_at && (
                  <span className={badgeClass('warning')}>
                    Plazo límite: {new Date(task.correction_due_at).toLocaleDateString('es-EC')}
                  </span>
                )}
              </div>
              <p className="text-[13px] leading-relaxed whitespace-pre-wrap">{task.observations}</p>
              <p className="text-[12px] text-amber-800">
                Cuando el investigador cargue su informe de correcciones, el caso volverá a habilitarse para un nuevo ciclo de evaluación.
              </p>
            </section>
          )}

          {closed && (
            <section
              className={cn(
                'p-5 sm:p-6 rounded-xl border bg-white shadow-xs flex flex-col gap-4',
                task.status === 'approved' ? 'border-emerald-200' : 'border-red-200',
              )}
            >
              <div>
                <span className={badgeClass(statusVariant(task.status))}>
                  {STATUS_LABEL[task.status]}
                </span>
                <h3 className="mt-2 text-[17px] font-semibold text-slate-900">
                  {task.status === 'approved'
                    ? 'Investigación aprobada por el CEISH'
                    : task.status === 'cancelled'
                      ? 'Investigación anulada con observaciones'
                      : 'Investigación anulada por vencimiento del plazo de 30 días'}
                </h3>
                {task.observations && (
                  <p className="mt-1.5 text-[13px] text-slate-600 whitespace-pre-wrap">
                    {task.observations}
                  </p>
                )}
              </div>

              {(task.annexes ?? []).length > 0 && (
                <div className="flex flex-col gap-2 pt-3 border-t border-slate-200">
                  <span className="text-[11px] font-bold  tracking-[0.05em] text-slate-500">
                    Documentos finales emitidos
                  </span>
                  <div className="flex flex-wrap gap-2">
                    {task.annexes.map((annex) => (
                      <div
                        key={annex.id}
                        className="flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-200 bg-slate-50"
                      >
                        <span className="text-[12px] font-semibold text-slate-800">
                          Anexo {annex.annexNumber}
                          {annex.revisionNumber ? ` · Rev. ${annex.revisionNumber}` : ''}
                        </span>
                        <button
                          type="button"
                          className={btnClass('outline', 'min-h-[26px] px-2 py-1 text-[11px]')}
                          onClick={() => openAnnexModal(annex)}
                        >
                          Visualizar
                        </button>
                        <button
                          type="button"
                          className={btnClass('primary', 'min-h-[26px] px-2 py-1 text-[11px]')}
                          onClick={() => downloadAnnex(annex)}
                        >
                          Descargar
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </section>
          )}

          {reviewable && (
            <QualificationChecklistForm task={task} onChanged={onChanged} />
          )}
        </div>

        <aside className="flex flex-col gap-4 min-w-0" aria-label="Expediente">
          <SideCard title="Expediente">
            <div className="flex flex-col gap-2">
              <DocRow
                name={task.document_name}
                caption="Protocolo de investigación"
                onView={() =>
                  onOpenDocument({
                    url: storageService.getRawUrl(task.submission_id),
                    downloadUrl: storageService.getRawUrl(task.submission_id, true),
                    name: task.document_name,
                    subtitle: `Protocolo de investigación · ${task.researcher_name}`,
                  })
                }
                onDownload={() =>
                  void handleDownload(storageService.getRawUrl(task.submission_id, true), task.document_name)
                }
              />
              {task.correction_document_name && (
                <DocRow
                  tone="info"
                  name={task.correction_document_name}
                  caption="Informe de correcciones recibido"
                  onView={() =>
                    onOpenDocument({
                      url: workflowService.getCorrectionDocumentRawUrl(task.cycle_id),
                      downloadUrl: workflowService.getCorrectionDocumentRawUrl(task.cycle_id, true),
                      name: task.correction_document_name!,
                      subtitle: `Informe de correcciones · Ciclo ${task.current_cycle}`,
                    })
                  }
                  onDownload={() =>
                    void handleDownload(
                      workflowService.getCorrectionDocumentRawUrl(task.cycle_id, true),
                      task.correction_document_name!,
                    )
                  }
                />
              )}
              {task.documents.map((doc) => (
                <DocRow
                  key={doc.id}
                  name={doc.document_name}
                  caption="Archivo anexo"
                  onView={() =>
                    onOpenDocument({
                      url: storageService.getResearchDocumentRawUrl(doc.id),
                      downloadUrl: storageService.getResearchDocumentRawUrl(doc.id, true),
                      name: doc.document_name,
                      subtitle: `Archivo anexo · ${task.research_code}`,
                    })
                  }
                  onDownload={() =>
                    void handleDownload(storageService.getResearchDocumentRawUrl(doc.id, true), doc.document_name)
                  }
                />
              ))}
            </div>
            {task.documents.length > 0 && reviewable && (
              <p className="text-[11.5px] text-slate-500">Revisa los anexos junto al cuestionario antes de emitir el Anexo 12.</p>
            )}
          </SideCard>

          <SideCard title="Historial documental">
            {timeline.length === 0 ? (
              <p className="text-[13px] text-slate-500">Aún no se han emitido anexos de evaluación para esta investigación.</p>
            ) : (
              <ol className="flex flex-col list-none m-0 p-0">
                {timeline.map((entry, index) => (
                  <li key={entry.id} className="flex gap-3">
                    <div className="flex flex-col items-center shrink-0">
                      <span
                        className={cn(
                          'mt-1.5 w-2.5 h-2.5 rounded-full',
                          entry.tone === 'success'
                            ? 'bg-emerald-500'
                            : entry.tone === 'danger'
                              ? 'bg-[#ef3e3a]'
                              : entry.tone === 'warning'
                                ? 'bg-amber-400'
                                : 'bg-slate-300',
                        )}
                      />
                      {index < timeline.length - 1 && <span className="flex-1 w-px bg-slate-200" />}
                    </div>
                    <div className="min-w-0 flex-1 pb-4">
                      <strong className="block text-[13px] text-slate-900">{entry.label}</strong>
                      <span className="block text-[11.5px] text-slate-500 mt-0.5">{entry.detail}</span>
                      <span className="block text-[11.5px] font-medium text-slate-600">
                        {new Date(entry.at).toLocaleString('es-EC')}
                      </span>
                      {entry.annex && (
                        <div className="flex items-center gap-2 mt-2">
                          <button
                            type="button"
                            className={btnClass('outline', 'min-h-[28px] px-2.5 py-1 text-[11.5px]')}
                            onClick={() => openAnnexModal(entry.annex!)}
                          >
                            Visualizar
                          </button>
                          <button
                            type="button"
                            className={btnClass('ghost', 'min-h-[28px] px-2.5 py-1 text-[11.5px]')}
                            onClick={() => downloadAnnex(entry.annex!)}
                          >
                            Descargar
                          </button>
                        </div>
                      )}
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

export function QualificationDashboard() {
  const [tasks, setTasks] = useState<QualificationTask[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<FilterMode>('all');
  const [search, setSearch] = useState('');
  const [searchParams, setSearchParams] = useSearchParams();
  const [viewingDoc, setViewingDoc] = useState<ViewingDocument | null>(null);

  const reload = async () => setTasks(await workflowService.getQualificationTasks());

  useEffect(() => {
    void workflowService
      .getQualificationTasks()
      .then(setTasks)
      .catch((cause: Error) => setError(cause.message))
      .finally(() => setLoading(false));
  }, []);

  const counts = useMemo(() => {
    const reviewable = tasks.filter((t) => t.status === 'pending-review' || t.status === 'resubmitted').length;
    const waiting = tasks.filter((t) => t.status === 'corrections-required').length;
    const closed = tasks.filter((t) => ['approved', 'cancelled', 'expired'].includes(t.status)).length;
    return { all: tasks.length, reviewable, waiting, closed };
  }, [tasks]);

  const filteredTasks = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tasks.filter((task) => {
      if (filter === 'reviewable' && task.status !== 'pending-review' && task.status !== 'resubmitted') return false;
      if (filter === 'waiting' && task.status !== 'corrections-required') return false;
      if (filter === 'closed' && !['approved', 'cancelled', 'expired'].includes(task.status)) return false;
      if (!q) return true;
      return `${task.research_code} ${task.title} ${task.document_name} ${task.researcher_name} ${task.researcher_email}`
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
            <span className={pageLayout.kicker}>Espacio CEISH</span>
            <h1 className={pageLayout.title}>Calificación de investigaciones</h1>
            <p className={pageLayout.subtitle}>
              {counts.reviewable} listas para evaluar · {counts.waiting} esperando correcciones · {counts.closed} finalizadas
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

        {loading ? (
          <div className={pageLayout.loading}>
            <div className={spinnerClass} />
            <span>Cargando investigaciones para calificar...</span>
          </div>
        ) : tasks.length === 0 ? (
          <div className={pageLayout.emptyState}>
            <p className={pageLayout.emptyTitle}>No tienes investigaciones para calificar</p>
            <p className={pageLayout.emptyDesc}>
              Las investigaciones que estratificaste aparecerán aquí para que las evalúes, sea cual sea su
              categoría de riesgo.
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
            <QualificationWorkspace
              key={`${selectedTask.id}-${selectedTask.updated_at}`}
              task={selectedTask}
              onChanged={reload}
              onOpenDocument={setViewingDoc}
            />
          </>
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-1 p-1 rounded-[10px] bg-slate-100" role="group" aria-label="Filtrar calificaciones">
                {(
                  [
                    { key: 'all', label: 'Todas', count: counts.all },
                    { key: 'reviewable', label: 'Por evaluar', count: counts.reviewable },
                    { key: 'waiting', label: 'Correcciones', count: counts.waiting },
                    { key: 'closed', label: 'Finalizadas', count: counts.closed },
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
                placeholder="Buscar por documento o investigador..."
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
              <section className="bg-white border border-slate-200 rounded-xl overflow-hidden" aria-label="Listado de calificaciones">
                <div className={cn('hidden lg:grid gap-5 px-6 py-3 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-[0.05em] text-slate-500', listGrid)}>
                  <span>Código</span>
                  <span>Investigación</span>
                  <span>Ciclo</span>
                  <span>Estado</span>
                  <span />
                </div>
                {filteredTasks.map((task) => (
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
                      <span className="block lg:hidden font-mono text-[11.5px] text-slate-500">
                        {task.research_code} · Ciclo {task.current_cycle}
                      </span>
                      <span className="block text-[14.5px] font-semibold text-slate-900 leading-snug">
                        {task.title || task.document_name}
                      </span>
                      <span className="block text-[12.5px] text-slate-500 mt-0.5">{task.researcher_name}</span>
                    </span>
                    <span className="hidden lg:block text-[12.5px] text-slate-600">
                      Ciclo {task.current_cycle} · {task.annexes?.length ?? 0} anexo(s)
                    </span>
                    <span>
                      <span className={badgeClass(statusVariant(task.status))}>{STATUS_LABEL[task.status]}</span>
                    </span>
                    <ListChevron />
                  </button>
                ))}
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
