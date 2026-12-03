import {
  OTHER_ANSWER_SUFFIX,
  OTHER_OPTION,
  formatQuestionnaireAnswer,
  hasOtherAnswer,
  isQuestionVisible,
  isQuestionnaireAnswerEmpty,
  questionnaireQuestions,
  type QuestionnaireAnswers,
  type QuestionnaireQuestion,
} from '../questionnaire';
import { cn } from '../../utils/cn';

export type QuestionnaireViewMode = 'answers' | 'full';

interface Props {
  answers: QuestionnaireAnswers | null | undefined;
  mode?: QuestionnaireViewMode;
  onModeChange?: (mode: QuestionnaireViewMode) => void;
}

function selectedValues(question: QuestionnaireQuestion, answers: QuestionnaireAnswers): string[] {
  const value = answers[question.id];
  if (Array.isArray(value)) return value.filter((item) => item.trim().length > 0);
  if (typeof value === 'string' && value.trim()) return [value];
  return [];
}

function isOptionSelected(question: QuestionnaireQuestion, answers: QuestionnaireAnswers, option: string): boolean {
  return selectedValues(question, answers).includes(option);
}

export function QuestionnaireReview({ answers, mode = 'answers', onModeChange }: Props) {
  const safeAnswers = answers ?? {};
  const visibleQuestions = questionnaireQuestions.filter((question) =>
    isQuestionVisible(question, safeAnswers),
  );
  const answered = visibleQuestions.filter(
    (question) => !isQuestionnaireAnswerEmpty(safeAnswers[question.id]),
  ).length;

  return (
    <section aria-labelledby="research-questionnaire-title">
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 mb-4">
        <div>
          <p className="mb-1 text-[#ef3e3a] text-[10px] font-extrabold tracking-[0.1em]">
            DECLARACIONES DEL INVESTIGADOR
          </p>
          <h2 id="research-questionnaire-title" className="text-slate-900 text-[17px] font-semibold">
            Cuestionario de investigación
          </h2>
        </div>
        <div className="flex items-center gap-2.5 self-start shrink-0">
          {onModeChange && (
            <label className="inline-flex items-center gap-2 cursor-pointer select-none">
              <span className="text-slate-500 text-[11px] font-medium whitespace-nowrap">
                Pregunta completa
              </span>
              <button
                className={cn(
                  'relative w-8 h-[18px] rounded-full border transition-colors shrink-0',
                  mode === 'full' ? 'bg-[#ef3e3a] border-[#ef3e3a]' : 'bg-slate-200 border-slate-300',
                )}
                type="button"
                role="switch"
                aria-checked={mode === 'full'}
                aria-label="Mostrar la pregunta completa con todas las opciones"
                onClick={() => onModeChange(mode === 'full' ? 'answers' : 'full')}
              >
                <span
                  className={cn(
                    'absolute top-[1px] left-[1px] w-3.5 h-3.5 rounded-full bg-white shadow-sm transition-transform',
                    mode === 'full' && 'translate-x-[14px]',
                  )}
                />
              </button>
            </label>
          )}
          <span className="px-2.5 py-1 rounded-full bg-slate-100 border border-slate-200 text-slate-600 text-[11px] font-bold">
            {answered}/{visibleQuestions.length} respondidas
          </span>
        </div>
      </div>

      {answered === 0 ? (
        <p className="text-slate-500 text-[13px]">Esta investigación no tiene respuestas registradas.</p>
      ) : (
        <ol className="grid gap-2.5 m-0 p-0 list-none">
          {visibleQuestions.map((question, questionIndex) => {
            const displayNumber = questionIndex + 1;
            const options = [
              ...(question.options ?? []),
              ...(question.allowOther ? [OTHER_OPTION] : []),
            ];
            const answerText = formatQuestionnaireAnswer(question, safeAnswers) || 'Sin respuesta';

            return (
              <li key={question.id} className="px-3.5 py-3 border border-slate-200 rounded-md bg-white">
                <div className="flex items-start gap-2.5">
                  <span className="grid w-6 h-6 shrink-0 place-items-center rounded-md bg-red-50 border border-red-200 text-[#ef3e3a] text-[10px] font-extrabold">
                    {displayNumber}
                  </span>
                  <div className="min-w-0">
                    <strong className="text-slate-800 text-[12px] font-semibold leading-normal break-words">
                      {question.label}
                    </strong>
                    {(mode === 'answers' || options.length === 0) && (
                      <p className="m-0 mt-1.5 text-slate-900 text-[13px] leading-relaxed whitespace-pre-wrap break-words">
                        {answerText}
                      </p>
                    )}
                  </div>
                </div>

                {mode === 'full' && options.length > 0 && (
                  <ul className="grid gap-1.5 mt-3 sm:ml-[34px] m-0 p-0 list-none" aria-label={`Opciones de la pregunta ${displayNumber}`}>
                    {options.map((option) => {
                      const selected = isOptionSelected(question, safeAnswers, option);
                      const otherDetail = option === OTHER_OPTION && hasOtherAnswer(safeAnswers, question.id)
                        ? safeAnswers[`${question.id}${OTHER_ANSWER_SUFFIX}`]
                        : null;
                      return (
                        <li
                          key={option}
                          className={cn(
                            'flex items-start gap-2 px-2.5 py-2 rounded-[7px] border text-[12px] leading-normal',
                            selected
                              ? 'border-[#ef3e3a] bg-red-50/70 text-slate-900 font-medium'
                              : 'border-slate-200 bg-slate-50 text-slate-500',
                          )}
                        >
                          <span
                            className={cn(
                              'mt-0.5 grid w-3.5 h-3.5 shrink-0 place-items-center rounded-full border',
                              selected ? 'border-[#ef3e3a] bg-[#ef3e3a]' : 'border-slate-300 bg-white',
                            )}
                            aria-hidden="true"
                          >
                            {selected && <span className="block w-1.5 h-1.5 rounded-full bg-white" />}
                          </span>
                          <span>
                            {option}
                            {typeof otherDetail === 'string' && otherDetail.trim() ? `: ${otherDetail.trim()}` : ''}
                            {selected && <span className="sr-only"> (seleccionada por el investigador)</span>}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                )}

              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
