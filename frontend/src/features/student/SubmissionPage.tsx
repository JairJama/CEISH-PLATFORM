import { useEffect, useState } from 'react';
import { useAuthStore } from '../../store/authStore';
import { submissionsService } from '../../services/submissions';
import type { StudentSubmission } from '../../shared/types/platform.types';
import { SubmissionCard } from './components/SubmissionCard';
import { UploadModal } from './components/UploadModal';
import { CorrectionUploadModal } from './components/CorrectionUploadModal';
import { QuestionnaireModal } from './components/QuestionnaireModal';
import { workflowService } from '../../services/workflowService';
import { storageService } from '../../services/storage';
import type { QuestionnaireAnswers } from '../../shared/questionnaire';
import { DocumentModal } from '../../shared/components/DocumentModal';
import { btnClass, pageLayout, spinnerClass } from '../../shared/components/common/ui';
import { cn } from '../../utils/cn';

type ModalMode = 'edit' | null;
type ResearchTab = 'create' | 'active';

export function SubmissionPage() {
  const currentUser = useAuthStore((s) => s.currentUser)!;
  const [submissions, setSubmissions] = useState<StudentSubmission[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalMode, setModalMode] = useState<ModalMode>(null);
  const [editingSubmission, setEditingSubmission] = useState<StudentSubmission | null>(null);
  const [correctionSubmission, setCorrectionSubmission] = useState<StudentSubmission | null>(null);
  const [activeTab, setActiveTab] = useState<ResearchTab>('create');
  const [questionnaireOpen, setQuestionnaireOpen] = useState(false);
  const [createdCode, setCreatedCode] = useState<string | null>(null);
  const [viewingDoc, setViewingDoc] = useState<{ url: string; name: string; downloadUrl: string } | null>(null);

  const reloadSubmissions = async () => {
    setSubmissions(await submissionsService.getAllForStudent());
  };

  useEffect(() => {
    void submissionsService.getAllForStudent().then((items) => {
      setSubmissions(items);
      setLoading(false);
    });
  }, [currentUser.id]);

  const handleSubmissionChanged = (updated: StudentSubmission) => {
    setSubmissions((current) => current.map((item) => item.id === updated.id ? updated : item));
    setEditingSubmission(updated);
  };

  const handleQuestionnaireSubmit = async (payload: {
    answers: QuestionnaireAnswers;
    files: File[];
    title: string;
    comment: string;
  }) => {
    const sub = await submissionsService.createWithDocuments(
      currentUser.id,
      'general',
      payload.title,
      payload.files,
      payload.comment,
      payload.answers,
    );
    setSubmissions((current) => [sub, ...current]);
    setCreatedCode(sub.researchCode);
    setQuestionnaireOpen(false);
    setActiveTab('active');
  };

  const handleView = (documentId: string, documentName: string) => {
    setViewingDoc({
      url: submissionsService.getResearchDocumentRawUrl(documentId),
      downloadUrl: submissionsService.getResearchDocumentRawUrl(documentId, true),
      name: documentName,
    });
  };

  /** Resolución del comité: carta de exención, aprobación definitiva o anulación. */
  const handleViewResolution = (annexId: string) => {
    setViewingDoc({
      url: workflowService.getAnnexDocumentRawUrl(annexId),
      downloadUrl: workflowService.getAnnexDocumentRawUrl(annexId, true),
      name: 'Resolucion-CEISH.docx',
    });
  };

  const handleDownload = async (documentId: string, documentName: string) => {
    try {
      await storageService.downloadFromApi(
        submissionsService.getResearchDocumentRawUrl(documentId, true),
        documentName,
      );
    } catch (e) {
      window.alert(`No se pudo descargar el documento: ${(e as Error).message}`);
    }
  };

  const handleDelete = async (submission: StudentSubmission) => {
    if (!window.confirm('¿Estás seguro de que deseas eliminar tu entrega?')) return;
    await submissionsService.remove(submission.id);
    setSubmissions((current) => current.filter((item) => item.id !== submission.id));
  };

  const handleCorrection = async (file: File) => {
    if (!correctionSubmission?.qualificationId) return;
    await workflowService.submitCorrection(correctionSubmission.qualificationId, file);
    await reloadSubmissions();
    setCorrectionSubmission(null);
  };

  return (
    <div className={pageLayout.root}>
      <div className={pageLayout.header}>
        <div>
          <span className={pageLayout.kicker}>Espacio CEISH</span>
          <h1 className={pageLayout.title}>Mis investigaciones</h1>
          <p className={pageLayout.subtitle}>Envía y da seguimiento independiente a cada investigación</p>
        </div>
        {!loading && activeTab === 'active' && (
          <button
            className="inline-flex items-center justify-center gap-1.5 min-h-[34px] px-3 py-2 rounded-[7px] text-[12px] font-bold text-[#d92f2c] border border-transparent hover:bg-red-50 hover:border-red-200 transition-colors"
            onClick={() => setActiveTab('create')}
            type="button"
          >
            <svg width="15" height="15" viewBox="0 0 15 15" fill="none">
              <path d="M7.5 2v11M2 7.5h11" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
            </svg>
            Crear investigación
          </button>
        )}
      </div>

      <div className={pageLayout.body}>
        <div className="flex gap-1.5 mb-2 border-b border-black/10 overflow-x-auto" role="tablist" aria-label="Investigaciones">
          <button
            className={cn(
              'shrink-0 border-0 border-b-2 px-2.5 sm:px-3.5 py-2.5 bg-transparent text-[14px] font-medium cursor-pointer transition-colors',
              activeTab === 'create'
                ? 'border-slate-900 text-slate-900'
                : 'border-transparent text-slate-500 hover:text-slate-900',
            )}
            onClick={() => setActiveTab('create')}
            type="button"
            role="tab"
            aria-selected={activeTab === 'create'}
          >
            Crear investigación
          </button>
          <button
            className={cn(
              'shrink-0 border-0 border-b-2 px-2.5 sm:px-3.5 py-2.5 bg-transparent text-[14px] font-medium cursor-pointer transition-colors',
              activeTab === 'active'
                ? 'border-slate-900 text-slate-900'
                : 'border-transparent text-slate-500 hover:text-slate-900',
            )}
            onClick={() => setActiveTab('active')}
            type="button"
            role="tab"
            aria-selected={activeTab === 'active'}
          >
            Investigaciones activas{' '}
            {!loading && (
              <span className="inline-grid min-w-[18px] h-[18px] ml-1.5 px-1 place-items-center rounded-full bg-black/7 text-slate-700 text-[11px]">
                {submissions.length}
              </span>
            )}
          </button>
        </div>

        {createdCode && (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-3.5 py-3 border border-emerald-200 rounded-[7px] bg-emerald-50 text-emerald-900 text-[13px]">
            <p className="m-0">
              Investigación registrada. Tu código CEISH es{' '}
              <strong className="font-bold tracking-[0.04em]">{createdCode}</strong>. Guárdalo para futuras consultas.
            </p>
            <button
              className="self-start sm:self-auto border-0 bg-transparent text-emerald-800 text-[11px] font-bold cursor-pointer hover:underline"
              type="button"
              onClick={() => setCreatedCode(null)}
            >
              Cerrar aviso
            </button>
          </div>
        )}

        {activeTab === 'create' ? (
          <section className="max-w-[1040px] w-full mx-auto" aria-labelledby="research-type-heading">
            <div className="mb-6 max-w-[560px] mx-auto">
              <h2 id="research-type-heading" className="text-slate-900 text-[21px] font-semibold">
                Sube tu investigación
              </h2>
              <p className="mt-1.5 text-slate-500 text-[13px]">
                Adjunta todos los documentos que necesites. No hay límite de archivos ni tipos predefinidos.
              </p>
            </div>
            <div className="grid grid-cols-1 max-w-[560px] mx-auto gap-4">
              <article className="rise lift flex flex-col p-6 border border-black/10 rounded-xl bg-white">
                <h3 className="text-slate-900 text-[16px] font-semibold">Investigación general</h3>
                <p className="mt-2 mb-5 text-slate-500 text-[12px] leading-relaxed">
                  Sube el protocolo y todos los documentos Word o PDF que formen parte de tu investigación.
                </p>
                <button
                  className={btnClass('primary', 'w-full mt-auto')}
                  onClick={() => setQuestionnaireOpen(true)}
                  type="button"
                >
                  Subir investigación
                </button>
              </article>
            </div>
          </section>
        ) : loading ? (
          <div className={pageLayout.loading}>
            <div className={spinnerClass} />
            <span>Cargando...</span>
          </div>
        ) : submissions.length > 0 ? (
          <div className="mx-auto flex w-full max-w-[1120px] flex-col gap-8">
            {submissions
              .filter((item) => item.qualificationStatus === 'corrections-required' && item.studentId === currentUser.id)
              .map((item) => (
                <p
                  key={item.id}
                  role="status"
                  className="rise flex flex-wrap items-baseline gap-x-4 gap-y-1 rounded-xl bg-[#ef3e3a]/6 px-5 py-4 text-[15px] text-slate-900"
                >
                  <span className="text-[13px] font-medium text-[#b91c1c]">Requiere tu acción</span>
                  {item.researchCode} · sube el informe de correcciones
                  {item.correctionDueAt ? ` antes del ${new Date(item.correctionDueAt).toLocaleDateString('es-EC', { day: 'numeric', month: 'long', year: 'numeric' })}` : ''}
                </p>
              ))}
          <div className="mx-auto w-full max-w-[1120px]">
            {submissions.map((submission, index) => (
              <SubmissionCard
                key={submission.id}
                index={index}
                defaultOpen={submission.qualificationStatus === 'corrections-required'}
                submission={submission}
                isLeader={submission.studentId === currentUser.id}
                onView={handleView}
                onDownload={(docId, docName) => void handleDownload(docId, docName)}
                onEdit={() => { setEditingSubmission(submission); setModalMode('edit'); }}
                onDelete={() => void handleDelete(submission)}
                onSubmitCorrections={() => setCorrectionSubmission(submission)}
                onViewResolution={handleViewResolution}
              />
            ))}
          </div>
          </div>
        ) : (
          <div className={pageLayout.emptyState}>
            <div className="flex">
              <svg width="52" height="52" viewBox="0 0 52 52" fill="none">
                <rect width="52" height="52" rx="14" fill="#fef2f2" />
                <path d="M15 12h22a4 4 0 014 4v20a4 4 0 01-4 4H15a4 4 0 01-4-4V16a4 4 0 014-4z" stroke="#ef3e3a" strokeWidth="1.8" fill="none" />
                <path d="M26 21v10M21 26h10" stroke="#ef3e3a" strokeWidth="1.8" strokeLinecap="round" />
              </svg>
            </div>
            <h2 className={pageLayout.emptyTitle}>Aún no has enviado investigaciones</h2>
            <p className={pageLayout.emptyDesc}>
              Sube tu investigación con todos los documentos que necesites para que un miembro del CEISH la revise y estratifique.
            </p>
            <button className={btnClass('primary')} onClick={() => setActiveTab('create')} type="button">
              Crear investigación
            </button>
          </div>
        )}
      </div>

      {modalMode === 'edit' && editingSubmission && (
        <UploadModal
          submission={editingSubmission}
          onChanged={handleSubmissionChanged}
          onCancel={() => { setModalMode(null); setEditingSubmission(null); }}
        />
      )}
      {questionnaireOpen && (
        <QuestionnaireModal
          onCancel={() => setQuestionnaireOpen(false)}
          onSubmit={handleQuestionnaireSubmit}
        />
      )}
      {correctionSubmission && (
        <CorrectionUploadModal
          onConfirm={handleCorrection}
          onCancel={() => setCorrectionSubmission(null)}
        />
      )}
      {viewingDoc && (
        <DocumentModal
          url={viewingDoc.url}
          downloadUrl={viewingDoc.downloadUrl}
          name={viewingDoc.name}
          subtitle="Documentación enviada"
          onClose={() => setViewingDoc(null)}
        />
      )}
    </div>
  );
}
