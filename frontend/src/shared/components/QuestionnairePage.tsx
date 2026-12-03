import { useEffect, useState } from 'react';
import { Link, useLocation, useParams, useSearchParams } from 'react-router-dom';
import { useAuthStore } from '../../store/authStore';
import { workflowService } from '../../services/workflowService';
import type { QuestionnaireAnswers } from '../questionnaire';
import { QuestionnaireReview, type QuestionnaireViewMode } from './QuestionnaireReview';
import { btnClass, pageLayout, spinnerClass } from './common/ui';
import { cn } from '../../utils/cn';

export function QuestionnairePage() {
  const { submissionId } = useParams<{ submissionId: string }>();
  const role = useAuthStore((state) => state.currentUser?.role);
  const [searchParams, setSearchParams] = useSearchParams();
  const mode: QuestionnaireViewMode = searchParams.get('vista') === 'completa' ? 'full' : 'answers';
  const [title, setTitle] = useState('');
  const [researcher, setResearcher] = useState('');
  const [answers, setAnswers] = useState<QuestionnaireAnswers | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [found, setFound] = useState(true);

  const { pathname } = useLocation();
  const fromQualification = pathname.startsWith('/evaluador/calificacion');
  const backTo = role === 'admin'
    ? `/admin/investigaciones/${submissionId}`
    : fromQualification
      ? '/evaluador/calificacion'
      : '/evaluador/estratificacion';
  const backLabel = role === 'admin'
    ? 'Volver al expediente'
    : fromQualification
      ? 'Volver a calificación'
      : 'Volver a estratificación';

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      if (!submissionId) return;
      try {
        if (role === 'admin') {
          const items = await workflowService.getAdminResearch();
          const research = items.find((item) => item.submission_id === submissionId);
          if (cancelled) return;
          if (!research) {
            setFound(false);
            return;
          }
          setTitle(research.document_name);
          setResearcher(`${research.researcher_name} · ${research.researcher_email}`);
          setAnswers(research.questionnaire);
          return;
        }
        // Un miembro puede llegar aquí desde estratificación o desde la
        // evaluación; el expediente puede estar en cualquiera de las dos.
        const [stratifications, qualifications] = await Promise.all([
          workflowService.getStratificationTasks(),
          workflowService.getQualificationTasks(),
        ]);
        if (cancelled) return;
        const task =
          stratifications.find((item) => item.submission_id === submissionId) ??
          qualifications.find((item) => item.submission_id === submissionId);
        if (!task) {
          setFound(false);
          return;
        }
        setTitle(task.title);
        setResearcher(`${task.researcher_name} · ${task.researcher_email}`);
        setAnswers(task.questionnaire);
      } catch (cause) {
        if (!cancelled) setError((cause as Error).message);
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [role, submissionId]);

  const setMode = (next: QuestionnaireViewMode) => {
    setSearchParams(next === 'full' ? { vista: 'completa' } : {}, { replace: true });
  };

  if (loading) {
    return (
      <div className={cn(pageLayout.root, 'animate-folder-enter')}>
        <div className={cn(pageLayout.body, 'pt-8')}>
          <div className={pageLayout.loading}>
            <div className={spinnerClass} />
            Cargando cuestionario...
          </div>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className={cn(pageLayout.root, 'animate-folder-enter')}>
        <div className={cn(pageLayout.body, 'pt-8')}>
          <div className={pageLayout.alertError}>{error}</div>
        </div>
      </div>
    );
  }

  if (!found) {
    return (
      <div className={cn(pageLayout.root, 'animate-folder-enter')}>
        <div className={cn(pageLayout.body, 'pt-8')}>
          <div className={pageLayout.emptyState}>
            <h2 className={pageLayout.emptyTitle}>Cuestionario no encontrado</h2>
            <Link className={btnClass('outline', 'no-underline')} to={backTo}>
              {backLabel}
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className={cn(pageLayout.root, 'animate-folder-enter')}>
      <div className={pageLayout.header}>
        <div>
          <Link
            className="inline-block mb-3 text-slate-600 text-[12px] font-medium no-underline hover:text-[#d92f2c] transition-colors"
            to={backTo}
          >
            ← {backLabel}
          </Link>
          <span className={pageLayout.kicker}>CUESTIONARIO DEL INVESTIGADOR</span>
          <h1 className={pageLayout.title}>{title || 'Cuestionario'}</h1>
          <p className={pageLayout.subtitle}>{researcher}</p>
        </div>
      </div>

      <div className={pageLayout.body}>
        <div className="p-3.5 sm:p-5 border border-slate-200 rounded-xl bg-white shadow-xs">
          <QuestionnaireReview answers={answers} mode={mode} onModeChange={setMode} />
        </div>
      </div>
    </div>
  );
}
