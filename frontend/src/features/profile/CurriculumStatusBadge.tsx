import type { CurriculumStatus } from '../../services/curriculum';
import { badgeClass } from '../../shared/components/common/ui';

const labels = { empty: 'Sin registrar', draft: 'Incompleta', complete: 'Completa' };

export function CurriculumStatusBadge({ status }: { status: CurriculumStatus | null }) {
  if (!status) return <span className="text-slate-400" aria-label="No aplica">—</span>;
  return <span className={badgeClass(status === 'complete' ? 'success' : status === 'draft' ? 'warning' : 'neutral')}>{labels[status]}</span>;
}
