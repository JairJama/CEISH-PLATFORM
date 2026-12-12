import { cn } from '../../../utils/cn';

import type { Stage, StageState } from './stages';

const STATE_TEXT: Record<StageState, string> = {
  done: 'completada',
  current: 'en curso',
  todo: 'pendiente',
  blocked: 'cerrada',
};

const BAR: Record<StageState, string> = {
  done: 'bg-slate-900',
  current: 'bg-[#ef3e3a]',
  todo: 'bg-black/10',
  blocked: 'bg-[#b91c1c]/45',
};

const LABEL: Record<StageState, string> = {
  done: 'text-slate-900',
  current: 'text-slate-900 font-medium',
  todo: 'text-slate-500',
  blocked: 'text-[#b91c1c]',
};

/** Riel de progreso: tres tramos que se dibujan al aparecer. El estado también se dice con texto. */
export function ProcessRail({ stages, className }: { stages: Stage[]; className?: string }) {
  return (
    <ol className={cn('m-0 grid list-none grid-cols-3 gap-2 p-0', className)} aria-label="Avance del expediente">
      {stages.map((stage, index) => (
        <li key={stage.label} className="min-w-0">
          <div className="h-[3px] overflow-hidden rounded-full bg-black/6">
            <div className={cn('grow-x h-full w-full rounded-full', BAR[stage.state])} style={{ '--i': index } as React.CSSProperties} />
          </div>
          <p className={cn('mt-2 truncate text-[12px] leading-none', LABEL[stage.state])}>
            {stage.label}
            <span className="sr-only"> — {STATE_TEXT[stage.state]}</span>
          </p>
        </li>
      ))}
    </ol>
  );
}
