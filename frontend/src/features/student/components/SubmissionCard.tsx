import type { ResearchType, StudentSubmission } from '../../../shared/types/platform.types';
import { badgeClass, btnClass } from '../../../shared/components/common/ui';
import { cn } from '../../../utils/cn';

interface Props {
  submission: StudentSubmission;
  isLeader: boolean;
  onView: (documentId: string, documentName: string) => void;
  onDownload: (documentId: string, documentName: string) => void;
  onEdit: () => void;
  onDelete: () => void;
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

function documentKind(document: StudentSubmission['documents'][number]) {
  const name = document.name.toLowerCase();
  if (document.mimeType.includes('pdf') || name.endsWith('.pdf')) return 'PDF';
  if (document.mimeType.includes('spreadsheet') || /\.xlsx?$/.test(name)) return 'XLS';
  return 'DOC';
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
  'awaiting-assignment': 'Esperando asignación de un miembro CEISH',
  'awaiting-first': 'Pendiente de primera estratificación',
  'awaiting-second': 'Pendiente de segunda estratificación',
  'awaiting-consensus': 'Los estratificadores están resolviendo el consenso',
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
  cancelled: 'Investigación ANULADA por el evaluador',
  expired: 'Investigación ANULADA por vencimiento del plazo',
} as const;

const APPROVAL_ANNEX_LABEL = {
  11: 'Anexo 11 · Carta de exención (aprobación)',
  13: 'Anexo 13 · Resolución de aprobación definitiva',
} as const;

const FILE_KIND_CLASSES = {
  PDF: 'border-red-200 bg-red-50 text-[#d92f2c]',
  XLS: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  DOC: 'border-slate-300 bg-slate-100 text-slate-700',
} as const;

export function SubmissionCard({
  submission,
  isLeader,
  onView,
  onDownload,
  onEdit,
  onDelete,
  onSubmitCorrections,
  onViewResolution,
}: Props) {
  const status = STATUS_CONFIG[submission.status];
  const isReviewed = submission.status === 'reviewed';
  const canModify = submission.classificationStatus === 'awaiting-assignment'
    || submission.classificationStatus === 'awaiting-first';

  const qualificationStyle = (() => {
    switch (submission.qualificationStatus) {
      case 'corrections-required':
        return 'bg-amber-50 border-amber-200 text-amber-900';
      case 'approved':
        return 'bg-emerald-50 border-emerald-200 text-emerald-800';
      case 'cancelled':
      case 'expired':
        return 'bg-red-50 border-red-200 text-[#b91c1c]';
      default:
        return 'bg-slate-50 border-slate-200 text-slate-700';
    }
  })();

  return (
    <article className="mb-4 inline-flex w-full break-inside-avoid flex-col gap-3.5 rounded-xl border border-slate-200 bg-white p-4 align-top shadow-xs transition-shadow hover:shadow-md sm:p-5">
      <header className="flex min-w-0 items-start gap-3">
        <div className="mt-0.5 shrink-0">
          <svg width="28" height="28" viewBox="0 0 28 28" fill="none">
            <rect width="28" height="28" rx="6" fill="#fef2f2" />
            <path d="M7 5h14a2 2 0 012 2v14a2 2 0 01-2 2H7a2 2 0 01-2-2V7a2 2 0 012-2z" stroke="#ef3e3a" strokeWidth="1.3" fill="none" />
            <path d="M9 11h10M9 14.5h10M9 18h6" stroke="#ef3e3a" strokeWidth="1.3" strokeLinecap="round" />
          </svg>
        </div>
        <div className="min-w-0 flex-1">
          <div className="mb-1.5 flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
            <span className="rounded-md bg-slate-100 px-2 py-1 font-mono text-[11px] font-bold tracking-wide text-slate-700">
              {submission.researchCode}
            </span>
            <span className={badgeClass(status.variant)}>{status.label}</span>
          </div>
          <span className="block text-[11px] font-semibold text-slate-500">
            {RESEARCH_TYPE_LABEL[submission.researchType]}
          </span>
          <h2 className="mt-1 break-words text-[16px] font-semibold leading-snug text-slate-900 sm:text-[17px]">
            {submission.title}
          </h2>
          <p className="mt-1 text-[12px] text-slate-500">Enviado el {formatDateTime(submission.submittedAt)}</p>
          {!isLeader && <p className="mt-1 text-[12px] text-slate-600">Liderada por {submission.leaderName}</p>}
        </div>
      </header>

      {submission.comment && (
        <div className="p-3 bg-slate-50 border border-slate-200 border-l-[3px] border-l-[#ef3e3a] rounded-md flex flex-col gap-1">
          <span className="text-[10px] font-bold uppercase tracking-[0.07em] text-slate-500">Tu comentario</span>
          <p className="text-[13px] text-slate-700 leading-relaxed">{submission.comment}</p>
        </div>
      )}

      <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-md">
        <div className="flex items-center justify-between gap-3 mb-2 text-slate-700 text-[12px]">
          <span>Documentación enviada</span>
          <strong className="text-[#ef3e3a]">{submission.documents.length}</strong>
        </div>
        <ul className="flex flex-col gap-2 list-none m-0 p-0">
          {submission.documents.map((document) => {
            const kind = documentKind(document);
            return (
              <li key={document.id} className="grid grid-cols-[2rem_minmax(0,1fr)] items-center gap-x-2 gap-y-2 border-t border-slate-200 pt-2">
                <span className={cn('row-span-2 grid h-[34px] w-8 shrink-0 place-items-center rounded-[5px] border text-[9px] font-extrabold', FILE_KIND_CLASSES[kind])}>
                  {kind}
                </span>
                <div className="flex min-w-0 flex-col gap-0.5">
                  <strong className="truncate text-slate-900 text-[12px]">{document.name}</strong>
                  <span className="text-slate-500 text-[10px]">{(document.sizeBytes / 1024 / 1024).toFixed(2)} MB</span>
                </div>
                <div className="col-start-2 row-start-2 flex min-w-0 items-center justify-end gap-1.5">
                  <button
                    className={btnClass('outline', 'min-h-[28px] px-2.5 py-1')}
                    type="button"
                    onClick={() => onView(document.id, document.name)}
                  >
                    Visualizar
                  </button>
                  <button
                    className={btnClass('ghost', 'min-h-[28px] px-2 py-1')}
                    type="button"
                    title="Descargar documento"
                    aria-label={`Descargar ${document.name}`}
                    onClick={() => onDownload(document.id, document.name)}
                  >
                    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                      <path d="M8 2.5V10.5M8 10.5L5 7.5M8 10.5L11 7.5M3 13.5H13" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      </div>

      <div
        className={cn(
          'flex flex-col items-start gap-1.5 px-3.5 py-3 border rounded-md',
          submission.closureAnnexId
            ? 'border-red-200 bg-red-50 text-[#b91c1c]'
            : submission.approvalAnnexStatus === 'completed'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-slate-200 bg-slate-50 text-slate-700',
        )}
      >
        <span className="text-[10px] font-bold uppercase tracking-[0.07em] opacity-75">
          {submission.closureAnnexId
            ? 'Anexo 13 · Resolución de anulación'
            : APPROVAL_ANNEX_LABEL[submission.approvalAnnexNumber]}
        </span>
        <strong className="text-[12px]">
          {submission.closureAnnexId
            ? submission.closureAnnexDecision === 'expired'
              ? 'Emitido: anulada por vencimiento del plazo de 30 días'
              : 'Emitido: investigación anulada'
            : submission.approvalAnnexStatus === 'completed'
              ? 'Emitido: investigación aprobada'
              : 'Pendiente de aprobación'}
        </strong>
        {(submission.approvalAnnexId || submission.closureAnnexId) && (
          <button
            className={btnClass('outline', 'min-h-[28px] px-2.5 py-1 text-[11.5px]')}
            type="button"
            onClick={() => onViewResolution(submission.closureAnnexId ?? submission.approvalAnnexId!)}
          >
            Ver resolución
          </button>
        )}
        {submission.closureAnnexId && (
          <span className="text-[11px] leading-relaxed">
            Para una nueva revisión debes presentar la investigación desde el inicio.
          </span>
        )}
      </div>

      <div
        className={cn(
          'flex flex-col gap-1 px-3.5 py-3 rounded-md border text-[13px]',
          submission.classificationStatus === 'cancelled'
            ? 'border-red-200 bg-red-50 text-[#b91c1c]'
            : submission.riskLevel
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-slate-200 bg-slate-50 text-slate-700',
        )}
      >
        <span className="text-[10px] font-bold uppercase tracking-[0.07em] opacity-75">Estado de estratificación</span>
        <p>{CLASSIFICATION_LABEL[submission.classificationStatus]}</p>
        {submission.riskLevel && (
          <strong>Tu investigación ha sido clasificada como: {RISK_LABEL[submission.riskLevel]}</strong>
        )}
      </div>

      {submission.qualificationStatus && (
        <div className={cn('flex flex-col items-start gap-2 p-3.5 border rounded-md text-[13px]', qualificationStyle)}>
          <span className="text-[10px] font-bold uppercase tracking-[0.07em] opacity-75">Calificación</span>
          <strong>{QUALIFICATION_LABEL[submission.qualificationStatus]}</strong>
          {submission.qualificationObservations && (
            <div className="w-full pt-2 border-t border-current/15">
              <span className="text-[11px] font-bold opacity-80">Observaciones del calificador</span>
              <p className="mt-1 leading-relaxed whitespace-pre-wrap">{submission.qualificationObservations}</p>
            </div>
          )}
          {submission.qualificationStatus === 'corrections-required' && submission.correctionDueAt && (
            <div className="flex flex-col gap-0.5">
              <p className="text-[12px] font-semibold text-amber-900">
                Fecha máxima: {new Date(submission.correctionDueAt).toLocaleString('es-EC')}
              </p>
              <p className="text-[11px] text-amber-800">
                Si el plazo de 30 días vence sin tus correcciones, la investigación queda ANULADA mediante el Anexo 13 y
                deberás presentarla desde el inicio.
              </p>
            </div>
          )}
          {isLeader && submission.qualificationStatus === 'corrections-required' && (
            <button className={btnClass('primary')} onClick={onSubmitCorrections} type="button">
              Subir informe de correcciones
            </button>
          )}
        </div>
      )}

      {isReviewed && (
        <div className="border-t border-slate-200 pt-3.5 flex flex-col gap-2.5">
          <div className="flex items-baseline gap-2">
            <span className="text-[12px] font-semibold text-slate-500">Calificación</span>
            <span className="text-[28px] font-bold text-emerald-700 tabular-nums">
              {submission.grade?.toFixed(1)}{' '}
              <span className="text-[14px] text-slate-500 font-normal">/ 10</span>
            </span>
          </div>
          {submission.reviewedAt && (
            <p className="text-[12px] text-slate-500">Revisado el {formatDateTime(submission.reviewedAt)}</p>
          )}
          {submission.finalComment && (
            <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-md flex flex-col gap-1">
              <span className="text-[10px] font-bold uppercase tracking-[0.07em] text-emerald-700">
                Comentario del evaluador
              </span>
              <p className="text-[13px] text-emerald-900 leading-relaxed">{submission.finalComment}</p>
            </div>
          )}
        </div>
      )}

      {isLeader && !isReviewed && canModify && (
        <div className="flex flex-wrap gap-2.5 pt-1">
          <button className={btnClass('outline')} onClick={onEdit} type="button">
            <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
              <path d="M9.5 2.5l2 2-7 7H2.5v-2l7-7z" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            Gestionar documentos
          </button>
          <button className={btnClass('dangerOutline')} onClick={onDelete} type="button">
            <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
              <path d="M2.5 4h9M5.5 4V2.5h3V4M6 6.5v4M8 6.5v4" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
              <rect x="3" y="4" width="8" height="8" rx="1" stroke="currentColor" strokeWidth="1.3" />
            </svg>
            Retirar investigación
          </button>
        </div>
      )}
    </article>
  );
}
