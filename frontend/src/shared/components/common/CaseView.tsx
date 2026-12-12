import type { ReactNode } from 'react';
import { FileTypeIcon } from './FileTypeIcon';
import { btnClass } from './ui';

/** Migas de pan + navegación entre casos (anterior / siguiente). */
export function CaseNav({
  backLabel = 'Todas las investigaciones',
  position,
  total,
  onBack,
  onPrev,
  onNext,
}: {
  backLabel?: string;
  position: number;
  total: number;
  onBack: () => void;
  onPrev?: () => void;
  onNext?: () => void;
}) {
  const arrow = 'inline-flex items-center justify-center w-9 h-9 rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 transition-colors disabled:opacity-40 disabled:cursor-not-allowed';
  return (
    <nav className="flex flex-wrap items-center justify-between gap-3" aria-label="Navegación del caso">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-1.5 min-h-[40px] -ml-1 px-1 text-[13px] text-slate-600 hover:text-slate-900 transition-colors"
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M15 6l-6 6 6 6" />
        </svg>
        {backLabel}
      </button>
      {total > 1 && (
        <div className="flex items-center gap-2 text-[13px] text-slate-600">
          <span>
            {position} de {total}
          </span>
          <button type="button" className={arrow} onClick={onPrev} disabled={!onPrev} aria-label="Caso anterior">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M15 6l-6 6 6 6" /></svg>
          </button>
          <button type="button" className={arrow} onClick={onNext} disabled={!onNext} aria-label="Caso siguiente">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg>
          </button>
        </div>
      )}
    </nav>
  );
}

/** Tarjeta lateral del expediente (documentos, historial). */
export function SideCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="p-5 bg-white border border-slate-200 rounded-xl flex flex-col gap-3">
      <h3 className="text-[12px] font-semibold uppercase tracking-[0.05em] text-slate-500">{title}</h3>
      {children}
    </section>
  );
}

/** Fila compacta de archivo con acciones Ver / Descargar. */
export function DocRow({
  name,
  caption,
  tone = 'default',
  onView,
  onDownload,
}: {
  name: string;
  caption?: string;
  tone?: 'default' | 'info';
  onView: () => void;
  onDownload: () => void;
}) {
  return (
    <div
      className={
        tone === 'info'
          ? 'flex items-center gap-2.5 p-2.5 rounded-lg border border-indigo-200 bg-indigo-50/50'
          : 'flex items-center gap-2.5 p-2.5 rounded-lg border border-slate-200'
      }
    >
      <FileTypeIcon name={name} className="h-7 shrink-0" />
      <div className="min-w-0 flex-1">
        {caption && <span className="block text-[11px] text-slate-500 truncate">{caption}</span>}
        <span className="block text-[12.5px] font-medium text-slate-900 truncate" title={name}>
          {name}
        </span>
      </div>
      <button type="button" className={btnClass('outline', 'min-h-[30px] px-2.5 py-1 text-[11.5px]')} onClick={onView}>
        Ver
      </button>
      <button
        type="button"
        className={btnClass('ghost', 'min-h-[30px] px-2 py-1')}
        onClick={onDownload}
        aria-label={`Descargar ${name}`}
        title="Descargar"
      >
        <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
          <path d="M8 2.5V10.5M8 10.5L5 7.5M8 10.5L11 7.5M3 13.5H13" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
    </div>
  );
}

export const listGrid = 'lg:grid-cols-[110px_minmax(0,1fr)_210px_170px_20px]';

export function ListChevron() {
  return (
    <svg className="hidden lg:block text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:text-[#ef3e3a]" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M9 6l6 6-6 6" />
    </svg>
  );
}
