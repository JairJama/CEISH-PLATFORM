import { useMemo, useState } from 'react';
import { btnClass } from '../../../shared/components/common/ui';
import { cn } from '../../../utils/cn';

interface Props {
  sampleSize: string;
  onSampleSizeChange: (value: string) => void;
}

const fieldClass =
  'w-full h-[36px] px-2.5 border border-slate-300 rounded-[7px] bg-white text-slate-900 text-[12px] outline-none transition focus:border-[#ef3e3a] focus:ring-3 focus:ring-[#ef3e3a]/15 placeholder:text-slate-400';

export function SampleSizeCalculator({ sampleSize, onSampleSizeChange }: Props) {
  const [population, setPopulation] = useState('');
  const [margin, setMargin] = useState('5');
  const [confidence, setConfidence] = useState<'95' | '99'>('95');

  const result = useMemo(() => {
    const populationSize = Number(population);
    const marginError = Number(margin);
    if (!Number.isFinite(populationSize) || populationSize <= 0) return null;
    if (!Number.isFinite(marginError) || marginError <= 0 || marginError >= 100) return null;
    const z = confidence === '99' ? 2.576 : 1.96;
    const error = marginError / 100;
    const estimate = (z * z * 0.25) / (error * error);
    return Math.min(populationSize, Math.round(estimate));
  }, [population, margin, confidence]);

  return (
    <div className="mt-4 rounded-[10px] border border-slate-200 bg-slate-50/70 p-3.5">
      <div className="flex flex-col gap-0.5">
        <strong className="text-slate-900 text-[12px]">Calculadora de tamaño de muestra</strong>
        <span className="text-slate-500 text-[11px]">
          Referencial para estudios cuantitativos. Puedes ajustar el resultado manualmente.
        </span>
      </div>

      <div className="grid gap-3 mt-3 sm:grid-cols-3">
        <label className="flex flex-col gap-1 text-[10px] font-bold uppercase tracking-[0.06em] text-slate-500">
          Población
          <input
            className={fieldClass}
            type="number"
            min={1}
            step={1}
            value={population}
            onChange={(event) => setPopulation(event.target.value)}
            placeholder="Ej. 100000"
          />
        </label>
        <label className="flex flex-col gap-1 text-[10px] font-bold uppercase tracking-[0.06em] text-slate-500">
          Margen de error (%)
          <input
            className={fieldClass}
            type="number"
            min={0.1}
            max={99}
            step={0.1}
            value={margin}
            onChange={(event) => setMargin(event.target.value)}
          />
        </label>
        <fieldset className="flex flex-col gap-1">
          <legend className="text-[10px] font-bold uppercase tracking-[0.06em] text-slate-500">
            Nivel de confianza
          </legend>
          <div className="flex h-[36px] items-center gap-3">
            {(['95', '99'] as const).map((value) => (
              <label
                key={value}
                className={cn(
                  'inline-flex flex-1 items-center justify-center gap-1.5 h-full border rounded-[7px] text-[12px] cursor-pointer transition-colors',
                  confidence === value
                    ? 'border-[#ef3e3a] bg-red-50 text-slate-900 font-semibold'
                    : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300',
                )}
              >
                <input
                  type="radio"
                  name="sample-confidence"
                  value={value}
                  checked={confidence === value}
                  onChange={() => setConfidence(value)}
                  className="accent-[#ef3e3a]"
                />
                {value}%
              </label>
            ))}
          </div>
        </fieldset>
      </div>

      <div className="flex flex-col sm:flex-row sm:items-end gap-3 mt-3">
        <div className="flex-1 rounded-[7px] border border-slate-200 bg-white px-3 py-2">
          <span className="block text-[10px] font-bold uppercase tracking-[0.06em] text-slate-500">
            Resultado
          </span>
          <strong className="text-[18px] text-slate-900 tabular-nums">
            {result ?? '—'}
          </strong>
          {result !== null && (
            <span className="ml-1 text-slate-500 text-[11px]">personas</span>
          )}
        </div>
        <button
          className={btnClass('outline', 'sm:min-w-[150px]')}
          type="button"
          onClick={() => {
            if (result !== null) onSampleSizeChange(String(result));
          }}
          disabled={result === null}
        >
          Usar resultado
        </button>
      </div>

      <label className="flex flex-col gap-1 mt-3 text-[10px] font-bold uppercase tracking-[0.06em] text-slate-500">
        Tamaño de muestra
        <input
          className={cn(fieldClass, 'max-w-[220px]')}
          type="number"
          min={1}
          step={1}
          value={sampleSize}
          onChange={(event) => onSampleSizeChange(event.target.value)}
          placeholder="Escribe o calcula"
        />
      </label>
    </div>
  );
}
