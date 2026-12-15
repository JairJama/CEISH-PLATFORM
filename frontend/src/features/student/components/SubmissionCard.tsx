import { useState } from 'react';
import { ConsentCorrection } from './ConsentUpload';
import { consentService } from '../../../services/consents';
import { DocumentModal } from '../../../shared/components/DocumentModal';
import { FileTypeIcon } from '../../../shared/components/common/FileTypeIcon';
import type { ResearchType, StudentSubmission } from '../../../shared/types/platform.types';
import { btnClass } from '../../../shared/components/common/ui';
import { cn } from '../../../utils/cn';
import { CollaboratorsSection } from './CollaboratorsSection';
import { stagesFrom, type StageState } from '../../../shared/components/common/stages';

interface Props {
  index?: number;
  defaultOpen?: boolean;
  submission: StudentSubmission;
  isLeader: boolean;
  onView: (documentId: string, documentName: string) => void;
  onDownload: (documentId: string, documentName: string) => void;
  onCollaboratorAdded: (updated: StudentSubmission) => void;
  onSubmitCorrections: () => void;
  onViewResolution: (annexId: string) => void;
}

function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString('es-ES', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

const RESEARCH_TYPE_LABEL: Record<ResearchType, string> = {
  general: 'Investigación general',
};

const STATUS_CONFIG = {
  pending: { label: 'Pendiente de revisión', variant: 'warning' },
  'under-review': { label: 'En revisión', variant: 'info' },
  reviewed: { label: 'Revisado', variant: 'success' },
} as const;

const CLASSIFICATION_LABEL = {
  'awaiting-consent': 'La estratificación comenzará cuando se apruebe el Anexo 3',
  'awaiting-assignment': 'Esperando asignación de un miembro CEISH',
  'awaiting-first': 'Pendiente de estratificación',
  classified: 'Clasificación de riesgo completada',
  cancelled: 'Investigación cancelada por administración',
} as const;

const RISK_LABEL = {
  'no-risk': 'Sin riesgo',
  'minimal-risk': 'Riesgo mínimo',
  'greater-than-minimal': 'Riesgo mayor al mínimo',
} as const;

const QUALIFICATION_LABEL = {
  'pending-review': 'Pendiente de evaluación',
  'corrections-required': 'Correcciones solicitadas',
  resubmitted: 'Informe enviado; esperando nueva revisión',
  approved: 'Investigación aprobada',
  cancelled: 'Investigación anulada por el evaluador',
  expired: 'Investigación anulada por vencimiento del plazo',
} as const;

const APPROVAL_ANNEX_LABEL = {
  11: 'Anexo 11 · Carta de exención (aprobación)',
  13: 'Anexo 13 · Resolución de aprobación definitiva',
} as const;

function shortDate(iso: string): string {
  return new Date(iso).toLocaleDateString('es-EC', { day: 'numeric', month: 'short' });
}

function Dot({ state }: { state: StageState }) {
  const base = 'relative z-[1] grid h-6 w-6 place-items-center rounded-full box-border';
  if (state === 'done') {
    return (
      <span className={cn(base, 'bg-slate-900')}>
        <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true">
          <path d="M2.5 6.3l2.3 2.3 4.7-5" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </span>
    );
  }
  if (state === 'current') {
    return (
      <span className={cn(base, 'bg-[#ef3e3a]')}>
        <span className="absolute inset-0 animate-ring rounded-full bg-[#ef3e3a]" aria-hidden="true" />
        <span className="relative h-2 w-2 rounded-full bg-white" />
      </span>
    );
  }
  if (state === 'blocked') {
    return (
      <span className={cn(base, 'border-2 border-[#b91c1c] bg-white')}>
        <svg width="10" height="10" viewBox="0 0 10 10" fill="none" aria-hidden="true">
          <path d="M2 2l6 6M8 2l-6 6" stroke="#b91c1c" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      </span>
    );
  }
  return <span className={cn(base, 'border-2 border-black/20 bg-white')} />;
}

const STATE_TEXT: Record<StageState, string> = {
  done: 'completada',
  current: 'en curso',
  todo: 'pendiente',
  blocked: 'cerrada',
};

export function SubmissionCard({
  index = 0,
  defaultOpen = false,
  submission,
  isLeader,
  onView,
  onDownload,
  onCollaboratorAdded,
  onSubmitCorrections,
  onViewResolution,
}: Props) {
  const [viewConsent, setViewConsent] = useState(false);
  const waitingConsent = submission.classificationStatus === 'awaiting-consent';
  const correctingConsent = waitingConsent && submission.consent?.decision === 'corrections-required';
  const [open, setOpen] = useState(defaultOpen);
  const [showAllDocs, setShowAllDocs] = useState(false);
  const status = STATUS_CONFIG[submission.status];
  const isReviewed = submission.status === 'reviewed';
  const isCaseClosed = submission.classificationStatus === 'cancelled'
    || ['approved', 'cancelled', 'expired'].includes(submission.qualificationStatus ?? '');
  const closed = Boolean(submission.closureAnnexId);
  const cancelled = submission.classificationStatus === 'cancelled';
  const [strat, grading, resolution] = stagesFrom(submission.classificationStatus, submission.qualificationStatus);

  const outcome = (() => {
    if (correctingConsent) return { label: 'Anexo 3 por corregir', tone: 'text-amber-900' };
    if (waitingConsent) return { label: 'Anexo 3 en revisión', tone: 'text-slate-900' };
    if (cancelled) return { label: 'Cancelada por administración', tone: 'text-[#b91c1c]' };
    if (closed) return { label: 'Anulada', tone: 'text-[#b91c1c]' };
    if (submission.qualificationStatus === 'approved') return { label: 'Aprobada', tone: 'text-emerald-800' };
    if (submission.qualificationStatus === 'corrections-required') return { label: 'Correcciones solicitadas', tone: 'text-amber-900' };
    return { label: status.label, tone: 'text-slate-900' };
  })();

  const annexLabel = submission.approvalAnnexNumber === 11 ? 'Anexo 11 emitido' : 'Anexo 13 emitido';
  const stations: { name: string; sub: string; state: StageState }[] = [
    { name: 'Envío', sub: shortDate(submission.submittedAt), state: 'done' },
    {
      name: 'Estratificación',
      sub: cancelled
        ? 'Cancelada por administración'
        : submission.riskLevel
          ? RISK_LABEL[submission.riskLevel]
          : CLASSIFICATION_LABEL[submission.classificationStatus],
      state: waitingConsent ? 'todo' : strat.state,
    },
    {
      name: 'Calificación',
      sub: submission.qualificationStatus
        ? QUALIFICATION_LABEL[submission.qualificationStatus]
        : grading.state === 'blocked' ? 'No aplica' : 'Pendiente',
      state: grading.state,
    },
    {
      name: 'Resolución',
      sub: closed
        ? 'Anexo 13 de anulación'
        : submission.approvalAnnexStatus === 'completed'
          ? annexLabel
          : resolution.state === 'blocked' ? 'No aplica' : 'Pendiente',
      state: resolution.state,
    },
  ];
  if (submission.consent) {
    const approved = submission.consent.decision === 'approved';
    stations.splice(1, 0, {
      name: 'Anexo 3',
      sub: approved ? 'Aprobado' : cancelled ? 'Cerrado' : correctingConsent ? 'Por corregir' : 'En revisión',
      state: approved ? 'done' : cancelled ? 'blocked' : 'current',
    });
  }
  const currentIndex = stations.findIndex((station) => station.state === 'current' || station.state === 'blocked');
  const reachedUntil = currentIndex === -1 ? stations.length - 1 : currentIndex;
  const DOC_PREVIEW = 6;
  const visibleDocuments = showAllDocs ? submission.documents : submission.documents.slice(0, DOC_PREVIEW);
  const hiddenCount = submission.documents.length - DOC_PREVIEW;
  const panelId = `route-${submission.id}`;

  return (
    <article
      className="rise border-t border-black/10 py-9 first:border-t-0 sm:py-10"
      style={{ '--i': index } as React.CSSProperties}
    >
      <div
        role="button"
        tabIndex={0}
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={`${open ? 'Ocultar' : 'Ver'} detalles de ${submission.title}`}
        className="group -mx-4 cursor-pointer rounded-2xl px-4 py-4 transition-colors hover:bg-black/[0.035] focus-visible:bg-black/[0.035] sm:-mx-5 sm:px-5"
        onClick={() => setOpen((value) => !value)}
        onKeyDown={(e) => {
          if (e.target !== e.currentTarget) return;
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            setOpen((value) => !value);
          }
        }}
      >
      <div className="flex flex-wrap items-baseline justify-between gap-x-8 gap-y-2">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-slate-500">
          <span className="font-mono font-medium text-slate-900">{submission.researchCode}</span>
          <span aria-hidden="true">·</span>
          <span>{RESEARCH_TYPE_LABEL[submission.researchType]}</span>
          <span aria-hidden="true">·</span>
          <span>Enviada el {formatDateTime(submission.submittedAt)}</span>
        </div>
        <span className={cn('text-[14px] font-medium', outcome.tone)}>{outcome.label}</span>
      </div>

      <h2 className="mt-3.5 max-w-[34ch] text-[22px] font-semibold leading-[1.2] tracking-[-0.02em] text-slate-900 sm:text-[26px]">
        <span className="break-words">
          {submission.title}
        </span>
      </h2>
      {!isLeader && <p className="mt-2 text-[13px] text-slate-500">Liderada por {submission.leaderName}</p>}

      <ol className={cn('m-0 mt-9 grid list-none grid-cols-2 gap-y-8 p-0', submission.consent ? 'lg:grid-cols-5' : 'lg:grid-cols-4')} aria-label="Recorrido de la investigación">
        {stations.map((station, i) => (
          <li key={station.name} className="relative min-w-0 pr-3">
            {i < stations.length - 1 && (
              <div
                className={cn(
                  'grow-x absolute left-8 right-2 top-[11px] hidden h-0.5 rounded-full lg:block',
                  i < reachedUntil || (currentIndex === -1 && i < stations.length - 1) ? 'bg-slate-900' : 'bg-black/12',
                )}
                style={{ '--i': index * 2 + i } as React.CSSProperties}
              />
            )}
            <Dot state={station.state} />
            <p className={cn('mt-3.5 text-[15px] font-medium', station.state === 'todo' ? 'text-slate-500' : 'text-slate-900')}>
              {station.name}
              <span className="sr-only"> — {STATE_TEXT[station.state]}</span>
            </p>
            <p className={cn('mt-1 text-[13px] leading-snug', station.state === 'blocked' ? 'text-[#b91c1c]' : 'text-slate-500')}>
              {station.sub}
            </p>
          </li>
        ))}
      </ol>

      <p className="mt-6 flex items-center gap-1.5 text-[13px] font-medium text-slate-500 transition-colors group-hover:text-slate-900" aria-hidden="true">
        {open ? 'Ocultar detalles' : 'Ver detalles'}
        <svg viewBox="0 0 20 20" className={cn('size-4 transition-transform duration-200', open ? 'rotate-180' : 'group-hover:translate-y-0.5')} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="m5 8 5 5 5-5" />
        </svg>
      </p>
      </div>

      {open && (
        <div
          id={panelId}
          className="animate-panel mt-9 grid gap-x-12 gap-y-8 rounded-2xl bg-black/[0.035] p-6 sm:p-8 lg:grid-cols-2"
        >
          <section className="min-w-0" aria-label="Estado">
            <h3 className="mb-3 text-[13px] font-medium text-slate-500">Dónde está hoy</h3>
            <p className="text-[15px] leading-relaxed text-slate-900">
              {cancelled
                ? CLASSIFICATION_LABEL.cancelled
                : closed
                  ? submission.closureAnnexDecision === 'expired'
                    ? 'Anulada por vencimiento del plazo de 30 días.'
                    : 'Investigación anulada por el evaluador.'
                  : submission.qualificationStatus
                    ? QUALIFICATION_LABEL[submission.qualificationStatus]
                    : CLASSIFICATION_LABEL[submission.classificationStatus]}
            </p>
            {waitingConsent && isLeader && submission.consent && (
              <>
                <button type="button" className="mt-3 text-sm font-medium underline" onClick={() => setViewConsent(true)}>
                  Ver Anexo 3 · Versión {submission.consent.version}
                </button>
                {viewConsent && <DocumentModal {...consentService.document(submission.consent)} onClose={() => setViewConsent(false)} />}
                {correctingConsent && <ConsentCorrection version={submission.consent}
                  onSaved={consent => onCollaboratorAdded({ ...submission, consent })} />}
              </>
            )}
            {submission.riskLevel && (
              <p className="mt-2 text-[14px] font-medium text-slate-900">Clasificada como: {RISK_LABEL[submission.riskLevel]}</p>
            )}
            {submission.qualificationObservations && (
              <>
                <h3 className="mb-2 mt-5 text-[13px] font-medium text-slate-500">Observaciones del calificador</h3>
                <p className="whitespace-pre-wrap text-[14px] leading-relaxed text-slate-700">{submission.qualificationObservations}</p>
              </>
            )}
            {submission.qualificationStatus === 'corrections-required' && submission.correctionDueAt && (
              <div className="mt-5 flex flex-col gap-1">
                <p className="text-[14px] font-medium text-amber-900">
                  Fecha máxima: {new Date(submission.correctionDueAt).toLocaleString('es-EC')}
                </p>
                <p className="text-[13px] leading-relaxed text-slate-600">
                  Si el plazo de 30 días vence sin tus correcciones, la investigación queda anulada mediante el Anexo 13 y
                  deberás presentarla desde el inicio.
                </p>
              </div>
            )}
            {isLeader && submission.qualificationStatus === 'corrections-required' && (
              <button className={btnClass('primary', 'mt-5')} onClick={onSubmitCorrections} type="button">
                Subir informe de correcciones
              </button>
            )}
            {isReviewed && (
              <div className="mt-6">
                <p className="text-[13px] text-slate-500">Calificación final</p>
                <p className="text-[36px] font-semibold leading-none tracking-[-0.03em] text-slate-900 tabular-nums">
                  {submission.grade?.toFixed(1)}
                  <span className="ml-1 text-[15px] font-normal text-slate-500">/ 10</span>
                </p>
                {submission.reviewedAt && (
                  <p className="mt-2 text-[12px] text-slate-500">Revisado el {formatDateTime(submission.reviewedAt)}</p>
                )}
                {submission.finalComment && (
                  <p className="mt-3 text-[13px] leading-relaxed text-slate-700">
                    <span className="text-slate-500">Comentario del evaluador: </span>
                    {submission.finalComment}
                  </p>
                )}
              </div>
            )}
          </section>

          <section className="min-w-0" aria-label="Resolución">
            <h3 className="mb-3 text-[13px] font-medium text-slate-500">
              {closed ? 'Anexo 13 · Resolución de anulación' : APPROVAL_ANNEX_LABEL[submission.approvalAnnexNumber]}
            </h3>
            <p className="text-[15px] font-medium leading-snug text-slate-900">
              {closed
                ? submission.closureAnnexDecision === 'expired'
                  ? 'Emitido: anulada por vencimiento del plazo de 30 días'
                  : 'Emitido: investigación anulada'
                : submission.approvalAnnexStatus === 'completed'
                  ? 'Emitido: investigación aprobada'
                  : 'Pendiente de aprobación'}
            </p>
            {(closed || cancelled) && (
              <p className="mt-2.5 text-[13px] leading-relaxed text-slate-500">
                Para una nueva revisión debes presentar la investigación desde el inicio.
              </p>
            )}
            {(submission.approvalAnnexId || submission.closureAnnexId) && (
              <button
                className={btnClass('outline', 'mt-4')}
                type="button"
                onClick={() => onViewResolution(submission.closureAnnexId ?? submission.approvalAnnexId!)}
              >
                Ver resolución
              </button>
            )}
          </section>

          <section className="min-w-0 lg:col-span-2" aria-label="Documentación">
            <div className="mb-4 flex items-baseline justify-between gap-3 border-t border-black/10 pt-6">
              <h3 className="text-[13px] font-medium text-slate-500">Documentación enviada</h3>
              <span className="text-[12px] text-slate-500 tabular-nums">{submission.documents.length}</span>
            </div>
            <ul className="m-0 grid list-none gap-x-10 gap-y-1 p-0 md:grid-cols-2">
              {visibleDocuments.map((document) => {
                return (
                  <li key={document.id} className="-mx-2 flex min-w-0 items-center gap-3 rounded-lg px-2 py-2 transition-colors hover:bg-black/4">
                    <FileTypeIcon name={document.name} mimeType={document.mimeType} />
                    <button
                      type="button"
                      className="flex min-w-0 flex-1 flex-col border-0 bg-transparent p-0 text-left"
                      title={document.name}
                      onClick={() => onView(document.id, document.name)}
                    >
                      <span className="truncate text-[14px] font-medium text-slate-900">{document.name}</span>
                      <span className="text-[12px] text-slate-500 tabular-nums">{(document.sizeBytes / 1024 / 1024).toFixed(2)} MB</span>
                    </button>
                    <button
                      className={btnClass('ghost', 'min-h-[32px] border-transparent px-2')}
                      type="button"
                      title="Descargar documento"
                      aria-label={`Descargar ${document.name}`}
                      onClick={() => onDownload(document.id, document.name)}
                    >
                      <svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                        <path d="M8 2.5V10.5M8 10.5L5 7.5M8 10.5L11 7.5M3 13.5H13" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                      </svg>
                    </button>
                  </li>
                );
              })}
            </ul>
            {hiddenCount > 0 && (
              <button className={btnClass('ghost', 'mt-3')} type="button" onClick={() => setShowAllDocs((value) => !value)} aria-expanded={showAllDocs}>
                {showAllDocs ? 'Mostrar menos' : `Mostrar los ${submission.documents.length} documentos`}
              </button>
            )}
            {submission.comment && (
              <p className="mt-5 max-w-[62ch] text-[13px] leading-relaxed text-slate-500">Tu comentario: {submission.comment}</p>
            )}
          </section>

          <div className="min-w-0 lg:col-span-2">
            <CollaboratorsSection
              submission={submission}
              canAdd={isLeader && !isCaseClosed}
              onAdded={onCollaboratorAdded}
            />
          </div>
        </div>
      )}
    </article>
  );
}
