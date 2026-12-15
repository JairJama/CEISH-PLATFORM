import { memo } from 'react';
import {
  OTHER_OPTION,
  questionnaireAnswerId,
  type QuestionnaireAnswer,
  type QuestionnaireQuestion,
} from '../../../shared/questionnaire';
import { btnClass } from '../../../shared/components/common/ui';
import { cn } from '../../../utils/cn';
import { SampleSizeCalculator } from './SampleSizeCalculator';

const inputBaseClass =
  'w-full mt-3.5 px-3 py-2.5 border border-slate-300 rounded-[7px] bg-white text-slate-900 text-[13px] outline-none transition focus:border-[#ef3e3a] focus:ring-3 focus:ring-[#ef3e3a]/15 placeholder:text-slate-400';

interface Props {
  children?: React.ReactNode;
  question: QuestionnaireQuestion;
  displayNumber: number;
  isInvalid: boolean;
  value: QuestionnaireAnswer | undefined;
  otherValue: string | undefined;
  sampleValue: string | undefined;
  collaboratorsNone: boolean;
  onAnswer: (questionId: string, value: QuestionnaireAnswer) => void;
  onOtherAnswer: (questionId: string, value: string) => void;
  onToggleMultiple: (question: QuestionnaireQuestion, option: string) => void;
  onUpdateCard: (question: QuestionnaireQuestion, index: number, value: string) => void;
  onAddCard: (question: QuestionnaireQuestion) => void;
  onRemoveCard: (question: QuestionnaireQuestion, index: number) => void;
  onSampleSizeChange: (questionId: string, value: string) => void;
  onToggleCollaboratorsNone: (checked: boolean) => void;
}

function QuestionnaireQuestionCardImpl({
  question,
  children,
  displayNumber,
  isInvalid,
  value,
  otherValue,
  sampleValue,
  collaboratorsNone,
  onAnswer,
  onOtherAnswer,
  onToggleMultiple,
  onUpdateCard,
  onAddCard,
  onRemoveCard,
  onSampleSizeChange,
  onToggleCollaboratorsNone,
}: Props) {
  const cardItems = Array.isArray(value) ? value : [];
  const cardRows = cardItems.length > 0 ? cardItems : [''];
  const isCollaboratorsQuestion = question.id === 'q10';
  const hasOther = question.allowOther && (Array.isArray(value) ? value.includes(OTHER_OPTION) : value === OTHER_OPTION);

  return (
    <li
      className={cn(
        'p-3.5 sm:p-[18px] border rounded-[10px] bg-white shadow-2xs transition-all',
        isInvalid ? 'border-red-400 ring-3 ring-[#ef3e3a]/15' : 'border-slate-200',
      )}
      id={questionnaireAnswerId(question)}
    >
      <div className="flex items-start gap-3">
        <span className="grid shrink-0 w-7 h-7 place-items-center border border-red-200 rounded-[7px] bg-red-50 text-[#ef3e3a] text-[12px] font-extrabold">
          {displayNumber}
        </span>
        <div>
          <p className="m-0 text-slate-900 text-[13px] font-semibold leading-relaxed break-words">
            {question.label}
          </p>
          <span className="block mt-1 text-slate-400 text-[10px] tracking-[0.04em] ">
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
                  onChange={() => onAnswer(question.id, option)}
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
                  onChange={() => onToggleMultiple(question, option)}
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
          {isCollaboratorsQuestion && (
            <label className="flex items-start gap-2.5 px-3 py-2.5 border border-slate-200 rounded-[7px] bg-slate-50/60 text-[12px] leading-normal cursor-pointer">
              <input
                type="checkbox"
                checked={collaboratorsNone}
                onChange={(event) => onToggleCollaboratorsNone(event.target.checked)}
                className="shrink-0 mt-0.5 accent-[#ef3e3a]"
              />
              <span>No tengo otros investigadores ni colaboradores en este protocolo</span>
            </label>
          )}
          {!collaboratorsNone && (
            <>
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
                      onUpdateCard(question, index, next);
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
                      onClick={() => onRemoveCard(question, index)}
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
                onClick={() => onAddCard(question)}
              >
                <svg width="13" height="13" viewBox="0 0 13 13" fill="none" aria-hidden="true">
                  <path d="M6.5 2v9M2 6.5h9" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                </svg>
                Agregar otra
              </button>
            </>
          )}
        </div>
      )}

      {question.type === 'text' && (
        <input
          className={inputBaseClass}
          type="text"
          value={typeof value === 'string' ? value : ''}
          onChange={(event) => onAnswer(question.id, event.target.value)}
          placeholder="Escriba su respuesta"
        />
      )}

      {question.type === 'textarea' && (
        <textarea
          className={cn(inputBaseClass, 'min-h-[110px] resize-y leading-relaxed')}
          value={typeof value === 'string' ? value : ''}
          onChange={(event) => onAnswer(question.id, event.target.value)}
          placeholder="Escriba su respuesta"
          rows={5}
        />
      )}

      {question.type === 'date' && (
        <input
          className={cn(inputBaseClass, 'max-w-[240px]')}
          type="date"
          value={typeof value === 'string' ? value : ''}
          onChange={(event) => onAnswer(question.id, event.target.value)}
        />
      )}

      {question.calculator && (
        <SampleSizeCalculator
          sampleSize={typeof sampleValue === 'string' ? sampleValue : ''}
          onSampleSizeChange={(sample) => onSampleSizeChange(question.id, sample)}
        />
      )}

      {question.allowOther && hasOther && (
        <input
          className={cn(inputBaseClass, 'border-red-300 bg-red-50/40')}
          type="text"
          value={typeof otherValue === 'string' ? otherValue : ''}
          onChange={(event) => onOtherAnswer(question.id, event.target.value)}
          placeholder="Detalle la opción Otras"
        />
      )}

      {isInvalid && <p className="mt-2.5 text-[#d92f2c] text-[11px] font-medium">Esta pregunta es obligatoria.</p>}
      {children}
    </li>
  );
}

export const QuestionnaireQuestionCard = memo(QuestionnaireQuestionCardImpl);
