import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  workflowService,
  type QualificationAnnex,
  type QualificationTask,
} from '../../services/workflowService';
import { storageService } from '../../services/storage';
import { DocumentModal } from '../../shared/components/DocumentModal';
import { badgeClass, btnClass, pageLayout, spinnerClass } from '../../shared/components/common/ui';
import { cn } from '../../utils/cn';
import { QualificationChecklistForm } from './components/qualification/QualificationChecklistForm';

type FilterMode = 'all' | 'reviewable' | 'waiting' | 'closed';
type WorkspaceTab = 'evaluation' | 'history';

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

function fileKindLabel(filename: string): 'PDF' | 'WORD' | 'XLS' | 'DOC' {
  const lower = filename.toLowerCase();
  if (lower.endsWith('.pdf')) return 'PDF';
  if (lower.endsWith('.docx') || lower.endsWith('.doc')) return 'WORD';
  if (/\.xlsx?$/.test(lower)) return 'XLS';
  return 'DOC';
}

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
  const [tab, setTab] = useState<WorkspaceTab>('evaluation');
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
    <div className="flex flex-col gap-4 min-w-0">
      {/* Cabecera y barra de documentos */}
      <section className="p-5 bg-white border border-black/10 rounded-xl flex flex-col gap-4">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 mb-1.5">
              <span className="px-2 py-0.5 rounded bg-slate-100 border border-slate-200 text-slate-700 text-[10px] font-extrabold tracking-[0.06em] ">
                {task.research_code}
              </span>
              <span className="px-2 py-0.5 rounded bg-slate-100 border border-slate-200 text-slate-700 text-[10px] font-extrabold tracking-[0.06em] ">
                Ciclo {task.current_cycle}
              </span>
              {task.risk_level && (
                <span className={badgeClass(task.risk_level === 'no-risk' ? 'neutral' : 'warning')}>
                  {RISK_LABEL[task.risk_level]}
                </span>
              )}
              <span className={badgeClass(statusVariant(task.status))}>
                {STATUS_LABEL[task.status]}
              </span>
            </div>
            <h2 className="text-[18px] sm:text-[20px] font-semibold text-slate-900 leading-snug">
              {task.title || task.document_name}
            </h2>
            <p className="mt-1 text-[12px] text-slate-500">
              Investigador: <strong className="text-slate-700 font-medium">{task.researcher_name}</strong> · {task.researcher_email}
            </p>
            <p className="mt-0.5 text-[11.5px] text-slate-500">
              Evaluador: <strong className="text-slate-700 font-medium">{task.qualifier_name}</strong>
              {task.second_qualifier_name && (
                <>
                  {' '}· Evaluador: <strong className="text-slate-700 font-medium">{task.second_qualifier_name}</strong>
                </>
              )}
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
        </div>

        {/* Documentos principales del caso */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 pt-3 border-t border-slate-200">
          <div className="flex items-center justify-between gap-3 p-3 rounded-lg border border-slate-200 bg-slate-50/70">
            <div className="min-w-0">
              <span className="text-[10px] font-bold  tracking-[0.05em] text-slate-500 block">
                Protocolo de investigación
              </span>
              <p className="text-[12.5px] font-semibold text-slate-900 truncate" title={task.document_name}>
                {task.document_name}
              </p>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                className={btnClass('outline', 'min-h-[28px] px-2.5 py-1 text-[11.5px]')}
                onClick={() =>
                  onOpenDocument({
                    url: storageService.getRawUrl(task.submission_id),
                    downloadUrl: storageService.getRawUrl(task.submission_id, true),
                    name: task.document_name,
                    subtitle: `Protocolo de investigación · ${task.researcher_name}`,
                  })
                }
              >
                Visualizar
              </button>
              <button
                type="button"
                className={btnClass('ghost', 'min-h-[28px] px-2 py-1')}
                title="Descargar investigación"
                aria-label={`Descargar ${task.document_name}`}
                onClick={() =>
                  void handleDownload(
                    storageService.getRawUrl(task.submission_id, true),
                    task.document_name,
                  )
                }
              >
                <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                  <path d="M8 2.5V10.5M8 10.5L5 7.5M8 10.5L11 7.5M3 13.5H13" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </button>
            </div>
          </div>

          {task.correction_document_name && (
            <div className="flex items-center justify-between gap-3 p-3 rounded-lg border border-indigo-200 bg-indigo-50/50">
              <div className="min-w-0">
                <span className="text-[10px] font-bold  tracking-[0.05em] text-indigo-700 block">
                  Informe de correcciones recibido
                </span>
                <p
                  className="text-[12.5px] font-semibold text-slate-900 truncate"
                  title={task.correction_document_name}
                >
                  {task.correction_document_name}
                </p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  className={btnClass('outline', 'min-h-[28px] px-2.5 py-1 text-[11.5px]')}
                  onClick={() =>
                    onOpenDocument({
                      url: workflowService.getCorrectionDocumentRawUrl(task.cycle_id),
                      downloadUrl: workflowService.getCorrectionDocumentRawUrl(task.cycle_id, true),
                      name: task.correction_document_name!,
                      subtitle: `Informe de correcciones · Ciclo ${task.current_cycle}`,
                    })
                  }
                >
                  Visualizar
                </button>
                <button
                  type="button"
                  className={btnClass('ghost', 'min-h-[28px] px-2 py-1')}
                  title="Descargar informe de correcciones"
                  aria-label={`Descargar ${task.correction_document_name}`}
                  onClick={() =>
                    void handleDownload(
                      workflowService.getCorrectionDocumentRawUrl(task.cycle_id, true),
                      task.correction_document_name!,
                    )
                  }
                >
                  <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                    <path d="M8 2.5V10.5M8 10.5L5 7.5M8 10.5L11 7.5M3 13.5H13" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Documentos anexos del protocolo */}
        {task.documents.length > 0 && (
          <div className="flex flex-col gap-2 pt-3 border-t border-slate-200">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-[12px] font-bold text-slate-800  tracking-[0.04em]">
                Archivos anexos del protocolo ({task.documents.length})
              </h3>
              <span className="text-[11px] text-slate-500">
                Revísalos junto al cuestionario antes de emitir el Anexo 12
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {task.documents.map((doc) => (
                <div
                  key={doc.id}
                  className="flex items-center justify-between gap-2.5 px-3 py-2 rounded-lg border border-slate-200 bg-slate-50/70"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="px-1.5 py-0.5 rounded border border-slate-200 bg-white text-[9px] font-extrabold text-slate-700 shrink-0">
                      {fileKindLabel(doc.document_name)}
                    </span>
                    <span className="truncate text-[12px] font-medium text-slate-800" title={doc.document_name}>
                      {doc.document_name}
                    </span>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      className={btnClass('outline', 'min-h-[26px] px-2 py-1 text-[11px]')}
                      type="button"
                      onClick={() =>
                        onOpenDocument({
                          url: storageService.getResearchDocumentRawUrl(doc.id),
                          downloadUrl: storageService.getResearchDocumentRawUrl(doc.id, true),
                          name: doc.document_name,
                          subtitle: `Archivo anexo · ${task.research_code}`,
                        })
                      }
                    >
                      Ver
                    </button>
                    <button
                      className={btnClass('ghost', 'min-h-[26px] px-2 py-1')}
                      type="button"
                      aria-label={`Descargar ${doc.document_name}`}
                      title="Descargar"
                      onClick={() =>
                        void handleDownload(
                          storageService.getResearchDocumentRawUrl(doc.id, true),
                          doc.document_name,
                        )
                      }
                    >
                      <svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                        <path d="M8 2.5V10.5M8 10.5L5 7.5M8 10.5L11 7.5M3 13.5H13" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                      </svg>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Pestañas */}
        <div className="flex flex-wrap gap-1.5 pt-1 border-t border-slate-200" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'evaluation'}
            onClick={() => setTab('evaluation')}
            className={cn(
              'px-3.5 py-2 rounded-lg text-[12px] font-semibold transition-colors',
              tab === 'evaluation'
                ? 'bg-slate-900 text-white'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900',
            )}
          >
            {reviewable ? 'Checklist Anexo 12 y decisión' : 'Estado de calificación'}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'history'}
            onClick={() => setTab('history')}
            className={cn(
              'inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-[12px] font-semibold transition-colors',
              tab === 'history'
                ? 'bg-slate-900 text-white'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900',
            )}
          >
            Historial documental
            <span
              className={cn(
                'px-1.5 py-0.5 rounded-full text-[10px] font-bold',
                tab === 'history' ? 'bg-white/20 text-white' : 'bg-slate-200 text-slate-700',
              )}
            >
              {timeline.length}
            </span>
          </button>
        </div>
      </section>

      {docError && (
        <div className={pageLayout.alertError} role="alert">
          {docError}
        </div>
      )}

      {tab === 'evaluation' && (
        <>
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
        </>
      )}

      {tab === 'history' && (
        <section className="p-5 bg-white border border-black/10 rounded-xl flex flex-col gap-3.5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-[15px] font-semibold text-slate-900">
                Historial de la evaluación
              </h3>
              <p className="text-[12px] text-slate-500">
                Cada emisión del Anexo 12, resolución y entrega de correcciones queda con su fecha y hora.
              </p>
            </div>
            <span className={badgeClass('neutral')}>{timeline.length} registro(s)</span>
          </div>

          {timeline.length === 0 ? (
            <p className="text-[13px] text-slate-500 py-3">
              Aún no se han emitido anexos de evaluación para esta investigación.
            </p>
          ) : (
            <ol className="flex flex-col gap-0 list-none m-0 p-0">
              {timeline.map((entry, index) => (
                <li key={entry.id} className="flex gap-3">
                  <div className="flex flex-col items-center shrink-0">
                    <span
                      className={cn(
                        'mt-2 w-2.5 h-2.5 rounded-full',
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
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 flex-1 pb-4">
                    <div className="min-w-0">
                      <strong className="text-[13px] text-slate-900 block">{entry.label}</strong>
                      <span className="text-[11.5px] text-slate-500 block mt-0.5">
                        {entry.detail}
                      </span>
                      <span className="text-[11.5px] font-medium text-slate-600 block">
                        {new Date(entry.at).toLocaleString('es-EC')}
                      </span>
                    </div>
                    {entry.annex && (
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          className={btnClass('outline', 'min-h-[30px]')}
                          onClick={() => openAnnexModal(entry.annex!)}
                        >
                          Visualizar
                        </button>
                        <button
                          type="button"
                          className={btnClass('primary', 'min-h-[30px]')}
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
        </section>
      )}
    </div>
  );
}

export function QualificationDashboard() {
  const [tasks, setTasks] = useState<QualificationTask[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<FilterMode>('all');
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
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

  const selectedTask = useMemo(() => {
    if (!filteredTasks.length) return null;
    return filteredTasks.find((t) => t.id === selectedId) ?? filteredTasks[0];
  }, [filteredTasks, selectedId]);

  return (
    <div className={pageLayout.root}>
      <div className={pageLayout.header}>
        <div>
          <span className={pageLayout.kicker}>Espacio CEISH</span>
          <h1 className={pageLayout.title}>Calificación de investigaciones</h1>
          <p className={pageLayout.subtitle}>
            {counts.reviewable} listas para evaluar · {counts.waiting} esperando correcciones · {counts.closed} finalizadas
          </p>
        </div>
      </div>

      <div className={pageLayout.body}>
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
              Las investigaciones ya clasificadas aparecerán aquí: sin riesgo con un evaluador, y con riesgo mínimo o
              mayor al mínimo con los dos estratificadores como evaluadores.
            </p>
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-black/10">
              <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filtrar calificaciones">
                {(
                  [
                    { key: 'all', label: `Todas (${counts.all})` },
                    { key: 'reviewable', label: `Por evaluar (${counts.reviewable})` },
                    { key: 'waiting', label: `Correcciones (${counts.waiting})` },
                    { key: 'closed', label: `Finalizadas (${counts.closed})` },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => setFilter(item.key)}
                    className={cn(
                      'px-3 py-1.5 rounded-full text-[13px] font-medium transition-colors duration-150 active:scale-[0.97]',
                      filter === item.key
                        ? 'bg-slate-900 text-white'
                        : 'text-slate-600 hover:bg-black/5 hover:text-slate-900',
                    )}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
              <input
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Buscar por documento o investigador..."
                className="w-full sm:w-[290px] h-9 px-3 border border-black/18 rounded-lg bg-white text-[13px] text-slate-900 outline-none focus:border-black focus:ring-2 focus:ring-black/10 placeholder:text-slate-400"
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
              <div className="grid grid-cols-1 lg:grid-cols-[320px_minmax(0,1fr)] gap-5 items-start">
                <aside className="flex flex-col gap-2.5 lg:sticky lg:top-4" aria-label="Listado de calificaciones">
                  {filteredTasks.map((task, taskIndex) => {
                    const active = selectedTask?.id === task.id;
                    return (
                      <button
                        key={task.id}
                        type="button"
                        onClick={() => setSelectedId(task.id)}
                        aria-current={active ? 'true' : undefined}
                        style={{ '--i': taskIndex } as React.CSSProperties}
                        className={cn(
                          'rise w-full text-left p-4 rounded-xl border transition-[border-color,box-shadow,transform] duration-200 flex flex-col gap-2.5 active:scale-[0.99]',
                          active
                            ? 'bg-white border-slate-900 shadow-[0_12px_28px_-18px_rgba(0,0,0,0.35)]'
                            : 'bg-white border-black/10 hover:border-black/25',
                        )}
                      >
                        <div className="flex items-center justify-between gap-2 w-full">
                          <span className="font-mono text-[12px] font-medium text-slate-600">
                            {task.research_code} · Ciclo {task.current_cycle}
                          </span>
                          <span className={badgeClass(statusVariant(task.status))}>
                            {STATUS_LABEL[task.status]}
                          </span>
                        </div>
                        <p className="text-[13.5px] font-semibold text-slate-900 line-clamp-2 leading-snug">
                          {task.title || task.document_name}
                        </p>
                        <div className="flex items-center justify-between gap-2 text-[11.5px] text-slate-500">
                          <span className="truncate">
                            {task.researcher_name}
                            {task.second_qualifier_name ? ' · 2 evaluadores' : ''}
                          </span>
                          <span className="shrink-0 font-medium">
                            {task.annexes?.length ?? 0} anexo(s)
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </aside>

                {selectedTask && (
                  <QualificationWorkspace
                    key={`${selectedTask.id}-${selectedTask.updated_at}`}
                    task={selectedTask}
                    onChanged={reload}
                    onOpenDocument={setViewingDoc}
                  />
                )}
              </div>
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
