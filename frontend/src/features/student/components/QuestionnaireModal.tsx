import { useCallback, useMemo, useRef, useState } from 'react';
import {
  OTHER_ANSWER_SUFFIX,
  SAMPLE_SIZE_SUFFIX,
  hasOtherAnswer,
  isQuestionVisible,
  isQuestionnaireAnswerEmpty,
  questionnaireAnswerId,
  questionnaireQuestions,
  type QuestionnaireAnswer,
  type QuestionnaireAnswers,
  type QuestionnaireQuestion,
} from '../../../shared/questionnaire';
import { btnClass } from '../../../shared/components/common/ui';
import { cn } from '../../../utils/cn';
import { submissionsService } from '../../../services/submissions';
import { ConsentUpload } from './ConsentUpload';
import { ResearchUploadFields } from './ResearchUploadFields';
import { QuestionnaireQuestionCard } from './QuestionnaireQuestionCard';

interface Props {
  onCancel: () => void;
  onSubmit: (payload: {
    answers: QuestionnaireAnswers;
    files: File[];
    annex3?: File;
    title: string;
    comment: string;
  }) => Promise<void>;
}

const DEMO_TITLE = 'Protocolo de prueba para envio de investigacion';
const DEMO_COMMENT = 'Datos de prueba generados automaticamente. No usar en produccion.';

function defaultDemoAnswer(question: QuestionnaireQuestion): QuestionnaireAnswer {
  if (question.type === 'multiple') {
    const fallback = question.options?.includes('NO APLICA') ? 'NO APLICA' : question.options?.[0];
    return fallback ? [fallback] : ['NO APLICA'];
  }
  if (question.id === 'q10') return ['1234567890', '0987654321'];
  if (question.type === 'cards') return ['ULEAM MANTA'];
  if (question.type === 'date') return question.id === 'q9' ? '2027-09-30' : '2027-03-01';
  if (question.type === 'textarea') {
    return 'Poblacion de estudio: estudiantes de odontologia de la ULEAM. Muestra: 120 participantes seleccionados por muestreo aleatorio simple.';
  }
  if (question.options?.length) return question.options[0];
  if (question.id === 'q21') return '500';
  if (question.id === 'q22') return DEMO_TITLE.toUpperCase();
  if (question.id === 'q23') return 'Determinar la percepcion de los participantes sobre el protocolo de prueba.';
  return 'DATO DE PRUEBA';
}

function buildDemoAnswers(): QuestionnaireAnswers {
  const preferred: QuestionnaireAnswers = {
    q3: 'REVISIÓN',
    q4: ['NO APLICA'],
    q5: 'NO',
    q11: 'ULEAM',
    q12: 'SÍ',
    q13: 'ULEAM',
    q14: 'NO',
    q18: ['CARRERA ODONTOLOGIA, ULEAM, MANTA'],
    q16: 'SÍ',
    q17: 'SÍ',
    q20: 'AUTOFINANCIAMIENTO',
    q24: 'PRIMARIA (USA DATOS ORIGINALES)',
    q27: 'CUALITATIVO',
    q32: 'NO',
    q38: 'NO APLICA',
    q39: ['18 Y MAYORES'],
    q40: 'NO',
    q41: 'NO',
    q53: 'SECUNDARIA (DATOS PREVIAMENTE RECOLECTADOS)',
    q57: 'NO',
    q59: 'NO',
    q60: 'NO',
    q61: 'ANÓNIMO',
    q64: 'ALMACENADOS TEMPORALMENTE POR EL INVESTIGADOR PRINCIPAL POR 3 MESES PARA DESPUÉS SER ELIMINADOS DE FORMA SEGURA, LO CUAL ADEMÁS CATEGORIZA SU CONSENTIMIENTO INFORMADO COMO ESPECÍFICO',
    q66: ['CONSENTIMIENTO INFORMADO SUSCRITO POR EL PARTICIPANTE'],
    q67: 'NO',
  };

  const answers: QuestionnaireAnswers = {};
  let pending = true;
  while (pending) {
    pending = false;
    for (const question of questionnaireQuestions) {
      if (!isQuestionVisible(question, answers) || !isQuestionnaireAnswerEmpty(answers[question.id])) continue;
      answers[question.id] = preferred[question.id] ?? defaultDemoAnswer(question);
      if (question.calculator) answers[`${question.id}${SAMPLE_SIZE_SUFFIX}`] = '120';
      pending = true;
    }
  }
  return answers;
}

function createDemoPdf(): File {
  const content = '%PDF-1.1\n1 0 obj<</Type/Catalog>>endobj\ntrailer<>\n%%EOF\n';
  return new File([content], 'protocolo-prueba.pdf', { type: 'application/pdf' });
}

function questionHasError(question: QuestionnaireQuestion, answers: QuestionnaireAnswers): boolean {
  if (!isQuestionVisible(question, answers)) return false;
  if (question.id === 'q10' && answers.q10_none === 'SI') return false;
  if (isQuestionnaireAnswerEmpty(answers[question.id])) return true;
  if (question.allowOther && hasOtherAnswer(answers, question.id)) {
    const detail = answers[`${question.id}${OTHER_ANSWER_SUFFIX}`];
    return typeof detail !== 'string' || detail.trim().length === 0;
  }
  if (question.id === 'q10') {
    const value = answers[question.id];
    const items = Array.isArray(value) ? value : [];
    return items.some((item) => item.trim().length > 0 && !/^\d{10}$/.test(item.trim()));
  }
  return false;
}

function buildAnswers(
  questions: QuestionnaireQuestion[],
  answers: QuestionnaireAnswers,
): QuestionnaireAnswers {
  const sanitized: QuestionnaireAnswers = {};
  for (const question of questions) {
    const value = answers[question.id];

    if (question.id === 'q10' && answers.q10_none === 'SI') {
      sanitized.q10_none = 'SI';
      continue;
    }

    if (value === undefined) continue;

    if (question.type === 'cards' && Array.isArray(value)) {
      const items = value.map((item) => item.trim()).filter((item) => item.length > 0);
      if (items.length > 0) sanitized[question.id] = items;
      continue;
    }

    sanitized[question.id] = value;

    if (question.allowOther && hasOtherAnswer(answers, question.id)) {
      const detail = answers[`${question.id}${OTHER_ANSWER_SUFFIX}`];
      if (typeof detail === 'string' && detail.trim()) {
        sanitized[`${question.id}${OTHER_ANSWER_SUFFIX}`] = detail.trim();
      }
    }

    if (question.calculator) {
      const sample = answers[`${question.id}${SAMPLE_SIZE_SUFFIX}`];
      if (typeof sample === 'string' && sample.trim()) {
        sanitized[`${question.id}${SAMPLE_SIZE_SUFFIX}`] = sample.trim();
      }
    }
  }
  return sanitized;
}

export function QuestionnaireModal({ onCancel, onSubmit }: Props) {
  const [answers, setAnswers] = useState<QuestionnaireAnswers>({});
  const [annex3, setAnnex3] = useState<File>();
  const needsConsent = Array.isArray(answers.q66) && (answers.q66.some(value => value !== 'Otras' && value !== 'NO APLICA') ||
    /\b(?:consentimiento|asentimiento)\b/i.test(String(answers.q66_other ?? '')));
  if (!needsConsent && annex3) setAnnex3(undefined);
  const [files, setFiles] = useState<File[]>([]);
  const [comment, setComment] = useState('');
  const [invalidIds, setInvalidIds] = useState<string[]>([]);
  const [filesInvalid, setFilesInvalid] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [checkingCedulas, setCheckingCedulas] = useState(false);
  const [missingCedulas, setMissingCedulas] = useState<string[] | null>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const uploadRef = useRef<HTMLElement>(null);

  const visibleQuestions = useMemo(
    () => questionnaireQuestions.filter((question) => isQuestionVisible(question, answers)),
    [answers],
  );
  const answeredCount = visibleQuestions.filter((question) => !questionHasError(question, answers) && !(question.id === 'q66' && needsConsent && !annex3)).length;
  const progress = visibleQuestions.length > 0
    ? Math.round((answeredCount / visibleQuestions.length) * 100)
    : 0;

  // Actualiza una respuesta y limpia en cascada las preguntas condicionales
  // que dejan de ser visibles como consecuencia del cambio. Se mantiene
  // estable (sin depender de `answers`) para que las tarjetas memoizadas no
  // pierdan su memoización en cada tecla.
  const setAnswer = useCallback((questionId: string, value: QuestionnaireAnswer) => {
    setAnswers((current) => {
      const next = { ...current, [questionId]: value };
      let changed = true;
      while (changed) {
        changed = false;
        for (const question of questionnaireQuestions) {
          if (isQuestionVisible(question, next)) continue;
          const extraKeys = [
            question.id,
            `${question.id}${OTHER_ANSWER_SUFFIX}`,
            `${question.id}${SAMPLE_SIZE_SUFFIX}`,
          ];
          if (!extraKeys.some((key) => next[key] !== undefined)) continue;
          for (const key of extraKeys) delete next[key];
          changed = true;
        }
      }
      return next;
    });
    setInvalidIds((current) => current.filter((id) => id !== questionId));
    setError(null);
    if (questionId === 'q10') setMissingCedulas(null);
  }, []);

  const setOtherAnswer = useCallback((questionId: string, value: string) => {
    setAnswers((current) => ({ ...current, [`${questionId}${OTHER_ANSWER_SUFFIX}`]: value }));
    setInvalidIds((current) => current.filter((id) => id !== questionId));
    setError(null);
  }, []);

  const toggleMultiple = useCallback((question: QuestionnaireQuestion, option: string) => {
    const hasNoApplica = question.options?.includes('NO APLICA') ?? false;
    setAnswers((current) => {
      const existing = current[question.id];
      const values = Array.isArray(existing) ? existing : [];
      let nextValues: string[];
      if (hasNoApplica && option === 'NO APLICA') {
        nextValues = values.includes('NO APLICA') ? [] : ['NO APLICA'];
      } else if (hasNoApplica && values.includes('NO APLICA')) {
        nextValues = [option];
      } else {
        nextValues = values.includes(option)
          ? values.filter((item) => item !== option)
          : [...values, option];
      }
      const next = { ...current, [question.id]: nextValues };
      if (!nextValues.includes('Otras')) delete next[`${question.id}${OTHER_ANSWER_SUFFIX}`];
      return next;
    });
    setInvalidIds((current) => current.filter((id) => id !== question.id));
    setError(null);
  }, []);

  const updateCard = useCallback((question: QuestionnaireQuestion, index: number, value: string) => {
    setAnswers((current) => {
      const existing = current[question.id];
      const items = Array.isArray(existing) && existing.length > 0 ? [...existing] : [''];
      items[index] = value;
      return { ...current, [question.id]: items };
    });
    setInvalidIds((current) => current.filter((id) => id !== question.id));
    setError(null);
    if (question.id === 'q10') setMissingCedulas(null);
  }, []);

  const addCard = useCallback((question: QuestionnaireQuestion) => {
    setAnswers((current) => {
      const existing = current[question.id];
      const items = Array.isArray(existing) ? existing : [];
      return { ...current, [question.id]: [...items, ''] };
    });
  }, []);

  const removeCard = useCallback((question: QuestionnaireQuestion, index: number) => {
    setAnswers((current) => {
      const existing = current[question.id];
      const items = Array.isArray(existing) ? existing : [];
      return { ...current, [question.id]: items.filter((_, itemIndex) => itemIndex !== index) };
    });
  }, []);

  const toggleCollaboratorsNone = useCallback((checked: boolean) => {
    setAnswers((current) => {
      const next = { ...current };
      if (checked) {
        next.q10_none = 'SI';
        next.q10 = [];
      } else {
        delete next.q10_none;
      }
      return next;
    });
    setInvalidIds((current) => current.filter((id) => id !== 'q10'));
    setError(null);
    setMissingCedulas(null);
  }, []);

  const fillDemoData = () => {
    setAnswers(buildDemoAnswers());
    setComment(DEMO_COMMENT);
    setFiles((current) => (current.length > 0 ? current : [createDemoPdf()]));
    setInvalidIds([]);
    setFilesInvalid(false);
    setError(null);
  };

  const handleSubmit = async () => {
    const invalid = visibleQuestions
      .filter((question) => questionHasError(question, answers) || (question.id === 'q66' && needsConsent && !annex3))
      .map((question) => question.id);
    const missingFiles = files.length === 0;

    setFilesInvalid(missingFiles);

    if (invalid.length > 0 || missingFiles) {
      setInvalidIds(invalid);
      const missingData = invalid.length + (missingFiles ? 1 : 0);
      setError(`Faltan ${missingData} dato(s) obligatorio(s). Revisa lo marcado en el cuestionario y en la sección de documentos.`);
      if (invalid.length > 0) {
        document.getElementById(questionnaireAnswerId(questionnaireQuestions.find((q) => q.id === invalid[0])!))
          ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      } else {
        uploadRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
      return;
    }

    {
      const q10Value = answers.q10;
      const cedulas = (Array.isArray(q10Value) ? q10Value : [])
        .map((item) => item.trim())
        .filter((item) => item.length > 0);
      if (cedulas.length > 0) {
        setCheckingCedulas(true);
        setError(null);
        try {
          const missing = await submissionsService.checkCedulas(cedulas);
          if (missing.length > 0) {
            setMissingCedulas(missing);
            document.getElementById(questionnaireAnswerId(questionnaireQuestions.find((q) => q.id === 'q10')!))
              ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
            return;
          }
        } catch {
          // Si la verificación falla (p. ej. sin conexión), el backend igual
          // rechaza cédulas sin cuenta al crear la investigación.
        } finally {
          setCheckingCedulas(false);
        }
      }
    }

    setSubmitting(true);
    setError(null);
    try {
      await onSubmit({
        answers: buildAnswers(visibleQuestions, answers),
        files,
        annex3: needsConsent ? annex3 : undefined,
        // El título de la investigación es la respuesta "título de su protocolo".
        title: String(answers.q22 ?? '').trim(),
        comment: comment.trim(),
      });
    } catch (cause) {
      setError((cause as Error).message || 'No se pudo enviar la investigación.');
      bodyRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleReviewCedulas = () => {
    setMissingCedulas(null);
  };

  return (
    // Sin backdrop-blur: el diálogo tapa ~96% de la pantalla y el blur a pantalla completa se recalculaba en cada frame de scroll (lag en GPUs integradas).
    <div className="fixed inset-0 z-[1200] flex items-center justify-center sm:p-4 bg-slate-900/60" role="presentation">
      <section
        className="flex flex-col w-screen h-[100dvh] sm:w-[min(1440px,98vw)] sm:h-[min(96vh,1100px)] overflow-hidden sm:border sm:border-slate-200 sm:rounded-[14px] bg-slate-50 shadow-2xl text-slate-900"
        role="dialog"
        aria-modal="true"
        aria-labelledby="questionnaire-title"
      >
        <header className="flex items-start justify-between gap-5 px-4 sm:px-7 pt-5 pb-4 sm:pt-6 sm:pb-[18px] border-b border-slate-200 bg-[radial-gradient(circle_at_12%_0%,rgba(239,62,58,0.08),transparent_38%)] bg-white">
          <div>
            <p className="m-0 mb-1.5 text-[#ef3e3a] text-[10px] font-extrabold tracking-[0.12em]">
              REVISIÓN PROTOCOLO CEISH-ULEAM / INVESTIGADOR
            </p>
            <h2 className="m-0 text-slate-900 text-[21px] sm:text-[26px] font-semibold tracking-[-0.035em]" id="questionnaire-title">
              Cuestionario de investigación
            </h2>
            <p className="mt-1.5 text-slate-500 text-[13px]">
              Completa las preguntas aplicables y adjunta la documentación al final antes de enviar tu investigación.
            </p>
          </div>
          <button
            className="grid shrink-0 w-[34px] h-[34px] place-items-center border border-slate-300 rounded-[7px] bg-white text-slate-600 cursor-pointer transition-colors hover:border-red-300 hover:bg-red-50 hover:text-[#d92f2c] disabled:opacity-50"
            type="button"
            onClick={onCancel}
            aria-label="Cerrar cuestionario"
            disabled={submitting}
          >
            <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true">
              <path d="M4 4l10 10M14 4L4 14" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
            </svg>
          </button>
        </header>

        <div
          className="flex items-center gap-3 px-4 sm:px-7 py-2.5 sm:py-3 border-b border-slate-200 bg-white text-slate-500 text-[11px]"
          aria-label={`${answeredCount} de ${visibleQuestions.length} preguntas respondidas`}
        >
          <div className="flex-1 h-1.5 overflow-hidden rounded-full bg-slate-200">
            <span
              className="block h-full rounded-full bg-gradient-to-r from-[#ef3e3a] to-[#f05c58] transition-all duration-200"
              style={{ width: `${progress}%` }}
            />
          </div>
          <strong className="text-slate-900 text-[11px]">{answeredCount}/{visibleQuestions.length}</strong>
          <span>{progress}% completado</span>
        </div>

        {error && (
          <div
            className="mx-4 sm:mx-7 mt-3 sm:mt-4 px-3.5 py-3 border border-red-200 rounded-[7px] bg-red-50 text-[#b91c1c] text-[13px]"
            role="alert"
          >
            {error}
          </div>
        )}

        {missingCedulas && missingCedulas.length > 0 && (
          <div
            className="flex flex-col gap-2.5 mx-4 sm:mx-7 mt-3 sm:mt-4 px-3.5 py-3 border border-amber-200 rounded-[7px] bg-amber-50 text-amber-900 text-[13px]"
            role="alert"
          >
            <p className="m-0">
              Estas cédulas no pertenecen a investigadores registrados:{' '}
              <strong>{missingCedulas.join(', ')}</strong>. Solo puedes agregar personas que ya tengan cuenta.
              Quítalas del cuestionario; cuando se registren, podrás agregarlas desde tu investigación enviada.
            </p>
            <div className="flex gap-2 self-start">
              <button className={btnClass('outline')} type="button" onClick={handleReviewCedulas}>
                Revisar
              </button>
            </div>
          </div>
        )}

        <div className="flex-1 overflow-y-auto px-3.5 sm:px-7 pt-4 sm:pt-[22px] pb-3" ref={bodyRef}>
          <div className="max-w-[1040px] mx-auto">
            <ol className="grid gap-3.5 p-0 list-none">
              {visibleQuestions.map((question, questionIndex) => (
                <QuestionnaireQuestionCard
                  key={question.id}
                  question={question}
                  displayNumber={questionIndex + 1}
                  isInvalid={invalidIds.includes(question.id)}
                  value={answers[question.id]}
                  otherValue={answers[`${question.id}${OTHER_ANSWER_SUFFIX}`] as string | undefined}
                  sampleValue={answers[`${question.id}${SAMPLE_SIZE_SUFFIX}`] as string | undefined}
                  collaboratorsNone={question.id === 'q10' && answers.q10_none === 'SI'}
                  onAnswer={setAnswer}
                  onOtherAnswer={setOtherAnswer}
                  onToggleMultiple={toggleMultiple}
                  onUpdateCard={updateCard}
                  onAddCard={addCard}
                  onRemoveCard={removeCard}
                  onSampleSizeChange={setAnswer}
                  onToggleCollaboratorsNone={toggleCollaboratorsNone}
                >
                  {question.id === 'q66' && needsConsent && (
                    <ConsentUpload file={annex3} disabled={submitting} invalid={invalidIds.includes('q66')} onChange={file => {
                      setAnnex3(file);
                      if (file) setInvalidIds(ids => ids.filter(id => id !== 'q66'));
                      setError(null);
                    }} />
                  )}
                </QuestionnaireQuestionCard>
              ))}
            </ol>

            <section
              className={cn(
                'mt-4 p-3.5 sm:p-[18px] border rounded-[10px] bg-white shadow-2xs',
                filesInvalid
                  ? 'border-red-400 ring-3 ring-[#ef3e3a]/15'
                  : 'border-slate-200',
              )}
              ref={uploadRef}
              aria-labelledby="questionnaire-upload-title"
            >
              <div className="flex items-start gap-3">
                <span className="grid shrink-0 w-7 h-7 place-items-center border border-red-200 rounded-[7px] bg-red-50 text-[#ef3e3a] text-[12px] font-extrabold">
                  +
                </span>
                <div>
                  <h3 className="m-0 text-slate-900 text-[13px] font-semibold" id="questionnaire-upload-title">
                    Documentos de la investigación
                  </h3>
                  <p className="m-0 mt-1 text-slate-500 text-[11px]">
                    Este es el último paso: adjunta el protocolo y los demás documentos Word o PDF. No repitas el Anexo 3 en esta sección.
                  </p>
                </div>
              </div>
              <div className="mt-4 sm:pl-10">
                <ResearchUploadFields
                  comment={comment}
                  files={files}
                  onCommentChange={setComment}
                  onFilesChange={(nextFiles) => {
                    setFiles(nextFiles);
                    setFilesInvalid(false);
                    setError(null);
                  }}
                  filesError={filesInvalid}
                  disabled={submitting}
                  idPrefix="questionnaire-research"
                />
              </div>
            </section>
          </div>
        </div>

        <footer className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4 px-4 sm:px-7 py-3.5 sm:py-4 border-t border-slate-200 bg-white">
          <p className="m-0 text-slate-500 text-[11px]">La información y los documentos serán revisados por el administrador del CEISH.</p>
          <div className="flex justify-end gap-2.5">
            {import.meta.env.DEV && (
              <button
                className={btnClass('ghost')}
                type="button"
                onClick={fillDemoData}
                disabled={submitting}
                title="Solo aparece en desarrollo. Rellena el cuestionario para probar el envío."
              >
                Rellenar prueba
              </button>
            )}
            <button className={btnClass('outline')} type="button" onClick={onCancel} disabled={submitting || checkingCedulas}>
              Cancelar
            </button>
            <button
              className={btnClass('primary')}
              type="button"
              onClick={() => void handleSubmit()}
              disabled={submitting || checkingCedulas}
            >
              {submitting ? 'Enviando…' : checkingCedulas ? 'Verificando cédulas…' : 'Enviar investigación'}
            </button>
          </div>
        </footer>
      </section>
    </div>
  );
}
