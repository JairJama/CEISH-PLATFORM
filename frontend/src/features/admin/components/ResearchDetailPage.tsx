import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  workflowService,
  type AdminResearchDetail,
  type CommitteeDistribution,
  type ResearchHistoryEvent,
} from '../../../services/workflowService';
import { storageService } from '../../../services/storage';
import { DocumentModal } from '../../../shared/components/DocumentModal';
import { QuestionnaireReview, type QuestionnaireViewMode } from '../../../shared/components/QuestionnaireReview';
import { FileTypeIcon } from '../../../shared/components/common/FileTypeIcon';
import { btnClass, pageLayout, spinnerClass } from '../../../shared/components/common/ui';
import { isQuestionnaireConflictedMember } from '../../../shared/questionnaire';
import { cn } from '../../../utils/cn';
import { consentService } from '../../../services/consents';
import { RISK_META, STAGE_META, ROLE_TONE, cycleSummary, formatDate, initials } from '../adminUi';

type ViewingDoc = { url: string; downloadUrl: string; name: string; subtitle?: string };
type Member = CommitteeDistribution['members'][number];

const CLOSED_QUALIFICATION = ['approved', 'cancelled', 'expired'];

function formatSize(bytes: number) {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toLocaleString('es-EC', { maximumFractionDigits: 1 })} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function DownloadIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path d="M8 2.5v8M4.5 7.5L8 11l3.5-3.5M3 13.5h10" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function DocumentRow({ name, meta, onView, onDownload }: {
  name: string;
  meta: string;
  onView: () => void;
  onDownload: () => void;
}) {
  return (
    <li className="flex flex-wrap items-center gap-3.5 rounded-xl border border-slate-200 px-3.5 py-3 hover:border-slate-300 hover:bg-slate-50/60 sm:flex-nowrap">
      <FileTypeIcon name={name} />
      <div className="min-w-0 flex-1">
        <p className="wrap-anywhere text-[13px] font-medium text-slate-900">{name}</p>
        <p className="mt-0.5 text-xs text-slate-600">{meta}</p>
      </div>
      <div className="flex shrink-0 gap-2">
        <button type="button" className={btnClass('outline')} onClick={onView}>Visualizar</button>
        <button type="button" className={btnClass('outline', 'px-2.5')} aria-label={`Descargar ${name}`} onClick={onDownload}>
          <DownloadIcon />
        </button>
      </div>
    </li>
  );
}

function Step({ number, title, detail, state }: {
  number: number;
  title: string;
  detail: string;
  state: 'done' | 'current' | 'pending' | 'closed';
}) {
  const label = { done: 'Completado', current: 'En curso', pending: 'Pendiente', closed: 'Cerrado' }[state];
  return (
    <li className="flex min-w-0 gap-3.5">
      <span aria-hidden="true" className={cn('flex size-9 shrink-0 items-center justify-center rounded-full text-sm font-bold',
        state === 'done' && 'bg-emerald-500 text-white',
        state === 'current' && 'border-2 border-brand bg-white text-[#c62828] shadow-[0_0_0_4px_#fee2e2]',
        state === 'pending' && 'bg-slate-100 text-slate-600',
        state === 'closed' && 'bg-slate-200 text-slate-600')}>
        {state === 'done' ? (
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none"><path d="M3.5 8.5l3 3 6-6.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
        ) : number}
      </span>
      <div className="flex min-w-0 flex-col gap-0.5">
        <p className={cn('text-xs font-medium',
          state === 'done' && 'text-emerald-800',
          state === 'current' && 'font-semibold text-[#c62828]',
          (state === 'pending' || state === 'closed') && 'text-slate-600')}>
          Paso {number} · {label}
        </p>
        <p className={cn('text-[15px] font-semibold', state === 'pending' ? 'text-slate-600' : 'text-slate-900')}>{title}</p>
        <p className="text-xs leading-snug text-slate-600">{detail}</p>
      </div>
    </li>
  );
}

function QuestionnaireDrawer({ research, onClose }: { research: AdminResearchDetail; onClose: () => void }) {
  const [mode, setMode] = useState<QuestionnaireViewMode>('answers');
  const closeButton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    closeButton.current?.focus();
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previousOverflow;
      previous?.focus();
    };
  }, []);

  return (
    <div className="fixed inset-0 z-[100] flex justify-end bg-slate-900/45 animate-fade" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="questionnaire-drawer-title"
        className="flex h-full w-full max-w-[680px] flex-col bg-white shadow-[-8px_0_32px_rgba(0,0,0,0.15)]"
        onClick={(event) => event.stopPropagation()}
        onKeyDown={(event) => { if (event.key === 'Escape') onClose(); }}
      >
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-6 py-5">
          <div className="min-w-0">
            <p className="text-xs text-slate-600">{research.research_code} · {research.researcher.name}</p>
            <h2 id="questionnaire-drawer-title" className="mt-1 text-xl font-semibold text-slate-900">Cuestionario de registro</h2>
          </div>
          <button ref={closeButton} type="button" aria-label="Cerrar cuestionario" className={btnClass('outline', 'size-10 px-0 text-lg')} onClick={onClose}>
            ×
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">
          <QuestionnaireReview answers={research.questionnaire} mode={mode} onModeChange={setMode} />
        </div>
      </div>
    </div>
  );
}

function ResponsibleCard({ research, members, onChanged }: {
  research: AdminResearchDetail;
  members: Member[];
  onChanged: (message: string) => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const [pick, setPick] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const responsible = research.qualifier ?? research.stratifier;
  const canReassignStratifier = research.classification_status === 'awaiting-first' && !!research.stratifier && !research.stratifier.decided_at;
  const canReassignQualifier = research.classification_status === 'classified' && (!research.qualifier || !CLOSED_QUALIFICATION.includes(research.qualifier.status));
  const canReassign = canReassignStratifier || canReassignQualifier;
  const candidates = members
    .filter((member) => member.id !== responsible?.id && (canReassignStratifier || (!!member.committeeProfile && member.id !== research.stratifier?.id)))
    .map((member) => ({
      ...member,
      load: member.stratification.length + member.evaluation.length,
      identityConflict: !!member.committeeIdentity && [research.researcher.id, ...research.collaborators.map((person) => person.user_id)].includes(member.committeeIdentity.researcherUserId),
      blocked: (!!member.committeeIdentity && [research.researcher.id, ...research.collaborators.map((person) => person.user_id)].includes(member.committeeIdentity.researcherUserId)) || (research.questionnaire ? isQuestionnaireConflictedMember(member.name, research.questionnaire) : false),
    }));
  const eligible = candidates.filter((member) => !member.blocked);
  const minLoad = eligible.length ? Math.min(...eligible.map((member) => member.load)) : 0;
  const target = eligible.find((member) => member.id === pick);
  const scale = Math.max(5, ...candidates.map((member) => member.load));

  const confirm = async () => {
    if (!target) return;
    setSaving(true);
    setError('');
    try {
      const result = canReassignStratifier
        ? await workflowService.reassignStratifier(research.submission_id, target.id)
        : await workflowService.reassignQualifier(research.submission_id, target.id);
      setOpen(false);
      setPick(null);
      await onChanged(`${result.message}: ${target.name}.`);
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const stratified = research.stratifier?.decided_at;
  return (
    <section aria-labelledby="responsible-title" className={cn('overflow-hidden rounded-2xl bg-white transition-shadow',
      open ? 'border-2 border-brand shadow-[0_8px_24px_rgba(239,62,58,0.15)]' : 'border border-slate-200')}>
      <div className="flex flex-col gap-3.5 p-5">
        <div className="flex items-center justify-between gap-3">
          <h2 id="responsible-title" className="text-sm font-semibold text-slate-900">Responsable CEISH</h2>
          <span className="text-[11px] text-slate-600">Estratificación y evaluación</span>
        </div>
        {responsible ? (
          <div className="flex items-center gap-3.5">
            <span aria-hidden="true" className={cn('flex size-13 shrink-0 items-center justify-center rounded-full text-lg font-semibold', ROLE_TONE.evaluator)}>
              {initials(responsible.name)}
            </span>
            <div className="min-w-0">
              <p className="wrap-anywhere text-base font-semibold text-slate-900">{responsible.name}</p>
              <p className="wrap-anywhere text-xs text-slate-600">{responsible.email}</p>
            </div>
          </div>
        ) : (
          <p className="rounded-xl border border-dashed border-red-300 bg-red-50 px-3 py-3 text-[13px] text-red-900">
            Sin responsable: no había un miembro CEISH elegible al registrar la investigación.
          </p>
        )}
        {research.stratifier && research.qualifier && research.stratifier.id !== research.qualifier.id && (
          <p className="text-xs text-slate-600">Estratificador: {research.stratifier.name} · Consultor: {research.qualifier.name}</p>
        )}
        {research.classification_status === 'classified' && !research.qualifier && (
          <p className="rounded-xl bg-amber-50 px-3 py-2.5 text-sm text-amber-900">Pendiente de asignar consultor externo.</p>
        )}
        {research.stratifier && (
          <dl className="grid grid-cols-2 gap-2">
            <div className={cn('rounded-xl px-3 py-2.5', stratified ? 'bg-emerald-50 text-emerald-900' : 'bg-indigo-50 text-indigo-900')}>
              <dt className="text-[11px]">Estratificación</dt>
              <dd className="mt-0.5 text-[13px] font-semibold">{stratified ? `${formatDate(stratified)} · Anexo 27` : 'En curso'}</dd>
            </div>
            <div className={cn('rounded-xl px-3 py-2.5', research.stage === 'evaluation' ? 'bg-amber-50 text-amber-900' : 'bg-slate-50 text-slate-700')}>
              <dt className="text-[11px]">Evaluación</dt>
              <dd className="mt-0.5 text-[13px] font-semibold">
                {research.qualifier && research.stage === 'evaluation' ? `En curso · Rev. ${research.current_cycle?.number ?? 1}` : research.qualifier ? STAGE_META[research.stage].label : 'Pendiente de consultor'}
              </dd>
            </div>
          </dl>
        )}
        {!open && (canReassign ? (
          <button type="button" className={btnClass('primary', 'min-h-[44px] text-[14px]')} onClick={() => { setOpen(true); setError(''); }}>
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <path d="M2.5 5.5h9l-2.5-2.5M13.5 10.5h-9l2.5 2.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            {canReassignStratifier ? 'Cambiar estratificador' : research.qualifier ? 'Cambiar consultor externo' : 'Asignar consultor externo'}
          </button>
        ) : responsible && (
          <p className="text-xs text-slate-600">
            {['approved', 'cancelled', 'expired'].includes(research.stage)
              ? 'El trámite está cerrado; ya no se puede cambiar el responsable.'
              : 'El responsable podrá cambiarse cuando se abra la evaluación ética.'}
          </p>
        ))}
      </div>

      {open && (
        <div className="flex flex-col gap-2.5 border-t border-red-200 bg-[#fff7f7] px-5 pt-4.5 pb-5">
          <p className="text-[13px] font-semibold text-slate-900">{canReassignStratifier ? 'Elige el nuevo estratificador' : 'Elige el consultor externo'}</p>
          <p className="text-xs leading-relaxed text-slate-600">
            Los anexos ya emitidos se conservan. {canReassignStratifier
              ? 'El nuevo responsable firmará su propio Anexo 23 antes de estratificar.'
              : research.qualifier ? 'El consultor continúa la evaluación desde la revisión actual.' : 'El consultor comenzará la evaluación.'}
          </p>
          {error && <p className={pageLayout.alertError} role="alert">{error}</p>}
          <div role="radiogroup" aria-label="Miembros CEISH" className="flex flex-col gap-1.5">
            {candidates.length === 0 && <p className="text-xs text-slate-600">No hay candidatos disponibles.</p>}
            {candidates.map((member) => {
              const checked = member.id === pick;
              return (
                <button
                  key={member.id}
                  type="button"
                  role="radio"
                  aria-checked={checked}
                  disabled={member.blocked || saving}
                  onClick={() => setPick(member.id)}
                  className={cn('flex w-full items-center gap-3 rounded-xl bg-white px-3 py-2.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-hover',
                    member.blocked ? 'cursor-not-allowed border border-slate-200 opacity-70'
                      : checked ? 'border-2 border-brand px-[11px] py-[9px]' : 'border border-slate-200 hover:border-slate-300')}
                >
                  <span aria-hidden="true" className={cn('size-4 shrink-0 rounded-full', checked ? 'border-[5px] border-brand' : 'border-2 border-slate-300')} />
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="wrap-anywhere text-[13px] font-semibold text-slate-900">{member.name}</span>
                    <span className={cn('text-[11px]', member.blocked ? 'text-[#b91c1c]' : member.load === minLoad ? 'text-emerald-800' : 'text-slate-600')}>
                      {member.identityConflict ? 'No elegible · participa como investigador' : member.blocked ? 'No elegible · señalado con conflicto en el cuestionario'
                        : member.load === minLoad ? 'Menor carga del comité' : member.email}
                    </span>
                  </span>
                  <span className="flex shrink-0 flex-col items-end gap-1">
                    <span className="text-[11px] text-slate-600">{member.load} a cargo</span>
                    <span className="flex h-1 w-15 overflow-hidden rounded-full bg-slate-200" aria-hidden="true">
                      <span className={member.load >= 5 ? 'bg-amber-500' : 'bg-slate-500'} style={{ width: `${(member.load / scale) * 100}%` }} />
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
          <div className="mt-1 flex gap-2">
            <button type="button" className={btnClass('outline', 'min-h-[42px] flex-1')} disabled={saving}
              onClick={() => { setOpen(false); setPick(null); setError(''); }}>
              Cancelar
            </button>
            <button type="button" className={btnClass('primary', 'min-h-[42px] flex-[2] whitespace-normal')} disabled={!target || saving}
              onClick={() => void confirm()}>
              {saving ? 'Guardando…' : target ? `Asignar a ${target.name}` : 'Elige una persona'}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}

export function ResearchDetailPage() {
  const { submissionId } = useParams<{ submissionId: string }>();
  const [research, setResearch] = useState<AdminResearchDetail | null>(null);
  const [members, setMembers] = useState<Member[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const [actionError, setActionError] = useState('');
  const [viewingDoc, setViewingDoc] = useState<ViewingDoc | null>(null);
  const [questionnaireOpen, setQuestionnaireOpen] = useState(false);
  const [historyFilter, setHistoryFilter] = useState<'all' | 'annexes'>('all');
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [cancelling, setCancelling] = useState(false);

  const fetchDetail = useCallback(() => Promise.all([
    workflowService.getAdminResearchDetail(submissionId ?? ''),
    workflowService.getCommitteeDistribution(),
  ]), [submissionId]);

  const load = useCallback(async () => {
    const [detail, distribution] = await fetchDetail();
    setResearch(detail);
    setMembers(distribution.members);
  }, [fetchDetail]);

  useEffect(() => {
    let current = true;
    void fetchDetail()
      .then(([detail, distribution]) => {
        if (!current) return;
        setResearch(detail);
        setMembers(distribution.members);
      })
      .catch((cause: Error) => { if (current) setError(cause.message); })
      .finally(() => { if (current) setLoading(false); });
    return () => { current = false; };
  }, [fetchDetail]);

  const refresh = async (message: string) => {
    setNotice(message);
    setActionError('');
    try {
      await load();
    } catch (cause) {
      setActionError((cause as Error).message);
    }
  };

  const download = async (url: string, name: string) => {
    setActionError('');
    try {
      await storageService.downloadFromApi(url, name);
    } catch (cause) {
      setActionError((cause as Error).message);
    }
  };

  const cancelResearch = async () => {
    if (!research) return;
    setCancelling(true);
    setActionError('');
    try {
      const result = await workflowService.cancelResearch(research.submission_id);
      setConfirmCancel(false);
      await refresh(result.message);
    } catch (cause) {
      setActionError((cause as Error).message);
    } finally {
      setCancelling(false);
    }
  };

  if (loading || error || !research) {
    return (
      <div className={cn(pageLayout.root, 'animate-folder-enter')}>
        <div className={cn(pageLayout.body, 'pt-8')}>
          {loading ? (
            <div className={pageLayout.loading} role="status"><div className={spinnerClass} aria-hidden="true" />Cargando expediente…</div>
          ) : (
            <div className={pageLayout.emptyState}>
              <h2 className={pageLayout.emptyTitle}>{error ?? 'Expediente no encontrado'}</h2>
              <Link className={btnClass('outline', 'no-underline')} to="/admin/investigaciones">Volver a investigaciones</Link>
            </div>
          )}
        </div>
      </div>
    );
  }

  const stage = research.stage;
  const closed = stage === 'cancelled' || stage === 'expired';
  const stratified = !!research.stratifier?.decided_at || ['evaluation', 'approved'].includes(stage);
  const annexCount = research.history.filter((event) => event.kind === 'annex').length;
  const history = research.history.filter((event) => historyFilter === 'all' || event.kind === 'annex');
  const canCancel = !['approved', 'cancelled', 'expired'].includes(stage);
  const pendingCorrection = research.current_cycle?.status === 'corrections-required' && !research.current_cycle.correction_submitted_at;

  const openAnnex = (event: ResearchHistoryEvent) => {
    if (!event.annexId) return;
    setViewingDoc({
      url: workflowService.getAnnexDocumentRawUrl(event.annexId),
      downloadUrl: workflowService.getAnnexDocumentRawUrl(event.annexId, true),
      name: event.documentName ?? `Anexo-${event.annexNumber}.docx`,
      subtitle: event.title,
    });
  };

  return (
    <div className={cn(pageLayout.root, 'animate-folder-enter')}>
      <div className="flex flex-col gap-5 px-4 pt-5 pb-8 sm:px-6 sm:pt-7 lg:px-[42px] lg:pt-[28px] lg:pb-[42px]">
        <Link className="self-start py-1 text-[13px] text-slate-600 no-underline hover:text-[#c62828]" to="/admin/investigaciones">
          ← Investigaciones
        </Link>

        <header className="flex flex-wrap items-start justify-between gap-5 rounded-2xl border border-slate-200 bg-white p-6 sm:p-7">
          <div className="flex min-w-0 flex-[1_1_480px] flex-col gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-md bg-slate-900 px-2.5 py-1 text-xs font-semibold tabular-nums text-white">{research.research_code}</span>
              <span className={cn('inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium', STAGE_META[stage].chip)}>
                <span aria-hidden="true" className={cn('size-1.5 rounded-full', STAGE_META[stage].dot)} />
                {STAGE_META[stage].label}
              </span>
              {research.risk_level && (
                <span className={cn('rounded-full px-2.5 py-1 text-xs font-medium', RISK_META[research.risk_level].chip)}>
                  {RISK_META[research.risk_level].label}
                </span>
              )}
            </div>
            <h1 className="text-[24px] leading-tight font-semibold tracking-[-0.02em] text-slate-900 sm:text-[28px]">{research.title}</h1>
            <p className="flex flex-wrap gap-x-6 gap-y-1.5 text-[13px] text-slate-600">
              <span>Investigador principal: <strong className="font-medium text-slate-900">{research.researcher.name}</strong> · {research.researcher.email}</span>
              <span>Registrada el {formatDate(research.submitted_at)}</span>
              <span>{research.documents.length} {research.documents.length === 1 ? 'documento' : 'documentos'} · {annexCount} {annexCount === 1 ? 'anexo emitido' : 'anexos emitidos'}</span>
            </p>
          </div>
          <button type="button" onClick={() => setQuestionnaireOpen(true)}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-slate-900 px-4.5 text-[14px] font-medium text-white hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-hover">
            <svg width="16" height="16" viewBox="0 0 18 18" fill="none" aria-hidden="true">
              <path d="M4 2h10v14H4V2z" stroke="currentColor" strokeWidth="1.5" />
              <path d="M6.5 6h5M6.5 9h5M6.5 12h3" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
            </svg>
            Ver cuestionario
          </button>
        </header>

        {notice && <p className="rounded-md border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm text-emerald-800" role="status">{notice}</p>}
        {actionError && <p className={pageLayout.alertError} role="alert">{actionError}</p>}

        {research.consent_versions.length > 0 && (
          <section className="rounded-2xl border border-slate-200 bg-white p-6">
            <h2 className="font-semibold">Anexo 3 · Consentimiento informado</h2>
            <p className="mt-1 text-sm text-slate-600">{research.representative_name ?? (closed ? 'Sin representante' : 'En espera de un representante de la comunidad')}</p>
            {research.consent_versions.map(version => (
              <div key={version.id} className="mt-4 border-t border-slate-100 pt-3 text-sm">
                <button className="text-left font-medium underline" onClick={() => setViewingDoc(consentService.document(version))}>
                  Versión {version.version} · {version.documentName}
                </button>
                <span className="ml-3 text-slate-600">{version.decision === 'approved' ? 'Aprobada' : version.decision ? 'Correcciones solicitadas' : closed ? 'Cerrada' : 'Pendiente'}</span>
                {version.observations && <p className="mt-2 whitespace-pre-wrap break-words">{version.observations}</p>}
              </div>
            ))}
          </section>
        )}

        <ol aria-label="Progreso del trámite" className="grid gap-4 rounded-2xl border border-slate-200 bg-white p-6 md:grid-cols-3">
          <Step number={1} title="Estratificación"
            state={stratified ? 'done' : closed ? 'closed' : stage === 'consent' ? 'pending' : 'current'}
            detail={stratified
              ? `${formatDate(research.stratifier?.decided_at)} · Anexo 27${research.risk_level ? ` · ${RISK_META[research.risk_level].label.toLowerCase()}` : ''}`
              : stage === 'consent' ? 'Comienza al aprobar el Anexo 3' : stage === 'unassigned' ? 'Esperando un responsable CEISH' : 'Anexo 23 y Anexo 27 pendientes'} />
          <Step number={2} title="Evaluación ética"
            state={stage === 'approved' ? 'done' : stage === 'evaluation' ? 'current' : closed && stratified ? 'closed' : 'pending'}
            detail={stage === 'evaluation' ? cycleSummary(research.current_cycle) || 'Por iniciar'
              : stage === 'approved' ? 'Anexo 12 sin observaciones' : 'Comienza al emitir el Anexo 27'} />
          <Step number={3} title="Dictamen final"
            state={stage === 'approved' ? 'done' : closed ? 'closed' : 'pending'}
            detail={stage === 'approved' ? 'Investigación aprobada' : closed ? STAGE_META[stage].label : 'Anexo 11 o 13 al aprobar; Anexo 13 al anular'} />
        </ol>

        <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_380px]">
          <div className="flex min-w-0 flex-col gap-5">
            <section aria-labelledby="documents-title" className="rounded-2xl border border-slate-200 bg-white">
              <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-100 px-5.5 py-4.5">
                <h2 id="documents-title" className="text-base font-semibold text-slate-900">Documentos del investigador</h2>
                <span className="text-xs text-slate-600">Lo que subió el equipo de investigación</span>
              </div>
              <div className="flex flex-col gap-4 px-5.5 pt-4 pb-5.5">
                <div className="flex flex-col gap-2">
                  <h3 className="text-xs font-semibold text-slate-700">Envío inicial · {formatDate(research.submitted_at)}</h3>
                  {research.documents.length ? (
                    <ul className="flex flex-col gap-2">
                      {research.documents.map((doc) => (
                        <DocumentRow key={doc.id} name={doc.name} meta={`${formatSize(doc.size_bytes)} · ${formatDate(doc.uploaded_at)}`}
                          onView={() => setViewingDoc({
                            url: storageService.getResearchDocumentRawUrl(doc.id),
                            downloadUrl: storageService.getResearchDocumentRawUrl(doc.id, true),
                            name: doc.name,
                            subtitle: `Documento de ${research.researcher.name}`,
                          })}
                          onDownload={() => void download(storageService.getResearchDocumentRawUrl(doc.id, true), doc.name)} />
                      ))}
                    </ul>
                  ) : <p className="text-xs text-slate-600">No hay documentos registrados.</p>}
                </div>
                {(research.corrections.length > 0 || pendingCorrection) && (
                  <div className="flex flex-col gap-2">
                    <h3 className="text-xs font-semibold text-slate-700">Correcciones</h3>
                    <ul className="flex flex-col gap-2">
                      {research.corrections.map((correction) => (
                        <DocumentRow key={correction.id} name={correction.name}
                          meta={`Revisión ${correction.cycle_number}${correction.submitted_at ? ` · ${formatDate(correction.submitted_at)}` : ''}`}
                          onView={() => setViewingDoc({
                            url: workflowService.getCorrectionDocumentRawUrl(correction.id),
                            downloadUrl: workflowService.getCorrectionDocumentRawUrl(correction.id, true),
                            name: correction.name,
                            subtitle: `Correcciones · Revisión ${correction.cycle_number}`,
                          })}
                          onDownload={() => void download(workflowService.getCorrectionDocumentRawUrl(correction.id, true), correction.name)} />
                      ))}
                    </ul>
                    {pendingCorrection && (
                      <p className="rounded-xl border border-dashed border-slate-300 px-3.5 py-3 text-xs text-slate-600">
                        El investigador aún no sube las correcciones de la Revisión {research.current_cycle?.number}
                        {research.current_cycle?.correction_due_at ? `. Plazo hasta el ${formatDate(research.current_cycle.correction_due_at)}.` : '.'}
                      </p>
                    )}
                  </div>
                )}
              </div>
            </section>

            <section aria-labelledby="history-title" className="rounded-2xl border border-slate-200 bg-white">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5.5 py-4.5">
                <div>
                  <h2 id="history-title" className="text-base font-semibold text-slate-900">Historial del trámite</h2>
                  <p className="mt-0.5 text-xs text-slate-600">Cada anexo emitido queda registrado; nunca se sobrescribe.</p>
                </div>
                <div role="group" aria-label="Filtrar historial" className="flex gap-0.5 rounded-xl bg-slate-100 p-[3px]">
                  {(['all', 'annexes'] as const).map((key) => (
                    <button key={key} type="button" aria-pressed={historyFilter === key} onClick={() => setHistoryFilter(key)}
                      className={cn('min-h-[32px] rounded-lg px-3 text-xs font-medium',
                        historyFilter === key ? 'bg-white text-slate-900 shadow-[0_1px_2px_rgba(0,0,0,0.08)]' : 'text-slate-600 hover:text-slate-900')}>
                      {key === 'all' ? 'Todo' : 'Solo anexos'}
                    </button>
                  ))}
                </div>
              </div>
              {history.length === 0 ? (
                <p className="px-5.5 py-6 text-sm text-slate-600">Aún no se ha emitido ningún anexo.</p>
              ) : (
                <ol className="flex flex-col px-5.5 pt-4.5 pb-2">
                  {history.map((event, index) => (
                    <li key={`${event.kind}-${event.annexId ?? event.correctionId ?? index}-${event.occurredAt}`} className="flex gap-3.5">
                      <div className="flex shrink-0 flex-col items-center">
                        <span aria-hidden="true" className={cn('flex size-8 items-center justify-center rounded-full text-[11px] font-bold',
                          event.kind === 'annex' ? 'bg-slate-900 text-white'
                            : event.kind === 'closed' ? 'bg-red-50 text-[#b91c1c]'
                              : 'border border-slate-200 bg-slate-100 text-slate-600')}>
                          {event.kind === 'annex' ? event.annexNumber : event.kind === 'correction' ? 'C' : '•'}
                        </span>
                        <span aria-hidden="true" className={cn('w-0.5 flex-1', index === history.length - 1 ? 'bg-transparent' : 'bg-slate-200')} />
                      </div>
                      <div className="flex min-w-0 flex-1 flex-col gap-1.5 pb-5">
                        <p className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                          <span className="text-sm font-semibold text-slate-900">{event.title}</span>
                          <time className="text-xs text-slate-600" dateTime={event.occurredAt}>{formatDate(event.occurredAt, true)}</time>
                        </p>
                        {event.description && <p className="text-[13px] leading-relaxed text-slate-700">{event.description}</p>}
                        {(event.annexId || event.correctionId) && (
                          <div className="mt-1 flex flex-wrap items-center gap-2.5 rounded-xl border border-slate-100 bg-slate-50 px-3 py-2.5">
                            <span className="min-w-0 flex-1 wrap-anywhere text-xs text-slate-700">{event.documentName}</span>
                            <button type="button" className={btnClass('outline', 'min-h-[32px]')}
                              onClick={() => event.annexId ? openAnnex(event) : setViewingDoc({
                                url: workflowService.getCorrectionDocumentRawUrl(event.correctionId!),
                                downloadUrl: workflowService.getCorrectionDocumentRawUrl(event.correctionId!, true),
                                name: event.documentName ?? 'Correcciones.pdf',
                                subtitle: event.title,
                              })}>
                              {event.annexId && !event.documentReady ? 'Generar y visualizar' : 'Visualizar'}
                            </button>
                            <button type="button" className={btnClass('primary', 'min-h-[32px]')}
                              onClick={() => void download(
                                event.annexId
                                  ? workflowService.getAnnexDocumentRawUrl(event.annexId, true)
                                  : workflowService.getCorrectionDocumentRawUrl(event.correctionId!, true),
                                event.documentName ?? 'documento',
                              )}>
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
          </div>

          <aside className="flex min-w-0 flex-col gap-5">
            {research.stage !== 'consent' && <ResponsibleCard research={research} members={members} onChanged={refresh} />}

            <section aria-labelledby="questionnaire-card-title" className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-5">
              <div className="flex items-center gap-3">
                <span aria-hidden="true" className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-700">
                  <svg width="18" height="18" viewBox="0 0 18 18" fill="none"><path d="M4 2h10v14H4V2z" stroke="currentColor" strokeWidth="1.5" /><path d="M6.5 6h5M6.5 9h5M6.5 12h3" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" /></svg>
                </span>
                <div>
                  <h2 id="questionnaire-card-title" className="text-sm font-semibold text-slate-900">Cuestionario de registro</h2>
                  <p className="mt-0.5 text-xs text-slate-600">Enviado el {formatDate(research.submitted_at)}</p>
                </div>
              </div>
              <button type="button" className={btnClass('outline', 'min-h-[42px] border-slate-900 text-[13px]')} onClick={() => setQuestionnaireOpen(true)}>
                Abrir cuestionario completo
              </button>
            </section>

            <section aria-labelledby="team-title" className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-5">
              <h2 id="team-title" className="text-sm font-semibold text-slate-900">Equipo de investigación</h2>
              <ul className="flex flex-col gap-3">
                <li className="flex items-center gap-2.5">
                  <span aria-hidden="true" className={cn('flex size-7.5 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold', ROLE_TONE.student)}>
                    {initials(research.researcher.name)}
                  </span>
                  <div className="min-w-0">
                    <p className="wrap-anywhere text-[13px] font-medium text-slate-900">{research.researcher.name}</p>
                    <p className="text-[11px] text-slate-600">Investigador principal</p>
                  </div>
                </li>
                {research.collaborators.map((collaborator) => (
                  <li key={collaborator.cedula} className="flex items-center gap-2.5">
                    <span aria-hidden="true" className={cn('flex size-7.5 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold',
                      collaborator.name ? ROLE_TONE.student : 'bg-slate-100 text-slate-600')}>
                      {collaborator.name ? initials(collaborator.name) : '?'}
                    </span>
                    <div className="min-w-0">
                      <p className="wrap-anywhere text-[13px] font-medium text-slate-900">{collaborator.name ?? `Cédula ${collaborator.cedula}`}</p>
                      <p className="text-[11px] text-slate-600">{collaborator.name ? 'Coinvestigador' : 'Coinvestigador · aún sin cuenta'}</p>
                    </div>
                  </li>
                ))}
              </ul>
            </section>

            {canCancel && (
              <section aria-labelledby="cancel-title" className="flex flex-col gap-2.5 rounded-2xl border border-red-200 bg-white p-5">
                <h2 id="cancel-title" className="text-sm font-semibold text-red-900">Cancelar investigación</h2>
                <p className="text-xs leading-relaxed text-slate-700">Cierra el trámite y detiene cualquier evaluación en curso. No se puede deshacer.</p>
                {confirmCancel ? (
                  <div className="flex flex-wrap gap-2">
                    <button type="button" className={btnClass('outline', 'min-h-[40px] flex-1')} disabled={cancelling} onClick={() => setConfirmCancel(false)}>
                      Volver
                    </button>
                    <button type="button" className={btnClass('primary', 'min-h-[40px] flex-1')} disabled={cancelling} onClick={() => void cancelResearch()}>
                      {cancelling ? 'Cancelando…' : 'Sí, cancelar'}
                    </button>
                  </div>
                ) : (
                  <button type="button" className={btnClass('dangerOutline', 'min-h-[40px]')} onClick={() => setConfirmCancel(true)}>
                    Cancelar investigación…
                  </button>
                )}
              </section>
            )}
          </aside>
        </div>
      </div>

      {questionnaireOpen && <QuestionnaireDrawer research={research} onClose={() => setQuestionnaireOpen(false)} />}
      {viewingDoc && (
        <DocumentModal url={viewingDoc.url} downloadUrl={viewingDoc.downloadUrl} name={viewingDoc.name}
          subtitle={viewingDoc.subtitle} onClose={() => setViewingDoc(null)} />
      )}
    </div>
  );
}
