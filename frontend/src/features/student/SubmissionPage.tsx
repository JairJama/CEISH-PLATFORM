import { Link } from 'react-router-dom';
import { useCurriculum } from '../profile/useCurriculum';
import { useEffect, useState } from 'react';
import { useAuthStore } from '../../store/authStore';
import { submissionsService } from '../../services/submissions';
import type { StudentSubmission } from '../../shared/types/platform.types';
import { SubmissionCard } from './components/SubmissionCard';
import { CorrectionUploadModal } from './components/CorrectionUploadModal';
import { QuestionnaireModal } from './components/QuestionnaireModal';
import { workflowService } from '../../services/workflowService';
import { storageService } from '../../services/storage';
import type { QuestionnaireAnswers } from '../../shared/questionnaire';
import { DocumentModal } from '../../shared/components/DocumentModal';
import { FILTER_OPTIONS, matchesFilter, type SubmissionFilter } from './submissionFilters';
import { cn } from '../../utils/cn';
import { btnClass, pageLayout, spinnerClass } from '../../shared/components/common/ui';
import { DropletNotice } from '../../shared/components/common/DropletNotice';

type ResearchTab = 'create' | 'active';

export function SubmissionPage() {
  const { profile, error: profileError, retry } = useCurriculum();
  const canCreate = profile?.status === 'complete';
  const currentUser = useAuthStore((s) => s.currentUser)!;
  const [submissions, setSubmissions] = useState<StudentSubmission[]>([]);
  const [loading, setLoading] = useState(true);
  const [correctionSubmission, setCorrectionSubmission] = useState<StudentSubmission | null>(null);
  const [selectedTab, setActiveTab] = useState<ResearchTab | null>(null);
  const [filter, setFilter] = useState<SubmissionFilter>('all');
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
  };

  const handleQuestionnaireSubmit = async (payload: {
    answers: QuestionnaireAnswers;
    files: File[];
    annex3?: File;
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
      payload.annex3,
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


  const handleCorrection = async (file: File) => {
    if (!correctionSubmission?.qualificationId) return;
    await workflowService.submitCorrection(correctionSubmission.qualificationId, file);
    await reloadSubmissions();
    setCorrectionSubmission(null);
  };

  // Con investigaciones se abre en "activas"; sin ellas (o mientras carga) se decide por los datos.
  const activeTab: ResearchTab = !canCreate ? 'active' : selectedTab ?? (loading || submissions.length > 0 ? 'active' : 'create');

  const filtered = submissions.filter((item) => matchesFilter(item, filter));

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
            className="inline-flex items-center justify-center gap-1.5 min-h-[34px] px-3 py-2 rounded-[7px] text-[12px] font-bold text-[#d92f2c] border border-transparent hover:bg-red-50 hover:border-red-200 transition-colors disabled:cursor-not-allowed disabled:opacity-45"
            disabled={!canCreate}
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
        {!canCreate && (
          <div role="status" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-black/10 bg-white p-4 text-[13px]">
            {profileError ? (
              <><span>{profileError}</span><button type="button" className={btnClass()} onClick={retry}>Reintentar</button></>
            ) : !profile ? 'Consultando tu hoja de vida…' : (
              <>
                <div>
                  <p className="font-semibold">Creación de investigaciones bloqueada</p>
                  <p className="mt-1 text-slate-600">Completa tu hoja de vida para solicitar una nueva revisión.</p>
                </div>
                <Link to="/investigador/hoja-de-vida" className={btnClass('primary')}>Completar hoja de vida</Link>
              </>
            )}
          </div>
        )}
        <div className="mb-2 flex flex-wrap items-end justify-between gap-x-6 border-b border-black/10">
          <div className="flex gap-1.5 overflow-x-auto" role="tablist" aria-label="Investigaciones">
            <button
              className={cn(
                'shrink-0 border-0 border-b-2 px-2.5 sm:px-3.5 py-2.5 bg-transparent text-[14px] font-medium cursor-pointer transition-colors',
                'disabled:opacity-50 disabled:cursor-not-allowed',
                activeTab === 'create'
                  ? 'border-slate-900 text-slate-900'
                  : 'border-transparent text-slate-500 hover:text-slate-900',
              )}
              disabled={!canCreate}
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
          {activeTab === 'active' && !loading && submissions.length > 0 && (
            <div
              className="flex flex-wrap items-center gap-1 pb-2 sm:justify-end"
              role="group"
              aria-label="Filtrar investigaciones por estado"
            >
              {FILTER_OPTIONS.map((option) => {
                const count = submissions.filter((item) => matchesFilter(item, option.id)).length;
                const selected = filter === option.id;
                return (
                  <button
                    key={option.id}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => setFilter(option.id)}
                    className={cn(
                      'inline-flex items-center gap-2 rounded-full border-0 px-3.5 py-1.5 text-[13px] font-medium cursor-pointer transition-all duration-200 outline-none',
                      'focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 focus-visible:ring-offset-[#fbfbfb]',
                      selected
                        ? 'bg-brand text-white shadow-[0_6px_14px_-6px_rgb(239_62_58/70%)]'
                        : 'bg-black/[0.045] text-slate-700 hover:bg-black/[0.08] hover:text-slate-900',
                      !selected && count === 0 && 'text-slate-400',
                    )}
                  >
                    {option.label}
                    <span
                      className={cn(
                        'grid min-w-[20px] place-items-center rounded-full px-1.5 text-[11px] font-semibold leading-5 transition-colors',
                        selected ? 'bg-white/25 text-white' : 'bg-black/[0.07] text-slate-600',
                      )}
                    >
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {createdCode && <DropletNotice code={createdCode} onClose={() => setCreatedCode(null)} />}

        {activeTab === 'create' ? (
          <section
            className="rise mx-auto flex w-full max-w-[760px] flex-col items-center px-2 py-6 text-center sm:py-10"
            aria-labelledby="create-research-heading"
          >
            <span className="text-[13px] font-medium text-[#d92f2c]">Comité de Ética CEISH</span>
            <h2 id="create-research-heading" className="mt-3 text-[30px] font-semibold leading-[1.15] tracking-[-0.02em] text-slate-900 sm:text-[38px]">
              Crear investigación
            </h2>
            <p className="mt-4 max-w-[54ch] text-[15px] leading-relaxed text-slate-600">
              Sube tu protocolo y los documentos que forman parte de tu investigación. Un miembro del CEISH la
              revisará y te dará seguimiento paso a paso, hasta emitir su resolución.
            </p>

            <ol className="m-0 mt-10 grid w-full list-none grid-cols-1 gap-6 p-0 text-left sm:grid-cols-2 lg:grid-cols-4" aria-label="Cómo funciona el proceso">
              {[
                ['Envío', 'Completa el cuestionario y adjunta tus documentos. Si hay Anexo 3, un representante de la comunidad lo revisa primero.'],
                ['Estratificación', 'Un miembro del CEISH clasifica el nivel de riesgo de tu investigación.'],
                ['Calificación', 'Un consultor externo evalúa el proyecto. Si hay observaciones, tienes 30 días para corregir.'],
                ['Resolución', 'Recibes la carta de exención o la aprobación definitiva, o la anulación si no procede.'],
              ].map(([title, desc], i) => (
                <li key={title} className="rise border-t border-black/15 pt-4" style={{ '--i': i + 2 } as React.CSSProperties}>
                  <span className="font-mono text-[12px] text-slate-500">0{i + 1}</span>
                  <p className="mt-1.5 text-[15px] font-medium text-slate-900">{title}</p>
                  <p className="mt-1 text-[13px] leading-snug text-slate-500">{desc}</p>
                </li>
              ))}
            </ol>

            <button
              className={btnClass('primary', 'mt-10 min-h-[48px] px-10 text-[15px]')}
              disabled={!canCreate}
              onClick={() => setQuestionnaireOpen(true)}
              type="button"
            >
              Crear investigación
            </button>
            <p className="mt-3 text-[12px] text-slate-500">Puedes seguir el estado de cada investigación desde esta misma pantalla.</p>
          </section>
        ) : loading ? (
          <div className={pageLayout.loading}>
            <div className={spinnerClass} />
            <span>Cargando...</span>
          </div>
        ) : submissions.length > 0 ? (
          <div className="mx-auto flex w-full max-w-[1120px] flex-col gap-8">
            {submissions
              .filter((item) => item.studentId === currentUser.id && (item.qualificationStatus === 'corrections-required' || (item.classificationStatus === 'awaiting-consent' && item.consent?.decision === 'corrections-required')))
              .map((item) => (
                <p
                  key={item.id}
                  role="status"
                  className="rise flex flex-wrap items-baseline gap-x-4 gap-y-1 rounded-xl bg-[#ef3e3a]/6 px-5 py-4 text-[15px] text-slate-900"
                >
                  <span className="text-[13px] font-medium text-[#b91c1c]">Requiere tu acción</span>
                  {item.researchCode} · {item.classificationStatus === 'awaiting-consent' ? 'corrige el Anexo 3' : 'sube el informe de correcciones'}
                  {item.correctionDueAt ? ` antes del ${new Date(item.correctionDueAt).toLocaleDateString('es-EC', { day: 'numeric', month: 'long', year: 'numeric' })}` : ''}
                </p>
              ))}
          <div className="mx-auto w-full max-w-[1120px]">
            {filtered.length === 0 && (
              <p role="status" className="py-14 text-center text-[14px] text-slate-500">
                No tienes investigaciones en este estado.{' '}
                <button type="button" className="border-0 bg-transparent p-0 font-medium text-slate-900 underline cursor-pointer" onClick={() => setFilter('all')}>
                  Ver todas
                </button>
              </p>
            )}
            {filtered.map((submission, index) => (
              <SubmissionCard
                key={submission.id}
                index={index}
                defaultOpen={submission.qualificationStatus === 'corrections-required' || (submission.classificationStatus === 'awaiting-consent' && submission.consent?.decision === 'corrections-required')}
                submission={submission}
                isLeader={submission.studentId === currentUser.id}
                onView={handleView}
                onDownload={(docId, docName) => void handleDownload(docId, docName)}
                onCollaboratorAdded={handleSubmissionChanged}
                onSubmitCorrections={() => setCorrectionSubmission(submission)}
                onViewResolution={handleViewResolution}
              />
            ))}
          </div>
          </div>
        ) : (
          <div className={pageLayout.emptyState}>
            <h2 className={pageLayout.emptyTitle}>Aún no has enviado investigaciones</h2>
            <p className={pageLayout.emptyDesc}>Cuando envíes una, aquí podrás seguir cómo avanza.</p>
            {canCreate && (
              <button className={btnClass('primary')} onClick={() => setActiveTab('create')} type="button">
                Crear investigación
              </button>
            )}
          </div>
        )}
      </div>

      {canCreate && questionnaireOpen && (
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
