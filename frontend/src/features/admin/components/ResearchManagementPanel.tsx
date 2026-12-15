import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  workflowService,
  type AdminResearchItem,
  type ResearchStage,
  type RiskLevel,
} from '../../../services/workflowService';
import { btnClass, modalLayout, pageLayout, spinnerClass, btnBase } from '../../../shared/components/common/ui';
import { cn } from '../../../utils/cn';
import { RISK_META, STAGE_META, cycleSummary, formatDate, initials, ROLE_TONE } from '../adminUi';

const PAGE_SIZE = 10;
const STAGE_ORDER: ResearchStage[] = ['consent', 'unassigned', 'stratification', 'evaluation', 'approved', 'cancelled', 'expired'];
type SortKey = 'recent' | 'oldest' | 'deadline';

function isStage(value: string | null): value is ResearchStage {
  return STAGE_ORDER.some((stage) => stage === value);
}

function responsibleOf(item: AdminResearchItem) {
  if (item.stage === 'consent') return item.representative_name;
  return item.qualifier_name ?? item.stratifier_name;
}

function lastActivity(item: AdminResearchItem) {
  return item.annexes.reduce((latest, annex) =>
    annex.createdAt && annex.createdAt > latest ? annex.createdAt : latest, item.submitted_at);
}

function stageDetail(item: AdminResearchItem) {
  switch (item.stage) {
    case 'consent': return !item.representative_name ? 'Esperando representante' :
      item.consent_versions[0]?.decision === 'corrections-required' ? 'En corrección' : 'En revisión';
    case 'unassigned': return 'Pendiente de asignación';
    case 'stratification': return item.annexes.some((annex) => annex.annexNumber === 23) ? 'Anexo 23 firmado' : 'Anexo 23 pendiente';
    case 'evaluation': return cycleSummary(item.current_cycle) || 'Evaluación por iniciar';
    case 'approved': return item.annexes.some((annex) => annex.annexNumber === 11) ? 'Exenta · Anexo 11' : 'Aprobada · Anexo 13';
    case 'expired': return 'Plazo de correcciones vencido';
    default: return 'Trámite cerrado';
  }
}

/** Tres tramos: estratificación, evaluación y dictamen. */
function StageBar({ stage }: { stage: ResearchStage }) {
  const done = { consent: 0, unassigned: 0, stratification: 0, evaluation: 1, approved: 3, cancelled: 0, expired: 0 }[stage];
  const current = { consent: -1, unassigned: -1, stratification: 0, evaluation: 1, approved: -1, cancelled: -1, expired: -1 }[stage];
  const closed = stage === 'cancelled' || stage === 'expired';
  return (
    <span className="flex gap-[3px]" aria-hidden="true">
      {[0, 1, 2].map((step) => (
        <span key={step} className={cn('h-[5px] w-9 rounded-full',
          closed ? 'bg-slate-300'
            : step < done ? 'bg-emerald-500'
              : step === current ? (stage === 'stratification' ? 'bg-indigo-500' : 'bg-amber-500')
                : 'bg-slate-200')} />
      ))}
    </span>
  );
}

export function ResearchManagementPanel() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [research, setResearch] = useState<AdminResearchItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [query, setQuery] = useState('');
  const [responsible, setResponsible] = useState('');
  const [risk, setRisk] = useState<'' | RiskLevel>('');
  const [sort, setSort] = useState<SortKey>('recent');
  const [page, setPage] = useState(1);
  const stageParam = searchParams.get('etapa');
  const stage: ResearchStage | 'all' = isStage(stageParam) ? stageParam : 'all';

  useEffect(() => {
    let current = true;
    void workflowService.getAdminResearch()
      .then((items) => { if (current) setResearch(items); })
      .catch((cause: Error) => { if (current) setError(cause.message); });
    return () => { current = false; };
  }, [attempt]);

  const counts = useMemo(() => {
    const result = Object.fromEntries(STAGE_ORDER.map((key) => [key, 0])) as Record<ResearchStage, number>;
    research?.forEach((item) => { result[item.stage] += 1; });
    return result;
  }, [research]);

  const responsibles = useMemo(() =>
    [...new Set((research ?? []).map(responsibleOf).filter((name): name is string => Boolean(name)))]
      .sort((a, b) => a.localeCompare(b, 'es')), [research]);

  const filtered = useMemo(() => {
    const text = query.trim().toLocaleLowerCase('es');
    const items = (research ?? []).filter((item) =>
      (stage === 'all' || item.stage === stage) &&
      (!responsible || responsibleOf(item) === responsible) &&
      (!risk || item.risk_level === risk) &&
      (!text || [item.research_code, item.title, item.researcher_name, item.researcher_cedula ?? '']
        .join(' ').toLocaleLowerCase('es').includes(text)));
    const deadline = (item: AdminResearchItem) => item.current_cycle?.correction_due_at ?? '9999';
    return items.sort((a, b) => {
      if (sort === 'deadline') return deadline(a).localeCompare(deadline(b));
      const diff = lastActivity(a).localeCompare(lastActivity(b));
      return sort === 'oldest' ? diff : -diff;
    });
  }, [research, stage, responsible, risk, query, sort]);

  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, pages);
  const pageItems = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  const pickStage = (next: ResearchStage | 'all') => {
    setPage(1);
    setSearchParams(next === 'all' ? {} : { etapa: next }, { replace: true });
  };

  const tabs: Array<{ key: ResearchStage | 'all'; label: string; dot: string; count: number }> = [
    { key: 'all', label: 'Todas', dot: 'bg-slate-900', count: research?.length ?? 0 },
    ...STAGE_ORDER
      // Sin responsable y anulada por plazo son excepcionales: solo se muestran si hay casos.
      .filter((key) => !['unassigned', 'expired'].includes(key) || counts[key] > 0)
      .map((key) => ({ key, label: STAGE_META[key].label, dot: STAGE_META[key].dot, count: counts[key] })),
  ];
  const selectClass = cn(modalLayout.input, 'h-10 w-auto rounded-xl');

  return (
    <div className={pageLayout.root}>
      <div className={pageLayout.header}>
        <div>
          <span className={pageLayout.kicker}>Espacio CEISH</span>
          <h1 className={pageLayout.title}>Investigaciones</h1>
          <p className={pageLayout.subtitle}>Todas las investigaciones registradas, su etapa y quién las tiene a cargo.</p>
        </div>
      </div>

      <div className={pageLayout.body}>
        {error ? (
          <div className={pageLayout.alertError} role="alert">
            <p>{error}</p>
            <button className={btnClass('outline', 'mt-2')} type="button" onClick={() => { setError(null); setAttempt((value) => value + 1); }}>
              Reintentar
            </button>
          </div>
        ) : !research ? (
          <div className={pageLayout.loading} role="status"><div className={spinnerClass} aria-hidden="true" />Cargando investigaciones…</div>
        ) : (
          <>
            <div role="group" aria-label="Filtrar por etapa" className="grid grid-cols-[repeat(auto-fit,minmax(140px,1fr))] gap-2.5">
              {tabs.map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  aria-pressed={stage === tab.key}
                  onClick={() => pickStage(tab.key)}
                  className={cn(
                    'flex flex-col items-start gap-1.5 rounded-xl border bg-white px-4 py-3.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-hover',
                    stage === tab.key ? 'border-slate-900 shadow-[0_1px_3px_rgba(0,0,0,0.08)]' : 'border-slate-200 hover:border-slate-300',
                  )}
                >
                  <span className="flex items-center gap-2 text-xs font-medium text-slate-600">
                    <span aria-hidden="true" className={cn('size-2 rounded-[2px]', tab.dot)} />
                    {tab.label}
                  </span>
                  <span className="text-2xl font-semibold tracking-[-0.02em] tabular-nums text-slate-900">{tab.count}</span>
                </button>
              ))}
            </div>

            <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
              <div className="flex flex-wrap items-center gap-2.5 border-b border-slate-200 p-3.5">
                <label className="relative min-w-[220px] flex-1">
                  <span className="sr-only">Buscar investigación</span>
                  <svg className="pointer-events-none absolute top-3 left-3 text-slate-500" width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                    <circle cx="7" cy="7" r="4.5" stroke="currentColor" strokeWidth="1.5" />
                    <path d="M10.5 10.5L14 14" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                  </svg>
                  <input className={cn(modalLayout.input, 'h-10 rounded-xl bg-slate-50 pl-9')} type="search" value={query}
                    onChange={(event) => { setQuery(event.target.value); setPage(1); }}
                    placeholder="Buscar por código, título, investigador o cédula…" />
                </label>
                <label className="flex items-center gap-2 text-xs text-slate-600">
                  Responsable
                  <select className={selectClass} value={responsible} onChange={(event) => { setResponsible(event.target.value); setPage(1); }}>
                    <option value="">Todos</option>
                    {responsibles.map((name) => <option key={name} value={name}>{name}</option>)}
                  </select>
                </label>
                <label className="flex items-center gap-2 text-xs text-slate-600">
                  Riesgo
                  <select className={selectClass} value={risk} onChange={(event) => { setRisk(event.target.value as typeof risk); setPage(1); }}>
                    <option value="">Todos</option>
                    {(Object.keys(RISK_META) as RiskLevel[]).map((key) => <option key={key} value={key}>{RISK_META[key].label}</option>)}
                  </select>
                </label>
                <label className="flex items-center gap-2 text-xs text-slate-600">
                  Ordenar
                  <select className={selectClass} value={sort} onChange={(event) => setSort(event.target.value as SortKey)}>
                    <option value="recent">Actividad más reciente</option>
                    <option value="oldest">Actividad más antigua</option>
                    <option value="deadline">Plazo más próximo</option>
                  </select>
                </label>
              </div>

              {pageItems.length === 0 ? (
                <div className="px-6 py-12 text-center">
                  <p className="text-sm font-semibold text-slate-900">
                    {research.length ? 'No hay investigaciones con esos filtros' : 'Aún no hay investigaciones registradas'}
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[820px] border-separate border-spacing-0 text-left">
                    <thead>
                      <tr className="text-xs text-slate-600 [&>th]:border-b [&>th]:border-slate-200 [&>th]:bg-slate-50/60 [&>th]:px-4 [&>th]:py-3 [&>th]:font-medium">
                        <th scope="col" className="w-[40%]">Investigación</th>
                        <th scope="col" className="w-[22%]">Etapa</th>
                        <th scope="col" className="w-[18%]">Responsable CEISH</th>
                        <th scope="col" className="w-[11%]">Riesgo</th>
                        <th scope="col" className="w-[9%]">Actividad</th>
                      </tr>
                    </thead>
                    <tbody>
                      {pageItems.map((item) => {
                        const owner = responsibleOf(item);
                        return (
                          <tr key={item.submission_id} className="[&>td]:border-b [&>td]:border-slate-100 [&>td]:px-4 [&>td]:py-3.5 [&>td]:align-middle last:[&>td]:border-b-0 hover:[&>td]:bg-slate-50">
                            <td>
                              <Link to={`/admin/investigaciones/${item.submission_id}`}
                                className="flex flex-col gap-1 rounded-md text-slate-900 no-underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-hover">
                                <span className="text-[11px] tabular-nums text-slate-600">{item.research_code}</span>
                                <span className="line-clamp-2 text-[13px] leading-snug font-semibold hover:text-[#c62828]">{item.title}</span>
                                <span className="text-xs text-slate-600">
                                  {item.researcher_name}{item.researcher_count > 1 ? ` y ${item.researcher_count - 1} más` : ''}
                                </span>
                              </Link>
                            </td>
                            <td>
                              <span className="flex flex-col gap-1.5">
                                <StageBar stage={item.stage} />
                                <span className="text-xs font-medium text-slate-800">{STAGE_META[item.stage].label}</span>
                                <span className="text-[11px] text-slate-600">{stageDetail(item)}</span>
                              </span>
                            </td>
                            <td>
                              <span className="flex items-center gap-2">
                                <span aria-hidden="true" className={cn('flex size-7 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold',
                                  owner ? ROLE_TONE.evaluator : 'border border-dashed border-red-300 bg-red-50 text-[#b91c1c]')}>
                                  {owner ? initials(owner) : '!'}
                                </span>
                                <span className={cn('text-xs font-medium', owner ? 'text-slate-900' : 'text-[#b91c1c]')}>{owner ?? 'Sin asignar'}</span>
                              </span>
                            </td>
                            <td>
                              <span className={cn('rounded-full px-2 py-0.5 text-[11px] font-medium whitespace-nowrap',
                                item.risk_level ? RISK_META[item.risk_level].chip : 'bg-slate-100 text-slate-600')}>
                                {item.risk_level ? RISK_META[item.risk_level].label : 'Por definir'}
                              </span>
                            </td>
                            <td className="text-xs whitespace-nowrap text-slate-600">{formatDate(lastActivity(item))}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 px-4 py-3 text-xs text-slate-600">
                <span>
                  {filtered.length
                    ? `Mostrando ${(currentPage - 1) * PAGE_SIZE + 1}–${(currentPage - 1) * PAGE_SIZE + pageItems.length} de ${filtered.length}`
                    : 'Sin resultados'}
                </span>
                {pages > 1 && (
                  <nav aria-label="Paginación" className="flex gap-1">
                    <button type="button" className={btnClass('outline', 'min-w-[34px] px-2')} disabled={currentPage === 1}
                      aria-label="Página anterior" onClick={() => setPage(currentPage - 1)}>‹</button>
                    {Array.from({ length: pages }, (_, index) => index + 1).map((number) => (
                      <button key={number} type="button" aria-current={number === currentPage ? 'page' : undefined}
                        className={number === currentPage
                          ? cn(btnBase, 'min-w-[34px] px-2 border-slate-900 bg-slate-900 text-white hover:bg-slate-800')
                          : btnClass('outline', 'min-w-[34px] px-2')}
                        onClick={() => setPage(number)}>{number}</button>
                    ))}
                    <button type="button" className={btnClass('outline', 'min-w-[34px] px-2')} disabled={currentPage === pages}
                      aria-label="Página siguiente" onClick={() => setPage(currentPage + 1)}>›</button>
                  </nav>
                )}
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
