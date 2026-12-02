import { useMemo, useRef, useState } from 'react';
import {
  OTHER_ANSWER_SUFFIX,
  OTHER_OPTION,
  SAMPLE_SIZE_SUFFIX,
  hasOtherAnswer,
  isQuestionVisible,
  isQuestionnaireAnswerEmpty,
  questionnaireQuestions,
  type QuestionnaireAnswer,
  type QuestionnaireAnswers,
  type QuestionnaireQuestion,
} from '../../../shared/questionnaire';
import { btnClass } from '../../../shared/components/common/ui';
import { cn } from '../../../utils/cn';
import { submissionsService } from '../../../services/submissions';
import { ResearchUploadFields } from './ResearchUploadFields';
import { SampleSizeCalculator } from './SampleSizeCalculator';

interface Props {
  onCancel: () => void;
  onSubmit: (payload: {
    answers: QuestionnaireAnswers;
    files: File[];
    title: string;
    comment: string;
  }) => Promise<void>;
}

function answerId(question: QuestionnaireQuestion): string {
  return `questionnaire-question-${question.id}`;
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
    q18: 'CARRERA ODONTOLOGIA, ULEAM, MANTA',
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
    q70: 'Investigaciones con recopilación de información de forma anónima, como cuestionarios, entrevistas anónimas, donde no se registren datos que permitan la identificación de los participantes (datos personales), datos sensibles, población vulnerable, ni se traten aspectos sensibles de su conducta',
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
  const [files, setFiles] = useState<File[]>([]);
  const [title, setTitle] = useState('');
  const [comment, setComment] = useState('');
  const [invalidIds, setInvalidIds] = useState<string[]>([]);
  const [uploadInvalid, setUploadInvalid] = useState({ title: false, files: false });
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
  const answeredCount = visibleQuestions.filter((question) => !questionHasError(question, answers)).length;
  const progress = visibleQuestions.length > 0
    ? Math.round((answeredCount / visibleQuestions.length) * 100)
    : 0;

  const setAnswer = (questionId: string, value: QuestionnaireAnswer) => {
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
  };

  const setOtherAnswer = (questionId: string, value: string) => {
    setAnswers((current) => ({ ...current, [`${questionId}${OTHER_ANSWER_SUFFIX}`]: value }));
    setInvalidIds((current) => current.filter((id) => id !== questionId));
    setError(null);
  };

  const toggleMultiple = (question: QuestionnaireQuestion, option: string) => {
    const current = answers[question.id];
    const values = Array.isArray(current) ? current : [];
    const next = values.includes(option)
      ? values.filter((value) => value !== option)
      : [...values, option];
    setAnswer(question.id, next);
    if (!next.includes(OTHER_OPTION)) {
      setAnswers((previous) => {
        const copy = { ...previous };
        delete copy[`${question.id}${OTHER_ANSWER_SUFFIX}`];
        return copy;
      });
    }
  };

  const updateCard = (question: QuestionnaireQuestion, index: number, value: string) => {
    const current = answers[question.id];
    const items = Array.isArray(current) && current.length > 0 ? [...current] : [''];
    items[index] = value;
    setAnswer(question.id, items);
  };

  const addCard = (question: QuestionnaireQuestion) => {
    const current = answers[question.id];
    const items = Array.isArray(current) ? current : [];
    setAnswer(question.id, [...items, '']);
  };

  const removeCard = (question: QuestionnaireQuestion, index: number) => {
    const current = answers[question.id];
    const items = Array.isArray(current) ? current : [];
    setAnswer(question.id, items.filter((_, itemIndex) => itemIndex !== index));
  };

  const fillDemoData = () => {
    setAnswers(buildDemoAnswers());
    setTitle(DEMO_TITLE);
    setComment(DEMO_COMMENT);
    setFiles((current) => (current.length > 0 ? current : [createDemoPdf()]));
    setInvalidIds([]);
    setUploadInvalid({ title: false, files: false });
    setError(null);
  };

  const handleSubmit = async (skipCedulaCheck = false) => {
    const invalid = visibleQuestions
      .filter((question) => questionHasError(question, answers))
      .map((question) => question.id);
    const missingTitle = title.trim().length === 0;
    const missingFiles = files.length === 0;

    setUploadInvalid({ title: missingTitle, files: missingFiles });

    if (invalid.length > 0 || missingTitle || missingFiles) {
      setInvalidIds(invalid);
      const missingData = invalid.length + (missingTitle ? 1 : 0) + (missingFiles ? 1 : 0);
      setError(`Faltan ${missingData} dato(s) obligatorio(s). Revisa lo marcado en el cuestionario y en la sección de documentos.`);
      if (invalid.length > 0) {
        document.getElementById(answerId(questionnaireQuestions.find((q) => q.id === invalid[0])!))
          ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      } else {
        uploadRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
      return;
    }

    if (!skipCedulaCheck) {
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
            document.getElementById(answerId(questionnaireQuestions.find((q) => q.id === 'q10')!))
              ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
            return;
          }
        } catch {
          // Si la verificación falla (p. ej. sin conexión), no bloqueamos el
          // envío: el backend igual valida el formato al crear la investigación.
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
        title: title.trim(),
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

  const handleConfirmCedulasAnyway = () => {
    setMissingCedulas(null);
    void handleSubmit(true);
  };

  const inputBaseClass =
    'w-full mt-3.5 px-3 py-2.5 border border-slate-300 rounded-[7px] bg-white text-slate-900 text-[13px] outline-none transition focus:border-[#ef3e3a] focus:ring-3 focus:ring-[#ef3e3a]/15 placeholder:text-slate-400';

  return (
    <div className="fixed inset-0 z-[1200] flex items-center justify-center sm:p-4 bg-slate-900/55 backdrop-blur-[6px]" role="presentation">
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
              Los siguientes números de cédula no se encuentran en el sistema:{' '}
              <strong>{missingCedulas.join(', ')}</strong>. Revísalos o, si están correctos, se vincularán
              automáticamente cuando esa persona se registre.
            </p>
            <div className="flex gap-2 self-start">
              <button className={btnClass('outline')} type="button" onClick={handleReviewCedulas}>
                Revisar
              </button>
              <button className={btnClass('primary')} type="button" onClick={handleConfirmCedulasAnyway}>
                Enviar igualmente
              </button>
            </div>
          </div>
        )}

        <div className="flex-1 overflow-y-auto px-3.5 sm:px-7 pt-4 sm:pt-[22px] pb-3" ref={bodyRef}>
          <div className="max-w-[1040px] mx-auto">
            <ol className="grid gap-3.5 p-0 list-none">
              {visibleQuestions.map((question, questionIndex) => {
                const displayNumber = questionIndex + 1;
                const isInvalid = invalidIds.includes(question.id);
                const value = answers[question.id];
                const cardItems = Array.isArray(value) ? value : [];
                const cardRows = cardItems.length > 0 ? cardItems : [''];

                return (
                  <li
                    className={cn(
                      'p-3.5 sm:p-[18px] border rounded-[10px] bg-white shadow-2xs transition-all',
                      isInvalid
                        ? 'border-red-400 ring-3 ring-[#ef3e3a]/15'
                        : 'border-slate-200',
                    )}
                    id={answerId(question)}
                    key={question.id}
                  >
                    <div className="flex items-start gap-3">
                      <span className="grid shrink-0 w-7 h-7 place-items-center border border-red-200 rounded-[7px] bg-red-50 text-[#ef3e3a] text-[12px] font-extrabold">
                        {displayNumber}
                      </span>
                      <div>
                        <p className="m-0 text-slate-900 text-[13px] font-semibold leading-relaxed break-words">
                          {question.label}
                        </p>
                        <span className="block mt-1 text-slate-400 text-[10px] tracking-[0.04em] uppercase">
                          Respuesta necesaria
                        </span>
                      </div>
                    </div>

                    {question.type === 'single' && (
                      <div className="grid gap-2 mt-3.5 sm:pl-10" role="radiogroup" aria-label={`Pregunta ${displayNumber}`}>
                        {[...(question.options ?? []), ...(question.allowOther ? [OTHER_OPTION] : [])].map((option) => {
                          const selected = value === option;
                          return (
                            <label
                              className={cn(
                                'flex items-start gap-2.5 px-3 py-2.5 border rounded-[7px] text-[12px] leading-normal cursor-pointer transition-colors',
                                selected
                                  ? 'border-[#ef3e3a] bg-red-50/70 text-slate-900 font-medium'
                                  : 'border-slate-200 bg-slate-50/60 text-slate-700 hover:border-slate-300 hover:bg-slate-100/70',
                              )}
                              key={option}
                            >
                              <input
                                type="radio"
                                name={question.id}
                                value={option}
                                checked={selected}
                                onChange={() => setAnswer(question.id, option)}
                                className="shrink-0 mt-0.5 accent-[#ef3e3a]"
                              />
                              <span>{option}</span>
                            </label>
                          );
                        })}
                      </div>
                    )}

                    {question.type === 'multiple' && (
                      <div className="grid gap-2 mt-3.5 sm:pl-10" aria-label={`Pregunta ${displayNumber}`}>
                        {[...(question.options ?? []), ...(question.allowOther ? [OTHER_OPTION] : [])].map((option) => {
                          const selected = Array.isArray(value) && value.includes(option);
                          return (
                            <label
                              className={cn(
                                'flex items-start gap-2.5 px-3 py-2.5 border rounded-[7px] text-[12px] leading-normal cursor-pointer transition-colors',
                                selected
                                  ? 'border-[#ef3e3a] bg-red-50/70 text-slate-900 font-medium'
                                  : 'border-slate-200 bg-slate-50/60 text-slate-700 hover:border-slate-300 hover:bg-slate-100/70',
                              )}
                              key={option}
                            >
                              <input
                                type="checkbox"
                                value={option}
                                checked={selected}
                                onChange={() => toggleMultiple(question, option)}
                                className="shrink-0 mt-0.5 accent-[#ef3e3a]"
                              />
                              <span>{option}</span>
                            </label>
                          );
                        })}
                      </div>
                    )}

                    {question.type === 'cards' && (
                      <div className="flex flex-col gap-2 mt-3.5 sm:pl-10" aria-label={`Pregunta ${displayNumber}`}>
                        {cardRows.map((item, index) => (
                          <div
                            className="flex items-center gap-2 p-2.5 border border-slate-200 rounded-[7px] bg-slate-50/60"
                            key={`${question.id}-card-${index}`}
                          >
                            <span className="grid shrink-0 w-6 h-6 place-items-center rounded-full border border-red-200 bg-white text-[#ef3e3a] text-[10px] font-extrabold">
                              {index + 1}
                            </span>
                            <input
                              className="flex-1 w-full px-2.5 py-2 border border-slate-300 rounded-[7px] bg-white text-slate-900 text-[12px] outline-none transition focus:border-[#ef3e3a] focus:ring-3 focus:ring-[#ef3e3a]/15 placeholder:text-slate-400"
                              type="text"
                              inputMode={question.id === 'q10' ? 'numeric' : undefined}
                              maxLength={question.id === 'q10' ? 10 : undefined}
                              value={item}
                              onChange={(event) => {
                                const raw = event.target.value;
                                const next = question.id === 'q10' ? raw.replace(/\D/g, '').slice(0, 10) : raw;
                                updateCard(question, index, next);
                              }}
                              placeholder={
                                question.id === 'q10'
                                  ? 'Número de cédula (10 dígitos)'
                                  : 'Escribe el nombre y agrega otra tarjeta si es necesario'
                              }
                            />
                            {cardItems.length > 0 && (
                              <button
                                className="grid shrink-0 w-8 h-8 place-items-center border border-slate-300 rounded-[7px] bg-white text-slate-500 cursor-pointer transition-colors hover:border-red-300 hover:bg-red-50 hover:text-[#d92f2c]"
                                type="button"
                                onClick={() => removeCard(question, index)}
                                aria-label={`Quitar elemento ${index + 1}`}
                              >
                                <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true">
                                  <path d="M3.5 3.5l7 7M10.5 3.5l-7 7" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
                                </svg>
                              </button>
                            )}
                          </div>
                        ))}
                        <button
                          className={btnClass('outline', 'self-start')}
                          type="button"
                          onClick={() => addCard(question)}
                        >
                          <svg width="13" height="13" viewBox="0 0 13 13" fill="none" aria-hidden="true">
                            <path d="M6.5 2v9M2 6.5h9" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                          </svg>
                          Agregar otra
                        </button>
                      </div>
                    )}

                    {question.type === 'text' && (
                      <input
                        className={inputBaseClass}
                        type="text"
                        value={typeof value === 'string' ? value : ''}
                        onChange={(event) => setAnswer(question.id, event.target.value)}
                        placeholder="Escriba su respuesta"
                      />
                    )}

                    {question.type === 'textarea' && (
                      <textarea
                        className={cn(inputBaseClass, 'min-h-[110px] resize-y leading-relaxed')}
                        value={typeof value === 'string' ? value : ''}
                        onChange={(event) => setAnswer(question.id, event.target.value)}
                        placeholder="Escriba su respuesta"
                        rows={5}
                      />
                    )}

                    {question.type === 'date' && (
                      <input
                        className={cn(inputBaseClass, 'max-w-[240px]')}
                        type="date"
                        value={typeof value === 'string' ? value : ''}
                        onChange={(event) => setAnswer(question.id, event.target.value)}
                      />
                    )}

                    {question.calculator && (
                      <SampleSizeCalculator
                        sampleSize={typeof answers[`${question.id}${SAMPLE_SIZE_SUFFIX}`] === 'string'
                          ? answers[`${question.id}${SAMPLE_SIZE_SUFFIX}`] as string
                          : ''}
                        onSampleSizeChange={(sampleSize) => setAnswer(`${question.id}${SAMPLE_SIZE_SUFFIX}`, sampleSize)}
                      />
                    )}

                    {question.allowOther && hasOtherAnswer(answers, question.id) && (
                      <input
                        className={cn(inputBaseClass, 'border-red-300 bg-red-50/40')}
                        type="text"
                        value={typeof answers[`${question.id}${OTHER_ANSWER_SUFFIX}`] === 'string'
                          ? answers[`${question.id}${OTHER_ANSWER_SUFFIX}`] as string
                          : ''}
                        onChange={(event) => setOtherAnswer(question.id, event.target.value)}
                        placeholder="Detalle la opción Otras"
                      />
                    )}

                    {isInvalid && <p className="mt-2.5 text-[#d92f2c] text-[11px] font-medium">Esta pregunta es obligatoria.</p>}
                  </li>
                );
              })}
            </ol>

            <section
              className={cn(
                'mt-4 p-3.5 sm:p-[18px] border rounded-[10px] bg-white shadow-2xs',
                uploadInvalid.title || uploadInvalid.files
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
                    Este es el último paso: adjunta el protocolo y todos los documentos Word o PDF que formen parte de tu investigación.
                  </p>
                </div>
              </div>
              <div className="mt-4 sm:pl-10">
                <ResearchUploadFields
                  title={title}
                  comment={comment}
                  files={files}
                  onTitleChange={(value) => {
                    setTitle(value);
                    setUploadInvalid((current) => ({ ...current, title: false }));
                    setError(null);
                  }}
                  onCommentChange={setComment}
                  onFilesChange={(nextFiles) => {
                    setFiles(nextFiles);
                    setUploadInvalid((current) => ({ ...current, files: false }));
                    setError(null);
                  }}
                  titleError={uploadInvalid.title}
                  filesError={uploadInvalid.files}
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
