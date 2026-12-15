import type { StudentSubmission } from '../../shared/types/platform.types';

export type SubmissionFilter = 'all' | 'consent' | 'stratification' | 'evaluation' | 'corrections' | 'approved' | 'cancelled';

export const FILTER_OPTIONS: { id: SubmissionFilter; label: string }[] = [
  { id: 'all', label: 'Todas' },
  { id: 'consent', label: 'En revisión de Anexo 3' },
  { id: 'stratification', label: 'En estratificación' },
  { id: 'evaluation', label: 'En evaluación' },
  { id: 'corrections', label: 'Con correcciones' },
  { id: 'approved', label: 'Aprobadas' },
  { id: 'cancelled', label: 'Canceladas' },
];

/** Estado único de una investigación para filtrarla (cada una cae en exactamente uno). */
export function filterStateOf(s: StudentSubmission): Exclude<SubmissionFilter, 'all'> {
  const q = s.qualificationStatus;
  if (s.classificationStatus === 'cancelled' || s.closureAnnexId || q === 'cancelled' || q === 'expired') return 'cancelled';
  if (s.classificationStatus === 'awaiting-consent') return s.consent?.decision === 'corrections-required' ? 'corrections' : 'consent';
  if (q === 'approved') return 'approved';
  if (q === 'corrections-required') return 'corrections';
  if (s.classificationStatus === 'classified' || q) return 'evaluation';
  return 'stratification';
}

export function matchesFilter(s: StudentSubmission, filter: SubmissionFilter): boolean {
  return filter === 'all' || filterStateOf(s) === filter;
}
