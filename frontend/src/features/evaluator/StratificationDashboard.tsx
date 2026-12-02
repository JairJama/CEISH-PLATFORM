import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  workflowService,
  type StratificationTask,
} from '../../services/workflowService';
import { storageService } from '../../services/storage';
import { DocumentModal } from '../../shared/components/DocumentModal';
import { badgeClass, btnClass, pageLayout, spinnerClass } from '../../shared/components/common/ui';
import { cn } from '../../utils/cn';
import {
  Annex11Form,
  Annex27Form,
  ConflictForm,
} from './components/stratification/StratificationForms';

type FilterMode = 'all' | 'pending' | 'completed';
type WorkspaceTab = 'workflow' | 'documents' | 'annex11';

interface ViewingDocument {
  url: string;
  downloadUrl: string;
  name: string;
  subtitle?: string;
}

function taskStageMeta(task: StratificationTask): {
  label: string;
  variant: 'success' | 'warning' | 'danger' | 'neutral';
  step: 'conflict' | 'stratify' | 'done' | 'conflicted' | 'cancelled';
} {
  if (task.classification_status === 'cancelled') {
    return { label: 'Cancelada', variant: 'danger', step: 'cancelled' };
  }
  if (task.classification_status === 'classified') {
    return { label: 'Sin riesgo · Completada', variant: 'success', step: 'done' };
  }
  if (task.has_conflict === true) {
    return { label: 'Conflicto declarado', variant: 'danger', step: 'conflicted' };
  }
  if (task.has_conflict === false) {
    return { label: 'Paso 2 · Anexo 27', variant: 'warning', step: 'stratify' };
  }
  return { label: 'Paso 1 · Anexo 23', variant: 'warning', step: 'conflict' };
}

function fileKindLabel(filename: string): 'PDF' | 'WORD' | 'XLS' | 'DOC' {
  const lower = filename.toLowerCase();
  if (lower.endsWith('.pdf')) return 'PDF';
  if (lower.endsWith('.docx') || lower.endsWith('.doc')) return 'WORD';
  if (/\.xlsx?$/.test(lower)) return 'XLS';
  return 'DOC';
}

function StratificationWorkspace({
  task,
  onSaved,
  onOpenDocument,
}: {
  task: StratificationTask;
  onSaved: () => Promise<void>;
  onOpenDocument: (doc: ViewingDocument) => void;
}) {
  const [tab, setTab] = useState<WorkspaceTab>('workflow');
  const [editingAnnex27, setEditingAnnex27] = useState(false);
  const [docError, setDocError] = useState<string | null>(null);

  const meta = taskStageMeta(task);
  const conflictDone = task.has_conflict === false;
  const annex27Done = task.annex_27_status === 'completed' || meta.step === 'done';

  const generatedAnnexes = [
    task.annex_23_id
      ? {
          id: task.annex_23_id,
          title: 'Anexo 23 · Declaración de conflicto de interés',
          name: `Anexo-23-${task.research_code}.docx`,
        }
      : null,
    task.annex_27_status === 'completed' && task.annex_27_id
      ? {
          id: task.annex_27_id,
          title: 'Anexo 27 · Estratificación de riesgos',
          name: `Anexo-27-${task.research_code}.docx`,
        }
      : null,
  ].filter((item): item is { id: string; title: string; name: string } => Boolean(item));

  const handleDownload = async (url: string, filename: string) => {
    setDocError(null);
    try {
      await storageService.downloadFromApi(url, filename);
    } catch (cause) {
      setDocError((cause as Error).message);
    }
  };

  return (
    <div className="flex flex-col gap-4 min-w-0">
      {/* Encabezado del expediente */}
      <section className="p-5 bg-white border border-slate-200 rounded-xl shadow-xs flex flex-col gap-4">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 mb-1.5">
              <span className="px-2 py-0.5 rounded bg-slate-100 border border-slate-200 text-slate-700 text-[10px] font-extrabold tracking-[0.06em]">
                {task.research_code}
              </span>
              <span className={badgeClass(meta.variant)}>{meta.label}</span>
            </div>
            <h2 className="text-[18px] sm:text-[20px] font-semibold text-slate-900 leading-snug">
              {task.title}
            </h2>
            <p className="mt-1 text-[12px] text-slate-500">
              Investigador: <strong className="text-slate-700 font-medium">{task.researcher_name}</strong> · {task.researcher_email}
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
        </div>

        {/* Stepper visual del proceso */}
        <div
          className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-3 border-t border-slate-200"
          aria-label="Progreso de estratificación"
        >
          <div
            className={cn(
              'flex items-center gap-2.5 px-3 py-2.5 rounded-lg border text-[12px]',
              conflictDone
                ? 'border-emerald-200 bg-emerald-50/70 text-emerald-900'
                : meta.step === 'conflicted'
                  ? 'border-red-200 bg-red-50 text-[#b91c1c]'
                  : meta.step === 'conflict'
                    ? 'border-[#ef3e3a]/50 bg-red-50/50 text-slate-900'
                    : 'border-slate-200 bg-slate-50 text-slate-600',
            )}
          >
            <span
              className={cn(
                'inline-flex items-center justify-center w-6 h-6 rounded-full text-[11px] font-bold shrink-0',
                conflictDone
                  ? 'bg-emerald-600 text-white'
                  : meta.step === 'conflict' || meta.step === 'conflicted'
                    ? 'bg-[#ef3e3a] text-white'
                    : 'bg-slate-200 text-slate-700',
              )}
            >
              {conflictDone ? '✓' : '1'}
            </span>
            <div className="min-w-0">
              <p className="font-semibold truncate">Anexo 23 · Conflicto</p>
              <p className="text-[11px] opacity-80 truncate">
                {conflictDone ? 'Sin conflicto firmado' : meta.step === 'conflicted' ? 'Conflicto declarado' : 'Pendiente de firma'}
              </p>
            </div>
          </div>

          <div
            className={cn(
              'flex items-center gap-2.5 px-3 py-2.5 rounded-lg border text-[12px]',
              annex27Done
                ? 'border-emerald-200 bg-emerald-50/70 text-emerald-900'
                : meta.step === 'stratify'
                  ? 'border-[#ef3e3a]/50 bg-red-50/50 text-slate-900'
                  : 'border-slate-200 bg-slate-50 text-slate-500',
            )}
          >
            <span
              className={cn(
                'inline-flex items-center justify-center w-6 h-6 rounded-full text-[11px] font-bold shrink-0',
                annex27Done
                  ? 'bg-emerald-600 text-white'
                  : meta.step === 'stratify'
                    ? 'bg-[#ef3e3a] text-white'
                    : 'bg-slate-200 text-slate-600',
              )}
            >
              {annex27Done ? '✓' : '2'}
            </span>
            <div className="min-w-0">
              <p className="font-semibold truncate">Anexo 27 · Riesgo</p>
              <p className="text-[11px] opacity-80 truncate">
                {annex27Done ? 'Sin riesgo definido' : meta.step === 'stratify' ? 'Listo para completar' : 'Bloqueado hasta Paso 1'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setTab('annex11')}
            className={cn(
              'flex items-center gap-2.5 px-3 py-2.5 rounded-lg border text-left text-[12px] transition-colors',
              tab === 'annex11'
                ? 'border-[#ef3e3a]/50 bg-red-50/40 text-slate-900'
                : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100',
            )}
          >
            <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-slate-200 text-slate-700 text-[11px] font-bold shrink-0">
              3
            </span>
            <div className="min-w-0">
              <p className="font-semibold truncate">Anexo 11 · Borrador</p>
              <p className="text-[11px] text-slate-500 truncate">Se emite al aprobar</p>
            </div>
          </button>
        </div>

        {/* Pestañas del workspace */}
        <div className="flex flex-wrap gap-1.5 pt-1 border-t border-slate-200" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'workflow'}
            onClick={() => setTab('workflow')}
            className={cn(
              'px-3.5 py-2 rounded-lg text-[12px] font-semibold transition-colors',
              tab === 'workflow'
                ? 'bg-slate-900 text-white'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900',
            )}
          >
            Flujo de estratificación
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'documents'}
            onClick={() => setTab('documents')}
            className={cn(
              'inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-[12px] font-semibold transition-colors',
              tab === 'documents'
                ? 'bg-slate-900 text-white'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900',
            )}
          >
            Documentos y Word
            <span
              className={cn(
                'px-1.5 py-0.5 rounded-full text-[10px] font-bold',
                tab === 'documents' ? 'bg-white/20 text-white' : 'bg-slate-200 text-slate-700',
              )}
            >
              {task.documents.length + generatedAnnexes.length}
            </span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'annex11'}
            onClick={() => setTab('annex11')}
            className={cn(
              'px-3.5 py-2 rounded-lg text-[12px] font-semibold transition-colors',
              tab === 'annex11'
                ? 'bg-slate-900 text-white'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900',
            )}
          >
            Borrador Anexo 11
          </button>
        </div>
      </section>

      {docError && (
        <div className={pageLayout.alertError} role="alert">
          {docError}
        </div>
      )}

      {tab === 'workflow' && (
        <>
          {/* Acceso rápido a documentos del investigador mientras llena formularios */}
          {task.documents.length > 0 && (
            <section
              className="p-4 bg-white border border-slate-200 rounded-xl shadow-xs flex flex-col gap-2.5"
              aria-label="Material de referencia"
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-[12px] font-bold text-slate-800 uppercase tracking-[0.04em]">
                  Documentos del protocolo ({task.documents.length})
                </h3>
                <span className="text-[11px] text-slate-500">
                  Abre cualquier archivo en el visor sin salir de esta pantalla
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {task.documents.map((doc) => {
                  const kind = fileKindLabel(doc.document_name);
                  return (
                    <div
                      key={doc.id}
                      className="flex items-center justify-between gap-2.5 px-3 py-2 rounded-lg border border-slate-200 bg-slate-50/70"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="px-1.5 py-0.5 rounded border border-slate-200 bg-white text-[9px] font-extrabold text-slate-700 shrink-0">
                          {kind}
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
                              subtitle: `Documento del protocolo · ${task.research_code}`,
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
                  );
                })}
              </div>
            </section>
          )}

          {meta.step === 'cancelled' ? (
            <div className="p-5 rounded-xl bg-red-50 border border-red-200 text-[#b91c1c] text-[13px]">
              <strong>Investigación cancelada</strong>
              <p className="mt-1">Esta investigación fue cancelada por administración y no admite más acciones.</p>
            </div>
          ) : meta.step === 'conflicted' ? (
            <div className="p-5 rounded-xl bg-red-50 border border-red-200 text-[#b91c1c] text-[13px]">
              <strong>Conflicto de interés registrado</strong>
              <p className="mt-1">Declaraste un conflicto de interés en el Anexo 23. La investigación está esperando reasignación por administración.</p>
            </div>
          ) : meta.step === 'conflict' ? (
            <ConflictForm task={task} onSaved={onSaved} />
          ) : meta.step === 'stratify' ? (
            <Annex27Form task={task} onSaved={onSaved} />
          ) : (
            <div className="flex flex-col gap-4">
              <section className="p-5 sm:p-6 rounded-xl bg-white border border-emerald-200 shadow-xs flex flex-col gap-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <span className={badgeClass('success')}>Estratificación completada</span>
                    <h3 className="mt-2 text-[17px] font-semibold text-slate-900">
                      Resultado: Investigación sin riesgo
                    </h3>
                    <p className="mt-1 text-[12px] text-slate-600">
                      El Anexo 27 fue registrado y el expediente pasó a la etapa de Calificación ética.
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
                    <span className="text-[10px] font-bold uppercase tracking-[0.05em] text-slate-500">Tipo de estudio</span>
                    <p className="mt-1 font-semibold text-slate-900">
                      {task.annex_27_data?.researchType || 'Investigación sin riesgo'}
                    </p>
                  </div>
                  <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                    <span className="text-[10px] font-bold uppercase tracking-[0.05em] text-slate-500">Lugar</span>
                    <p className="mt-1 font-semibold text-slate-900">
                      {task.annex_27_data?.location || 'No especificado'}
                    </p>
                  </div>
                  <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                    <span className="text-[10px] font-bold uppercase tracking-[0.05em] text-slate-500">Documentos Word</span>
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

              {editingAnnex27 && <Annex27Form task={task} onSaved={onSaved} />}
            </div>
          )}
        </>
      )}

      {tab === 'documents' && (
        <div className="grid grid-cols-1 gap-4">
          <section className="p-5 bg-white border border-slate-200 rounded-xl shadow-xs flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-[15px] font-semibold text-slate-900">
                  Documentos enviados por el investigador
                </h3>
                <p className="text-[12px] text-slate-500">
                  Visualiza en línea o descarga los archivos del protocolo original.
                </p>
              </div>
              <span className={badgeClass('neutral')}>{task.documents.length} archivo(s)</span>
            </div>

            {task.documents.length === 0 ? (
              <p className="text-[13px] text-slate-500 py-2">No hay archivos adjuntos.</p>
            ) : (
              <ul className="flex flex-col gap-2 list-none m-0 p-0">
                {task.documents.map((doc) => {
                  const kind = fileKindLabel(doc.document_name);
                  return (
                    <li
                      key={doc.id}
                      className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3 rounded-lg border border-slate-200 bg-slate-50/70"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span className="px-2 py-1 rounded border border-slate-200 bg-white text-[10px] font-extrabold text-slate-700 shrink-0">
                          {kind}
                        </span>
                        <div className="min-w-0">
                          <p className="text-[13px] font-semibold text-slate-900 truncate">{doc.document_name}</p>
                          <p className="text-[11px] text-slate-500">
                            {(Number(doc.size_bytes) / 1024 / 1024).toFixed(2)} MB
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          className={btnClass('outline', 'min-h-[30px]')}
                          type="button"
                          onClick={() =>
                            onOpenDocument({
                              url: storageService.getResearchDocumentRawUrl(doc.id),
                              downloadUrl: storageService.getResearchDocumentRawUrl(doc.id, true),
                              name: doc.document_name,
                              subtitle: `Documento del protocolo · ${task.research_code}`,
                            })
                          }
                        >
                          Visualizar
                        </button>
                        <button
                          className={btnClass('primary', 'min-h-[30px]')}
                          type="button"
                          onClick={() =>
                            void handleDownload(
                              storageService.getResearchDocumentRawUrl(doc.id, true),
                              doc.document_name,
                            )
                          }
                        >
                          Descargar
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <section className="p-5 bg-white border border-slate-200 rounded-xl shadow-xs flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-[15px] font-semibold text-slate-900">
                  Documentos Word generados (Anexos)
                </h3>
                <p className="text-[12px] text-slate-500">
                  Se generan automáticamente al firmar el Anexo 23 o completar el Anexo 27.
                </p>
              </div>
              <span className={badgeClass(generatedAnnexes.length > 0 ? 'success' : 'neutral')}>
                {generatedAnnexes.length} emitido(s)
              </span>
            </div>

            {generatedAnnexes.length === 0 ? (
              <p className="text-[13px] text-slate-500 py-2">
                Todavía no hay anexos generados. Completa el Paso 1 (Anexo 23) para emitir el primer documento.
              </p>
            ) : (
              <ul className="flex flex-col gap-2 list-none m-0 p-0">
                {generatedAnnexes.map((annex) => (
                  <li
                    key={annex.id}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3 rounded-lg border border-red-200 bg-red-50/40"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="px-2 py-1 rounded border border-indigo-200 bg-indigo-50 text-[10px] font-extrabold text-indigo-700 shrink-0">
                        DOCX
                      </span>
                      <div className="min-w-0">
                        <p className="text-[13px] font-semibold text-slate-900 truncate">{annex.title}</p>
                        <p className="text-[11px] text-slate-500 truncate">{annex.name}</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        className={btnClass('outline', 'min-h-[30px]')}
                        type="button"
                        onClick={() =>
                          onOpenDocument({
                            url: workflowService.getAnnexDocumentRawUrl(annex.id),
                            downloadUrl: workflowService.getAnnexDocumentRawUrl(annex.id, true),
                            name: annex.name,
                            subtitle: annex.title,
                          })
                        }
                      >
                        Visualizar
                      </button>
                      <button
                        className={btnClass('primary', 'min-h-[30px]')}
                        type="button"
                        onClick={() =>
                          void handleDownload(
                            workflowService.getAnnexDocumentRawUrl(annex.id, true),
                            annex.name,
                          )
                        }
                      >
                        Descargar
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}

      {tab === 'annex11' && <Annex11Form task={task} onSaved={onSaved} />}
    </div>
  );
}

export function StratificationDashboard() {
  const [tasks, setTasks] = useState<StratificationTask[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<FilterMode>('all');
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [viewingDoc, setViewingDoc] = useState<ViewingDocument | null>(null);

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

  const counts = useMemo(() => {
    const completed = tasks.filter((t) => t.classification_status === 'classified').length;
    const pending = tasks.filter(
      (t) => !['classified', 'cancelled'].includes(t.classification_status) && t.has_conflict !== true,
    ).length;
    return { all: tasks.length, pending, completed };
  }, [tasks]);

  const filteredTasks = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tasks.filter((task) => {
      const isCompleted = task.classification_status === 'classified';
      const isPending = !['classified', 'cancelled'].includes(task.classification_status) && task.has_conflict !== true;
      if (filter === 'pending' && !isPending) return false;
      if (filter === 'completed' && !isCompleted) return false;
      if (!q) return true;
      return `${task.research_code} ${task.title} ${task.researcher_name} ${task.researcher_email}`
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
          <span className={pageLayout.kicker}>ESPACIO CEISH</span>
          <h1 className={pageLayout.title}>Anexos y estratificación</h1>
          <p className={pageLayout.subtitle}>
            {counts.pending} investigaciones por estratificar · {counts.completed} clasificadas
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
            <span>Cargando investigaciones asignadas...</span>
          </div>
        ) : tasks.length === 0 ? (
          <div className={pageLayout.emptyState}>
            <p className={pageLayout.emptyTitle}>No tienes investigaciones asignadas</p>
            <p className={pageLayout.emptyDesc}>
              Las nuevas investigaciones asignadas por el sistema aparecerán aquí automáticamente.
            </p>
          </div>
        ) : (
          <>
            {/* Barra de filtros y búsqueda */}
            <div className="flex flex-wrap items-center justify-between gap-3 p-3 bg-white border border-slate-200 rounded-xl shadow-xs">
              <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filtrar investigaciones">
                {(
                  [
                    { key: 'all', label: `Todas (${counts.all})` },
                    { key: 'pending', label: `Pendientes (${counts.pending})` },
                    { key: 'completed', label: `Completadas (${counts.completed})` },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => setFilter(item.key)}
                    className={cn(
                      'px-3 py-1.5 rounded-lg text-[12px] font-semibold transition-colors',
                      filter === item.key
                        ? 'bg-[#ef3e3a] text-white shadow-xs'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200 hover:text-slate-900',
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
                placeholder="Buscar por código, título o investigador..."
                className="w-full sm:w-[290px] h-9 px-3 border border-slate-300 rounded-lg bg-slate-50 text-[12.5px] text-slate-900 outline-none focus:bg-white focus:border-[#ef3e3a] focus:ring-2 focus:ring-[#ef3e3a]/15 placeholder:text-slate-400"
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
                {/* Bandeja izquierda */}
                <aside className="flex flex-col gap-2.5 lg:sticky lg:top-4" aria-label="Listado de investigaciones">
                  {filteredTasks.map((task) => {
                    const meta = taskStageMeta(task);
                    const active = selectedTask?.id === task.id;
                    return (
                      <button
                        key={task.id}
                        type="button"
                        onClick={() => setSelectedId(task.id)}
                        className={cn(
                          'w-full text-left p-4 rounded-xl border transition-all flex flex-col gap-2',
                          active
                            ? 'bg-white border-[#ef3e3a] ring-2 ring-[#ef3e3a]/15 shadow-sm'
                            : 'bg-white border-slate-200 hover:border-slate-300 hover:shadow-xs',
                        )}
                      >
                        <div className="flex items-center justify-between gap-2 w-full">
                          <span className="text-[10px] font-extrabold tracking-[0.06em] text-slate-500 uppercase">
                            {task.research_code}
                          </span>
                          <span className={badgeClass(meta.variant)}>{meta.label}</span>
                        </div>
                        <p className="text-[13.5px] font-semibold text-slate-900 line-clamp-2 leading-snug">
                          {task.title}
                        </p>
                        <p className="text-[11.5px] text-slate-500 truncate">{task.researcher_name}</p>
                        <div className="flex items-center gap-1.5 pt-1">
                          <span
                            className={cn(
                              'h-1.5 flex-1 rounded-full',
                              task.has_conflict === false
                                ? 'bg-emerald-500'
                                : task.has_conflict === true
                                  ? 'bg-[#ef3e3a]'
                                  : 'bg-amber-400',
                            )}
                            title="Estado Anexo 23"
                          />
                          <span
                            className={cn(
                              'h-1.5 flex-1 rounded-full',
                              task.annex_27_status === 'completed' || task.classification_status === 'classified'
                                ? 'bg-emerald-500'
                                : task.has_conflict === false
                                  ? 'bg-amber-400'
                                  : 'bg-slate-200',
                            )}
                            title="Estado Anexo 27"
                          />
                        </div>
                      </button>
                    );
                  })}
                </aside>

                {/* Espacio de trabajo derecho */}
                {selectedTask && (
                  <StratificationWorkspace
                    key={selectedTask.id}
                    task={selectedTask}
                    onSaved={reload}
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
