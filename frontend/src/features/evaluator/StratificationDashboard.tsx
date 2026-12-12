import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  RISK_CATEGORY_LABELS,
  workflowService,
  type StratificationTask,
} from '../../services/workflowService';
import { storageService } from '../../services/storage';
import { DocumentModal } from '../../shared/components/DocumentModal';
import { badgeClass, btnClass, pageLayout, spinnerClass } from '../../shared/components/common/ui';
import { cn } from '../../utils/cn';
import {
  AgreementForm,
  Annex27Form,
  ConflictForm,
  PeerWaitingNotice,
} from './components/stratification/StratificationForms';

type FilterMode = 'all' | 'pending' | 'waiting' | 'completed';
type WorkspaceTab = 'workflow' | 'documents' | 'history';

interface ViewingDocument {
  url: string;
  downloadUrl: string;
  name: string;
  subtitle?: string;
}

/** Etapas en las que la acción corresponde a este miembro CEISH. */
const ACTIONABLE_STAGES = new Set<StratificationTask['stage']>([
  'conflict',
  'stratify',
  'agreement',
]);

const WAITING_STAGES = new Set<StratificationTask['stage']>([
  'waiting-peer-conflict',
  'waiting-stratification',
  'waiting-agreement',
]);

function taskStageMeta(task: StratificationTask): {
  label: string;
  variant: 'success' | 'warning' | 'danger' | 'info' | 'neutral';
} {
  switch (task.stage) {
    case 'cancelled':
      return { label: 'Cancelada', variant: 'danger' };
    case 'withdrawn':
      return { label: 'Segundo dictamen ya no necesario', variant: 'neutral' };
    case 'done': {
      const riskLabel = task.final_risk_level
        ? RISK_CATEGORY_LABELS[task.final_risk_level]
        : 'Riesgo definido';
      return { label: `${riskLabel} · Completada`, variant: 'success' };
    }
    case 'conflicted':
      return { label: 'Conflicto declarado', variant: 'danger' };
    case 'conflict':
      return {
        label: task.conflict_round > 1 ? `Anexo 23 · Ronda ${task.conflict_round}` : 'Paso 1 · Anexo 23',
        variant: 'warning',
      };
    case 'stratify':
      return { label: 'Paso 2 · Anexo 27', variant: 'warning' };
    case 'agreement':
      return { label: 'Paso 3 · Revisar Anexo 27', variant: 'warning' };
    case 'waiting-peer-conflict':
      return { label: 'Esperando el Anexo 23 del otro miembro', variant: 'info' };
    case 'waiting-stratification':
      return { label: 'Esperando el Anexo 27 del miembro original', variant: 'info' };
    case 'waiting-agreement':
      return { label: 'Esperando el consenso del miembro agregado', variant: 'info' };
    default:
      return { label: 'En proceso', variant: 'neutral' };
  }
}

function stepState(
  task: StratificationTask,
  step: 1 | 2 | 3,
): 'done' | 'active' | 'blocked' | 'failed' {
  const conflictCleared = task.has_conflict === false;
  const stratified = task.annex_27_status === 'completed' || task.stage === 'done';

  if (step === 1) {
    if (task.stage === 'conflicted') return 'failed';
    if (conflictCleared) return 'done';
    return task.stage === 'conflict' ? 'active' : 'blocked';
  }
  if (step === 2) {
    if (task.stage === 'done' || stratified) return 'done';
    if (task.stage === 'stratify') return 'active';
    return 'blocked';
  }
  if (task.stage === 'done') return 'done';
  if (task.stage === 'agreement') return 'active';
  if (task.agreement === 'disagree' || task.peer?.agreement === 'disagree') return 'failed';
  return 'blocked';
}

const STEP_SHELL = {
  done: 'border-emerald-200 bg-emerald-50/70 text-emerald-900',
  active: 'border-[#ef3e3a]/50 bg-red-50/50 text-slate-900',
  failed: 'border-red-200 bg-red-50 text-[#b91c1c]',
  blocked: 'border-slate-200 bg-slate-50 text-slate-500',
} as const;

const STEP_BADGE = {
  done: 'bg-emerald-600 text-white',
  active: 'bg-[#ef3e3a] text-white',
  failed: 'bg-[#ef3e3a] text-white',
  blocked: 'bg-slate-200 text-slate-600',
} as const;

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
  onStale,
  onOpenDocument,
}: {
  task: StratificationTask;
  onSaved: () => Promise<void>;
  onStale: (message: string) => void;
  onOpenDocument: (doc: ViewingDocument) => void;
}) {
  const [tab, setTab] = useState<WorkspaceTab>('workflow');
  const [editingAnnex27, setEditingAnnex27] = useState(false);
  const [docError, setDocError] = useState<string | null>(null);

  const meta = taskStageMeta(task);
  const hasConsensusStep = Boolean(task.peer) || task.round_number === 2;

  const generatedAnnexes = [
    ...task.annex_23_history.map((item) => ({
      id: item.id,
      title: `Anexo 23 · ${item.member_name}${item.has_conflict ? ' (con conflicto)' : ' (sin conflicto)'}`,
      name: `Anexo-23-${task.research_code}.docx`,
    })),
    ...task.annex_27_history.map((item, index) => ({
      id: item.id,
      title: `Anexo 27 · Estratificación ${index + 1}${item.status === 'voided' ? ' (anulada)' : ''}`,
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
      detail:
        item.status === 'voided'
          ? item.superseded_reason === 'second-stratifier-disagreement'
            ? 'Anulado: el miembro agregado estuvo en desacuerdo'
            : 'Anulado: el estratificador fue reemplazado por conflicto'
          : 'Estratificación vigente',
      tone: item.status === 'voided' ? ('neutral' as const) : ('success' as const),
      annexId: item.id,
    })),
    ...(task.agreement && task.agreement_at
      ? [
          {
            id: 'own-agreement',
            at: task.agreement_at,
            label: 'Consenso de estratificación',
            detail:
              task.agreement === 'agree'
                ? 'Registraste tu acuerdo con la estratificación'
                : 'Registraste tu desacuerdo con la estratificación',
            tone: task.agreement === 'agree' ? ('success' as const) : ('danger' as const),
            annexId: null as string | null,
          },
        ]
      : []),
  ].sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime());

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
      <section className="p-5 bg-white border border-black/10 rounded-xl flex flex-col gap-4">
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
          className={cn(
            'grid grid-cols-1 gap-2.5 pt-3 border-t border-slate-200',
            hasConsensusStep ? 'sm:grid-cols-3' : 'sm:grid-cols-2',
          )}
          aria-label="Progreso de estratificación"
        >
          {(
            [
              {
                step: 1 as const,
                title: 'Anexo 23 · Conflicto',
                detail: {
                  done: `Sin conflicto firmado${task.conflict_round > 1 ? ` (ronda ${task.conflict_round})` : ''}`,
                  active: task.conflict_round > 1 ? `Pendiente · ronda ${task.conflict_round}` : 'Pendiente de firma',
                  failed: 'Conflicto declarado',
                  blocked: 'Pendiente de firma',
                },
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
                  blocked: task.round_number === 2 ? 'Lo emite el miembro original' : 'Bloqueado hasta el Paso 1',
                },
              },
              {
                step: 3 as const,
                title: 'Consenso · Dos estratificadores',
                detail: {
                  done: 'Los dos miembros coincidieron',
                  active: 'Debes aceptar o rechazar el Anexo 27',
                  failed: 'En desacuerdo: se re-estratifica',
                  blocked: 'Pendiente del Anexo 27',
                },
              },
            ] as const
          )
            .filter((item) => item.step !== 3 || hasConsensusStep)
            .map((item) => {
              const state = stepState(task, item.step);
              return (
                <div
                  key={item.step}
                  className={cn(
                    'flex items-center gap-2.5 px-3 py-2.5 rounded-lg border text-[12px]',
                    STEP_SHELL[state],
                  )}
                >
                  <span
                    className={cn(
                      'inline-flex items-center justify-center w-6 h-6 rounded-full text-[11px] font-bold shrink-0',
                      STEP_BADGE[state],
                    )}
                  >
                    {state === 'done' ? '✓' : state === 'failed' ? '!' : item.step}
                  </span>
                  <div className="min-w-0">
                    <p className="font-semibold truncate">{item.title}</p>
                    <p className="text-[11px] opacity-80 truncate">{item.detail[state]}</p>
                  </div>
                </div>
              );
            })}
        </div>

        {task.peer && (
          <div className="flex flex-wrap items-center gap-2 px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 text-[11.5px] text-slate-600">
            <span className="font-bold  tracking-[0.05em] text-[10px] text-slate-500">
              Estratificadores
            </span>
            <span>
              Tú ({task.round_number === 1 ? 'original' : 'agregado'}) ·{' '}
              <strong className="font-medium text-slate-800">{task.peer.name}</strong> (
              {task.peer.round_number === 1 ? 'original' : 'agregado'})
            </span>
          </div>
        )}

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
            aria-selected={tab === 'history'}
            onClick={() => setTab('history')}
            className={cn(
              'inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-[12px] font-semibold transition-colors',
              tab === 'history'
                ? 'bg-slate-900 text-white'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900',
            )}
          >
            Historial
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

      {tab === 'workflow' && (
        <>
          {/* Acceso rápido a documentos del investigador mientras llena formularios */}
          {task.documents.length > 0 && (
            <section
              className="p-4 bg-white border border-black/10 rounded-xl flex flex-col gap-2.5"
              aria-label="Material de referencia"
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-[12px] font-bold text-slate-800  tracking-[0.04em]">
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

          {task.stage === 'cancelled' ? (
            <div className="p-5 rounded-xl bg-red-50 border border-red-200 text-[#b91c1c] text-[13px]">
              <strong>Investigación cancelada</strong>
              <p className="mt-1">Esta investigación fue cancelada por administración y no admite más acciones.</p>
            </div>
          ) : task.stage === 'withdrawn' ? (
            <div className="p-5 rounded-xl bg-slate-50 border border-slate-200 text-slate-700 text-[13px]">
              <strong>Segundo dictamen ya no necesario</strong>
              <p className="mt-1">
                La estratificación cambió y esta investigación dejó de requerir un segundo estratificador. Tu
                documentación firmada queda en el historial del expediente.
              </p>
            </div>
          ) : task.stage === 'conflicted' ? (
            <div className="p-5 rounded-xl bg-red-50 border border-red-200 text-[#b91c1c] text-[13px]">
              <strong>Conflicto de interés registrado</strong>
              <p className="mt-1">Declaraste un conflicto de interés en el Anexo 23. La investigación está esperando reasignación por administración.</p>
            </div>
          ) : task.stage === 'conflict' ? (
            <ConflictForm task={task} onSaved={onSaved} onStale={onStale} />
          ) : WAITING_STAGES.has(task.stage) ? (
            <PeerWaitingNotice task={task} />
          ) : task.stage === 'agreement' ? (
            <AgreementForm task={task} onSaved={onSaved} onStale={onStale} />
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
                      {task.peer
                        ? `El Anexo 27 quedó consensuado con ${task.peer.name} y el expediente pasó a evaluación con los dos miembros.`
                        : 'El Anexo 27 fue registrado y el expediente pasó a la etapa de Calificación ética.'}
                    </p>
                  </div>
                  {/* La edición solo aplica al flujo de un estratificador: con dos
                      miembros el Anexo 27 ya quedó consensuado. */}
                  {!task.peer && task.round_number === 1 && (
                    <button
                      type="button"
                      className={btnClass('outline')}
                      onClick={() => setEditingAnnex27((value) => !value)}
                    >
                      {editingAnnex27 ? 'Ocultar edición del Anexo 27' : 'Editar Anexo 27'}
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-3 border-t border-slate-200 text-[12px]">
                  <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                    <span className="text-[10px] font-bold  tracking-[0.05em] text-slate-500">Tipo de estudio</span>
                    <p className="mt-1 font-semibold text-slate-900">
                      {task.annex_27_data?.researchType || 'No registrado'}
                    </p>
                  </div>
                  <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                    <span className="text-[10px] font-bold  tracking-[0.05em] text-slate-500">Lugar</span>
                    <p className="mt-1 font-semibold text-slate-900">
                      {task.annex_27_data?.location || 'No especificado'}
                    </p>
                  </div>
                  <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                    <span className="text-[10px] font-bold  tracking-[0.05em] text-slate-500">Documentos Word</span>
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
        </>
      )}

      {tab === 'documents' && (
        <div className="grid grid-cols-1 gap-4">
          <section className="p-5 bg-white border border-black/10 rounded-xl flex flex-col gap-3">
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

          <section className="p-5 bg-white border border-black/10 rounded-xl flex flex-col gap-3">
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

      {tab === 'history' && (
        <section className="p-5 bg-white border border-black/10 rounded-xl flex flex-col gap-3.5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-[15px] font-semibold text-slate-900">
                Historial de estratificación
              </h3>
              <p className="text-[12px] text-slate-500">
                Cada declaración de conflicto, estratificación y consenso queda con su fecha y hora.
              </p>
            </div>
            <span className={badgeClass('neutral')}>{timeline.length} registro(s)</span>
          </div>

          {timeline.length === 0 ? (
            <p className="text-[13px] text-slate-500 py-3">
              Todavía no hay movimientos registrados en este expediente.
            </p>
          ) : (
            <ol className="flex flex-col gap-0 list-none m-0 p-0">
              {timeline.map((item, index) => (
                <li key={item.id} className="flex gap-3">
                  <div className="flex flex-col items-center shrink-0">
                    <span
                      className={cn(
                        'mt-1.5 w-2.5 h-2.5 rounded-full',
                        item.tone === 'success'
                          ? 'bg-emerald-500'
                          : item.tone === 'danger'
                            ? 'bg-[#ef3e3a]'
                            : 'bg-slate-300',
                      )}
                    />
                    {index < timeline.length - 1 && <span className="flex-1 w-px bg-slate-200" />}
                  </div>
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 flex-1 pb-4">
                    <div className="min-w-0">
                      <strong className="block text-[13px] text-slate-900">{item.label}</strong>
                      <span className="block text-[11.5px] text-slate-500">
                        {item.detail} · {new Date(item.at).toLocaleString('es-EC')}
                      </span>
                    </div>
                    {item.annexId && (
                      <button
                        type="button"
                        className={btnClass('outline', 'min-h-[28px] px-2.5 py-1 text-[11.5px] shrink-0')}
                        onClick={() =>
                          onOpenDocument({
                            url: workflowService.getAnnexDocumentRawUrl(item.annexId!),
                            downloadUrl: workflowService.getAnnexDocumentRawUrl(item.annexId!, true),
                            name: `${item.label}.docx`,
                            subtitle: `${item.detail} · ${task.research_code}`,
                          })
                        }
                      >
                        Visualizar
                      </button>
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

export function StratificationDashboard() {
  const [tasks, setTasks] = useState<StratificationTask[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<FilterMode>('all');
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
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
      waiting: tasks.filter((t) => WAITING_STAGES.has(t.stage)).length,
      completed: tasks.filter((t) => t.stage === 'done').length,
    }),
    [tasks],
  );

  const filteredTasks = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tasks.filter((task) => {
      if (filter === 'pending' && !ACTIONABLE_STAGES.has(task.stage)) return false;
      if (filter === 'waiting' && !WAITING_STAGES.has(task.stage)) return false;
      if (filter === 'completed' && task.stage !== 'done') return false;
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
          <span className={pageLayout.kicker}>Espacio CEISH</span>
          <h1 className={pageLayout.title}>Anexos y estratificación</h1>
          <p className={pageLayout.subtitle}>
            {counts.pending} esperan tu acción · {counts.waiting} en espera del otro miembro · {counts.completed} clasificadas
          </p>
        </div>
      </div>

      <div className={pageLayout.body}>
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
        ) : (
          <>
            {/* Barra de filtros y búsqueda */}
            <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-black/10">
              <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filtrar investigaciones">
                {(
                  [
                    { key: 'all', label: `Todas (${counts.all})` },
                    { key: 'pending', label: `Mi turno (${counts.pending})` },
                    { key: 'waiting', label: `En espera (${counts.waiting})` },
                    { key: 'completed', label: `Completadas (${counts.completed})` },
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
                placeholder="Buscar por código, título o investigador..."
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
                {/* Bandeja izquierda */}
                <aside className="flex flex-col gap-2.5 lg:sticky lg:top-4" aria-label="Listado de investigaciones">
                  {filteredTasks.map((task, taskIndex) => {
                    const meta = taskStageMeta(task);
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
                        <div className="flex w-full min-w-0 flex-wrap items-start justify-between gap-x-2 gap-y-1">
                          <span className="shrink-0 font-mono text-[12px] font-medium text-slate-600">
                            {task.research_code}
                          </span>
                          <span className={badgeClass(meta.variant, 'max-w-full whitespace-normal break-words text-left leading-tight')}>
                            {meta.label}
                          </span>
                        </div>
                        <p className="text-[13.5px] font-semibold text-slate-900 line-clamp-2 leading-snug">
                          {task.title}
                        </p>
                        <p className="text-[11.5px] text-slate-500 truncate">{task.researcher_name}</p>
                        <div className="flex items-center gap-1.5 pt-1">
                          {([1, 2, 3] as const)
                            .filter((step) => step !== 3 || Boolean(task.peer) || task.round_number === 2)
                            .map((step) => {
                              const state = stepState(task, step);
                              return (
                                <span
                                  key={step}
                                  className={cn(
                                    'grow-x h-[3px] flex-1 rounded-full',
                                    state === 'done'
                                      ? 'bg-slate-900'
                                      : state === 'active'
                                        ? 'bg-[#ef3e3a]'
                                        : state === 'failed'
                                          ? 'bg-[#b91c1c]/45'
                                          : 'bg-black/10',
                                  )}
                                  style={{ '--i': step } as React.CSSProperties}
                                  title={`Paso ${step}`}
                                />
                              );
                            })}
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
                    onStale={setStaleNotice}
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
