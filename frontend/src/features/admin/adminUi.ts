import type { ResearchStage, RiskLevel } from '../../services/workflowService';

/** Etiqueta y colores de cada etapa del trámite en las vistas de administración. */
export const STAGE_META: Record<ResearchStage, { label: string; dot: string; chip: string }> = {
  unassigned: { label: 'Sin responsable', dot: 'bg-[#ef3e3a]', chip: 'bg-red-50 text-red-800' },
  stratification: { label: 'Estratificación', dot: 'bg-indigo-500', chip: 'bg-indigo-50 text-indigo-800' },
  evaluation: { label: 'Evaluación ética', dot: 'bg-amber-500', chip: 'bg-amber-50 text-amber-800' },
  approved: { label: 'Con dictamen', dot: 'bg-emerald-500', chip: 'bg-emerald-50 text-emerald-800' },
  cancelled: { label: 'Cancelada', dot: 'bg-slate-400', chip: 'bg-slate-100 text-slate-700' },
  expired: { label: 'Anulada por plazo', dot: 'bg-slate-400', chip: 'bg-slate-100 text-slate-700' },
};

export const RISK_META: Record<RiskLevel, { label: string; chip: string }> = {
  'no-risk': { label: 'Sin riesgo', chip: 'bg-emerald-50 text-emerald-800' },
  'minimal-risk': { label: 'Riesgo mínimo', chip: 'bg-amber-50 text-amber-800' },
  'greater-than-minimal': { label: 'Mayor al mínimo', chip: 'bg-red-50 text-red-800' },
};

const AVATAR_TONES = [
  'bg-indigo-100 text-indigo-800',
  'bg-emerald-100 text-emerald-800',
  'bg-amber-100 text-amber-800',
  'bg-rose-100 text-rose-800',
  'bg-sky-100 text-sky-800',
  'bg-violet-100 text-violet-800',
];

export function initials(name: string) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase()).join('');
}

/** Color estable por persona para sus iniciales. */
export function avatarTone(seed: string) {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  return AVATAR_TONES[hash % AVATAR_TONES.length];
}

export function formatDate(value: string | null | undefined, withTime = false) {
  if (!value) return '';
  return new Date(value).toLocaleString('es-EC', withTime
    ? { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }
    : { day: '2-digit', month: 'short', year: 'numeric' });
}

const CYCLE_LABELS: Record<string, string> = {
  'pending-review': 'en revisión',
  'corrections-required': 'correcciones solicitadas',
  resubmitted: 'correcciones recibidas',
  reviewed: 'revisada',
  approved: 'aprobada',
};

/** Resumen corto del punto en que está la evaluación ética. */
export function cycleSummary(cycle: { number: number; status: string; correction_due_at: string | null } | null) {
  if (!cycle) return '';
  if (cycle.status === 'corrections-required' && cycle.correction_due_at)
    return `Revisión ${cycle.number} · correcciones hasta el ${formatDate(cycle.correction_due_at)}`;
  return `Revisión ${cycle.number} · ${CYCLE_LABELS[cycle.status] ?? cycle.status}`;
}

export const segmentedClass = (active: boolean) =>
  `min-h-[36px] rounded-lg px-3.5 text-[13px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-hover ${
    active ? 'bg-white text-slate-900 shadow-[0_1px_2px_rgba(0,0,0,0.08)]' : 'text-slate-600 hover:text-slate-900'
  }`;
